// لوحة المراسل والمشرف في تطبيق «سبق» (iOS) — /api/v1/editorial/* (2026-10-31).
//
// تطبيق القارئ هو أداة المنسوبين على الجوال (قرار المالك 2026-10-31): المراسل
// يرى «أخباري» ويطلب تعديلًا، ومن يملك articles.publish يرى ما ينتظر قراره
// وينشر ويجدول ويعيد ويراجع طلبات التعديل. نفس الخدمات التي يستخدمها الويب
// و«مكتب سبق»، فكل قرار يظهر في الثلاثة فورًا.
//
// المصادقة: جلسة العضو (Bearer) في التطبيق، والمصادقة الثنائية اختيارية
// لكل الأدوار (قرار المالك 2026-10-31)، وRBAC حي لكل طلب. HTTP فقط؛ الاستعلامات في services/ (ADR-001).
// التوثيق: docs/systems/editorial/MOBILE_EDITORIAL_API.md

import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import rateLimit from "express-rate-limit";
import { isBotPublisherToken } from "@shared/botPublisherTokens";
import { parseEditRequestInput } from "@shared/articleEditRequests";
import { isEditorialPushTarget } from "@shared/editorialSupervisorPush";
import { isMobilePublishedAction, myNewsQuerySchema, type MobileEditorialMe } from "@shared/mobileEditorial";
import type { StaffAppErrorBody } from "@shared/staffApp";
import { logActivity } from "../rbac";
import { verifyMemberBearer } from "../services/memberSessionService";
import { getMyNewsBoard } from "../services/mobileEditorialService";
import { getContributorPerformance } from "../services/contributorPerformanceService";
import { performanceQuerySchema } from "@shared/contributorPerformance";
import {
  getStaffUserAccount,
  resolveStaffCapabilitiesAndRoles,
  type StaffAuthContext,
} from "../services/staffAppService";
import { registerStaffNewsRoutes } from "./staffNewsDesk";
import { registerMobileOpinionRoutes } from "./mobileEditorialOpinion";

// خدمة طلبات التعديل تحمّل عميل OpenAI؛ تُحمَّل عند الطلب فقط.
const editRequests = () => import("../services/articleEditRequestsService");

export const MOBILE_EDITORIAL_AUDIT_CHANNEL = "mobile-editorial";

type EditorialRequest = Request & { staffAuth?: StaffAuthContext };

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function sendError(res: Response, status: number, body: StaffAppErrorBody): void {
  res.status(status).json(body);
}

function failCode(status: number): StaffAppErrorBody["code"] {
  return status === 404 ? "not_found" : status === 403 ? "forbidden" : status === 400 ? "validation_error" : status === 503 ? "not_implemented" : "conflict";
}

async function requireEditorialAuth(req: EditorialRequest, res: Response, next: NextFunction) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const raw = /^Bearer\s+(.+)$/i.exec(req.headers.authorization?.trim() ?? "")?.[1]?.trim();
    if (!raw || isBotPublisherToken(raw)) {
      return sendError(res, 401, { code: "unauthorized", message: "سجّل الدخول أولًا" });
    }
    const session = await verifyMemberBearer(req);
    const user = session?.userId ? await getStaffUserAccount(session.userId) : null;
    if (!user) return sendError(res, 401, { code: "unauthorized", message: "جلسة غير صالحة أو منتهية" });
    // المصادقة الثنائية اختيارية في تطبيق «سبق» لكل الأدوار (قرار المالك 2026-10-31)،
    // مثل لوحة الويب و«مكتب سبق».
    const { roles, capabilities } = await resolveStaffCapabilitiesAndRoles(user.id, user.role);
    req.staffAuth = { user, roles, capabilities };
    return next();
  } catch (error) {
    console.error("[MobileEditorial] auth failed:", error);
    return sendError(res, 500, { code: "server_error", message: "خدمة التحقق من الجلسة غير متاحة مؤقتًا" });
  }
}

const requireReporter = (req: EditorialRequest, res: Response, next: NextFunction) => {
  const caps = req.staffAuth?.capabilities;
  if (!caps?.canReport && !caps?.canNews) {
    return sendError(res, 403, { code: "forbidden", message: "لوحة المراسل لأصحاب الأخبار" });
  }
  return next();
};

/** طلب التعديل لصاحب المادة: المراسل أو المحرر، وكاتب الرأي على مقاله (2026-10-31). */
const requireContentOwner = (req: EditorialRequest, res: Response, next: NextFunction) => {
  const caps = req.staffAuth?.capabilities;
  if (!caps?.canReport && !caps?.canNews && !caps?.canWrite) {
    return sendError(res, 403, { code: "forbidden", message: "طلب التعديل لأصحاب الأخبار والمقالات" });
  }
  return next();
};

async function audit(
  req: EditorialRequest,
  entry: {
    action: string;
    entityType: string;
    entityId: string;
    oldValue?: Record<string, unknown>;
    newValue?: Record<string, unknown>;
    extraMetadata?: Record<string, unknown>;
  },
): Promise<void> {
  const ctx = req.staffAuth;
  if (!ctx) return;
  try {
    await logActivity({
      userId: ctx.user.id,
      action: entry.action.replace(/^staff_app\./, "mobile_editorial."),
      entityType: entry.entityType,
      entityId: entry.entityId,
      oldValue: entry.oldValue,
      newValue: entry.newValue,
      metadata: {
        channel: MOBILE_EDITORIAL_AUDIT_CHANNEL,
        userId: ctx.user.id,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        ...(entry.extraMetadata ?? {}),
      },
    });
  } catch (error) {
    console.error("[MobileEditorial] audit log failed:", error);
  }
}

const writeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: () => Number(process.env.MOBILE_EDITORIAL_WRITE_LIMIT) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
  keyGenerator: (req) => `mobile-editorial:${(req as EditorialRequest).staffAuth?.user.id ?? "anon"}`,
  handler: (_req, res) => sendError(res, 429, { code: "rate_limited", message: "طلبات كثيرة خلال فترة قصيرة؛ انتظر قليلًا" }),
});

const requireId = (param: string) => (req: Request, res: Response, next: NextFunction) => {
  if (!ID_PATTERN.test(String(req.params[param] || ""))) {
    return sendError(res, 400, { code: "validation_error", message: "معرّف غير صالح" });
  }
  return next();
};

const router = Router();
const auth = requireEditorialAuth as unknown as RequestHandler;
const reporter = requireReporter as unknown as RequestHandler;
const owner = requireContentOwner as unknown as RequestHandler;

router.get("/me", auth, async (req: EditorialRequest, res) => {
  const ctx = req.staffAuth!;
  const me: MobileEditorialMe = {
    userId: ctx.user.id,
    name: ctx.user.name,
    canReport: ctx.capabilities.canReport || ctx.capabilities.canNews,
    canNews: ctx.capabilities.canNews,
    twoFactorEnabled: Boolean(ctx.user.twoFactorEnabled),
    canWrite: ctx.capabilities.canWrite,
    canOpinion: ctx.capabilities.canOpinion,
  };
  if (ctx.capabilities.canNews) {
    try {
      const prefs = await import("../services/editorialPushPrefsService");
      const holdService = await import("../services/publishHoldService");
      const [target, desk, canApproveHolds] = await Promise.all([
        prefs.getEditorialPushTarget(ctx.user.id),
        prefs.usersWithActiveDesk([ctx.user.id]),
        holdService.canApprovePublishHolds(ctx.user.id),
      ]);
      me.pushTarget = target;
      me.hasDesk = desk.has(ctx.user.id);
      me.canApproveHolds = canApproveHolds;
    } catch (error) {
      console.error("[MobileEditorial] push target lookup failed:", error);
    }
  }
  res.json(me);
});

// أين يصل إشعار «خبر جديد / طلب تعديل» للمحرر: تلقائي، تطبيق سبق، مكتب سبق، الاثنان (12-07).
router.put("/push-target", auth, writeLimiter, async (req: EditorialRequest, res) => {
  if (!req.staffAuth!.capabilities.canNews) {
    return sendError(res, 403, { code: "forbidden", message: "هذا الإعداد للمحررين" });
  }
  const target = (req.body as { target?: unknown } | undefined)?.target;
  if (!isEditorialPushTarget(target)) {
    return sendError(res, 400, { code: "validation_error", message: "اختيار غير معروف" });
  }
  try {
    const prefs = await import("../services/editorialPushPrefsService");
    const saved = await prefs.setEditorialPushTarget(req.staffAuth!.user.id, target);
    await audit(req, {
      action: "mobile_editorial.push_target.update",
      entityType: "user",
      entityId: req.staffAuth!.user.id,
      newValue: { target: saved },
    });
    res.json({ pushTarget: saved });
  } catch (error) {
    console.error("[MobileEditorial] push target save failed:", error);
    sendError(res, 500, { code: "server_error", message: "تعذر حفظ الاختيار" });
  }
});

// ── المراسل ────────────────────────────────────────────────────────────

// «أداء أخباري» / «أدائي»: كل الأرقام في طلب واحد (2026-10-31).
router.get("/performance", auth, owner, async (req: EditorialRequest, res) => {
  const parsed = performanceQuerySchema.safeParse(req.query);
  if (!parsed.success) return sendError(res, 400, { code: "validation_error", message: "فترة غير معروفة" });
  const caps = req.staffAuth!.capabilities;
  const role = caps.canWrite && !caps.canReport && !caps.canNews ? "writer" : "reporter";
  try {
    res.json(await getContributorPerformance({ userId: req.staffAuth!.user.id, role, period: parsed.data.period }));
  } catch (error) {
    console.error("[MobileEditorial] performance failed:", error);
    sendError(res, 500, { code: "server_error", message: "تعذر تحميل الأداء" });
  }
});

router.get("/my-news", auth, reporter, async (req: EditorialRequest, res) => {
  const parsed = myNewsQuerySchema.safeParse(req.query);
  if (!parsed.success) return sendError(res, 400, { code: "validation_error", message: "فلتر غير معروف" });
  try {
    res.json(await getMyNewsBoard({ userId: req.staffAuth!.user.id, filter: parsed.data.filter }));
  } catch (error) {
    console.error("[MobileEditorial] my-news failed:", error);
    sendError(res, 500, { code: "server_error", message: "تعذر تحميل أخبارك" });
  }
});

router.get("/edit-requests/context/:articleId", auth, owner, requireId("articleId"), async (req: EditorialRequest, res) => {
  try {
    const result = await (await editRequests()).getEditRequestContext(req.params.articleId, req.staffAuth!.user.id);
    if (!result.ok) return sendError(res, result.status, { code: failCode(result.status), message: result.message });
    res.json(result);
  } catch (error) {
    console.error("[MobileEditorial] edit-request context failed:", error);
    sendError(res, 500, { code: "server_error", message: "تعذر تحميل الخبر" });
  }
});

router.post("/edit-requests", auth, owner, writeLimiter, async (req: EditorialRequest, res) => {
  const parsed = parseEditRequestInput(req.body);
  if (!parsed.ok) return sendError(res, 400, { code: "validation_error", message: parsed.message });
  try {
    const result = await (await editRequests()).createEditRequest(parsed.value, req.staffAuth!.user.id);
    if (!result.ok) return sendError(res, result.status, { code: failCode(result.status), message: result.message });
    await audit(req, {
      action: "mobile_editorial.edit_request.create",
      entityType: "article_edit_request",
      entityId: String((result as { request?: { id?: string } }).request?.id ?? ""),
      newValue: { articleId: parsed.value.articleId, urgent: parsed.value.urgent },
    });
    res.status(201).json({ ok: true, request: (result as { request?: unknown }).request ?? null });
  } catch (error) {
    console.error("[MobileEditorial] edit-request create failed:", error);
    sendError(res, 500, { code: "server_error", message: "تعذر إرسال الطلب" });
  }
});

router.post("/edit-requests/:id/cancel", auth, owner, requireId("id"), writeLimiter, async (req: EditorialRequest, res) => {
  try {
    const result = await (await editRequests()).cancelEditRequest(req.params.id, req.staffAuth!.user.id);
    if (!result.ok) return sendError(res, result.status, { code: failCode(result.status), message: result.message });
    await audit(req, { action: "mobile_editorial.edit_request.cancel", entityType: "article_edit_request", entityId: req.params.id });
    res.json({ ok: true });
  } catch (error) {
    console.error("[MobileEditorial] edit-request cancel failed:", error);
    sendError(res, 500, { code: "server_error", message: "تعذر إلغاء الطلب" });
  }
});

// ── المشرف: نفس مسارات «الأخبار» في «مكتب سبق» (/news/*، articles.publish) ──

// ── أدوات المدير (المرحلة ٥، 12-07) ───────────────────────────────────

const requireNewsEditor = (req: EditorialRequest, res: Response, next: NextFunction) => {
  if (!req.staffAuth?.capabilities.canNews) {
    return sendError(res, 403, { code: "forbidden", message: "هذه اللوحة للمحررين" });
  }
  return next();
};
const newsEditor = requireNewsEditor as unknown as RequestHandler;
const holds = () => import("../services/publishHoldService");
const manager = () => import("../services/mobileEditorialManagerService");

function sendServiceError(res: Response, error: unknown, label: string): void {
  const status = (error as { status?: unknown })?.status;
  const name = (error as { name?: unknown })?.name;
  if (typeof status === "number" && (name === "PublishHoldError" || name === "MobileManagerError")) {
    return sendError(res, status, { code: failCode(status), message: (error as Error).message });
  }
  console.error(`[MobileEditorial] ${label}:`, error);
  sendError(res, 500, { code: "server_error", message: "تعذر تنفيذ الطلب الآن" });
}

// «أخبار محجوزة»: طُلب نشرها وفيها كلمة محظورة. يراها كل محرر، ويقرر من يملك الاعتماد.
router.get("/holds", auth, newsEditor, async (req: EditorialRequest, res) => {
  try {
    const service = await holds();
    const [canApprove, board] = await Promise.all([
      service.canApprovePublishHolds(req.staffAuth!.user.id),
      service.listPublishHolds(),
    ]);
    res.json({ canApprove, pending: board.pending, recent: canApprove ? board.recent : [] });
  } catch (error) {
    sendServiceError(res, error, "holds list failed");
  }
});

const requireHoldApprover = async (req: EditorialRequest, res: Response, next: NextFunction) => {
  try {
    if (!(await (await holds()).canApprovePublishHolds(req.staffAuth!.user.id))) {
      return sendError(res, 403, { code: "forbidden", message: "اعتماد الأخبار المحجوزة لرئيس التحرير ومن مُنح صلاحيته" });
    }
    return next();
  } catch (error) {
    return sendServiceError(res, error, "holds permission failed");
  }
};
const holdApprover = requireHoldApprover as unknown as RequestHandler;

router.post("/holds/:id/decide", auth, holdApprover, requireId("id"), writeLimiter, async (req: EditorialRequest, res) => {
  const ctx = req.staffAuth!;
  const action = (req.body as { action?: unknown } | undefined)?.action;
  try {
    const hold = await (await holds()).decidePublishHold(req.params.id, { id: ctx.user.id, name: ctx.user.name }, action);
    await audit(req, {
      action: "mobile_editorial.publish_hold.decide",
      entityType: "article",
      entityId: hold.articleId,
      newValue: { holdId: hold.id, action },
    });
    res.json({ hold });
  } catch (error) {
    sendServiceError(res, error, "hold decide failed");
  }
});

router.post("/holds/:id/return", auth, holdApprover, requireId("id"), writeLimiter, async (req: EditorialRequest, res) => {
  const ctx = req.staffAuth!;
  try {
    const hold = await (await holds()).returnPublishHold(req.params.id, ctx.user.id, (req.body as { note?: unknown } | undefined)?.note);
    await audit(req, {
      action: "mobile_editorial.publish_hold.return",
      entityType: "article",
      entityId: hold.articleId,
      newValue: { holdId: hold.id, note: hold.returnNote },
    });
    res.json({ hold });
  } catch (error) {
    sendServiceError(res, error, "hold return failed");
  }
});

// أرقام «اليوم» وصندوق الإدارة للوحة المشرف (تصوّر 12-07). الصندوق لمسؤول المنصة وحده.
const PLATFORM_ADMIN_ROLES = new Set(["admin", "system_admin", "system.admin", "superadmin"]);
router.get("/summary", auth, newsEditor, async (req: EditorialRequest, res) => {
  try {
    const ctx = req.staffAuth!;
    const isPlatformAdmin = [...ctx.roles, ctx.user.role ?? ""].some((r) => PLATFORM_ADMIN_ROLES.has(r));
    res.json(await (await manager()).getAdminSummary(isPlatformAdmin));
  } catch (error) {
    sendServiceError(res, error, "summary failed");
  }
});

// «المنشور»: آخر ٤٨ ساعة، مع عاجل / مميز / إخفاء من الرئيسية حسب صلاحية المستخدم.
router.get("/published", auth, newsEditor, async (req: EditorialRequest, res) => {
  try {
    res.json(await (await manager()).getPublishedBoard(req.staffAuth!.user.id));
  } catch (error) {
    sendServiceError(res, error, "published list failed");
  }
});

router.post("/published/:id/action", auth, newsEditor, requireId("id"), writeLimiter, async (req: EditorialRequest, res) => {
  const action = (req.body as { action?: unknown } | undefined)?.action;
  if (!isMobilePublishedAction(action)) {
    return sendError(res, 400, { code: "validation_error", message: "إجراء غير معروف" });
  }
  try {
    const result = await (await manager()).applyPublishedAction({ userId: req.staffAuth!.user.id, articleId: req.params.id, action });
    await audit(req, {
      action: `mobile_editorial.published.${action}`,
      entityType: "article",
      entityId: req.params.id,
      oldValue: result.before,
      newValue: result.after,
    });
    res.json({ item: result.after });
  } catch (error) {
    sendServiceError(res, error, "published action failed");
  }
});

registerStaffNewsRoutes(router, { requireStaffAuth: auth, sendError, audit });
// مقالات الرأي بانتظار التحرير (المرحلة ٥ب): خدمات تبويب «الرأي» في «مكتب سبق».
registerMobileOpinionRoutes(router, { auth, writeLimiter, sendError, audit });

export default router;
