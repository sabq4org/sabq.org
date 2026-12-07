// «بانتظار قرارك» في «مكتب سبق» — /api/v1/staff/holds* (12-07).
// أخبار طُلب نشرها وفيها كلمة محظورة، فحُفظت مسودة تنتظر رئيس التحرير.
// يراها من يملك تبويب الأخبار، ويقرر فيها من يملك articles.approve_held (أو «*»).
// المنطق كله في services/publishHoldService.ts، وهو نفسه في لوحة الويب وتطبيق «سبق».
// التوثيق: docs/systems/editorial/STAFF_APP_API.md § الأخبار المحجوزة.

import type { NextFunction, Request, RequestHandler, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import type { StaffAppErrorBody } from "@shared/staffApp";
import type { StaffAuthContext } from "../services/staffAppService";

type StaffRequest = Request & { staffAuth?: StaffAuthContext };

export interface StaffPublishHoldsRouteDeps {
  requireStaffAuth: RequestHandler;
  sendError: (res: Response, status: number, body: StaffAppErrorBody) => void;
  audit: (
    req: StaffRequest,
    entry: { action: string; entityType: string; entityId: string; newValue?: Record<string, unknown> },
  ) => Promise<void>;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const holds = () => import("../services/publishHoldService");

function failCode(status: number): StaffAppErrorBody["code"] {
  return status === 404 ? "not_found" : status === 403 ? "forbidden" : status === 400 ? "validation_error" : "conflict";
}

export function registerStaffPublishHoldsRoutes(router: Router, deps: StaffPublishHoldsRouteDeps): void {
  const { requireStaffAuth, sendError, audit } = deps;

  const fail = (res: Response, error: unknown, label: string) => {
    const status = (error as { status?: unknown })?.status;
    if (typeof status === "number" && (error as { name?: unknown })?.name === "PublishHoldError") {
      return sendError(res, status, { code: failCode(status), message: (error as Error).message });
    }
    console.error(`[StaffHolds] ${label}:`, error);
    return sendError(res, 500, { code: "server_error", message: "تعذر تنفيذ الطلب الآن" });
  };

  const requireNews = (req: StaffRequest, res: Response, next: NextFunction) => {
    if (!req.staffAuth?.capabilities.canNews) {
      return sendError(res, 403, { code: "forbidden", message: "الأخبار المحجوزة لمن يملك صلاحية النشر" });
    }
    return next();
  };

  const requireApprover = async (req: StaffRequest, res: Response, next: NextFunction) => {
    try {
      if (!(await (await holds()).canApprovePublishHolds(req.staffAuth?.user.id))) {
        return sendError(res, 403, { code: "forbidden", message: "اعتماد الأخبار المحجوزة لرئيس التحرير ومن مُنح صلاحيته" });
      }
      return next();
    } catch (error) {
      return fail(res, error, "permission check failed");
    }
  };

  const requireId = (req: Request, res: Response, next: NextFunction) => {
    if (!ID_PATTERN.test(String(req.params.id || ""))) {
      return sendError(res, 400, { code: "validation_error", message: "معرّف غير صالح" });
    }
    return next();
  };

  const limiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: () => Number(process.env.STAFF_APP_NEWS_RATE_LIMIT) || 60,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
    keyGenerator: (req) => `staff-holds:${(req as StaffRequest).staffAuth?.user.id ?? "anon"}`,
    handler: (_req, res) => sendError(res, 429, { code: "rate_limited", message: "طلبات كثيرة خلال فترة قصيرة؛ انتظر قليلًا" }),
  });

  const news = requireNews as unknown as RequestHandler;
  const approver = requireApprover as unknown as RequestHandler;

  router.get("/holds", requireStaffAuth, news, async (req: StaffRequest, res: Response) => {
    try {
      const service = await holds();
      const [canApprove, board] = await Promise.all([
        service.canApprovePublishHolds(req.staffAuth!.user.id),
        service.listPublishHolds(),
      ]);
      res.set("Cache-Control", "private, no-store");
      // مقال الرأي لا يُقرر من المكتب (مساره المحرر)، فلا يظهر هنا.
      const pending = board.pending.filter((hold) => hold.language === "ar" && !(hold as { isOpinion?: boolean }).isOpinion);
      res.json({ canApprove, pending });
    } catch (error) {
      fail(res, error, "list failed");
    }
  });

  router.post("/holds/:id/decide", requireStaffAuth, news, approver, requireId, limiter, async (req: StaffRequest, res: Response) => {
    const ctx = req.staffAuth!;
    const action = (req.body as { action?: unknown } | undefined)?.action;
    try {
      const hold = await (await holds()).decidePublishHold(req.params.id, { id: ctx.user.id, name: ctx.user.name }, action);
      await audit(req, {
        action: "staff_app.publish_hold.decide",
        entityType: "article",
        entityId: hold.articleId,
        newValue: { holdId: hold.id, action },
      });
      res.json({ hold });
    } catch (error) {
      fail(res, error, "decide failed");
    }
  });

  router.post("/holds/:id/return", requireStaffAuth, news, approver, requireId, limiter, async (req: StaffRequest, res: Response) => {
    const ctx = req.staffAuth!;
    try {
      const hold = await (await holds()).returnPublishHold(req.params.id, ctx.user.id, (req.body as { note?: unknown } | undefined)?.note);
      await audit(req, {
        action: "staff_app.publish_hold.return",
        entityType: "article",
        entityId: hold.articleId,
        newValue: { holdId: hold.id, note: hold.returnNote },
      });
      res.json({ hold });
    } catch (error) {
      fail(res, error, "return failed");
    }
  });
}
