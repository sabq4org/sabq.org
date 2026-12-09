/**
 * «سجل الوعود»: كل استعلامات قاعدة البيانات (ADR-001). المنطق النقي في shared/promiseTracker.ts،
 * والقراءة بالذكاء الاصطناعي في promiseExtractor.ts.
 */
import { and, asc, desc, eq, gte, inArray, isNull, ne, notExists, notInArray, or, sql } from "drizzle-orm";
import { db } from "../db";
import { articles, categories, newsPromiseLinks, newsPromiseScans, newsPromises, users, type NewsPromise } from "@shared/schema";
import {
  displayStatus,
  isPromiseDateType,
  isPromiseStatus,
  promiseGroup,
  type ExtractedFollowUp,
  type ExtractedPromise,
  type PromiseStatus,
} from "@shared/promiseTracker";
import { riyadhYmd, riyadhStartOfDay, toYmd, ymdToIso, type Ymd } from "@shared/occasionDates";

export class PromiseError extends Error {
  constructor(message: string, public httpStatus = 400) {
    super(message);
  }
}

const ownerName = sql<string | null>`NULLIF(TRIM(CONCAT_WS(' ', ${users.firstName}, ${users.lastName})), '')`;

export interface PromiseRow {
  id: string;
  what: string;
  entity: string;
  entityKind: string | null;
  sector: string | null;
  quote: string | null;
  dateType: string;
  dueDate: string | null;
  dateBasis: string | null;
  previousDueDate: string | null;
  status: PromiseStatus;
  displayStatus: string;
  group: string;
  reviewState: string;
  confidence: number;
  ownerId: string | null;
  ownerName: string | null;
  source: string;
  createdAt: string;
  article: { id: string; title: string; slug: string; publishedAt: string | null; categoryName: string | null } | null;
  remindersSent: Record<string, string>;
}

function toRow(
  p: NewsPromise,
  extra: { ownerName: string | null; aTitle: string | null; aSlug: string | null; aPublished: Date | null; categoryName: string | null },
  today: Ymd,
): PromiseRow {
  const status = (isPromiseStatus(p.status) ? p.status : "open") as PromiseStatus;
  const due = p.dueDate ? String(p.dueDate) : null;
  return {
    id: p.id,
    what: p.what,
    entity: p.entity,
    entityKind: p.entityKind,
    sector: p.sector,
    quote: p.quote,
    dateType: isPromiseDateType(p.dateType) ? p.dateType : "open",
    dueDate: due,
    dateBasis: p.dateBasis,
    previousDueDate: p.previousDueDate ? String(p.previousDueDate) : null,
    status,
    displayStatus: displayStatus(status, due, today),
    group: promiseGroup(status, due, today),
    reviewState: p.reviewState,
    confidence: p.confidence,
    ownerId: p.ownerId,
    ownerName: extra.ownerName,
    source: p.source,
    createdAt: p.createdAt.toISOString(),
    article:
      p.articleId && extra.aTitle
        ? {
            id: p.articleId,
            title: extra.aTitle,
            slug: extra.aSlug ?? "",
            publishedAt: extra.aPublished ? extra.aPublished.toISOString() : null,
            categoryName: extra.categoryName,
          }
        : null,
    remindersSent: p.remindersSent ?? {},
  };
}

function baseSelect() {
  return db
    .select({
      p: newsPromises,
      ownerName,
      aTitle: articles.title,
      aSlug: articles.slug,
      aPublished: articles.publishedAt,
      categoryName: categories.nameAr,
    })
    .from(newsPromises)
    .leftJoin(users, eq(users.id, newsPromises.ownerId))
    .leftJoin(articles, eq(articles.id, newsPromises.articleId))
    .leftJoin(categories, eq(categories.id, articles.categoryId));
}

/** السجل: الوعود النشطة (المنتهية خلال 45 يومًا فقط) + ما ينتظر التأكيد + اقتراحات الربط. */
export async function listPromises(opts: { viewerId: string; onlyMine: boolean; now?: Date }) {
  const today = riyadhYmd(opts.now);
  const doneSince = new Date(riyadhStartOfDay(today).getTime() - 45 * 864e5);
  const mine = opts.onlyMine ? eq(newsPromises.ownerId, opts.viewerId) : undefined;
  const rows = await baseSelect()
    .where(
      and(
        mine,
        or(
          and(eq(newsPromises.reviewState, "active"), or(inArray(newsPromises.status, ["open", "postponed"]), gte(newsPromises.resolvedAt, doneSince))),
          eq(newsPromises.reviewState, "pending"),
        ),
      ),
    )
    .orderBy(sql`${newsPromises.dueDate} ASC NULLS LAST`, desc(newsPromises.createdAt))
    .limit(800);
  const list = rows.map((r) => toRow(r.p, r, today));
  const ids = list.filter((p) => p.reviewState === "active").map((p) => p.id);
  const suggestions = ids.length ? await listSuggestedLinks(ids) : [];
  return {
    today: ymdToIso(today),
    promises: list.filter((p) => p.reviewState === "active"),
    pending: list.filter((p) => p.reviewState === "pending"),
    suggestions,
  };
}

async function listSuggestedLinks(promiseIds: string[]) {
  return db
    .select({
      id: newsPromiseLinks.id,
      promiseId: newsPromiseLinks.promiseId,
      outcome: newsPromiseLinks.outcome,
      newDueDate: newsPromiseLinks.newDueDate,
      note: newsPromiseLinks.note,
      articleId: articles.id,
      articleTitle: articles.title,
      articleSlug: articles.slug,
      publishedAt: articles.publishedAt,
    })
    .from(newsPromiseLinks)
    .innerJoin(articles, eq(articles.id, newsPromiseLinks.articleId))
    .where(and(eq(newsPromiseLinks.state, "suggested"), inArray(newsPromiseLinks.promiseId, promiseIds)))
    .orderBy(desc(newsPromiseLinks.createdAt))
    .limit(50);
}

export async function getPromise(id: string, now?: Date) {
  const today = riyadhYmd(now);
  const [r] = await baseSelect().where(eq(newsPromises.id, id)).limit(1);
  if (!r) throw new PromiseError("الوعد غير موجود", 404);
  const links = await db
    .select({
      id: newsPromiseLinks.id,
      outcome: newsPromiseLinks.outcome,
      newDueDate: newsPromiseLinks.newDueDate,
      note: newsPromiseLinks.note,
      state: newsPromiseLinks.state,
      createdAt: newsPromiseLinks.createdAt,
      articleId: articles.id,
      articleTitle: articles.title,
      articleSlug: articles.slug,
      publishedAt: articles.publishedAt,
    })
    .from(newsPromiseLinks)
    .innerJoin(articles, eq(articles.id, newsPromiseLinks.articleId))
    .where(and(eq(newsPromiseLinks.promiseId, id), ne(newsPromiseLinks.state, "dismissed")))
    .orderBy(desc(newsPromiseLinks.createdAt));
  return { promise: toRow(r.p, r, today), links };
}

async function loadRaw(id: string): Promise<NewsPromise> {
  const [p] = await db.select().from(newsPromises).where(eq(newsPromises.id, id)).limit(1);
  if (!p) throw new PromiseError("الوعد غير موجود", 404);
  return p;
}

export async function assertCanEdit(id: string, userId: string, canManage: boolean) {
  const p = await loadRaw(id);
  if (!canManage && p.ownerId !== userId) throw new PromiseError("ليس لديك صلاحية تعديل هذا الوعد", 403);
  return p;
}

export interface PromisePatch {
  status?: PromiseStatus;
  dueDate?: string | null;
  dateType?: string;
  what?: string;
  ownerId?: string | null;
}

/** تحديث الحالة أو التاريخ. التأجيل يحفظ التاريخ القديم ويُعيد جدولة التذكيرات تلقائيًا (المفاتيح تحمل التاريخ). */
export async function updatePromise(id: string, patch: PromisePatch, userId: string) {
  const p = await loadRaw(id);
  const set: Partial<typeof newsPromises.$inferInsert> = { updatedAt: new Date() };
  if (patch.what !== undefined) {
    const w = patch.what.trim();
    if (w.length < 4) throw new PromiseError("اكتب ما وُعد به");
    set.what = w.slice(0, 300);
  }
  if (patch.ownerId !== undefined) set.ownerId = patch.ownerId;
  if (patch.dueDate !== undefined) {
    const d = patch.dueDate ? toYmd(patch.dueDate) : null;
    if (patch.dueDate && !d) throw new PromiseError("تاريخ غير صالح");
    const iso = d ? ymdToIso(d) : null;
    const old = p.dueDate ? String(p.dueDate) : null;
    if (iso !== old) {
      set.dueDate = iso;
      if (old) set.previousDueDate = old;
      set.dateType = iso ? (isPromiseDateType(patch.dateType) && patch.dateType !== "open" ? patch.dateType : "explicit") : "open";
    }
  } else if (patch.dateType !== undefined && isPromiseDateType(patch.dateType)) {
    set.dateType = patch.dateType;
  }
  if (patch.status !== undefined) {
    if (!isPromiseStatus(patch.status)) throw new PromiseError("حالة غير معروفة");
    if (patch.status === "postponed" && !set.dueDate && patch.dueDate === undefined) {
      throw new PromiseError("حدد التاريخ الجديد للتأجيل");
    }
    set.status = patch.status;
    if (patch.status === "fulfilled" || patch.status === "cancelled") {
      set.resolvedAt = new Date();
      set.resolvedBy = userId;
    } else {
      set.resolvedAt = null;
      set.resolvedBy = null;
    }
  }
  await db.update(newsPromises).set(set).where(eq(newsPromises.id, id));
  return getPromise(id);
}

export async function reviewPending(id: string, accept: boolean, userId: string) {
  const p = await loadRaw(id);
  if (p.reviewState !== "pending") throw new PromiseError("سبق حسم هذا الوعد", 409);
  await db
    .update(newsPromises)
    .set({ reviewState: accept ? "active" : "rejected", updatedAt: new Date(), resolvedBy: accept ? null : userId })
    .where(eq(newsPromises.id, id));
}

/** قرار المحرر على اقتراح ربط خبر لاحق: التأكيد يطبّق نتيجته على الوعد. */
export async function decideLink(linkId: string, accept: boolean, userId: string) {
  const [link] = await db.select().from(newsPromiseLinks).where(eq(newsPromiseLinks.id, linkId)).limit(1);
  if (!link) throw new PromiseError("الاقتراح غير موجود", 404);
  if (link.state !== "suggested") throw new PromiseError("سبق حسم هذا الاقتراح", 409);
  await db
    .update(newsPromiseLinks)
    .set({ state: accept ? "confirmed" : "dismissed", decidedBy: userId })
    .where(eq(newsPromiseLinks.id, linkId));
  if (!accept) return;
  if (link.outcome === "fulfilled" || link.outcome === "cancelled") {
    await updatePromise(link.promiseId, { status: link.outcome }, userId);
  } else if (link.outcome === "postponed" && link.newDueDate) {
    await updatePromise(link.promiseId, { status: "postponed", dueDate: String(link.newDueDate), dateType: "explicit" }, userId);
  }
}

export async function listAssignableOwners() {
  return db
    .select({ id: users.id, name: ownerName })
    .from(users)
    .where(and(notInArray(users.role, ["reader", "user", "guest"]), eq(users.status, "active")))
    .orderBy(asc(users.firstName))
    .limit(400);
}

// ─── القراءة الآلية ───

export interface ArticleToScan {
  id: string;
  title: string;
  content: string;
  publishedAt: Date | null;
  ownerId: string | null;
  categoryName: string | null;
}

/** أخبار منشورة من `since` لم يقرأها «وفيّ» بعد، الأقدم أولًا (يُسجَّل الوعد قبل خبر تحققه). الرأي والإنفوجراف مستبعدان. */
export async function listUnscannedArticles(since: Date, limit: number): Promise<ArticleToScan[]> {
  return db
    .select({
      id: articles.id,
      title: articles.title,
      content: articles.content,
      publishedAt: articles.publishedAt,
      ownerId: sql<string | null>`COALESCE(${articles.reporterId}, ${articles.authorId})`,
      categoryName: categories.nameAr,
    })
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .where(
      and(
        eq(articles.status, "published"),
        gte(articles.publishedAt, since),
        inArray(articles.articleType, ["news", "analysis", "report"]),
        notExists(db.select({ one: sql`1` }).from(newsPromiseScans).where(eq(newsPromiseScans.articleId, articles.id))),
      ),
    )
    .orderBy(asc(articles.publishedAt))
    .limit(limit);
}

/** الوعود القائمة للمطابقة مع الأخبار الجديدة (عناوين قصيرة فقط). */
export async function listOpenPromisesForMatching() {
  return db
    .select({ id: newsPromises.id, what: newsPromises.what, entity: newsPromises.entity, dueDate: newsPromises.dueDate, articleId: newsPromises.articleId })
    .from(newsPromises)
    .where(and(eq(newsPromises.reviewState, "active"), inArray(newsPromises.status, ["open", "postponed"])))
    .orderBy(desc(newsPromises.createdAt))
    .limit(600);
}

export async function saveScanResult(
  article: ArticleToScan,
  found: ExtractedPromise[],
  followUps: ExtractedFollowUp[],
  opts: { autoAccept: number; source: "auto" | "archive"; outcome?: "done" | "failed" | "skipped" },
): Promise<{ added: number; pending: number; links: number; active: { id: string; what: string; entity: string; dueDate: string | null }[] }> {
  const active: { id: string; what: string; entity: string; dueDate: string | null }[] = [];
  let added = 0;
  let pending = 0;
  let links = 0;
  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .insert(newsPromiseScans)
      .values({ articleId: article.id, found: found.length, outcome: opts.outcome ?? "done" })
      .onConflictDoNothing()
      .returning({ articleId: newsPromiseScans.articleId });
    if (!claimed) return; // قرأته نسخة أخرى للتو
    for (const f of found) {
      const reviewState = f.confidence >= opts.autoAccept ? "active" : "pending";
      const [row] = await tx.insert(newsPromises).values({
        articleId: article.id,
        what: f.what,
        entity: f.entity,
        entityKind: f.entityKind,
        sector: f.sector ?? article.categoryName,
        quote: f.quote,
        dateType: f.dateType,
        dueDate: f.dueDate,
        dateBasis: f.dateBasis,
        confidence: f.confidence,
        reviewState,
        ownerId: article.ownerId,
        source: opts.source,
      }).returning({ id: newsPromises.id });
      if (reviewState === "active") {
        added++;
        if (row) active.push({ id: row.id, what: f.what, entity: f.entity, dueDate: f.dueDate });
      }
      else pending++;
    }
    for (const fu of followUps) {
      const r = await tx
        .insert(newsPromiseLinks)
        .values({ promiseId: fu.promiseId, articleId: article.id, outcome: fu.outcome, newDueDate: fu.newDueDate, note: fu.note })
        .onConflictDoNothing()
        .returning({ id: newsPromiseLinks.id });
      links += r.length;
    }
  });
  return { added, pending, links, active };
}

// ─── التذكيرات ───

export async function listPromisesForReminders() {
  return db
    .select({ p: newsPromises })
    .from(newsPromises)
    .where(
      and(
        eq(newsPromises.reviewState, "active"),
        inArray(newsPromises.status, ["open", "postponed"]),
        or(isNull(newsPromises.dueDate), sql`${newsPromises.dueDate} <= (now() AT TIME ZONE 'Asia/Riyadh')::date + 7`),
      ),
    )
    .limit(2000);
}

export async function markPromiseReminder(id: string, key: string, at: Date) {
  await db
    .update(newsPromises)
    .set({ remindersSent: sql`${newsPromises.remindersSent} || ${JSON.stringify({ [key]: at.toISOString() })}::jsonb` })
    .where(eq(newsPromises.id, id));
}
