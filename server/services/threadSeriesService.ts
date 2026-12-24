/**
 * «سلاسل سبق» — استعلامات Drizzle ودورة السلسلة. المسارات لا تستورد db.
 * draft → published ⇄ hidden. لا حذف: السلسلة تُخفى والجزء يُخفى.
 * القارئ لا يرى إلا الأجزاء المحفوظة في تخزين سبق.
 */
import { randomInt } from "node:crypto";
import { and, asc, desc, eq, inArray, lt, or } from "drizzle-orm";
import {
  articles,
  threadSeries,
  threadSeriesParts,
  type ThreadSeriesPartRow,
  type ThreadSeriesRow,
} from "@shared/schema";
import {
  THREAD_SAVING_STALE_MS,
  defaultSeriesTitle,
  cleanTweetText,
  compareTweetIds,
  tweetUrl,
  tweetsToParts,
  type SourceTweet,
  type ThreadAdminListItem,
  type ThreadAdminSeries,
  type ThreadLinkedMap,
  type ThreadMediaType,
  type ThreadPartDraft,
  type ThreadPublicPart,
  type ThreadRelatedArticle,
  type ThreadSaveStatus,
  type ThreadSeriesCard,
  type ThreadSeriesList,
  type ThreadSeriesStatus,
  type ThreadSeriesView,
  type ThreadUpdateInput,
} from "@shared/threadSeries";
import { db } from "../db";
import { extractTweetId } from "./sahraaTvBlockUtils";
import { ThreadMediaError, saveThreadMedia } from "./threadSeriesMedia";
import { ThreadSourceError, collectThread, collectTweet } from "./threadSeriesSource";

const PUBLIC_LIMIT = 120;
const ADMIN_LIMIT = 200;
const SLUG_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

export class ThreadSeriesError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function newSlug(): string {
  return Array.from({ length: 8 }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join("");
}

function sourceError(error: unknown): never {
  if (error instanceof ThreadSourceError) {
    console.warn("[threads] source:", error.code, error.details);
    throw error.code === "NOT_FOUND"
      ? new ThreadSeriesError(404, "لم نجد التغريدة. تأكد أنها منشورة والحساب عام")
      : new ThreadSeriesError(502, "إكس لا يستجيب الآن. حاول بعد دقيقة");
  }
  throw error;
}

function parseLink(url: string): string {
  const id = extractTweetId(url);
  if (!id) throw new ThreadSeriesError(400, "ألصق رابط تغريدة من إكس، مثل x.com/sabqorg/status/…");
  return id;
}

// ---------- تحويل الصفوف ----------

function publicPart(row: ThreadSeriesPartRow): ThreadPublicPart {
  return {
    id: row.id,
    label: row.label,
    text: row.text,
    type: row.mediaType as ThreadMediaType,
    videoUrl: row.videoUrl,
    imageUrl: row.imageUrl,
    thumbUrl: row.thumbUrl,
    durationSec: row.durationSec,
    width: row.width,
    height: row.height,
  };
}

function isReadable(row: ThreadSeriesPartRow): boolean {
  return !row.isHidden && row.saveStatus === "saved";
}

function coverOf(series: ThreadSeriesRow, parts: ThreadSeriesPartRow[]): ThreadSeriesPartRow | undefined {
  return parts.find((p) => p.id === series.coverPartId && p.imageUrl) ?? parts.find((p) => p.imageUrl);
}

function toCard(series: ThreadSeriesRow, readable: ThreadSeriesPartRow[]): ThreadSeriesCard {
  return {
    slug: series.slug,
    title: series.title,
    intro: series.intro,
    topic: series.topic,
    coverUrl: coverOf(series, readable)?.imageUrl ?? null,
    parts: readable.length,
    videos: readable.filter((p) => p.mediaType === "video").length,
    images: readable.filter((p) => p.mediaType === "image").length,
    durationSec: readable.reduce((sum, p) => sum + (p.mediaType === "video" ? p.durationSec ?? 0 : 0), 0),
    onHome: series.onHome,
    publishedAt: (series.publishedAt ?? series.updatedAt).toISOString(),
  };
}

async function partsBySeries(seriesIds: string[]): Promise<Map<string, ThreadSeriesPartRow[]>> {
  const map = new Map<string, ThreadSeriesPartRow[]>();
  if (!seriesIds.length) return map;
  const rows = await db.select().from(threadSeriesParts)
    .where(inArray(threadSeriesParts.seriesId, seriesIds))
    .orderBy(asc(threadSeriesParts.position));
  for (const row of rows) {
    const list = map.get(row.seriesId);
    if (list) list.push(row);
    else map.set(row.seriesId, [row]);
  }
  return map;
}

async function publishedArticles(ids: string[]): Promise<ThreadRelatedArticle[]> {
  if (!ids.length) return [];
  const rows = await db.select({
    id: articles.id,
    title: articles.title,
    slug: articles.slug,
    englishSlug: articles.englishSlug,
    imageUrl: articles.imageUrl,
  }).from(articles).where(and(inArray(articles.id, ids), eq(articles.status, "published")));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [{ id: row.id, title: row.title, slug: row.englishSlug || row.slug, imageUrl: row.imageUrl }] : [];
  });
}

// ---------- العام ----------

async function publishedSeries(): Promise<Array<{ series: ThreadSeriesRow; readable: ThreadSeriesPartRow[] }>> {
  const rows = await db.select().from(threadSeries)
    .where(eq(threadSeries.status, "published"))
    .orderBy(desc(threadSeries.publishedAt))
    .limit(PUBLIC_LIMIT);
  const parts = await partsBySeries(rows.map((r) => r.id));
  return rows
    .map((series) => ({ series, readable: (parts.get(series.id) ?? []).filter(isReadable) }))
    .filter((entry) => entry.readable.length > 0);
}

export async function listPublicSeries(): Promise<ThreadSeriesList> {
  const entries = await publishedSeries();
  const lead = entries.find((e) => e.series.onHome) ?? entries[0];
  return {
    lead: lead
      ? {
          ...toCard(lead.series, lead.readable),
          film: lead.readable.map((p) => ({ label: p.label, thumbUrl: p.thumbUrl })),
        }
      : null,
    items: entries.map((e) => toCard(e.series, e.readable)),
  };
}

export async function getPublicSeries(slug: string): Promise<ThreadSeriesView | null> {
  const [series] = await db.select().from(threadSeries)
    .where(and(eq(threadSeries.slug, slug), eq(threadSeries.status, "published")))
    .limit(1);
  if (!series) return null;
  const readable = ((await partsBySeries([series.id])).get(series.id) ?? []).filter(isReadable);
  if (!readable.length) return null;
  return {
    ...toCard(series, readable),
    sourceUrl: tweetUrl(series.authorHandle, series.rootTweetId),
    authorHandle: series.authorHandle,
    partsList: readable.map(publicPart),
    related: await publishedArticles(series.relatedArticleIds),
  };
}

/** خريطة واحدة صغيرة لكل الأخبار المرتبطة، فلا يحتاج كل خبر استعلامًا خاصًا به. */
export async function getLinkedMap(): Promise<ThreadLinkedMap> {
  const map: ThreadLinkedMap = {};
  for (const { series, readable } of await publishedSeries()) {
    if (!series.inArticles) continue;
    const { slug, title, coverUrl, parts, videos, images } = toCard(series, readable);
    for (const articleId of series.relatedArticleIds) {
      map[articleId] ??= { slug, title, coverUrl, parts, videos, images };
    }
  }
  return map;
}

// ---------- اللوحة ----------

export async function listAdminSeries(): Promise<ThreadAdminListItem[]> {
  const rows = await db.select().from(threadSeries).orderBy(desc(threadSeries.updatedAt)).limit(ADMIN_LIMIT);
  const parts = await partsBySeries(rows.map((r) => r.id));
  return rows.map((series) => {
    const visible = (parts.get(series.id) ?? []).filter((p) => !p.isHidden);
    const cover = coverOf(series, visible);
    return {
      id: series.id,
      slug: series.slug,
      status: series.status as ThreadSeriesStatus,
      title: series.title,
      topic: series.topic ?? "",
      coverUrl: cover?.thumbUrl ?? null,
      parts: visible.length,
      videos: visible.filter((p) => p.mediaType === "video").length,
      updatedAt: series.updatedAt.toISOString(),
    };
  });
}

function isStaleSaving(row: Pick<ThreadSeriesPartRow, "saveStatus" | "savingStartedAt">): boolean {
  return row.saveStatus === "saving"
    && Date.now() - (row.savingStartedAt?.getTime() ?? 0) > THREAD_SAVING_STALE_MS;
}

export async function getAdminSeries(id: string): Promise<ThreadAdminSeries> {
  const [series] = await db.select().from(threadSeries).where(eq(threadSeries.id, id)).limit(1);
  if (!series) throw new ThreadSeriesError(404, "السلسلة غير موجودة");
  const parts = (await partsBySeries([id])).get(id) ?? [];
  return {
    id: series.id,
    slug: series.slug,
    status: series.status as ThreadSeriesStatus,
    title: series.title,
    intro: series.intro ?? "",
    topic: series.topic ?? "",
    coverPartId: coverOf(series, parts.filter((p) => !p.isHidden))?.id ?? null,
    onHome: series.onHome,
    inArticles: series.inArticles,
    sourceUrl: tweetUrl(series.authorHandle, series.rootTweetId),
    authorHandle: series.authorHandle,
    publishedAt: series.publishedAt?.toISOString() ?? null,
    updatedAt: series.updatedAt.toISOString(),
    parts: parts.map((row) => ({
      ...publicPart(row),
      tweetUrl: row.tweetUrl,
      saveStatus: (isStaleSaving(row) ? "failed" : row.saveStatus) as ThreadSaveStatus,
      saveError: isStaleSaving(row) ? "توقف الحفظ قبل أن يكتمل" : row.saveError,
      hidden: row.isHidden,
      previewUrl: row.thumbUrl ?? row.sourceImageUrl,
    })),
    related: await publishedArticles(series.relatedArticleIds),
  };
}

async function insertParts(tx: Tx, seriesId: string, drafts: ThreadPartDraft[], start: number) {
  return tx.insert(threadSeriesParts).values(drafts.map((d, i) => ({
    seriesId,
    position: start + i,
    ...d,
    // جزء نصي لا ملف له، فهو محفوظ من لحظته.
    saveStatus: d.mediaType === "none" ? "saved" : "pending",
  }))).returning({ id: threadSeriesParts.id, tweetId: threadSeriesParts.tweetId });
}

/**
 * يضيف تغريدات لم تكن في السلسلة، كل واحدة في مكانها الزمني.
 * ما كان فيها يبقى بترتيبه ونصه كما عدّله المحرر.
 */
async function insertMissingTweets(seriesId: string, tweets: SourceTweet[]) {
  await db.transaction(async (tx) => {
    // قفل السلسلة يمنع إضافتين متزامنتين من حساب الترتيب نفسه.
    await tx.select({ id: threadSeries.id }).from(threadSeries).where(eq(threadSeries.id, seriesId)).for("update");
    const existing = await tx.select({ id: threadSeriesParts.id, tweetId: threadSeriesParts.tweetId })
      .from(threadSeriesParts).where(eq(threadSeriesParts.seriesId, seriesId)).orderBy(asc(threadSeriesParts.position));
    const known = new Set(existing.map((p) => p.tweetId));
    const drafts = tweetsToParts(tweets.filter((t) => !known.has(t.id)), existing.length + 1);
    if (!drafts.length) return;
    const inserted = await insertParts(tx, seriesId, drafts, existing.length + 1);
    const order: Array<{ id: string; tweetId: string }> = [...existing];
    for (const part of inserted) {
      let at = order.length;
      while (at > 0 && compareTweetIds(order[at - 1].tweetId, part.tweetId) > 0) at--;
      order.splice(at, 0, part);
    }
    for (const [index, part] of order.entries()) {
      await tx.update(threadSeriesParts).set({ position: index + 1 }).where(eq(threadSeriesParts.id, part.id));
    }
  });
}

export async function createFromLink(userId: string, url: string): Promise<{ series: ThreadAdminSeries; complete: boolean; existed: boolean }> {
  const { tweets, complete } = await collectThread(parseLink(url)).catch(sourceError);
  const root = tweets[0];
  if (!root) throw new ThreadSeriesError(404, "لم نجد التغريدة. تأكد أنها منشورة والحساب عام");

  const id = await db.transaction(async (tx) => {
    const [created] = await tx.insert(threadSeries).values({
      slug: newSlug(),
      title: defaultSeriesTitle(cleanTweetText(root.text)),
      rootTweetId: root.id,
      authorHandle: root.authorHandle,
      createdBy: userId,
      updatedBy: userId,
    }).onConflictDoNothing({ target: threadSeries.rootTweetId }).returning({ id: threadSeries.id });
    if (created) await insertParts(tx, created.id, tweetsToParts(tweets), 1);
    return created?.id ?? null;
  });
  if (id) return { series: await getAdminSeries(id), complete, existed: false };

  const [existing] = await db.select({ id: threadSeries.id }).from(threadSeries)
    .where(eq(threadSeries.rootTweetId, root.id)).limit(1);
  await insertMissingTweets(existing.id, tweets);
  return { series: await getAdminSeries(existing.id), complete, existed: true };
}

export async function addTweet(userId: string, id: string, url: string): Promise<ThreadAdminSeries> {
  const tweetId = parseLink(url);
  const current = await getAdminSeries(id);
  if (current.parts.some((p) => p.tweetUrl.endsWith(`/${tweetId}`))) {
    throw new ThreadSeriesError(409, "هذه التغريدة موجودة في السلسلة");
  }
  const tweet = await collectTweet(tweetId).catch(sourceError);
  await insertMissingTweets(id, [tweet]);
  await db.update(threadSeries).set({ updatedBy: userId, updatedAt: new Date() }).where(eq(threadSeries.id, id));
  return getAdminSeries(id);
}

export async function updateSeries(userId: string, id: string, input: ThreadUpdateInput): Promise<ThreadAdminSeries> {
  const { parts, ...fields } = input;
  await db.transaction(async (tx) => {
    const [row] = await tx.update(threadSeries).set({
      ...fields,
      ...(fields.relatedArticleIds ? { relatedArticleIds: [...new Set(fields.relatedArticleIds)] } : {}),
      updatedBy: userId,
      updatedAt: new Date(),
    }).where(eq(threadSeries.id, id)).returning({ status: threadSeries.status });
    if (!row) throw new ThreadSeriesError(404, "السلسلة غير موجودة");
    for (const [index, part] of (parts ?? []).entries()) {
      await tx.update(threadSeriesParts).set({
        position: index + 1,
        label: part.label,
        text: part.text,
        isHidden: part.hidden,
        updatedAt: new Date(),
      }).where(and(eq(threadSeriesParts.id, part.id), eq(threadSeriesParts.seriesId, id)));
    }
    if (row.status === "published") await assertPublishable(tx, id);
  });
  return getAdminSeries(id);
}

/** يحجز الجزء ثم ينسخه في الخلفية؛ اللوحة تتابع حالته من السلسلة نفسها. */
export async function startPartSave(id: string, partId: string): Promise<{ started: boolean }> {
  const staleBefore = new Date(Date.now() - THREAD_SAVING_STALE_MS);
  const [part] = await db.update(threadSeriesParts)
    .set({ saveStatus: "saving", savingStartedAt: new Date(), saveError: null, updatedAt: new Date() })
    .where(and(
      eq(threadSeriesParts.id, partId),
      eq(threadSeriesParts.seriesId, id),
      or(
        inArray(threadSeriesParts.saveStatus, ["pending", "failed"]),
        and(eq(threadSeriesParts.saveStatus, "saving"), lt(threadSeriesParts.savingStartedAt, staleBefore)),
      ),
    ))
    .returning();
  if (!part) return { started: false };
  void finishPartSave(part);
  return { started: true };
}

async function finishPartSave(part: ThreadSeriesPartRow): Promise<void> {
  let result: Partial<typeof threadSeriesParts.$inferInsert>;
  try {
    const saved = await saveThreadMedia({
      seriesId: part.seriesId,
      partId: part.id,
      sourceVideoUrl: part.sourceVideoUrl,
      sourceImageUrl: part.sourceImageUrl,
    });
    result = { ...saved, saveStatus: "saved", saveError: null };
  } catch (error) {
    console.error("[threads] media save failed:", part.id, error);
    result = {
      saveStatus: "failed",
      saveError: error instanceof ThreadMediaError ? error.message : "تعذر حفظ الملف. أعد المحاولة",
    };
  }
  try {
    await db.update(threadSeriesParts).set({ ...result, updatedAt: new Date() }).where(eq(threadSeriesParts.id, part.id));
  } catch (error) {
    // يبقى الجزء «جارٍ الحفظ» حتى تنقضي المهلة ثم تعيده اللوحة.
    console.error("[threads] media status write failed:", part.id, error);
  }
}

async function assertPublishable(tx: Tx, id: string): Promise<void> {
  const parts = await tx.select({ saveStatus: threadSeriesParts.saveStatus })
    .from(threadSeriesParts)
    .where(and(eq(threadSeriesParts.seriesId, id), eq(threadSeriesParts.isHidden, false)));
  if (!parts.length) throw new ThreadSeriesError(409, "السلسلة بلا أجزاء ظاهرة");
  if (parts.some((p) => p.saveStatus !== "saved")) {
    throw new ThreadSeriesError(409, "انتظر حتى تُحفظ كل الأجزاء، أو أخفِ الجزء الذي تعذر حفظه");
  }
}

export async function setSeriesStatus(userId: string, id: string, status: "published" | "hidden"): Promise<ThreadAdminSeries> {
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(threadSeries).where(eq(threadSeries.id, id)).for("update");
    if (!row) throw new ThreadSeriesError(404, "السلسلة غير موجودة");
    if (status === "published") await assertPublishable(tx, id);
    await tx.update(threadSeries).set({
      status,
      // الإخفاء ثم الإظهار لا يغيّر تاريخ النشر الأول.
      publishedAt: status === "published" ? row.publishedAt ?? new Date() : row.publishedAt,
      updatedBy: userId,
      updatedAt: new Date(),
    }).where(eq(threadSeries.id, id));
  });
  return getAdminSeries(id);
}
