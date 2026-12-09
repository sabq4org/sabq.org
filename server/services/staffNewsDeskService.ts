// تبويب «الأخبار» في تطبيق «مكتب سبق» (/api/v1/staff/news/*) — المرحلة 1 من
// تكامل الويب وiOS (2026-10-31). كل استعلامات Drizzle هنا (ADR-001).
//
// الأفعال تعيد استخدام منطق الويب: النشر يمر على runWithExclusiveBreaking
// ونفس آثار النشر (botDraftPublishEffects مع خيارات المكتب)، والإعادة إلى
// المراسل مطابقة لـ /api/admin/articles/:id/request-revision، وطلبات التعديل
// على articleEditRequestsService كما هي. كل كتابة تحترم قفل التحرير ونسخة الخبر.

import { and, asc, eq, gt, gte, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../db";
import { articleEditLocks, articleEditRequests, articles, categories, users, type Article } from "@shared/schema";
import type { StaffAppErrorCode } from "@shared/staffApp";
import {
  STAFF_NEWS_EMAIL_SOURCES,
  STAFF_NEWS_LIST_LIMIT,
  STAFF_NEWS_WINDOW_DAYS,
  countStaffNewsItems,
  filterStaffNewsItems,
  sortStaffNewsItems,
  staffNewsChannel,
  staffNewsPersonLine,
  staffNewsScheduleError,
  type StaffNewsBoard,
  type StaffNewsCategory,
  type StaffNewsDraftItem,
  type StaffNewsEditRequestItem,
  type StaffNewsFilter,
  type StaffNewsPreview,
  type StaffNewsQuickEditInput,
} from "@shared/staffNews";
import { articleWriteConflict } from "./articleDerivedWrites";
import { articleLockAllowsWriter, matchesArticleVersion, nextArticleVersion } from "./articleWriteVersion";
import { runWithExclusiveBreaking } from "./breakingNewsService";
import {
  queueBotDraftPublishEffects,
  queueBotDraftScheduleEffects,
  type BotDraftReleaseRow,
} from "./botDraftPublishEffects";
import { logArticleEvent } from "./articleEventsService";
import { denyBannedWords } from "./publishBannedWordsService";
import { chargePublishInTx, publisherHasUsableCredit, PUBLISHER_NO_CREDITS_MESSAGE, type CreditTx } from "./publisherCreditService";

const DAY_MS = 24 * 60 * 60 * 1000;
const SITE_ORIGIN = "https://sabq.org";

export class StaffNewsDeskError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: StaffAppErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "StaffNewsDeskError";
  }
}

function personName(first: string | null | undefined, last: string | null | undefined): string | null {
  const name = [first, last].filter(Boolean).join(" ").trim();
  return name || null;
}

// المرسل الفعلي (من رفع الخبر) غير اسم الكاتب على الخبر: المراسل يرسل أحيانًا
// باسم «صحيفة سبق»، والمحرر يحتاج أن يعرف من أرسله.
const senderUsers = alias(users, "sender_users");

function senderName(meta: unknown): string | null {
  if (!meta || typeof meta !== "object") return null;
  const value = (meta as { senderName?: unknown }).senderName;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** شرط «بانتظار المكتب» في SQL (نسخة isStaffNewsPending في shared/staffNews.ts). */
function pendingNewsWhere(since: Date) {
  return and(
    ne(articles.articleType, "opinion"),
    eq(articles.status, "draft"),
    gte(articles.updatedAt, since),
    or(
      eq(articles.reviewStatus, "pending_review"),
      and(isNull(articles.reviewStatus), inArray(articles.source, [...STAFF_NEWS_EMAIL_SOURCES])),
    ),
  );
}

/** قفل تحرير نشط عند زميل غير المستخدم الحالي. */
function activeLockJoin(userId: string) {
  return and(
    eq(articleEditLocks.articleId, articles.id),
    ne(articleEditLocks.userId, userId),
    gt(articleEditLocks.expiresAt, sql`(clock_timestamp() at time zone 'UTC')`),
  );
}

async function listPendingDrafts(userId: string, now: Date): Promise<StaffNewsDraftItem[]> {
  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      subtitle: articles.subtitle,
      source: articles.source,
      sourceMetadata: articles.sourceMetadata,
      newsType: articles.newsType,
      imageUrl: articles.imageUrl,
      thumbnailUrl: articles.thumbnailUrl,
      albumImages: articles.albumImages,
      updatedAt: articles.updatedAt,
      createdAt: articles.createdAt,
      categoryName: categories.nameAr,
      reporterFirst: users.firstName,
      reporterLast: users.lastName,
      senderFirst: senderUsers.firstName,
      senderLast: senderUsers.lastName,
      lockedBy: articleEditLocks.userName,
    })
    .from(articles)
    .leftJoin(categories, eq(categories.id, articles.categoryId))
    .leftJoin(users, eq(users.id, sql`coalesce(${articles.reporterId}, ${articles.submitterId}, ${articles.authorId})`))
    .leftJoin(senderUsers, eq(senderUsers.id, sql`coalesce(${articles.submitterId}, ${articles.authorId})`))
    .leftJoin(articleEditLocks, activeLockJoin(userId))
    .where(pendingNewsWhere(new Date(now.getTime() - STAFF_NEWS_WINDOW_DAYS * DAY_MS)))
    .orderBy(asc(articles.updatedAt))
    .limit(STAFF_NEWS_LIST_LIMIT);

  return rows.map((row) => {
    const channel = staffNewsChannel(row.source);
    return {
      kind: "draft" as const,
      id: row.id,
      articleId: row.id,
      title: row.title,
      subtitle: row.subtitle ?? null,
      channel,
      reporterName: channel === "email"
        ? senderName(row.sourceMetadata) ?? personName(row.reporterFirst, row.reporterLast)
        : staffNewsPersonLine(personName(row.senderFirst, row.senderLast), personName(row.reporterFirst, row.reporterLast)),
      categoryName: row.categoryName ?? null,
      imageUrl: row.imageUrl ?? null,
      thumbnailUrl: row.thumbnailUrl ?? null,
      albumCount: Array.isArray(row.albumImages) ? row.albumImages.length : 0,
      isBreaking: row.newsType === "breaking",
      lockedBy: row.lockedBy ?? null,
      submittedAt: iso(row.updatedAt ?? row.createdAt) ?? new Date(0).toISOString(),
    };
  });
}

async function listPendingEditRequests(userId: string): Promise<{ ready: boolean; items: StaffNewsEditRequestItem[] }> {
  // استيراد متأخر: خدمة طلبات التعديل تحمّل عميل OpenAI (إعادة توليد الموجز).
  const { listEditRequestsForList } = await import("./articleEditRequestsService");
  const result = await listEditRequestsForList({ userId, reviewer: true });
  if (!result.ok) return { ready: false, items: [] };
  return {
    ready: true,
    items: result.requests.map((r) => ({
      kind: "edit_request" as const,
      id: r.id,
      articleId: r.articleId,
      title: r.articleTitle,
      articleStatus: r.articleStatus,
      requesterName: r.requesterName,
      urgent: r.urgent === true,
      note: r.note ?? null,
      fields: r.fields,
      label: r.label,
      imageUrl: r.articleThumbnailUrl ?? r.articleImageUrl ?? null,
      submittedAt: iso(r.createdAt) ?? new Date(0).toISOString(),
    })),
  };
}

export async function getStaffNewsBoard(input: {
  userId: string;
  filter: StaffNewsFilter;
  now?: Date;
}): Promise<StaffNewsBoard> {
  const now = input.now ?? new Date();
  const [drafts, requests] = await Promise.all([
    listPendingDrafts(input.userId, now),
    listPendingEditRequests(input.userId),
  ]);
  const all = sortStaffNewsItems([...drafts, ...requests.items]);
  const oldest = all.reduce<string | null>((min, item) => (!min || item.submittedAt < min ? item.submittedAt : min), null);
  return {
    counts: countStaffNewsItems(all),
    oldestAt: oldest,
    editRequestsReady: requests.ready,
    items: filterStaffNewsItems(all, input.filter),
  };
}

async function loadNewsArticle(articleId: string): Promise<Article> {
  const [row] = await db.select().from(articles).where(eq(articles.id, articleId)).limit(1);
  if (!row || row.articleType === "opinion") {
    throw new StaffNewsDeskError(404, "not_found", "الخبر غير موجود");
  }
  return row;
}

async function pendingEditRequestFor(articleId: string): Promise<string | null> {
  try {
    const [row] = await db
      .select({ id: articleEditRequests.id })
      .from(articleEditRequests)
      .where(and(eq(articleEditRequests.articleId, articleId), eq(articleEditRequests.status, "pending")))
      .orderBy(asc(articleEditRequests.createdAt))
      .limit(1);
    return row?.id ?? null;
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    if (code === "42P01" || code === "42501") return null;
    throw error;
  }
}

async function activeLockOwner(articleId: string, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ userName: articleEditLocks.userName })
    .from(articleEditLocks)
    .where(and(
      eq(articleEditLocks.articleId, articleId),
      ne(articleEditLocks.userId, userId),
      gt(articleEditLocks.expiresAt, sql`(clock_timestamp() at time zone 'UTC')`),
    ))
    .limit(1);
  return row?.userName ?? null;
}

/** «استعراض الخبر»: النص والصور كما سيُنشر، مع حالة القفل وطلب تعديل مفتوح. */
export async function getStaffNewsPreview(articleId: string, userId: string): Promise<StaffNewsPreview> {
  const article = await loadNewsArticle(articleId);
  const personId = article.reporterId ?? article.submitterId ?? article.authorId;
  const senderId = article.submitterId ?? article.authorId;
  const [category, person, lockedBy, pendingEditRequestId, sender] = await Promise.all([
    article.categoryId
      ? db.select({ id: categories.id, name: categories.nameAr }).from(categories).where(eq(categories.id, article.categoryId)).limit(1)
      : Promise.resolve([]),
    personId
      ? db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, personId)).limit(1)
      : Promise.resolve([]),
    activeLockOwner(article.id, userId),
    pendingEditRequestFor(article.id),
    senderId && senderId !== personId
      ? db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, senderId)).limit(1)
      : Promise.resolve([]),
  ]);
  const channel = staffNewsChannel(article.source);
  const seo = (article.seo ?? null) as { metaDescription?: string | null } | null;
  return {
    id: article.id,
    title: article.title,
    subtitle: article.subtitle ?? null,
    slug: article.slug,
    status: article.status,
    reviewStatus: article.reviewStatus ?? null,
    content: article.content ?? "",
    excerpt: article.excerpt ?? null,
    imageUrl: article.imageUrl ?? null,
    albumImages: Array.isArray(article.albumImages) ? article.albumImages : [],
    category: category[0] ? { id: category[0].id, name: category[0].name } : null,
    isBreaking: article.newsType === "breaking",
    isFeatured: article.isFeatured === true,
    hideFromHomepage: article.hideFromHomepage === true,
    channel,
    reporterName: channel === "email"
      ? senderName(article.sourceMetadata) ?? personName(person[0]?.firstName, person[0]?.lastName)
      : staffNewsPersonLine(
          sender[0] ? personName(sender[0].firstName, sender[0].lastName) : personName(person[0]?.firstName, person[0]?.lastName),
          personName(person[0]?.firstName, person[0]?.lastName),
        ),
    submittedAt: iso(article.updatedAt ?? article.createdAt),
    summaryReady: Boolean((article.aiSummary || article.excerpt || "").trim()),
    seoReady: Boolean(seo?.metaDescription?.trim()),
    lockedBy,
    webEditUrl: `${SITE_ORIGIN}/dashboard/articles/${encodeURIComponent(article.id)}/edit`,
    pendingEditRequestId,
    updatedAt: iso(article.updatedAt),
  };
}

export async function listStaffNewsCategories(): Promise<StaffNewsCategory[]> {
  const rows = await db
    .select({ id: categories.id, name: categories.nameAr })
    .from(categories)
    .where(eq(categories.status, "active"))
    .orderBy(asc(categories.displayOrder), asc(categories.nameAr))
    .limit(200);
  return rows;
}

async function assertCategory(categoryId: string | undefined): Promise<string | undefined> {
  if (!categoryId) return undefined;
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.status, "active")))
    .limit(1);
  if (!row) throw new StaffNewsDeskError(400, "validation_error", "القسم غير موجود");
  return row.id;
}

function assertDecidable(article: Article): void {
  if (article.status === "published") throw new StaffNewsDeskError(409, "conflict", "هذا الخبر منشور بالفعل");
  if (article.status === "archived") throw new StaffNewsDeskError(409, "conflict", "هذا الخبر مؤرشف");
}

/** كتابة لم تقع: قفل عند زميل، أو تغيّر الخبر، أو نُشر من مسار آخر. */
async function writeConflict(articleId: string, userId: string): Promise<StaffNewsDeskError> {
  const [row] = await db.select({ status: articles.status }).from(articles).where(eq(articles.id, articleId)).limit(1);
  if (row?.status === "published") return new StaffNewsDeskError(409, "conflict", "هذا الخبر منشور بالفعل");
  const conflict = await articleWriteConflict(articleId, userId);
  if (conflict.draftLock) return new StaffNewsDeskError(409, "conflict", conflict.message);
  return conflict.code === "ARTICLE_LOCKED"
    ? new StaffNewsDeskError(409, "conflict", "الخبر مفتوح للتحرير عند زميل الآن. أعد المحاولة بعد انتهائه.")
    : new StaffNewsDeskError(409, "conflict", "تغيّر الخبر بعد فتحه. حدّث الشاشة وراجعه من جديد.");
}

function versionGuard(expectedUpdatedAt: string | undefined) {
  return expectedUpdatedAt ? matchesArticleVersion(new Date(expectedUpdatedAt)) : undefined;
}

function releaseRow(article: Article): BotDraftReleaseRow {
  return article as unknown as BotDraftReleaseRow;
}

/**
 * الكلمات المحظورة من النشر: يبقى الخبر مسودة ويُحجز لرئيس التحرير، والرسالة
 * نفسها التي تظهر في اللوحة.
 */
async function assertNoBannedWords(
  article: Article,
  actorId: string,
  nextStatus: "published" | "scheduled",
  scheduledAt?: Date | null,
): Promise<void> {
  const banned = await denyBannedWords({
    userId: actorId,
    nextStatus,
    content: article,
    articleId: article.id,
    surface: "desk",
    hold: { language: "ar", scheduledAt: scheduledAt ?? null },
  });
  if (banned) throw new StaffNewsDeskError(403, "forbidden", banned.message);
}

/** «انشر الآن» من المكتب: نفس أثر زر النشر في اللوحة، باسم المحرر. */
export async function publishNewsFromDesk(input: {
  articleId: string;
  actorId: string;
  actorName: string;
  expectedUpdatedAt?: string;
  categoryId?: string;
}): Promise<{ article: { id: string; status: string; publishedAt: string | null; url: string }; previous: { status: string; reviewStatus: string | null } }> {
  const existing = await loadNewsArticle(input.articleId);
  assertDecidable(existing);
  await assertNoBannedWords(existing, input.actorId, "published");
  const categoryId = await assertCategory(input.categoryId);
  const now = new Date();

  const { article: updated } = await runWithExclusiveBreaking(
    async (tx) => {
      const [row] = await tx
        .update(articles)
        .set({
          status: "published",
          publishedAt: existing.publishedAt ?? now,
          scheduledAt: null,
          reviewStatus: "approved",
          reviewedBy: input.actorId,
          reviewedAt: now,
          ...(categoryId ? { categoryId } : {}),
          updatedAt: nextArticleVersion,
        } as any)
        .where(and(
          eq(articles.id, existing.id),
          notInArray(articles.status, ["published", "archived"]),
          articleLockAllowsWriter(input.actorId),
          versionGuard(input.expectedUpdatedAt),
        ))
        .returning();
      // خبر مختوم بناشر: يُخصم من رصيده داخل معاملة النشر نفسها، وبلا رصيد لا يُنشر.
      if (row?.publisherId) {
        // tx معاملة drizzle حقيقية (runInTransaction على db)، فيها execute للقفل الاستشاري.
        const charge = await chargePublishInTx(tx as unknown as CreditTx, {
          publisherId: row.publisherId,
          articleId: row.id,
          performedBy: input.actorId,
          note: row.title,
        });
        if (charge === "no_credits") throw new StaffNewsDeskError(403, "forbidden", PUBLISHER_NO_CREDITS_MESSAGE);
      }
      return row as Article | undefined;
    },
    { reason: "staff-desk-publish-breaking-clear" },
  );
  if (!updated) throw await writeConflict(existing.id, input.actorId);

  queueBotDraftPublishEffects(releaseRow(updated), "staff-desk", {
    actorName: input.actorName,
    excludeUserId: input.actorId,
    // الخصم تم داخل المعاملة أعلاه.
    chargePublisherCredit: false,
    reason: "staff-desk-publish",
  });
  logArticleEvent({
    articleId: updated.id,
    eventType: "published",
    actorId: input.actorId,
    summary: "تم نشر الخبر من «مكتب سبق»",
  }).catch((err) => console.error("[staff-news] event log failed:", err));

  const slug = updated.englishSlug || updated.slug;
  return {
    article: {
      id: updated.id,
      status: updated.status,
      publishedAt: iso(updated.publishedAt),
      url: `${SITE_ORIGIN}/article/${encodeURIComponent(slug)}`,
    },
    previous: { status: existing.status, reviewStatus: existing.reviewStatus ?? null },
  };
}

/**
 * تعديل المحرر السريع قبل القرار (12-07): لا يغيّر الحالة، فقط العنوان
 * والعنوان الفرعي والشارات. نفس حراسة النسخة والقفل التي يمر بها النشر.
 */
export async function quickEditNewsFromDesk(input: {
  articleId: string;
  actorId: string;
  changes: Omit<StaffNewsQuickEditInput, "expectedUpdatedAt">;
  expectedUpdatedAt: string;
}): Promise<{ article: StaffNewsQuickEditResult; previous: Record<string, unknown> }> {
  const existing = await loadNewsArticle(input.articleId);
  assertDecidable(existing);
  const c = input.changes;
  const patch: Record<string, unknown> = {};
  const previous: Record<string, unknown> = {};
  if (c.title !== undefined && c.title !== existing.title) {
    patch.title = c.title;
    previous.title = existing.title;
  }
  if (c.subtitle !== undefined && (c.subtitle || null) !== (existing.subtitle ?? null)) {
    patch.subtitle = c.subtitle || null;
    previous.subtitle = existing.subtitle ?? null;
  }
  if (c.isBreaking !== undefined && c.isBreaking !== (existing.newsType === "breaking")) {
    patch.newsType = c.isBreaking ? "breaking" : "regular";
    previous.newsType = existing.newsType;
  }
  if (c.isFeatured !== undefined && c.isFeatured !== existing.isFeatured) {
    patch.isFeatured = c.isFeatured;
    previous.isFeatured = existing.isFeatured;
  }
  if (c.hideFromHomepage !== undefined && c.hideFromHomepage !== existing.hideFromHomepage) {
    patch.hideFromHomepage = c.hideFromHomepage;
    previous.hideFromHomepage = existing.hideFromHomepage;
  }
  if (Object.keys(patch).length === 0) {
    return { article: quickEditResult(existing), previous };
  }
  const [row] = await db
    .update(articles)
    .set({ ...patch, updatedAt: nextArticleVersion } as any)
    .where(and(
      eq(articles.id, existing.id),
      notInArray(articles.status, ["published", "archived"]),
      articleLockAllowsWriter(input.actorId),
      versionGuard(input.expectedUpdatedAt),
    ))
    .returning();
  if (!row) throw await writeConflict(existing.id, input.actorId);
  logArticleEvent({
    articleId: row.id,
    eventType: "updated",
    actorId: input.actorId,
    summary: "تعديل سريع من التطبيق قبل النشر",
  }).catch((err) => console.error("[staff-news] event log failed:", err));
  return { article: quickEditResult(row as Article), previous };
}

export interface StaffNewsQuickEditResult {
  id: string;
  title: string;
  subtitle: string | null;
  isBreaking: boolean;
  isFeatured: boolean;
  hideFromHomepage: boolean;
  updatedAt: string | null;
}

function quickEditResult(article: Article): StaffNewsQuickEditResult {
  return {
    id: article.id,
    title: article.title,
    subtitle: article.subtitle ?? null,
    isBreaking: article.newsType === "breaking",
    isFeatured: article.isFeatured === true,
    hideFromHomepage: article.hideFromHomepage === true,
    updatedAt: iso(article.updatedAt),
  };
}

/** «جدول» من المكتب: status=scheduled؛ الترقية للنشر على publishScheduledArticles. */
export async function scheduleNewsFromDesk(input: {
  articleId: string;
  actorId: string;
  actorName: string;
  scheduledAt: string;
  expectedUpdatedAt?: string;
  categoryId?: string;
}): Promise<{ article: { id: string; status: string; scheduledAt: string | null }; previous: { status: string; scheduledAt: string | null; reviewStatus: string | null } }> {
  const when = new Date(input.scheduledAt);
  const error = staffNewsScheduleError(when);
  if (error) throw new StaffNewsDeskError(400, "validation_error", error);
  const existing = await loadNewsArticle(input.articleId);
  assertDecidable(existing);
  await assertNoBannedWords(existing, input.actorId, "scheduled", when);
  if (existing.publisherId && !(await publisherHasUsableCredit(existing.publisherId))) {
    throw new StaffNewsDeskError(403, "forbidden", PUBLISHER_NO_CREDITS_MESSAGE);
  }
  const categoryId = await assertCategory(input.categoryId);
  const now = new Date();

  const [updated] = await db
    .update(articles)
    .set({
      status: "scheduled",
      scheduledAt: when,
      reviewStatus: "approved",
      reviewedBy: input.actorId,
      reviewedAt: now,
      ...(categoryId ? { categoryId } : {}),
      updatedAt: nextArticleVersion,
    } as any)
    .where(and(
      eq(articles.id, existing.id),
      notInArray(articles.status, ["published", "archived"]),
      articleLockAllowsWriter(input.actorId),
      versionGuard(input.expectedUpdatedAt),
    ))
    .returning();
  if (!updated) throw await writeConflict(existing.id, input.actorId);

  queueBotDraftScheduleEffects(releaseRow(updated), "staff-desk", {
    actorName: input.actorName,
    excludeUserId: input.actorId,
    reason: "staff-desk-schedule",
  });
  logArticleEvent({
    articleId: updated.id,
    eventType: "approved",
    actorId: input.actorId,
    summary: "جُدول الخبر من «مكتب سبق»",
    metadata: { scheduledAt: when.toISOString() },
  }).catch((err) => console.error("[staff-news] event log failed:", err));

  return {
    article: { id: updated.id, status: updated.status, scheduledAt: iso(updated.scheduledAt) },
    previous: { status: existing.status, scheduledAt: iso(existing.scheduledAt), reviewStatus: existing.reviewStatus ?? null },
  };
}

/** «أعده للمراسل»: نفس request-revision على الويب (needs_changes + ملاحظة + تنبيه وبريد). */
export async function returnNewsToReporterFromDesk(input: {
  articleId: string;
  actorId: string;
  note: string;
}): Promise<{ article: { id: string; status: string; reviewStatus: string | null }; previous: { status: string; reviewStatus: string | null } }> {
  const existing = await loadNewsArticle(input.articleId);
  assertDecidable(existing);
  const now = new Date();
  const [updated] = await db
    .update(articles)
    .set({
      status: "draft",
      scheduledAt: null,
      reviewStatus: "needs_changes",
      reviewedBy: input.actorId,
      reviewedAt: now,
      reviewNotes: input.note,
      updatedAt: nextArticleVersion,
    } as any)
    .where(and(
      eq(articles.id, existing.id),
      notInArray(articles.status, ["published", "archived"]),
      articleLockAllowsWriter(input.actorId),
    ))
    .returning();
  if (!updated) throw await writeConflict(existing.id, input.actorId);

  setImmediate(async () => {
    try {
      const { notifyArticleStakeholders } = await import("./editorialNotifications");
      await notifyArticleStakeholders(
        {
          id: updated.id,
          title: updated.title,
          slug: updated.slug,
          englishSlug: updated.englishSlug,
          articleType: updated.articleType,
          scheduledAt: updated.scheduledAt,
          publishedAt: updated.publishedAt,
          authorId: updated.authorId,
          reporterId: updated.reporterId,
          submitterId: updated.submitterId,
        },
        "needs_revision",
        input.note,
        { excludeUserId: input.actorId },
      );
      const { sendReporterRevisionEmail } = await import("./editorAlerts");
      await sendReporterRevisionEmail(updated.id, input.note);
    } catch (err) {
      console.error("[staff-news] return-to-reporter notify failed:", err);
    }
  });
  logArticleEvent({
    articleId: updated.id,
    eventType: "updated",
    actorId: input.actorId,
    summary: "أُعيد الخبر للمراسل من «مكتب سبق»",
    metadata: { note: input.note },
  }).catch((err) => console.error("[staff-news] event log failed:", err));

  return {
    article: { id: updated.id, status: updated.status, reviewStatus: updated.reviewStatus ?? null },
    previous: { status: existing.status, reviewStatus: existing.reviewStatus ?? null },
  };
}
