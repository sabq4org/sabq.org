/**
 * «إحالة لرئيس التحرير» (12-10): محرر أو مدير محتوى جهّز الخبر، والقرار في
 * نشره لرئيس التحرير. تُبنى فوق جدول الأخبار المحجوزة نفسه
 * (publish_banned_word_holds بنوع kind = referral)، فتظهر في «بانتظار قرارك»
 * باللوحة و«مكتب سبق» وتطبيق «سبق» بالتنبيهات نفسها.
 *
 * القاعدة: ما دام الخبر محالًا، لا ينشره ولا يجدوله من أي مسار إلا رئيس
 * التحرير أو مسؤول النظام (صلاحية articles.approve_held أو «*»). مدراء المحتوى
 * يرونه ويعدّلونه ويسحبون الإحالة. القفل في denyBannedWords، البوابة التي يمر
 * بها كل نشر (المحرر، النشر السريع، المكتب، البوتات).
 */
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import * as Sentry from "@sentry/node";
import { articles, publishBannedWordHolds } from "@shared/schema";
import {
  BANNED_WORD_HOLD_PERMISSION,
  REFERRED_TO_CHIEF_CODE,
  REFERRED_TO_CHIEF_MESSAGE,
  cleanReferralNote,
  referralScheduleError,
} from "@shared/publishBannedWords";
import { db } from "../db";
import { getEffectiveUserPermissions } from "../rbac";
import { isPublishingStatus } from "./publishGateRules";
import {
  PublishHoldError,
  listPublishHolds,
  notifyApproversOfHold,
  settleDecidedHolds,
  withActorNames,
  type PublishHoldView,
} from "./publishHoldService";

const RETURNED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type ReferralAccess = { canSee: boolean; canApprove: boolean };

/** رئيس التحرير ومسؤول النظام يقرران، ومن يحرر أي خبر (مدراء المحتوى والمحررون) يرى ويحيل. */
export async function referralAccess(userId: string | null | undefined): Promise<ReferralAccess> {
  if (!userId) return { canSee: false, canApprove: false };
  const permissions = await getEffectiveUserPermissions(userId);
  const canApprove = permissions.includes("*") || permissions.includes(BANNED_WORD_HOLD_PERMISSION);
  const canSee = canApprove || permissions.includes("articles.edit_any");
  return { canSee, canApprove };
}

/**
 * يرفض نشر خبر محال أو جدولته من غير رئيس التحرير ومسؤول النظام.
 * يفشل مفتوحًا مع تسجيل (مثل بقية البوابة): عطل قراءة لا يوقف غرفة الأخبار.
 */
export async function denyReferredPublish(input: {
  userId: string | null | undefined;
  articleId: string | null | undefined;
  nextStatus: unknown;
}): Promise<{ httpStatus: number; message: string; code: typeof REFERRED_TO_CHIEF_CODE } | null> {
  if (!input.articleId || !isPublishingStatus(input.nextStatus)) return null;
  try {
    const rows = await db
      .select()
      .from(publishBannedWordHolds)
      .where(and(
        eq(publishBannedWordHolds.articleId, input.articleId),
        eq(publishBannedWordHolds.status, "pending"),
        eq(publishBannedWordHolds.kind, "referral"),
      ))
      .limit(1);
    if (rows.length === 0) return null;
    // نُشر أو حُذف منذ الإحالة: لا قفل.
    const open = await settleDecidedHolds(rows);
    if (open.length === 0) return null;
    if ((await referralAccess(input.userId)).canApprove) return null;
    return { httpStatus: 403, message: REFERRED_TO_CHIEF_MESSAGE, code: REFERRED_TO_CHIEF_CODE };
  } catch (error) {
    console.error("[publish-referral] تعذر فحص الإحالة — يمر الطلب", error);
    Sentry.captureException(error, { tags: { subsystem: "publish-referral" } });
    return null;
  }
}

/** يحيل مسودة عربية لرئيس التحرير، أو يحدّث إحالتها المفتوحة. */
export async function referArticleToChief(input: {
  articleId: unknown;
  actor: { id: string; name: string | null };
  requestedStatus: unknown;
  scheduledAt: unknown;
  note: unknown;
}): Promise<PublishHoldView> {
  const articleId = typeof input.articleId === "string" ? input.articleId.trim() : "";
  if (!articleId) throw new PublishHoldError(400, "حدّد الخبر");
  const scheduleError = referralScheduleError(input.requestedStatus, input.scheduledAt);
  if (scheduleError) throw new PublishHoldError(400, scheduleError);
  const requestedStatus = input.requestedStatus === "scheduled" ? "scheduled" : "published";
  const requestedScheduledAt = requestedStatus === "scheduled" ? new Date(String(input.scheduledAt)) : null;
  const requestNote = cleanReferralNote(input.note);

  const access = await referralAccess(input.actor.id);
  if (!access.canSee) throw new PublishHoldError(403, "الإحالة لمدراء المحتوى والمحررين");
  if (access.canApprove) throw new PublishHoldError(409, "أنت تملك قرار النشر: انشره أو جدوله مباشرة");

  const [article] = await db
    .select({ id: articles.id, title: articles.title, status: articles.status, articleType: articles.articleType })
    .from(articles)
    .where(eq(articles.id, articleId))
    .limit(1);
  if (!article) throw new PublishHoldError(404, "الخبر غير موجود");
  if (article.articleType === "opinion") throw new PublishHoldError(409, "مقال الرأي له مساره في المراجعة، والإحالة للأخبار");
  if (article.status !== "draft") throw new PublishHoldError(409, "الإحالة للمسودات فقط: هذا الخبر منشور أو مجدول أو محذوف");

  const now = new Date();
  const values = {
    kind: "referral",
    requestNote,
    articleTitle: article.title ? article.title.slice(0, 300) : null,
    words: [] as string[],
    requestedStatus,
    requestedScheduledAt,
    actorId: input.actor.id,
    actorLabel: input.actor.name,
    surface: "dashboard",
    updatedAt: now,
  };
  const pendingForArticle = and(eq(publishBannedWordHolds.articleId, articleId), eq(publishBannedWordHolds.status, "pending"));
  const [existing] = await db.select().from(publishBannedWordHolds).where(pendingForArticle).limit(1);
  let row: typeof publishBannedWordHolds.$inferSelect | undefined;
  let fresh = false;
  if (existing) {
    // إحالة مفتوحة أو حجز كلمة: الخبر عند رئيس التحرير أصلًا، نحدّث الطلب دون تنبيه ثانٍ.
    // كلمات الحجز تبقى ظاهرة له إن كان الحجز لكلمة.
    const words = existing.kind === "banned_word" && Array.isArray(existing.words) ? existing.words : [];
    [row] = await db.update(publishBannedWordHolds).set({ ...values, words }).where(eq(publishBannedWordHolds.id, existing.id)).returning();
  } else {
    try {
      [row] = await db.insert(publishBannedWordHolds).values({ ...values, articleId, language: "ar" }).returning();
      fresh = true;
    } catch (error) {
      if ((error as { code?: string })?.code !== "23505") throw error;
      [row] = await db.update(publishBannedWordHolds).set(values).where(pendingForArticle).returning();
    }
  }
  if (!row) throw new PublishHoldError(409, "تعذر حفظ الإحالة، حاول مجددًا");
  if (fresh) {
    void notifyApproversOfHold({
      articleId,
      title: values.articleTitle ?? "",
      words: [],
      actorId: input.actor.id,
      referral: { actorName: input.actor.name, note: requestNote },
    });
  }
  const [view] = await withActorNames([row]);
  return view;
}

/** «سحب الإحالة»: يعود الخبر مسودة عادية. لمن يرى الإحالات (المحيل وبقية مدراء المحتوى). */
export async function withdrawReferral(id: string, userId: string): Promise<PublishHoldView> {
  const now = new Date();
  const [row] = await db
    .update(publishBannedWordHolds)
    .set({ status: "withdrawn", decidedBy: userId, decidedAt: now, updatedAt: now })
    .where(and(
      eq(publishBannedWordHolds.id, id),
      eq(publishBannedWordHolds.status, "pending"),
      eq(publishBannedWordHolds.kind, "referral"),
    ))
    .returning();
  if (!row) throw new PublishHoldError(404, "الإحالة لم تعد مفتوحة");
  const [view] = await withActorNames([row]);
  return view;
}

/**
 * تبويب «لرئيس التحرير»: كل ما ينتظر القرار (إحالات وكلمات محظورة)، والإحالات
 * التي أعادها رئيس التحرير خلال أسبوع وما زالت مسودة.
 */
export async function listReferralBoard(viewer: ReferralAccess): Promise<{
  canApprove: boolean;
  pending: PublishHoldView[];
  returned: PublishHoldView[];
}> {
  const since = new Date(Date.now() - RETURNED_WINDOW_MS);
  const [{ pending }, returnedRows] = await Promise.all([
    listPublishHolds(),
    db
      .select()
      .from(publishBannedWordHolds)
      .where(and(
        eq(publishBannedWordHolds.status, "returned"),
        eq(publishBannedWordHolds.kind, "referral"),
        gte(publishBannedWordHolds.decidedAt, since),
      ))
      .orderBy(desc(publishBannedWordHolds.decidedAt))
      .limit(50),
  ]);
  let returned = returnedRows;
  if (returned.length > 0) {
    const ids = Array.from(new Set(returned.map((row) => row.articleId)));
    const [drafts, reopened] = await Promise.all([
      db.select({ id: articles.id }).from(articles).where(and(inArray(articles.id, ids), eq(articles.status, "draft"))),
      db
        .select({ articleId: publishBannedWordHolds.articleId })
        .from(publishBannedWordHolds)
        .where(and(inArray(publishBannedWordHolds.articleId, ids), eq(publishBannedWordHolds.status, "pending"))),
    ]);
    const stillDraft = new Set(drafts.map((row) => row.id));
    const pendingAgain = new Set(reopened.map((row) => row.articleId));
    const seen = new Set<string>();
    returned = returned.filter((row) => {
      if (!stillDraft.has(row.articleId) || pendingAgain.has(row.articleId) || seen.has(row.articleId)) return false;
      seen.add(row.articleId);
      return true;
    });
  }
  return { canApprove: viewer.canApprove, pending, returned: await withActorNames(returned) };
}
