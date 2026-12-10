/**
 * أخبار محجوزة لرئيس التحرير: طُلب نشرها وفيها كلمة محظورة، فحُفظت مسودة
 * وتنتظر قرار من يملك BANNED_WORD_HOLD_PERMISSION (أو حساب «*»).
 *
 * - صف «pending» واحد لكل خبر (فهرس فريد جزئي). طلب نشر جديد يحدّث الصف نفسه
 *   ولا يكرر التنبيه.
 * - النشر نفسه يمر بالمسار المعتاد (النشر السريع أو المحرر): حين ينشر المعتمِد،
 *   أو ينشر المحرر بعد حذف الكلمة، يُغلق الحجز (resolvePublishHolds).
 * - «أعده للمحرر» يغلقه بحالة returned ويصل المحرر تنبيه بالسبب.
 *
 * كل ما هنا يفشل بصمت مع تسجيل: الحجز معلومة للتحرير، ولا يوقف حفظًا.
 */
import { and, desc, eq, inArray, ne, or } from "drizzle-orm";
import * as Sentry from "@sentry/node";
import { articles, publishBannedWordHolds, users } from "@shared/schema";
import {
  BANNED_WORD_HOLD_PERMISSION,
  type BannedWordMatch,
  type PublishHoldKind,
  type PublishHoldStatus,
  type PublishHoldSummary,
} from "@shared/publishBannedWords";
import { db } from "../db";
import { getEffectiveUserPermissions } from "../rbac";
import { articleLockAllowsWriter } from "./articleWriteVersion";

export type HoldLanguage = "ar" | "en" | "ur";
export type HoldSurface = import("./publishBannedWordsService").BannedWordSurface;

export class PublishHoldError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "PublishHoldError";
  }
}

const HOLD_PAGE_PATH = "/dashboard/publish-banned-words";
const RECENT_DECISIONS = 10;

/** يعتمد الأخبار المحجوزة: حساب «*» أو من مُنح الصلاحية. */
export async function canApprovePublishHolds(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const permissions = await getEffectiveUserPermissions(userId);
  return permissions.includes("*") || permissions.includes(BANNED_WORD_HOLD_PERMISSION);
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: string }).code === "23505");
}

/**
 * يفتح حجزًا للخبر أو يحدّث المفتوح. يعيد true إن كان الحجز جديدًا (وأُرسل التنبيه).
 */
export async function openPublishHold(input: {
  articleId: string;
  language?: HoldLanguage;
  title?: unknown;
  matches: BannedWordMatch[];
  requestedStatus: "published" | "scheduled";
  scheduledAt?: unknown;
  actorId?: string | null;
  actorLabel?: string | null;
  surface: HoldSurface;
}): Promise<boolean> {
  try {
    const values = {
      articleTitle: typeof input.title === "string" ? input.title.slice(0, 300) : null,
      words: input.matches.map((match) => match.word),
      requestedStatus: input.requestedStatus,
      requestedScheduledAt: input.requestedStatus === "scheduled" ? toDate(input.scheduledAt) : null,
      actorId: input.actorId ?? null,
      actorLabel: input.actorLabel ?? null,
      surface: input.surface,
      updatedAt: new Date(),
    };
    const pendingForArticle = and(
      eq(publishBannedWordHolds.articleId, input.articleId),
      eq(publishBannedWordHolds.status, "pending"),
    );
    const [existing] = await db
      .select({ id: publishBannedWordHolds.id })
      .from(publishBannedWordHolds)
      .where(pendingForArticle)
      .limit(1);
    if (existing) {
      await db.update(publishBannedWordHolds).set(values).where(eq(publishBannedWordHolds.id, existing.id));
      return false;
    }
    try {
      await db.insert(publishBannedWordHolds).values({
        ...values,
        articleId: input.articleId,
        language: input.language ?? "ar",
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // طلبان معًا: الآخر فتح الحجز، فنحدّثه فقط.
      await db.update(publishBannedWordHolds).set(values).where(pendingForArticle);
      return false;
    }
    void notifyApproversOfHold({
      articleId: input.articleId,
      title: values.articleTitle ?? "",
      words: values.words,
      actorId: input.actorId ?? null,
    });
    return true;
  } catch (error) {
    console.error("[publish-holds] تعذر فتح الحجز", error);
    Sentry.captureException(error, { tags: { subsystem: "publish-holds" } });
    return false;
  }
}

/** نُشر الخبر (بيد المعتمِد) أو زالت الكلمة: يُغلق الحجز المفتوح. */
export async function resolvePublishHolds(
  articleId: string,
  outcome: "published" | "cleared",
  deciderId: string | null | undefined,
): Promise<void> {
  try {
    const scope = [
      eq(publishBannedWordHolds.articleId, articleId),
      inArray(publishBannedWordHolds.status, ["pending", "returned"]),
    ];
    // زوال الكلمة يُغلق حجز الكلمة فقط: الإحالة اليدوية لا تُغلق إلا بقرار رئيس التحرير أو سحبها.
    if (outcome === "cleared") scope.push(eq(publishBannedWordHolds.kind, "banned_word"));
    await db
      .update(publishBannedWordHolds)
      .set({ status: outcome, decidedBy: deciderId ?? null, decidedAt: new Date(), updatedAt: new Date() })
      // «أُعيد» يُغلق أيضًا: لا تبقى شارة «أعاده رئيس التحرير» بعد أن نُشر أو حُذفت الكلمة.
      .where(and(...scope));
  } catch (error) {
    console.error("[publish-holds] تعذر إغلاق الحجز", error);
  }
}

export function holdKind(value: unknown): PublishHoldKind {
  return value === "referral" ? "referral" : "banned_word";
}

function serializeHold(row: typeof publishBannedWordHolds.$inferSelect) {
  return {
    id: row.id,
    articleId: row.articleId,
    language: row.language,
    articleTitle: row.articleTitle,
    words: Array.isArray(row.words) ? row.words : [],
    kind: holdKind(row.kind),
    requestNote: row.requestNote ?? null,
    requestedStatus: row.requestedStatus,
    requestedScheduledAt: row.requestedScheduledAt ? row.requestedScheduledAt.toISOString() : null,
    actorLabel: row.actorLabel,
    surface: row.surface,
    status: row.status as PublishHoldStatus,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    returnNote: row.returnNote,
    createdAt: row.createdAt.toISOString(),
  };
}

export type PublishHoldView = ReturnType<typeof serializeHold> & {
  actorName?: string | null;
  isOpinion?: boolean;
  imageUrl?: string | null;
};

/** اسم من طلب النشر، بدل دوره وحده («غير معروف» حين لا دور). */
export async function withActorNames(rows: Array<typeof publishBannedWordHolds.$inferSelect>): Promise<PublishHoldView[]> {
  const ids = Array.from(new Set(rows.map((row) => row.actorId).filter((id): id is string => Boolean(id))));
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const found = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName }).from(users).where(inArray(users.id, ids));
    for (const user of found) {
      const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
      if (name) names.set(user.id, name);
    }
  }
  // مقال الرأي لا يمر بمسار «مكتب سبق»: الواجهة تنشره بالنشر السريع المعتاد.
  const opinionIds = new Set<string>();
  const images = new Map<string, string>();
  const articleIds = Array.from(new Set(rows.map((row) => row.articleId)));
  if (articleIds.length > 0) {
    const found = await db
      .select({ id: articles.id, articleType: articles.articleType, imageUrl: articles.imageUrl })
      .from(articles)
      .where(inArray(articles.id, articleIds));
    for (const article of found) {
      if (article.articleType === "opinion") opinionIds.add(article.id);
      if (article.imageUrl) images.set(article.id, article.imageUrl);
    }
  }
  return rows.map((row) => ({
    ...serializeHold(row),
    actorName: row.actorId ? names.get(row.actorId) ?? null : null,
    isOpinion: opinionIds.has(row.articleId),
    imageUrl: images.get(row.articleId) ?? null,
  }));
}

/**
 * حجز مفتوح لخبر عربي لم يعد مسودة: نشره أو جدوله من يملك الاعتماد. يُغلق هنا
 * بعد أن نجح النشر فعلًا، لا عند الفحص (قد يفشل النشر بعده لقسم أو قفل أو رصيد).
 */
export async function settleDecidedHolds<T extends { id: string; articleId: string; language: string; status: string }>(rows: T[]): Promise<T[]> {
  // المعادة من الإحالات تُغلق أيضًا حين يُنشر الخبر أو يُجدول أو يُحذف بعدها،
  // فلا يبقى «أعاده رئيس التحرير» على خبر منشور (حجوزات الكلمات المعادة يغلقها resolvePublishHolds).
  const candidates = rows.filter((row) => row.language === "ar" && (
    row.status === "pending" || (row.status === "returned" && holdKind((row as { kind?: string | null }).kind) === "referral")
  ));
  if (candidates.length === 0) return rows;
  const found = await db
    .select({ id: articles.id, status: articles.status })
    .from(articles)
    .where(inArray(articles.id, candidates.map((row) => row.articleId)));
  const statusById = new Map(found.map((row) => [row.id, row.status]));
  const published: string[] = [];
  const deleted: string[] = [];
  for (const row of candidates) {
    const status = statusById.get(row.articleId);
    if (status === "published" || status === "scheduled") published.push(row.id);
    // حُذف الخبر (أُرشف أو لم يعد موجودًا): لا قرار ينتظره، فلا يبقى في «بانتظار قرارك».
    else if (status === undefined || status === "archived") deleted.push(row.id);
  }
  const now = new Date();
  if (published.length > 0) {
    await db
      .update(publishBannedWordHolds)
      .set({ status: "published", decidedAt: now, updatedAt: now })
      .where(and(inArray(publishBannedWordHolds.id, published), inArray(publishBannedWordHolds.status, ["pending", "returned"])));
  }
  if (deleted.length > 0) {
    await db
      .update(publishBannedWordHolds)
      .set({ status: "deleted", decidedAt: now, updatedAt: now })
      .where(and(inArray(publishBannedWordHolds.id, deleted), inArray(publishBannedWordHolds.status, ["pending", "returned"])));
  }
  const settledIds = new Set([...published, ...deleted]);
  return settledIds.size === 0 ? rows : rows.filter((row) => !settledIds.has(row.id));
}

/**
 * الحجز المفتوح لخبر واحد، لشاشة «استعراض الخبر» في «مكتب سبق» وتطبيق «سبق»
 * (12-07). null حين لا حجز أو حين نُشر الخبر أو حُذف منذ الحجز.
 */
export async function publishHoldForArticle(
  articleId: string,
  userId: string,
): Promise<import("@shared/staffNews").StaffNewsPublishHold | null> {
  const rows = await db
    .select()
    .from(publishBannedWordHolds)
    .where(and(eq(publishBannedWordHolds.articleId, articleId), eq(publishBannedWordHolds.status, "pending")))
    .limit(1);
  const open = await settleDecidedHolds(rows);
  if (open.length === 0) return null;
  const [view] = await withActorNames(open);
  return {
    id: view.id,
    words: view.words,
    kind: view.kind,
    requestNote: view.requestNote,
    requestedScheduledAt: view.requestedScheduledAt,
    actorName: view.actorName ?? null,
    createdAt: view.createdAt,
    canApprove: await canApprovePublishHolds(userId),
  };
}

/** قسم «بانتظار قرارك»: كل المفتوح، وآخر القرارات للسياق. */
export async function listPublishHolds(): Promise<{ pending: PublishHoldView[]; recent: PublishHoldView[] }> {
  const [pending, recent] = await Promise.all([
    db
      .select()
      .from(publishBannedWordHolds)
      .where(eq(publishBannedWordHolds.status, "pending"))
      .orderBy(desc(publishBannedWordHolds.createdAt))
      .limit(100),
    db
      .select()
      .from(publishBannedWordHolds)
      .where(ne(publishBannedWordHolds.status, "pending"))
      .orderBy(desc(publishBannedWordHolds.updatedAt))
      .limit(RECENT_DECISIONS),
  ]);
  return { pending: await withActorNames(await settleDecidedHolds(pending)), recent: recent.map(serializeHold) };
}

export type PublishHoldDecision = "publish" | "schedule" | "delete";

/**
 * قرار رئيس التحرير من «بانتظار قرارك» دون فتح المحرر:
 * - publish: ينشر الآن بمسار «مكتب سبق» نفسه (القفل والنسخة والرصيد والكلمات، والمعتمِد مستثنى منها).
 * - schedule: يعتمد الموعد الذي طلبه المحرر (يُرفض إن مضى، فيُنشر الآن بدله).
 * - delete: ينقل الخبر إلى المؤرشف كالحذف في قائمة الأخبار (قابل للاسترجاع).
 * يصل من طلب النشر تنبيه بالقرار.
 */
export async function decidePublishHold(
  id: string,
  decider: { id: string; name: string },
  action: unknown,
): Promise<PublishHoldView> {
  if (action !== "publish" && action !== "schedule" && action !== "delete") {
    throw new PublishHoldError(400, "حدّد القرار: نشر أو جدولة أو حذف");
  }
  const [hold] = await db.select().from(publishBannedWordHolds).where(eq(publishBannedWordHolds.id, id)).limit(1);
  if (!hold || hold.status !== "pending") throw new PublishHoldError(404, "الخبر لم يعد بانتظار القرار");
  if (hold.language !== "ar") throw new PublishHoldError(409, "افتح الخبر في المحرر لتقرر فيه");
  if (action === "schedule" && !hold.requestedScheduledAt) throw new PublishHoldError(409, "لم يطلب المحرر موعدًا لهذا الخبر");
  const [article] = await db
    .select({ articleType: articles.articleType, status: articles.status })
    .from(articles)
    .where(eq(articles.id, hold.articleId))
    .limit(1);
  if (!article || article.status === "archived") {
    // حُذف الخبر من المسودات قبل القرار: يُغلق الحجز بدل رسالة «غير موجود».
    const now = new Date();
    const [closed] = await db
      .update(publishBannedWordHolds)
      .set({ status: "deleted", decidedBy: decider.id, decidedAt: now, updatedAt: now })
      .where(and(eq(publishBannedWordHolds.id, id), eq(publishBannedWordHolds.status, "pending")))
      .returning();
    if (action === "delete") return serializeHold(closed ?? hold);
    throw new PublishHoldError(409, "هذا الخبر محذوف من المسودات، فأزلناه من القائمة");
  }
  if (action !== "delete") {
    if (article.articleType === "opinion") {
      // مسار «مكتب سبق» للأخبار فقط؛ مقال الرأي يُنشر بزر النشر السريع أو من المحرر.
      throw new PublishHoldError(409, "مقال الرأي يُنشر من المحرر أو زر «نشر» في قائمة المقالات");
    }
  }

  // يُحسم الحجز أولًا وذريًا: قراران متزامنان (نشر وإعادة مثلًا) لا ينفذ إلا أحدهما.
  const decidedAt = new Date();
  const [claimed] = await db
    .update(publishBannedWordHolds)
    .set({ status: action === "delete" ? "deleted" : "published", decidedBy: decider.id, decidedAt, updatedAt: decidedAt })
    .where(and(eq(publishBannedWordHolds.id, id), eq(publishBannedWordHolds.status, "pending")))
    .returning();
  if (!claimed) throw new PublishHoldError(404, "الخبر لم يعد بانتظار القرار");

  const desk = await import("./staffNewsDeskService");
  try {
    if (action === "publish") {
      await desk.publishNewsFromDesk({ articleId: hold.articleId, actorId: decider.id, actorName: decider.name });
    } else if (action === "schedule") {
      await desk.scheduleNewsFromDesk({
        articleId: hold.articleId,
        actorId: decider.id,
        actorName: decider.name,
        scheduledAt: hold.requestedScheduledAt!.toISOString(),
      });
    } else {
      const [archived] = await db
        .update(articles)
        .set({ status: "archived", reviewStatus: null, updatedAt: new Date() })
        .where(and(eq(articles.id, hold.articleId), eq(articles.status, "draft"), articleLockAllowsWriter(decider.id)))
        .returning({ id: articles.id });
      if (!archived) throw new PublishHoldError(409, "تعذر حذف الخبر: لم يعد مسودة أو مفتوح عند زميل الآن");
    }
  } catch (error) {
    // لم يتم القرار: يعود الحجز مفتوحًا كما كان.
    await db
      .update(publishBannedWordHolds)
      .set({ status: "pending", decidedBy: null, decidedAt: null, updatedAt: new Date() })
      .where(and(eq(publishBannedWordHolds.id, id), eq(publishBannedWordHolds.status, claimed.status), eq(publishBannedWordHolds.decidedBy, decider.id)));
    if (error instanceof desk.StaffNewsDeskError) throw new PublishHoldError(error.status, error.message);
    throw error;
  }

  if (hold.actorId && hold.actorId !== decider.id) {
    void notifyAuthorOfDecision({ userId: hold.actorId, articleId: hold.articleId, title: hold.articleTitle ?? "", action });
  }
  return serializeHold(claimed);
}

/** «أعده للمحرر»: يبقى مسودة، ويصل من طلب النشر تنبيه بالسبب. */
export async function returnPublishHold(id: string, deciderId: string, note: unknown): Promise<PublishHoldView> {
  const returnNote = typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;
  const [row] = await db
    .update(publishBannedWordHolds)
    .set({ status: "returned", decidedBy: deciderId, decidedAt: new Date(), returnNote, updatedAt: new Date() })
    .where(and(eq(publishBannedWordHolds.id, id), eq(publishBannedWordHolds.status, "pending")))
    .returning();
  if (!row) throw new PublishHoldError(404, "الخبر لم يعد بانتظار القرار");
  if (row.actorId && row.actorId !== deciderId) {
    void notifyAuthorOfReturn({
      userId: row.actorId,
      articleId: row.articleId,
      title: row.articleTitle ?? "",
      note: returnNote,
    });
  }
  return serializeHold(row);
}

/**
 * آخر حجز مفتوح أو مُعاد لكل خبر، لقائمة المسودات وشاشة المحرر. ما نُشر أو
 * زالت كلمته لا يظهر.
 */
export async function publishHoldStatuses(
  articleIds: string[],
  viewer: { userId: string; seesAll: boolean },
): Promise<Record<string, PublishHoldSummary>> {
  let ids = Array.from(new Set(articleIds.filter((id) => typeof id === "string" && id.length > 0))).slice(0, 200);
  if (ids.length === 0) return {};
  if (!viewer.seesAll) {
    // المحرر يرى حالة أخباره فقط (الكلمات وسبب الإعادة لا تخص غيره).
    const own = await db
      .select({ id: articles.id })
      .from(articles)
      .where(and(inArray(articles.id, ids), or(eq(articles.authorId, viewer.userId), eq(articles.reporterId, viewer.userId))));
    ids = own.map((row) => row.id);
    if (ids.length === 0) return {};
  }
  const found = await db
    .select()
    .from(publishBannedWordHolds)
    .where(and(
      inArray(publishBannedWordHolds.articleId, ids),
      inArray(publishBannedWordHolds.status, ["pending", "returned"]),
    ))
    .orderBy(desc(publishBannedWordHolds.updatedAt));
  const rows = await settleDecidedHolds(found);
  const result: Record<string, PublishHoldSummary> = {};
  for (const row of rows) {
    if (result[row.articleId]) continue;
    result[row.articleId] = {
      id: row.id,
      status: row.status as PublishHoldStatus,
      words: Array.isArray(row.words) ? row.words : [],
      returnNote: row.returnNote,
      decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
      kind: holdKind(row.kind),
      requestNote: row.requestNote ?? null,
      requestedStatus: row.requestedStatus === "scheduled" ? "scheduled" : "published",
      requestedScheduledAt: row.requestedScheduledAt ? row.requestedScheduledAt.toISOString() : null,
      actorId: row.actorId ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
  return result;
}

// ── التنبيهات ────────────────────────────────────────────────────────

/**
 * المعتمِدون: من مُنح الصلاحية صراحة. إن لم يُمنحها أحد بعد، فحسابات «*» حتى
 * لا يضيع الخبر.
 */
export async function approverIds(excludeUserId: string | null): Promise<string[]> {
  const { listStaffPermissionRecipientUserIds } = await import("./staffAppPushService");
  const holders = await listStaffPermissionRecipientUserIds(BANNED_WORD_HOLD_PERMISSION, excludeUserId);
  const explicit: string[] = [];
  for (const id of holders) {
    const permissions = await getEffectiveUserPermissions(id);
    if (!permissions.includes("*")) explicit.push(id);
  }
  return explicit.length > 0 ? explicit : holders;
}

export async function notifyApproversOfHold(input: {
  articleId: string;
  title: string;
  words: string[];
  actorId: string | null;
  /** إحالة يدوية (12-10): نص التنبيه يذكر المحيل وملاحظته بدل الكلمات. */
  referral?: { actorName: string | null; note: string | null } | null;
}): Promise<void> {
  try {
    const recipients = await approverIds(input.actorId);
    if (recipients.length === 0) return;
    const [{ storage }, push, { STAFF_APP_BUNDLE_ID }, pushPrefs, supervisor, routing] = await Promise.all([
      import("../storage"),
      import("./staffAppPushService"),
      import("@shared/staffApp"),
      import("./editorialPushPrefsService"),
      import("./editorialSupervisorPush"),
      import("@shared/editorialSupervisorPush"),
    ]);
    const { sendPushToUserApp, sendPushToSabqReaderAppsWhere } = await import("./userAppPushService");
    // «تصلني على» (12-07): مكتب سبق أو تطبيق سبق أو الاثنان، كإشعار الخبر الجديد.
    const [prefs, choices, withDesk, muted] = await Promise.all([
      push.loadStaffDeskPrefs(recipients),
      pushPrefs.getEditorialPushTargets(recipients),
      pushPrefs.usersWithActiveDesk(recipients),
      supervisor.usersWhoMutedDrafts(recipients),
    ]);
    const names = input.words.map((word) => `«${word}»`).join(" و");
    const title = input.referral ? "خبر محال إليك" : "خبر بانتظار موافقتك";
    const body = input.referral
      ? [
          `${input.title.slice(0, 140)}.`,
          input.referral.actorName ? `أحاله ${input.referral.actorName}.` : null,
          input.referral.note ? `«${input.referral.note.slice(0, 120)}»` : null,
        ].filter(Boolean).join(" ")
      : `${input.title.slice(0, 140)}. ورد فيه ${names}.`;
    await Promise.all(recipients.map(async (userId) => {
      try {
        await storage.createNotification({
          userId,
          type: "publish_hold",
          title,
          body,
          deeplink: HOLD_PAGE_PATH,
          metadata: { articleId: input.articleId },
        });
      } catch (error) {
        console.error("[publish-holds] inbox notify failed", error);
      }
      const routes = routing.resolveEditorialPushRoutes(choices.get(userId) ?? "auto", withDesk.has(userId));
      const message = routes.desk
        ? push.applyStaffDeskPrefs(prefs.get(userId), "newsDrafts", {
            title,
            body,
            type: "desk.publish_hold",
            deeplink: `sabqdesk://news/${input.articleId}`,
            data: { articleId: input.articleId },
            collapseId: `desk-publish-hold-${input.articleId}`,
          })
        : null;
      if (message) {
        try {
          await sendPushToUserApp(userId, STAFF_APP_BUNDLE_ID, message);
        } catch (error) {
          console.error("[publish-holds] desk push failed", error);
        }
      }
      if (routes.reader && !muted.has(userId)) {
        try {
          await sendPushToSabqReaderAppsWhere(
            userId,
            {
              title,
              body,
              type: "editorial.supervisor.publish_hold",
              deeplink: routing.supervisorPushDeepLink({ kind: "draft", articleId: input.articleId }),
              interruptionLevel: "active",
              collapseId: `ed-publish-hold-${input.articleId}`,
              data: { editorial_article_id: input.articleId },
            },
            routing.readerDeviceSupportsSupervisorPush,
          );
        } catch (error) {
          console.error("[publish-holds] reader push failed", error);
        }
      }
    }));
  } catch (error) {
    console.error("[publish-holds] تعذر تنبيه المعتمدين", error);
  }
}

async function notifyAuthorOfDecision(input: {
  userId: string;
  articleId: string;
  title: string;
  action: PublishHoldDecision;
}): Promise<void> {
  const titles: Record<PublishHoldDecision, string> = {
    publish: "نشر رئيس التحرير خبرك",
    schedule: "اعتمد رئيس التحرير جدولة خبرك",
    delete: "لن يُنشر خبرك، قرار رئيس التحرير",
  };
  try {
    const { storage } = await import("../storage");
    await storage.createNotification({
      userId: input.userId,
      type: "publish_hold_decided",
      title: titles[input.action],
      body: input.title.slice(0, 200),
      deeplink: input.action === "delete" ? "/dashboard/articles" : `/dashboard/articles/${input.articleId}/edit`,
      metadata: { articleId: input.articleId, decision: input.action },
    });
  } catch (error) {
    console.error("[publish-holds] تعذر تنبيه المحرر", error);
  }
}

async function notifyAuthorOfReturn(input: {
  userId: string;
  articleId: string;
  title: string;
  note: string | null;
}): Promise<void> {
  try {
    const { storage } = await import("../storage");
    await storage.createNotification({
      userId: input.userId,
      type: "publish_hold_returned",
      title: "أعاد رئيس التحرير الخبر إليك",
      body: input.note ? `${input.title.slice(0, 140)}. السبب: ${input.note}` : input.title.slice(0, 200),
      deeplink: `/dashboard/articles/${input.articleId}/edit`,
      metadata: { articleId: input.articleId },
    });
  } catch (error) {
    console.error("[publish-holds] تعذر تنبيه المحرر", error);
  }
}
