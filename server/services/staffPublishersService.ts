// تطبيق «ناشرو سبق» — منطق /api/v1/staff/publishers/* (2026-12-05).
// يعيد استخدام خدمات قسم الناشرين القائمة (الطابور، القائمة الغنية، الطلبات،
// طلبات الانضمام، التجديد) ويضيف ما يحتاجه الجوال فقط: ملف وكالة مختصر،
// معاينة مادة، وتعميد/إعادة باسم الموظف. لا جداول ولا أعمدة جديدة.

import { and, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import {
  articles,
  activityLogs,
  categories,
  publisherApplications,
  publisherCreditLogs,
  publisherRequests,
  publishers,
  socialPosts,
  users,
} from "@shared/schema";
import {
  describeCreditImpact,
  type StaffPublisherAgency,
  type StaffPublisherApplication,
  type StaffPublisherArticleDetail,
  type StaffPublisherCredit,
  type StaffPublisherDetail,
  type StaffPublisherHistoryItem,
  applicationHistoryStatus,
  buildDecidedToday,
  countPublishedToday,
  riyadhDayStart,
  type DecidedArticleRow,
  type DecidedTweetRow,
  type StaffPublisherDecidedItem,
  requestHistoryStatus,
  toStaffRecentArticle,
  type StaffPublisherQueueItem,
  type StaffPublisherRequest,
  type StaffPublishersHome,
} from "@shared/staffPublishers";
import {
  listActiveCampaignsAdmin,
} from "./publisherCampaignService";
import {
  listPublisherRequests,
  listPublishersRich,
  notifyPublisherUser,
  requestArticleChanges,
} from "./publisherPortalService";
import { readQueueCursor, waitingPage } from "./staffPublisherQueue";
import { listPublisherApplications } from "./publisherApplicationService";
import { loginEmailBlocked, loginEmailReader } from "./publisherLoginAccount";
import { publisherApplicationRef } from "@shared/publisherApplications";
import { defaultRenewalStart } from "./publisherRenewalService";
import { listPublisherEditors } from "./publisherOnBehalfService";
import { invalidatePublishedContent } from "./contentInvalidation";

export class StaffPublishersError extends Error {
  constructor(
    public status: number,
    public code: "not_found" | "conflict" | "validation_error",
    message: string,
  ) {
    super(message);
  }
}

const REQUEST_TYPE_LABELS: Record<string, string> = {
  renewal: "تجديد الباقة",
  window_extension: "تمديد فترة النشر",
  other: "طلب آخر",
};

type RichPublisher = Awaited<ReturnType<typeof listPublishersRich>>["publishers"][number];

const iso = (value: Date | string | null | undefined): string | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/** كل الوكالات (عددها صغير؛ نقلّب الصفحات احتياطًا حتى 600). */
async function loadAllRich(): Promise<RichPublisher[]> {
  const all: RichPublisher[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await listPublishersRich({ page, limit: 60 });
    all.push(...result.publishers);
    if (all.length >= result.total || result.publishers.length === 0) break;
  }
  return all;
}

function toCredit(rich: RichPublisher): StaffPublisherCredit | null {
  const c = rich.activeCredit;
  if (!c) return null;
  return {
    packageName: c.packageName ?? null,
    isUnlimited: Boolean(c.isUnlimited),
    totalCredits: Number(c.totalCredits) || 0,
    remainingCredits: Number(c.remainingCredits) || 0,
    expiryDate: iso(c.expiryDate),
  };
}

export function toAgency(rich: RichPublisher): StaffPublisherAgency {
  return {
    id: rich.id,
    agencyName: rich.agencyName,
    logoUrl: rich.logoUrl ?? null,
    isActive: Boolean(rich.isActive),
    autoPublish: Boolean(rich.autoPublish),
    health: rich.health,
    activeCredit: toCredit(rich),
    lastPackageExpiry: iso(rich.lastPackage?.expiryDate ?? null),
    publishingEndsAt: iso(rich.publishingEndsAt),
    publishedArticles: rich.publishedArticles,
    openRequests: rich.openRequests,
    lastActivityAt: iso(rich.lastActivityAt),
  };
}

const HEALTH_ORDER: Record<StaffPublisherAgency["health"], number> = {
  credits_out: 0,
  package_expired: 1,
  window_ended: 2,
  expiring_soon: 3,
  no_package: 4,
  healthy: 5,
  suspended: 6,
};

export async function listStaffPublisherAgencies(): Promise<StaffPublisherAgency[]> {
  const rich = await loadAllRich();
  return rich
    .map(toAgency)
    .sort((a, b) => HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health] || a.agencyName.localeCompare(b.agencyName, "ar"));
}

const NEEDS_ATTENTION = new Set(["credits_out", "package_expired", "window_ended", "expiring_soon"]);

function withCreditImpact(items: StaffPublisherQueueItem[], rich: RichPublisher[]) {
  const credit = new Map(rich.map((r) => [r.id, toCredit(r)] as const));
  return items.map(item => item.kind === "article"
    ? { ...item, impact: describeCreditImpact(credit.get(item.publisherId ?? "") ?? null) }
    : item);
}

export async function getStaffPublishersHome(now: Date = new Date()): Promise<StaffPublishersHome> {
  const [page, rich, decided] = await Promise.all([waitingPage(100), loadAllRich(), listDecidedToday(now)]);
  return {
    summary: { ...page.summary, publishedToday: countPublishedToday(decided) },
    queue: withCreditImpact(page.items, rich),
    nextCursor: page.nextCursor,
    decided,
    attention: {
      needsAttention: rich.filter((r) => r.isActive && NEEDS_ATTENTION.has(r.health)).length,
      agencies: rich.length,
    },
  };
}

export async function getStaffPublishersQueuePage(input: { cursor?: string; limit?: number; kind?: "tweet" } = {}) {
  const cursor = input.cursor ? readQueueCursor(input.cursor) : null;
  if (input.cursor && !cursor) throw new StaffPublishersError(400, "validation_error", "مؤشر الصفحة غير صالح");
  const limit = Math.min(50, Math.max(1, Math.floor(input.limit ?? 50)));
  if (input.kind === "tweet") return waitingPage(limit, cursor, true);
  const [page, rich] = await Promise.all([waitingPage(limit, cursor), loadAllRich()]);
  return { ...page, items: withCreditImpact(page.items, rich) };
}

/**
 * مواد الوكالة: المختومة باسمها، أو غير المختومة التي خُصمت من رصيدها أو كتبها
 * مالكها أو عضو مرتبط بها (نفس قاعدة إشعارات «ناشرو سبق» وresolveChargeablePublisher).
 */
export function agencyArticleCondition(publisherId: string): SQL {
  // مرشحون عبر الفهارس أولًا (publisher_id، سجل الخصم، الكاتب) بدل OR على
  // «publisher_id is null» الذي يمسح جدول الأخبار كله مع استعلام فرعي لكل صف.
  // المعنى نفسه: المختوم بها، أو غير المختوم المخصوم منها/كتبه فريقها ولم يُنقل عنها.
  return and(
    sql`${articles.id} in (
      select a.id from ${articles} a where a.publisher_id = ${publisherId}
      union
      select l.article_id from ${publisherCreditLogs} l
        where l.publisher_id = ${publisherId} and l.action_type = 'credit_used' and l.article_id is not null
      union
      select a2.id from ${articles} a2 where a2.author_id in (
        select ${publishers.userId} from ${publishers} where ${publishers.id} = ${publisherId}
        union select ${users.id} from ${users} where ${users.linkedPublisherId} = ${publisherId}
      )
    )`,
    or(
      eq(articles.publisherId, publisherId),
      and(
        isNull(articles.publisherId),
        // نُقل من الوكالة إلى «خبر سبق» (أُعيد خصمه): لم يعد خبرها.
        notMovedAwayFrom(sql`${publisherId}`),
      ),
    ),
  ) as SQL;
}

/**
 * خبر بلا ختم آخر حركة له مع هذه الوكالة إعادة خصم (غيّر المحرر ناشره إلى
 * «خبر سبق» فكُتب `credit_refunded`). يبقى في سجلّه `credit_used` وقد يبقى
 * كاتبه من الوكالة، لكنه لم يعد خبرها ما لم يُخصم منها مجددًا.
 */
export function notMovedAwayFrom(publisherIdColumn: SQLWrapper): SQL {
  // آخر حركة خصم/إعادة هي الفاصلة: إعادة النشر بعد النقل تخصم من جديد فيعود خبرها.
  return sql`(select r.action_type from ${publisherCreditLogs} r
     where r.article_id = ${articles.id} and r.publisher_id = ${publisherIdColumn}
       and r.action_type in ('credit_used', 'credit_settled', 'credit_refunded')
     order by r.created_at desc limit 1) is distinct from 'credit_refunded'`;
}

/** «حُسم اليوم»: أخبار الوكالات وتغريداتها التي نُشرت أو جُدولت أو أُعيدت منذ منتصف ليل الرياض. */
export async function listDecidedToday(now: Date = new Date()): Promise<StaffPublisherDecidedItem[]> {
  const since = riyadhDayStart(now);
  const articleFields = {
    id: articles.id,
    title: articles.title,
    status: articles.status,
    publisherStatus: articles.publisherStatus,
    publisherId: articles.publisherId,
    publishedAt: articles.publishedAt,
    scheduledAt: articles.scheduledAt,
    publisherReviewedBy: articles.publisherReviewedBy,
    publisherReviewedAt: articles.publisherReviewedAt,
    updatedAt: articles.updatedAt,
    authorId: articles.authorId,
    agencyName: publishers.agencyName,
    agencyLogoUrl: publishers.logoUrl,
    agencyId: publishers.id,
  };
  const touched = and(
    inArray(articles.status, ["published", "scheduled", "draft"]),
    or(
      gte(articles.publishedAt, since),
      gte(articles.publisherReviewedAt, since),
      gte(articles.updatedAt, since),
    ),
  );
  const [stamped, charged, byAuthor, tweets] = await Promise.all([
    db
      .select(articleFields)
      .from(articles)
      .innerJoin(publishers, eq(articles.publisherId, publishers.id))
      .where(touched)
      .orderBy(desc(articles.updatedAt)),
    db
      .select(articleFields)
      .from(publisherCreditLogs)
      .innerJoin(articles, eq(publisherCreditLogs.articleId, articles.id))
      .innerJoin(publishers, eq(publisherCreditLogs.publisherId, publishers.id))
      .where(
        and(
          eq(publisherCreditLogs.actionType, "credit_used"),
          gte(publisherCreditLogs.createdAt, since),
          isNull(articles.publisherId),
          notMovedAwayFrom(publishers.id),
        ),
      ),
    db
      .select(articleFields)
      .from(articles)
      .innerJoin(users, eq(articles.authorId, users.id))
      .innerJoin(publishers, or(eq(publishers.userId, users.id), eq(publishers.id, users.linkedPublisherId)))
      .where(and(touched, isNull(articles.publisherId), inArray(articles.status, ["published", "scheduled"]), notMovedAwayFrom(publishers.id)))
      .orderBy(desc(articles.updatedAt)),
    db
      .select({
        id: socialPosts.id,
        text: socialPosts.text,
        articleTitle: articles.title,
        status: socialPosts.status,
        publisherId: socialPosts.publisherId,
        agencyName: publishers.agencyName,
        agencyLogoUrl: publishers.logoUrl,
        publishedAt: socialPosts.publishedAt,
        scheduledAt: socialPosts.scheduledAt,
        updatedAt: socialPosts.updatedAt,
        createdByUserId: socialPosts.createdByUserId,
        canceledByUserId: socialPosts.canceledByUserId,
      })
      .from(socialPosts)
      .innerJoin(publishers, eq(socialPosts.publisherId, publishers.id))
      .leftJoin(articles, eq(socialPosts.articleId, articles.id))
      .where(and(ne(socialPosts.status, "draft"), or(gte(socialPosts.publishedAt, since), gte(socialPosts.updatedAt, since))))
      .orderBy(desc(socialPosts.updatedAt)),
  ]);
  // المختوم أولًا: إن اختار المحرر وكالة بعينها فاسمها هو الصحيح.
  const articleRows: DecidedArticleRow[] = [...stamped, ...charged, ...byAuthor].map((r) => ({
    ...r,
    publisherId: r.publisherId ?? r.agencyId,
  }));
  const items = buildDecidedToday({ articles: articleRows, tweets: tweets as DecidedTweetRow[], since });
  // من أدخل كل مادة (كاتب الخبر أو منشئ التغريدة)، باستعلام واحد.
  const enteredById = new Map<string, string>();
  for (const a of articleRows) if (a.authorId) enteredById.set(`article:${a.id}`, a.authorId);
  for (const t of tweets) if (t.createdByUserId) enteredById.set(`tweet:${t.id}`, t.createdByUserId);
  const names = await loadPersonNames(items.map((i) => enteredById.get(i.id)));
  return items.map((i) => ({ ...i, enteredBy: names.get(enteredById.get(i.id) ?? "") ?? null }));
}

/** أسماء المستخدمين (الاسم الأول والأخير فقط، بلا بريد). */
export async function loadPersonNames(ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
  if (!unique.length) return new Map();
  const rows = await db
    .select({ id: users.id, first: users.firstName, last: users.lastName })
    .from(users)
    .where(inArray(users.id, unique));
  const out = new Map<string, string>();
  for (const u of rows) {
    const name = personName(u.first, u.last, null);
    if (name) out.set(u.id, name);
  }
  return out;
}

function personName(first: string | null | undefined, last: string | null | undefined, fallback: string | null) {
  const name = [first, last].filter(Boolean).join(" ").trim();
  return name || fallback;
}

export async function getStaffPublisherDetail(publisherId: string): Promise<StaffPublisherDetail> {
  const [publisher] = await db.select().from(publishers).where(eq(publishers.id, publisherId)).limit(1);
  if (!publisher) throw new StaffPublishersError(404, "not_found", "الوكالة غير موجودة");

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const since30 = new Date(Date.now() - 30 * 86_400_000);

  const [rich, monthRow, avgRow, campaigns, editors, recent, totalRow] = await Promise.all([
    loadAllRich(),
    db
      .select({ n: sql<number>`count(*)` })
      .from(articles)
      .where(and(agencyArticleCondition(publisherId), eq(articles.status, "published"), gte(articles.publishedAt, monthStart))),
    db
      .select({ avg: sql<number | null>`avg(${articles.views})` })
      .from(articles)
      .where(and(agencyArticleCondition(publisherId), eq(articles.status, "published"), gte(articles.publishedAt, since30))),
    listActiveCampaignsAdmin(),
    listPublisherEditors(publisherId).catch(() => []),
    db
      .select({
        id: articles.id,
        title: articles.title,
        status: articles.status,
        publisherStatus: articles.publisherStatus,
        publishedAt: articles.publishedAt,
        submittedAt: articles.publisherSubmittedAt,
        updatedAt: articles.updatedAt,
        views: articles.views,
        authorId: articles.authorId,
      })
      .from(articles)
      // نفس شرط toStaffRecentArticle في قاعدة البيانات، حتى لا يأكل المستبعد الحد.
      .where(
        and(
          agencyArticleCondition(publisherId),
          ne(articles.status, "archived"),
          sql`not (${articles.status} = 'draft' and ${articles.publisherStatus} is null)`,
        ),
      )
      .orderBy(desc(articles.updatedAt))
      .limit(15),
    // «كل أخبار الوكالة (N)»: نفس شرط أرشيف الأخبار (المسودة غير المرسلة لا تُحسب).
    db
      .select({ n: sql<number>`count(*)` })
      .from(articles)
      .where(
        and(
          agencyArticleCondition(publisherId),
          sql`not (${articles.status} = 'draft' and ${articles.publisherStatus} is null)`,
          sql`not (${articles.status} = 'archived' and ${articles.publisherStatus} is null and ${articles.publishedAt} is null)`,
        ),
      ),
  ]);

  const entry = rich.find((r) => r.id === publisherId);
  if (!entry) throw new StaffPublishersError(404, "not_found", "الوكالة غير موجودة");
  const mode = publisher.socialPublishMode;
  const avg = avgRow[0]?.avg;
  // «أدخلته سارة»: اسم موظف الوكالة كاتب الخبر (تصور 4). فشل الأسماء لا يُسقط الملف.
  const names = await loadPersonNames(recent.map((r) => r.authorId)).catch(() => new Map<string, string>());

  return {
    agency: {
      ...toAgency(entry),
      contactPerson: publisher.contactPerson ?? null,
      socialPublishMode: mode === "off" || mode === "direct" ? mode : "approval",
      createdAt: iso(publisher.createdAt),
    },
    stats: {
      publishedThisMonth: Number(monthRow[0]?.n) || 0,
      averageViews30d: avg === null || avg === undefined ? null : Math.round(Number(avg)),
      totalArticles: Number(totalRow[0]?.n) || 0,
    },
    campaigns: campaigns
      .filter((c) => c.publisherId === publisherId)
      .map((c) => ({ id: c.id, name: c.name, articleCount: c.counts.total })),
    editors: editors.map((e) => ({ id: e.id, name: e.name })),
    recentArticles: recent
      .map((row) => {
        const summary = toStaffRecentArticle(row);
        return summary ? { ...summary, enteredBy: row.authorId ? names.get(row.authorId) ?? null : null } : null;
      })
      .filter((a): a is NonNullable<typeof a> => a !== null),
  };
}

async function loadAgencyArticle(articleId: string) {
  const [row] = await db
    .select({
      article: articles,
      categoryName: categories.nameAr,
      authorFirst: users.firstName,
      authorLast: users.lastName,
      authorEmail: users.email,
      authorLinkedPublisherId: users.linkedPublisherId,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(users, eq(articles.authorId, users.id))
    .where(eq(articles.id, articleId))
    .limit(1);
  if (!row) throw new StaffPublishersError(404, "not_found", "المادة غير موجودة أو ليست لوكالة");
  const publisherId = row.article.publisherId ?? (await resolveUnstampedAgency(row.article.id, row.article.authorId, row.authorLinkedPublisherId));
  if (!publisherId) throw new StaffPublishersError(404, "not_found", "المادة غير موجودة أو ليست لوكالة");
  return { ...row, publisherId };
}

/**
 * وكالة خبر لا يحمل publisher_id: من سجل الخصم أولًا، ثم كاتبه (مالك الوكالة أو
 * عضو مرتبط بها). هكذا يفتح إشعار «نشرت الوكالة خبرًا» الخبر بدل «غير موجود».
 */
async function resolveUnstampedAgency(
  articleId: string,
  authorId: string | null,
  linkedPublisherId: string | null,
): Promise<string | null> {
  const [charged] = await db
    .select({ publisherId: publisherCreditLogs.publisherId })
    .from(publisherCreditLogs)
    .where(and(eq(publisherCreditLogs.articleId, articleId), eq(publisherCreditLogs.actionType, "credit_used")))
    .orderBy(desc(publisherCreditLogs.createdAt))
    .limit(1);
  // وكالة آخر حركة لها على الخبر «إعادة» = نُقل منها إلى «خبر سبق» ولم يُخصم منها بعد.
  const moves = await db
    .select({ publisherId: publisherCreditLogs.publisherId, actionType: publisherCreditLogs.actionType })
    .from(publisherCreditLogs)
    .where(
      and(
        eq(publisherCreditLogs.articleId, articleId),
        inArray(publisherCreditLogs.actionType, ["credit_used", "credit_settled", "credit_refunded"]),
      ),
    )
    .orderBy(desc(publisherCreditLogs.createdAt));
  const lastAction = new Map<string, string>();
  for (const m of moves) if (!lastAction.has(m.publisherId)) lastAction.set(m.publisherId, m.actionType);
  const refunded = new Set([...lastAction].filter(([, action]) => action === "credit_refunded").map(([id]) => id));
  if (charged && !refunded.has(charged.publisherId)) return charged.publisherId;
  if (linkedPublisherId) return refunded.has(linkedPublisherId) ? null : linkedPublisherId;
  if (!authorId) return null;
  const [owned] = await db.select({ id: publishers.id }).from(publishers).where(eq(publishers.userId, authorId)).limit(1);
  return owned && !refunded.has(owned.id) ? owned.id : null;
}

export async function getStaffPublisherArticle(articleId: string): Promise<StaffPublisherArticleDetail> {
  const row = await loadAgencyArticle(articleId);
  const a = row.article;
  const publisherId = row.publisherId;
  const [[publisher], rich] = await Promise.all([
    db
      .select({ id: publishers.id, agencyName: publishers.agencyName, logoUrl: publishers.logoUrl })
      .from(publishers)
      .where(eq(publishers.id, publisherId))
      .limit(1),
    loadAllRich(),
  ]);
  const entry = rich.find((r) => r.id === publisherId);
  const canDecide = a.status === "draft" && a.publisherStatus === "pending";
  return {
    id: a.id,
    title: a.title,
    subtitle: a.subtitle ?? null,
    excerpt: a.excerpt ?? null,
    content: a.content,
    imageUrl: a.imageUrl ?? null,
    categoryName: row.categoryName ?? null,
    status: a.status,
    publisherStatus: a.publisherStatus ?? null,
    publisherReviewNotes: a.publisherReviewNotes ?? null,
    submittedAt: iso(a.publisherSubmittedAt ?? a.createdAt),
    // لا نعرض البريد: الاسم فقط، وإن غاب فاسم الوكالة.
    authorName: personName(row.authorFirst, row.authorLast, null),
    agency: publisher ? { id: publisher.id, agencyName: publisher.agencyName, logoUrl: publisher.logoUrl ?? null } : null,
    impact: canDecide && entry ? describeCreditImpact(toCredit(entry)) : null,
    canDecide,
  };
}

/** تعميد مادة وكالة ونشرها (نفس منطق /api/admin/publishers/articles/:id/approve). */
export async function approveStaffPublisherArticle(articleId: string, actorId: string) {
  const row = await loadAgencyArticle(articleId);
  const article = row.article;
  if (article.status !== "draft" || article.publisherStatus !== "pending") {
    throw new StaffPublishersError(409, "conflict", "المادة ليست بانتظار التعميد (ربما عُمّدت أو أُعيدت من جهاز آخر)");
  }
  let published;
  try {
    published = await storage.approvePublisherArticle(article.id, row.publisherId, actorId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("رصيد") || message.includes("credit")) {
      throw new StaffPublishersError(409, "conflict", "لا يوجد رصيد متاح في باقة الوكالة");
    }
    if (message.includes("مسبقاً") || message.includes("منشور بالفعل")) {
      throw new StaffPublishersError(409, "conflict", "المادة منشورة بالفعل");
    }
    throw error;
  }

  invalidatePublishedContent({
    articleSlug: published?.slug || article.slug,
    isBreaking: (published as { newsType?: string } | undefined)?.newsType === "breaking" || article.newsType === "breaking",
    reason: `publisher-approve-desk:${article.id}`,
  });

  await db
    .update(articles)
    .set({ publisherStatus: "approved", publisherReviewedBy: actorId, publisherReviewedAt: new Date() })
    .where(eq(articles.id, article.id));

  if (article.authorId) {
    await notifyPublisherUser(article.authorId, {
      title: "تمت الموافقة على مادتك ونشرها",
      body: `«${article.title}» أصبح منشوراً الآن على سبق.`,
    });
  }
  return { article, published };
}

export async function returnStaffPublisherArticle(articleId: string, actorId: string, notes: string) {
  const row = await loadAgencyArticle(articleId);
  if (row.article.status !== "draft" || row.article.publisherStatus !== "pending") {
    throw new StaffPublishersError(409, "conflict", "المادة ليست بانتظار التعميد");
  }
  const result = await requestArticleChanges(articleId, actorId, notes);
  if (!result.ok) {
    throw new StaffPublishersError(result.status === 404 ? 404 : 409, result.status === 404 ? "not_found" : "conflict", result.message);
  }
  return { article: row.article, message: result.message };
}

const publisherRequestWaitingForSabq = sql`(${publisherRequests.status} in ('open', 'accepted') or (${publisherRequests.status} = 'offered' and ${publisherRequests.offer}->>'response' = 'contact'))`;

export async function listStaffPublisherRequests(targetId?: string): Promise<{
  requests: StaffPublisherRequest[];
  applications: StaffPublisherApplication[];
}> {
  const [requests, apps] = await Promise.all([listPublisherRequests("open"), listPublisherApplications("pending")]);
  if (targetId && !apps.applications.some(app => app.id === targetId)) {
    const [target] = await db.select({
      application: publisherApplications,
      loginEmailInUse: loginEmailBlocked(publisherApplications.loginEmail),
      loginEmailReader: loginEmailReader(publisherApplications.loginEmail),
    }).from(publisherApplications)
      .where(and(eq(publisherApplications.id, targetId), eq(publisherApplications.status, "pending"))).limit(1);
    if (target) apps.applications.push({ ...target.application, loginEmailInUse: target.loginEmailInUse, loginEmailReader: target.loginEmailReader, reviewerName: null });
  }
  let requestRows = requests;
  // `listPublisherRequests` intentionally caps the ordinary response. When a
  // push opens a specific old request, fetch only that id so it can still be
  // displayed without making the default list unbounded.
  if (targetId && !requests.some((request) => request.id === targetId)) {
    const [target] = await db
      .select({
        id: publisherRequests.id,
        type: publisherRequests.type,
        message: publisherRequests.message,
        status: publisherRequests.status,
        createdAt: publisherRequests.createdAt,
        handledAt: publisherRequests.handledAt,
        adminNote: publisherRequests.adminNote,
        offer: publisherRequests.offer,
        publisherId: publishers.id,
        agencyName: publishers.agencyName,
        logoUrl: publishers.logoUrl,
        contactPerson: publishers.contactPerson,
        email: publishers.email,
        phoneNumber: publishers.phoneNumber,
      })
      .from(publisherRequests)
      .innerJoin(publishers, eq(publisherRequests.publisherId, publishers.id))
      .where(and(eq(publisherRequests.id, targetId), publisherRequestWaitingForSabq))
      .limit(1);
    if (target) requestRows = [...requests, target];
  }
  const withStart = await Promise.all(
    requestRows.map(async (r) => ({
      id: r.id,
      type: r.type,
      typeLabel: REQUEST_TYPE_LABELS[r.type] ?? "طلب",
      status: r.status,
      message: r.message ?? null,
      createdAt: iso(r.createdAt) ?? new Date(0).toISOString(),
      publisherId: r.publisherId,
      agencyName: r.agencyName,
      logoUrl: r.logoUrl ?? null,
      contactPerson: r.contactPerson ?? null,
      offer: (r.offer as Record<string, unknown> | null) ?? null,
      defaultStartDate:
        r.type === "renewal" && (r.status === "open" || r.status === "offered")
          ? iso(await defaultRenewalStart(r.publisherId))
          : null,
    })),
  );
  return {
    requests: withStart,
    applications: apps.applications.map((a) => ({
      id: a.id,
      ref: publisherApplicationRef(a.id),
      agencyName: a.agencyName,
      agencyNameEn: a.agencyNameEn ?? null,
      contactPerson: a.contactPerson,
      contactPersonEn: a.contactPersonEn ?? null,
      email: a.email ?? null,
      phoneNumber: a.phoneNumber ?? null,
      logoUrl: a.logoUrl ?? null,
      commercialRegistration: a.commercialRegistration ?? null,
      taxNumber: a.taxNumber ?? null,
      address: a.address ?? null,
      loginFirstName: a.loginFirstName ?? null,
      loginLastName: a.loginLastName ?? null,
      loginEmail: a.loginEmail ?? null,
      loginEmailInUse: a.loginEmailInUse,
      status: a.status,
      createdAt: iso(a.createdAt) ?? new Date(0).toISOString(),
    })),
  };
}

/**
 * Reads the latest delivery flag for a batch of join applications. The staff
 * app history is bounded, so one query is enough and avoids a query per row.
 * Rows without a boolean flag are ignored; this keeps older audit entries
 * compatible and lets the optional field remain absent in the response.
 */
export async function latestApplicationMailSent(applicationIds: string[]): Promise<Map<string, boolean>> {
  const result = new Map<string, boolean>();
  if (applicationIds.length === 0) return result;
  const rows = await db
    .select({
      entityId: activityLogs.entityId,
      mailSent: sql<boolean | null>`case
        when lower(${activityLogs.newValue}->>'mailSent') = 'true' then true
        when lower(${activityLogs.newValue}->>'mailSent') = 'false' then false
        else null
      end`,
    })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.entityType, "publisher_application"),
        inArray(activityLogs.entityId, applicationIds),
        sql`lower(${activityLogs.action}) in ('approve', 'publisher_invite_retry')`,
        sql`${activityLogs.newValue}->>'mailSent' is not null`,
      ),
    )
    .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id));
  for (const row of rows) {
    if (row.mailSent === null || result.has(row.entityId)) continue;
    result.set(row.entityId, row.mailSent);
  }
  return result;
}

/**
 * «السجل»: الطلبات المحسومة وطلبات الانضمام المقبولة أو المعتذر عنها، الأحدث
 * قرارًا أولًا. الترتيب والحد في قاعدة البيانات حسب وقت القرار، فلا يغيب قرار
 * حديث على طلب قديم.
 */
export async function listStaffPublisherHistory(targetId?: string): Promise<{ items: StaffPublisherHistoryItem[] }> {
  const LIMIT = 150;
  const requestDecidedAt = sql`coalesce(${publisherRequests.handledAt}, ${publisherRequests.createdAt})`;
  const applicationDecidedAt = sql`coalesce(${publisherApplications.reviewedAt}, ${publisherApplications.createdAt})`;
  const requestHistoryWhere = sql`(${publisherRequests.status} in ('closed', 'rejected') or (${publisherRequests.status} = 'offered' and coalesce(${publisherRequests.offer}->>'response', '') <> 'contact'))`;
  const applicationHistoryWhere = inArray(publisherApplications.status, ["approved", "rejected"]);
  const [requests, apps] = await Promise.all([
    db
      .select({
        id: publisherRequests.id,
        type: publisherRequests.type,
        status: publisherRequests.status,
        message: publisherRequests.message,
        adminNote: publisherRequests.adminNote,
        offer: publisherRequests.offer,
        createdAt: publisherRequests.createdAt,
        handledAt: publisherRequests.handledAt,
        handledBy: publisherRequests.handledBy,
        agencyName: publishers.agencyName,
        logoUrl: publishers.logoUrl,
      })
      .from(publisherRequests)
      .innerJoin(publishers, eq(publisherRequests.publisherId, publishers.id))
      // عكس needsSabqDecisionSql: ما خرج من يد سبق.
      .where(targetId ? and(requestHistoryWhere, eq(publisherRequests.id, targetId)) : requestHistoryWhere)
      .orderBy(desc(requestDecidedAt))
      .limit(LIMIT),
    db
      .select({
        id: publisherApplications.id,
        agencyName: publisherApplications.agencyName,
        logoUrl: publisherApplications.logoUrl,
        status: publisherApplications.status,
        reviewNotes: publisherApplications.reviewNotes,
        reviewedBy: publisherApplications.reviewedBy,
        reviewedAt: publisherApplications.reviewedAt,
        createdAt: publisherApplications.createdAt,
      })
      .from(publisherApplications)
      .where(targetId ? and(applicationHistoryWhere, eq(publisherApplications.id, targetId)) : applicationHistoryWhere)
      .orderBy(desc(applicationDecidedAt))
      .limit(LIMIT),
  ]);
  const deciderIds = Array.from(
    new Set([...requests.map((r) => r.handledBy), ...apps.map((a) => a.reviewedBy)].filter((id): id is string => Boolean(id))),
  );
  const deciders = deciderIds.length
    ? await db
        .select({ id: users.id, first: users.firstName, last: users.lastName })
        .from(users)
        .where(inArray(users.id, deciderIds))
    : [];
  const deciderName = new Map(deciders.map((u) => [u.id, personName(u.first, u.last, null)] as const));
  const nameOf = (id: string | null) => (id ? deciderName.get(id) ?? null : null);
  const applicationMailSent = await latestApplicationMailSent(apps.map((a) => a.id));

  const items: StaffPublisherHistoryItem[] = [];
  for (const r of requests) {
    const state = requestHistoryStatus(r.status, (r.offer as { response?: string } | null)?.response);
    if (!state) continue;
    items.push({
      id: r.id,
      kind: "request",
      agencyName: r.agencyName,
      logoUrl: r.logoUrl ?? null,
      typeLabel: REQUEST_TYPE_LABELS[r.type] ?? "طلب",
      status: r.status,
      ...state,
      message: r.message ?? null,
      reason: r.adminNote ?? null,
      createdAt: iso(r.createdAt) ?? new Date(0).toISOString(),
      decidedAt: iso(r.handledAt),
      decidedBy: nameOf(r.handledBy),
    });
  }
  for (const a of apps) {
    const state = applicationHistoryStatus(a.status);
    if (!state) continue;
    items.push({
      id: a.id,
      kind: "application",
      agencyName: a.agencyName,
      logoUrl: a.logoUrl ?? null,
      typeLabel: "طلب انضمام",
      status: a.status,
      ...state,
      message: null,
      reason: a.reviewNotes ?? null,
      createdAt: iso(a.createdAt) ?? new Date(0).toISOString(),
      decidedAt: iso(a.reviewedAt),
      decidedBy: nameOf(a.reviewedBy),
      ...(applicationMailSent.has(a.id) ? { mailSent: applicationMailSent.get(a.id) } : {}),
    });
  }
  items.sort((x, y) => (y.decidedAt ?? y.createdAt).localeCompare(x.decidedAt ?? x.createdAt));
  return { items: items.slice(0, LIMIT) };
}
