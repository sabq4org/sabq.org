/**
 * The single authority on "may this user put an article in front of readers?".
 *
 * Before this existed, every article surface implemented the check its own way:
 * the Arabic admin create path had the full check, the Arabic PATCH path only
 * looked at "published", the English create/update paths had no check at all,
 * and the Urdu path had the check sitting after an unconditional `return` —
 * dead code. The result was six ways for a contributor to reach the live site.
 *
 * This module does the two lookups (permissions, publisher window); the
 * decision itself lives in ./publishGateRules so it stays db-free and unit
 * testable — see tests/unit/publishGate.test.ts.
 */
import type { Request, Response } from "express";
import { getEffectiveUserPermissions, getUserPermissionData } from "../rbac";
import { getPublishingGate } from "./publisherPortalService";
import { decidePublish, isPublishingStatus, type PublishDenial } from "./publishGateRules";
import { BANNED_WORD_CODE, BANNED_WORD_FIELDS, type BannedWordContent, type BannedWordMatch } from "@shared/publishBannedWords";
import { denyBannedWords, type BannedWordDenial } from "./publishBannedWordsService";
import { openPublishHold } from "./publishHoldService";

export { denyBannedWords };
export {
  PUBLISHING_STATUSES,
  isPublishingStatus,
  decidePublish,
  type PublishDenial,
} from "./publishGateRules";

/**
 * Returns null when the user may move an article into `nextStatus`, or a
 * ready-to-send denial when they may not. Non-publishing statuses (draft,
 * pending review, archived…) always return null — this gate is only about
 * reaching readers.
 *
 * Usage:
 *   const denial = await denyPublish(req.user?.id, body.status);
 *   if (denial) return res.status(denial.httpStatus).json({ message: denial.message, code: denial.code });
 */
export async function denyPublish(
  userId: string | undefined | null,
  nextStatus: unknown,
): Promise<PublishDenial | null> {
  // Skip both lookups entirely when the status isn't a publishing one — this
  // runs on every article write.
  if (!isPublishingStatus(nextStatus)) return null;

  if (!userId) {
    return { httpStatus: 401, message: "يجب تسجيل الدخول للنشر" };
  }

  const [gate, permissionData, effective] = await Promise.all([
    getPublishingGate(userId),
    getUserPermissionData(userId),
    getEffectiveUserPermissions(userId),
  ]);

  return decidePublish({
    nextStatus,
    gate,
    permissions: permissionData.permissions,
    deniedPermissionCodes: permissionData.deniedPermissionCodes,
    isSuperuser: effective.includes("*"),
  });
}

/**
 * بوابة الحفظ الكاملة لمسارات المقالات: صلاحية النشر (عند تغيّر الحالة) ثم
 * الكلمات المحظورة من النشر (server/services/publishBannedWordsService.ts).
 *
 * `existing` = الصف الحالي في التحديث، وغيابه = إنشاء. الحقول الغائبة عن جسم
 * التحديث تؤخذ من الصف الحالي حتى يُفحص النص الذي سيُنشر فعلًا.
 */
export async function denyPublishOnSave(
  userId: string | undefined | null,
  update: BannedWordContent & { status?: unknown },
  existing?: (BannedWordContent & { id?: string; status?: unknown }) | null,
): Promise<(PublishDenial & Partial<Omit<BannedWordDenial, "httpStatus" | "message" | "code">>) | null> {
  const nextStatus = update.status ?? existing?.status;
  if (!existing || (update.status && update.status !== existing.status)) {
    const denial = await denyPublish(userId, existing ? update.status : nextStatus);
    if (denial) return denial;
  }
  if (!isPublishingStatus(nextStatus)) return null;
  const merged: BannedWordContent = { ...(existing ?? {}) };
  for (const field of [...BANNED_WORD_FIELDS, "seo"] as const) {
    if (update[field] !== undefined) merged[field] = update[field];
  }
  return denyBannedWords({
    userId,
    nextStatus,
    content: merged,
    previous: existing ?? null,
    articleId: existing?.id ?? null,
    surface: "dashboard",
  });
}

/**
 * حجز لرئيس التحرير بدل الرفض، في مساري حفظ الخبر العربي من اللوحة
 * (`/api/admin/articles`): يحوّل الحفظ إلى مسودة ويُكمل المسار، ثم يفتح الحجز
 * بمعرّف الخبر المحفوظ ويضيف `publishHold` إلى الرد. يعيد false حين لا يُحجز
 * (رفض صلاحية، أو تعديل مادة منشورة، أو مسار غير عربي): يرد المسار بالرفض
 * كالمعتاد، ورسالته رسالة المنع لا الحجز.
 */
export function holdBannedOnSave(
  req: Request,
  res: Response,
  denial: { message: string; code?: string; holdable?: boolean; holdMessage?: string; bannedWords?: BannedWordMatch[] },
  data: Record<string, unknown>,
  existing?: { id?: string; status?: unknown; title?: unknown; scheduledAt?: unknown } | null,
): boolean {
  const path = req.originalUrl || req.url || "";
  if (
    denial.code !== BANNED_WORD_CODE ||
    !denial.holdable ||
    !Array.isArray(denial.bannedWords) ||
    denial.bannedWords.length === 0 ||
    !path.startsWith("/api/admin/articles")
  ) {
    return false;
  }
  const matches = denial.bannedWords;
  const requestedStatus = data.status === "scheduled" ? "scheduled" : "published";
  const scheduledAt = data.scheduledAt ?? existing?.scheduledAt ?? null;
  const title = data.title ?? existing?.title;
  data.status = "draft";
  delete data.publishedAt;
  // مسار الناشر الموثوق يعيد الحالة «منشور» بعد البوابة فيُحجز مرة ثانية: الرد مُغلَّف أصلًا.
  if (res.locals.publishHoldWrapped) return true;
  res.locals.publishHoldWrapped = true;
  const holdMessage = denial.holdMessage || denial.message;
  const userId = (req.user as { id?: string } | undefined)?.id ?? null;
  const send = res.json.bind(res);
  res.json = ((body: unknown) => {
    res.json = send;
    if (res.statusCode >= 300 || !body || typeof body !== "object" || Array.isArray(body)) return send(body);
    const record = body as { id?: unknown; article?: { id?: unknown } };
    const articleId = [record.id, record.article?.id, existing?.id].find((value): value is string => typeof value === "string" && value.length > 0);
    if (articleId) {
      void openPublishHold({ articleId, language: "ar", title, matches, requestedStatus, scheduledAt, actorId: userId, surface: "dashboard" });
    }
    return send({ ...(body as Record<string, unknown>), publishHold: { held: true, message: holdMessage, bannedWords: matches } });
  }) as Response["json"];
  return true;
}
