/**
 * رادار سبق للأخبار v2 — طبقة البيانات (ADR-001: المسارات لا تستورد db).
 * التشغيل/الإيقاف في system_settings بالمفتاح news_radar_enabled (غيابه = متوقف).
 */
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, pool } from "../../db";
import {
  newsRadarDaily,
  newsRadarItems,
  newsRadarSources,
  newsRadarStories,
  systemSettings,
  type NewsRadarSourceRow,
  type NewsRadarStoryRow,
} from "@shared/schema";
import { NEWS_RADAR_DEFAULTS, type NewsRadarLane } from "@shared/newsRadar";

export const NEWS_RADAR_SETTING_KEY = "news_radar_enabled";

// ───────── التشغيل ─────────

/** يقرأ من DB في كل استدعاء (نسختان من الخادم)؛ تعذّر القراءة = متوقف حفاظًا على الكلفة */
export async function isNewsRadarEnabled(): Promise<boolean> {
  try {
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, NEWS_RADAR_SETTING_KEY))
      .limit(1);
    return row?.value === true;
  } catch (error) {
    console.error("[NewsRadar] runtime setting read failed; failing closed", error);
    return false;
  }
}

export async function setNewsRadarEnabled(enabled: boolean): Promise<boolean> {
  await db
    .insert(systemSettings)
    .values({ key: NEWS_RADAR_SETTING_KEY, value: enabled, category: "radar", isPublic: false })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: enabled, category: "radar", isPublic: false, updatedAt: new Date() },
    });
  return isNewsRadarEnabled();
}

// ───────── اليوم بتوقيت الرياض ─────────

export function riyadhDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(now);
}

export async function bumpDaily(
  delta: Partial<{ fetched: number; fresh: number; stories: number; analyzed: number; costUsd: number }>,
  now: Date = new Date()
): Promise<void> {
  const day = riyadhDay(now);
  const v = { fetched: 0, fresh: 0, stories: 0, analyzed: 0, costUsd: 0, ...delta };
  if (!v.fetched && !v.fresh && !v.stories && !v.analyzed && !v.costUsd) return;
  await db
    .insert(newsRadarDaily)
    .values({ day, ...v })
    .onConflictDoUpdate({
      target: newsRadarDaily.day,
      set: {
        fetched: sql`${newsRadarDaily.fetched} + ${v.fetched}`,
        fresh: sql`${newsRadarDaily.fresh} + ${v.fresh}`,
        stories: sql`${newsRadarDaily.stories} + ${v.stories}`,
        analyzed: sql`${newsRadarDaily.analyzed} + ${v.analyzed}`,
        costUsd: sql`${newsRadarDaily.costUsd} + ${v.costUsd}`,
        updatedAt: new Date(),
      },
    });
}

export async function getDaily(now: Date = new Date()) {
  const [row] = await db.select().from(newsRadarDaily).where(eq(newsRadarDaily.day, riyadhDay(now))).limit(1);
  return row ?? { day: riyadhDay(now), fetched: 0, fresh: 0, stories: 0, analyzed: 0, costUsd: 0 };
}

// ───────── المصادر ─────────

export async function listSources(): Promise<NewsRadarSourceRow[]> {
  return db.select().from(newsRadarSources).orderBy(newsRadarSources.lane, newsRadarSources.name);
}

export async function sourcesDue(now: Date = new Date()): Promise<NewsRadarSourceRow[]> {
  return db
    .select()
    .from(newsRadarSources)
    .where(
      and(
        eq(newsRadarSources.isActive, true),
        eq(newsRadarSources.kind, "rss"),
        sql`(${newsRadarSources.lastFetchedAt} IS NULL OR ${newsRadarSources.lastFetchedAt} + make_interval(mins => ${newsRadarSources.fetchIntervalMinutes}) <= ${now})`
      )
    );
}

export async function recordSourceFetch(
  id: string,
  result: { ok: true; itemCount: number; newestItemAt: Date | null } | { ok: false; error: string },
  now: Date = new Date()
): Promise<void> {
  if (result.ok) {
    await db
      .update(newsRadarSources)
      .set({
        lastFetchedAt: now,
        lastSuccessAt: now,
        lastItemCount: result.itemCount,
        newestItemAt: result.newestItemAt,
        lastError: null,
        consecutiveFailures: 0,
      })
      .where(eq(newsRadarSources.id, id));
  } else {
    await db
      .update(newsRadarSources)
      .set({
        lastFetchedAt: now,
        lastError: result.error.slice(0, 300),
        consecutiveFailures: sql`${newsRadarSources.consecutiveFailures} + 1`,
      })
      .where(eq(newsRadarSources.id, id));
  }
}

export async function setSourceActive(id: string, isActive: boolean): Promise<void> {
  await db.update(newsRadarSources).set({ isActive }).where(eq(newsRadarSources.id, id));
}

// ───────── المواد والقصص ─────────

/** أي روابط من هذه رأيناها سابقًا؟ (لا تُعدّ ولا تُعاد معالجتها) */
export async function knownUrlKeys(keys: string[]): Promise<Set<string>> {
  if (!keys.length) return new Set();
  const rows = await db
    .select({ urlKey: newsRadarItems.urlKey })
    .from(newsRadarItems)
    .where(inArray(newsRadarItems.urlKey, keys));
  return new Set(rows.map((r) => r.urlKey));
}

export interface NewItemRow {
  sourceId: string;
  storyId: string | null;
  urlKey: string;
  link: string;
  title: string;
  description: string | null;
  publisher: string | null;
  status: string;
  publishedAt: Date | null;
}

export async function insertItems(rows: NewItemRow[]): Promise<number> {
  if (!rows.length) return 0;
  const inserted = await db
    .insert(newsRadarItems)
    .values(rows)
    .onConflictDoNothing({ target: newsRadarItems.urlKey })
    .returning({ id: newsRadarItems.id });
  return inserted.length;
}

export async function recentStoriesForMatching(now: Date = new Date()) {
  const since = new Date(now.getTime() - NEWS_RADAR_DEFAULTS.storyWindowHours * 3_600_000);
  return db
    .select({
      id: newsRadarStories.id,
      lane: newsRadarStories.lane,
      tokens: newsRadarStories.tokens,
      publishers: newsRadarStories.publishers,
      status: newsRadarStories.status,
    })
    .from(newsRadarStories)
    .where(gte(newsRadarStories.lastSeenAt, since))
    .orderBy(desc(newsRadarStories.lastSeenAt))
    .limit(3000);
}

export async function createStory(values: {
  lane: NewsRadarLane;
  titleOriginal: string;
  linkOriginal: string;
  tokens: string[];
  publishers: string[];
  firstPublishedAt: Date;
}): Promise<string> {
  const [row] = await db
    .insert(newsRadarStories)
    .values({ ...values, publisherCount: values.publishers.length })
    .returning({ id: newsRadarStories.id });
  return row.id;
}

export async function attachToStory(
  id: string,
  update: { lane: NewsRadarLane; publishers: string[]; tokens: string[]; reanalyze?: boolean },
  now: Date = new Date()
): Promise<void> {
  await db
    .update(newsRadarStories)
    .set({
      // قصة صارت «سعودية» بعد تحليلها كخبر عالمي: تعاد للتحليل كي تأخذ الاتجاه
      ...(update.reanalyze
        ? { status: sql`CASE WHEN ${newsRadarStories.status} = 'analyzed' THEN 'pending' ELSE ${newsRadarStories.status} END` }
        : {}),
      lane: update.lane,
      publishers: update.publishers,
      publisherCount: update.publishers.length,
      tokens: update.tokens,
      lastSeenAt: now,
    })
    .where(eq(newsRadarStories.id, id));
}

/** القصص المنتظرة المؤهلة للتحليل (نفس قاعدة shouldAnalyze في SQL كي لا يزاحمها غير المؤهل) */
export async function pendingStories(limit: number, now: Date = new Date()): Promise<NewsRadarStoryRow[]> {
  const since = new Date(now.getTime() - NEWS_RADAR_DEFAULTS.visibleHours * 3_600_000);
  return db
    .select()
    .from(newsRadarStories)
    .where(
      and(
        eq(newsRadarStories.status, "pending"),
        gte(newsRadarStories.lastSeenAt, since),
        sql`(${newsRadarStories.lane} IN ('saudi','region')
          OR (${newsRadarStories.lane} = 'sport' AND ${newsRadarStories.publisherCount} >= ${NEWS_RADAR_DEFAULTS.sportMinPublishers})
          OR (${newsRadarStories.lane} = 'world' AND ${newsRadarStories.publisherCount} >= ${NEWS_RADAR_DEFAULTS.worldMinPublishers}))`
      )
    )
    .orderBy(desc(newsRadarStories.lastSeenAt))
    .limit(limit);
}

/** مقتطفات المواد لقصص معيّنة (أول مادة لكل قصة تكفي للتحليل) */
export async function itemsForStories(storyIds: string[]) {
  if (!storyIds.length) return [];
  return db
    .select({
      storyId: newsRadarItems.storyId,
      link: newsRadarItems.link,
      title: newsRadarItems.title,
      description: newsRadarItems.description,
      publisher: newsRadarItems.publisher,
      publishedAt: newsRadarItems.publishedAt,
    })
    .from(newsRadarItems)
    .where(inArray(newsRadarItems.storyId, storyIds))
    .orderBy(newsRadarItems.publishedAt);
}

export async function saveAnalysis(
  id: string,
  values: {
    titleAr: string;
    summaryAr: string;
    sentiment: string | null;
    reasonAr: string;
    importance: number;
    isOld: boolean;
    model: string;
    costUsd: number;
  }
): Promise<void> {
  await db
    .update(newsRadarStories)
    .set({ ...values, status: "analyzed", analyzedAt: new Date() })
    .where(and(eq(newsRadarStories.id, id), eq(newsRadarStories.status, "pending")));
}

export async function getStory(id: string): Promise<NewsRadarStoryRow | undefined> {
  const [row] = await db.select().from(newsRadarStories).where(eq(newsRadarStories.id, id)).limit(1);
  return row;
}

export async function markStory(
  id: string,
  values: { status: "ignored" | "drafted" | "analyzed"; actedBy: string; draftArticleId?: string | null }
): Promise<void> {
  await db.update(newsRadarStories).set(values).where(eq(newsRadarStories.id, id));
}

/** القصص الظاهرة: محللة، حديثة، ليست قديمة ولا متجاهلة */
export async function visibleStories(now: Date = new Date()): Promise<NewsRadarStoryRow[]> {
  const since = new Date(now.getTime() - NEWS_RADAR_DEFAULTS.visibleHours * 3_600_000);
  return db
    .select()
    .from(newsRadarStories)
    .where(
      and(
        inArray(newsRadarStories.status, ["analyzed", "drafted"]),
        eq(newsRadarStories.isOld, false),
        gte(newsRadarStories.lastSeenAt, since)
      )
    )
    .orderBy(desc(newsRadarStories.firstPublishedAt))
    .limit(600);
}

/** تنظيف بيانات الرادار نفسه فقط (جداول news_radar_*) بعد مدة الاحتفاظ */
export async function cleanupOld(now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - NEWS_RADAR_DEFAULTS.retentionDays * 86_400_000);
  await db.delete(newsRadarItems).where(lt(newsRadarItems.createdAt, cutoff));
  await db
    .delete(newsRadarStories)
    .where(and(lt(newsRadarStories.lastSeenAt, cutoff), sql`${newsRadarStories.draftArticleId} IS NULL`));
}

// ───────────────────────── قفل الدورة ─────────────────────────

/** رقم ثابت للقفل الاستشاري لدورة رادار v2 (مختلف عن قفل القيادة 12345) */
const CYCLE_LOCK_ID = 2330_0001;
export const LOCK_BUSY = Symbol("news-radar-lock-busy");

/**
 * يشغّل fn وهو ممسك بقفل استشاري على اتصال محجوز من الـpool (القفل مرتبط
 * بالجلسة، فيُفك على الاتصال نفسه). إن كان القفل مأخوذًا يعيد LOCK_BUSY فورًا.
 * إن انقطع الاتصال يسقط القفل تلقائيًا مع الجلسة.
 */
export async function withCycleLock<T>(fn: () => Promise<T>): Promise<T | typeof LOCK_BUSY> {
  const client = await (pool as any).connect();
  let locked = false;
  try {
    const res = await client.query("SELECT pg_try_advisory_lock($1) AS locked", [CYCLE_LOCK_ID]);
    locked = res.rows?.[0]?.locked === true;
    if (!locked) return LOCK_BUSY;
    return await fn();
  } finally {
    if (locked) {
      await client.query("SELECT pg_advisory_unlock($1)", [CYCLE_LOCK_ID]).catch((e: unknown) =>
        console.error("[NewsRadar] advisory unlock failed:", e)
      );
    }
    client.release();
  }
}
