// Independent reads and short-lived review presence for the publishers staff app.
import type { NextFunction, Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { StaffAuthContext } from "../services/staffAppService";
import { StaffPublishersError } from "../services/staffPublishersService";
import { getPublisherInsights } from "../services/staffPublisherInsights";
import { getPublisherReview, setPublisherPresence } from "../services/staffPublisherReview";
import { retryPublisherInvite } from "../services/staffPublisherInvite";
import type { StaffPublishersRouteDeps } from "./staffPublishers";

type StaffRequest = Request & { staffAuth?: StaffAuthContext };
const presence = z.object({ active: z.boolean() }).strict();

export function registerPublisherExtrasRoutes(router: Router, deps: StaffPublishersRouteDeps) {
  const { requireStaffAuth, sendError, audit } = deps;
  const requireView = (req: StaffRequest, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "private, no-store");
    if (!req.staffAuth?.capabilities.canPublishers?.view) {
      return sendError(res, 403, { code: "forbidden", message: "تحتاج صلاحية عرض الناشرين" });
    }
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(req.params.id)) {
      return sendError(res, 400, { code: "validation_error", message: "معرّف غير صالح" });
    }
    next();
  };
  const limit = rateLimit({
    windowMs: 60_000, limit: 45, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req: StaffRequest) => `publisher-review:${req.staffAuth!.user.id}`,
    handler: (_req, res) => sendError(res, 429, { code: "rate_limited", message: "انتظر قليلًا ثم حاول مجددًا" }),
  });

  const handle = (res: Response, error: unknown) => {
    if (error instanceof StaffPublishersError) {
      return sendError(res, error.status, { code: error.code, message: error.message });
    }
    console.error("[Staff publishers] extra data unavailable", error instanceof Error ? error.name : "unknown");
    return sendError(res, 500, { code: "server_error", message: "تعذر تحديث البيانات الإضافية" });
  };

  router.get("/publishers/agencies/:id/insights", requireStaffAuth, requireView, limit, async (req, res) => {
    try {
      const data = await getPublisherInsights(req.params.id);
      if (!data) return sendError(res, 404, { code: "not_found", message: "الوكالة غير موجودة" });
      res.json(data);
    } catch (error) { handle(res, error); }
  });
  router.get("/publishers/articles/:id/review", requireStaffAuth, requireView, limit, async (req, res) => {
    try {
      res.json(await getPublisherReview(req.params.id));
    } catch (error) { handle(res, error); }
  });
  router.post("/publishers/articles/:id/presence", requireStaffAuth, requireView, limit, async (req: StaffRequest, res) => {
    const result = presence.safeParse(req.body);
    if (!result.success) return sendError(res, 400, { code: "validation_error", message: "حالة الحضور غير صالحة" });
    try {
      const data = await setPublisherPresence(req.params.id, req.staffAuth!.user.id, result.data.active);
      await audit(req, { action: "publisher_review_presence", entityType: "publisher_article",
        entityId: req.params.id, newValue: { active: result.data.active } });
      res.json(data);
    } catch (error) { handle(res, error); }
  });

  const retryLimit = rateLimit({
    windowMs: 60_000, limit: 1, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => "publisher-invite:" + req.params.id,
    handler: (_req, res) => sendError(res, 429, { code: "rate_limited", message: "انتظر دقيقة قبل إعادة المحاولة" }),
  });
  router.post("/publishers/applications/:id/retry-invite", requireStaffAuth, requireView, limit,
    (req: StaffRequest, res, next) => {
      if (!req.staffAuth?.capabilities.canPublishers?.decide) {
        return sendError(res, 403, { code: "forbidden", message: "تحتاج صلاحية اعتماد طلب الانضمام" });
      }
      if (!z.object({}).strict().safeParse(req.body).success) {
        return sendError(res, 400, { code: "validation_error", message: "لا يُقبل تغيير بيانات الطلب" });
      }
      next();
    }, retryLimit, async (req, res) => {
      try {
        const mailSent = await retryPublisherInvite(req.params.id);
        await audit(req, { action: "publisher_invite_retry", entityType: "publisher_application",
          entityId: req.params.id, newValue: { mailSent } });
        res.json({ mailSent, message: mailSent ? "أُرسلت تعليمات الدخول إلى البريد المسجل" : "تعذر إرسال البريد. حاول لاحقًا." });
      } catch (error) { handle(res, error); }
    });
}
