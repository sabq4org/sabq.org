/**
 * كلمات محظورة من النشر — إدارة القائمة من اللوحة للمسؤول ومدير النظام فقط
 * (هما المستثنيان من المنع، فلا يدير القائمة من يخضع لها).
 *
 * الأخبار المحجوزة (/api/admin/publish-holds): يراها ويقرر فيها من يملك
 * «اعتماد الأخبار المحجوزة» أو «*». النشر نفسه بزر النشر المعتاد، فيُغلق الحجز.
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import * as Sentry from "@sentry/node";
import { getEffectiveUserPermissions, requireAnyPermission, requireAuth } from "../rbac";
import {
  PublishBannedWordsError,
  addBannedWord,
  listBannedWords,
  previewBannedWordImpact,
  removeBannedWord,
  setBannedWordActive,
} from "../services/publishBannedWordsService";
import {
  PublishHoldError,
  canApprovePublishHolds,
  decidePublishHold,
  listPublishHolds,
  publishHoldStatuses,
  returnPublishHold,
} from "../services/publishHoldService";
import {
  listReferralBoard,
  referArticleToChief,
  referralAccess,
  withdrawReferral,
} from "../services/publishReferralService";
import { BANNED_WORD_HOLD_PERMISSION } from "@shared/publishBannedWords";

const router = Router();
const BASE = "/api/admin/publish-banned-words";
const HOLDS = "/api/admin/publish-holds";

function actorId(req: Request): string | null {
  return (req.user as { id?: string } | undefined)?.id ?? null;
}

async function requireSuperuser(req: Request, res: Response, next: NextFunction) {
  try {
    const id = actorId(req);
    const permissions = id ? await getEffectiveUserPermissions(id) : [];
    if (!permissions.includes("*")) {
      return res.status(403).json({ message: "إدارة الكلمات المحظورة للمسؤول ومدير النظام فقط" });
    }
    next();
  } catch (error) {
    next(error);
  }
}

async function requireApprover(req: Request, res: Response, next: NextFunction) {
  try {
    if (!(await canApprovePublishHolds(actorId(req)))) {
      return res.status(403).json({ message: "اعتماد الأخبار المحجوزة لرئيس التحرير ومن مُنح صلاحيته" });
    }
    next();
  } catch (error) {
    next(error);
  }
}

function sendError(res: Response, error: unknown) {
  if (error instanceof PublishBannedWordsError || error instanceof PublishHoldError) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error("[publish-banned-words]", error);
  Sentry.captureException(error, { tags: { subsystem: "publish-banned-words" } });
  return res.status(500).json({ message: "تعذر تنفيذ الطلب" });
}

// القائمة يقرؤها المعتمِد أيضًا (صفحة واحدة فيها «بانتظار قرارك»)، والتعديل للمسؤول.
router.get(BASE, requireAuth, requireApprover, async (req, res) => {
  try {
    res.set("Cache-Control", "private, no-store");
    const id = actorId(req);
    const canManage = id ? (await getEffectiveUserPermissions(id)).includes("*") : false;
    res.json({ ...(await listBannedWords()), canManage });
  } catch (error) {
    sendError(res, error);
  }
});

router.get(HOLDS, requireAuth, requireApprover, async (_req, res) => {
  try {
    res.set("Cache-Control", "private, no-store");
    res.json(await listPublishHolds());
  } catch (error) {
    sendError(res, error);
  }
});

// حالة الحجز لقائمة المسودات وشاشة المحرر: ?ids=a,b (حتى 200).
router.get(`${HOLDS}/status`, requireAuth, requireAnyPermission("articles.view", "articles.create", "articles.edit_own", "articles.edit_any"), async (req, res) => {
  try {
    res.set("Cache-Control", "private, no-store");
    const raw = typeof req.query.ids === "string" ? req.query.ids : "";
    const userId = actorId(req);
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    const perms = await getEffectiveUserPermissions(userId);
    const seesAll = perms.includes("*") || perms.includes("articles.edit_any") || perms.includes(BANNED_WORD_HOLD_PERMISSION);
    res.json(await publishHoldStatuses(raw.split(",").map((id) => id.trim()).filter(Boolean), { userId, seesAll }));
  } catch (error) {
    sendError(res, error);
  }
});

// «إحالة لرئيس التحرير» (12-10): تبويب «لرئيس التحرير» يراه المعتمِد ومن يحرر أي خبر.
async function requireReferralViewer(req: Request, res: Response, next: NextFunction) {
  try {
    const access = await referralAccess(actorId(req));
    if (!access.canSee) {
      return res.status(403).json({ message: "تبويب رئيس التحرير لمدراء المحتوى ورئيس التحرير" });
    }
    res.locals.referralAccess = access;
    next();
  } catch (error) {
    next(error);
  }
}

function actorName(req: Request): string | null {
  const user = req.user as { firstName?: string | null; lastName?: string | null } | undefined;
  return [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || null;
}

router.get(`${HOLDS}/board`, requireAuth, requireReferralViewer, async (_req, res) => {
  try {
    res.set("Cache-Control", "private, no-store");
    res.json(await listReferralBoard(res.locals.referralAccess));
  } catch (error) {
    sendError(res, error);
  }
});

router.post(`${HOLDS}/refer`, requireAuth, requireReferralViewer, async (req, res) => {
  try {
    const body = req.body ?? {};
    const hold = await referArticleToChief({
      articleId: body.articleId,
      actor: { id: actorId(req)!, name: actorName(req) },
      requestedStatus: body.requestedStatus,
      scheduledAt: body.scheduledAt,
      note: body.note,
    });
    res.status(201).json(hold);
  } catch (error) {
    sendError(res, error);
  }
});

router.post(`${HOLDS}/:id/withdraw`, requireAuth, requireReferralViewer, async (req, res) => {
  try {
    res.json(await withdrawReferral(req.params.id, actorId(req)!));
  } catch (error) {
    sendError(res, error);
  }
});

router.post(`${HOLDS}/:id/return`, requireAuth, requireApprover, async (req, res) => {
  try {
    res.json(await returnPublishHold(req.params.id, actorId(req)!, req.body?.note));
  } catch (error) {
    sendError(res, error);
  }
});

router.post(`${HOLDS}/:id/decide`, requireAuth, requireApprover, async (req, res) => {
  try {
    const user = req.user as { id: string; firstName?: string | null; lastName?: string | null } | undefined;
    const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || "رئيس التحرير";
    res.json(await decidePublishHold(req.params.id, { id: actorId(req)!, name }, req.body?.action));
  } catch (error) {
    sendError(res, error);
  }
});

router.get(`${BASE}/preview`, requireAuth, requireSuperuser, async (req, res) => {
  try {
    res.set("Cache-Control", "private, no-store");
    res.json(await previewBannedWordImpact(req.query.word));
  } catch (error) {
    sendError(res, error);
  }
});

router.post(BASE, requireAuth, requireSuperuser, async (req, res) => {
  try {
    const row = await addBannedWord({ word: req.body?.word, note: req.body?.note, actorId: actorId(req) });
    res.status(201).json(row);
  } catch (error) {
    sendError(res, error);
  }
});

router.patch(`${BASE}/:id`, requireAuth, requireSuperuser, async (req, res) => {
  try {
    if (typeof req.body?.isActive !== "boolean") {
      return res.status(400).json({ message: "حدّد حالة التفعيل" });
    }
    res.json(await setBannedWordActive(req.params.id, req.body.isActive));
  } catch (error) {
    sendError(res, error);
  }
});

router.delete(`${BASE}/:id`, requireAuth, requireSuperuser, async (req, res) => {
  try {
    res.json(await removeBannedWord(req.params.id));
  } catch (error) {
    sendError(res, error);
  }
});

export default router;
