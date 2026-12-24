// تطبيق «ناشرو سبق» (iOS) — /api/v1/staff/publishers/* (2026-12-05).
// قسم الناشرين لموظفي سبق: الطابور، التعميد والإعادة، الوكالات، الطلبات
// والانضمام والتجديد. القراءة لمن يملك publishers.manage أو articles.review
// (مثل لوحة الويب)، والقرارات للمدير فقط (مثل /api/admin/publishers/articles/:id/approve).
// التغريدات تمر بمسارات /social/:id القائمة في المكتب.
// HTTP فقط؛ المنطق في services/staffPublishersService.ts (ADR-001).
// التوثيق: docs/systems/editorial/STAFF_APP_API.md § الناشرون.

import type { NextFunction, Request, RequestHandler, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import type { StaffAppErrorBody } from "@shared/staffApp";
import {
  staffPublisherApplicationRejectSchema,
  staffPublisherOfferSchema,
  staffPublisherRequestRejectSchema,
  staffPublisherReturnSchema,
  staffPublishersPushPrefsSchema,
} from "@shared/staffPublishers";
import { approvePublisherApplicationSchema } from "@shared/publisherApplications";
import type { StaffAuthContext } from "../services/staffAppService";
import {
  StaffPublishersError,
  approveStaffPublisherArticle,
  getStaffPublisherArticle,
  getStaffPublisherDetail,
  getStaffPublishersHome,
  getStaffPublishersQueuePage,
  listStaffPublisherAgencies,
  listStaffPublisherHistory,
  listStaffPublisherRequests,
  returnStaffPublisherArticle,
} from "../services/staffPublishersService";
import { getPublishersPushPrefs, savePublishersPushPrefs } from "../services/publishersAppPushService";
import { loadAgencyPulses, loadDailyThisMonth } from "../services/staffPublisherPulse";
import { notifyPublisherMembers, resolvePublisherRequest } from "../services/publisherPortalService";
import { activateRenewal, sendRenewalOffer } from "../services/publisherRenewalService";
import {
  PublisherApplicationError,
  approvePublisherApplication,
  rejectPublisherApplication,
} from "../services/publisherApplicationService";
import {
  sendPublisherApplicationApproved,
  sendPublisherApplicationRejected,
} from "../services/publisherApplicationEmails";

type StaffRequest = Request & { staffAuth?: StaffAuthContext };

export interface StaffPublishersRouteDeps {
  requireStaffAuth: RequestHandler;
  sendError: (res: Response, status: number, body: StaffAppErrorBody) => unknown;
  audit: (
    req: StaffRequest,
    entry: {
      action: string;
      entityType: string;
      entityId: string;
      oldValue?: Record<string, unknown>;
      newValue?: Record<string, unknown>;
      extraMetadata?: Record<string, unknown>;
    },
  ) => Promise<void>;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function registerStaffPublishersRoutes(router: Router, deps: StaffPublishersRouteDeps): void {
  const { requireStaffAuth, sendError, audit } = deps;

  const requireView = (req: StaffRequest, res: Response, next: NextFunction) => {
    if (!req.staffAuth?.capabilities.canPublishers?.view) {
      return sendError(res, 403, { code: "forbidden", message: "قسم الناشرين لمن يملك صلاحية إدارة الناشرين" });
    }
    return next();
  };

  const requireDecide = (req: StaffRequest, res: Response, next: NextFunction) => {
    if (!req.staffAuth?.capabilities.canPublishers?.decide) {
      return sendError(res, 403, { code: "forbidden", message: "القرار في قسم الناشرين للمدير فقط" });
    }
    return next();
  };

  const requireId = (req: Request, res: Response, next: NextFunction) => {
    if (!ID_PATTERN.test(String(req.params.id || ""))) {
      return sendError(res, 400, { code: "validation_error", message: "معرّف غير صالح" });
    }
    return next();
  };

  const optionalTargetId = (req: Request, res: Response): string | undefined | null => {
    if (req.query.targetId === undefined) return undefined;
    const targetId = typeof req.query.targetId === "string" ? req.query.targetId : "";
    if (!ID_PATTERN.test(targetId)) {
      sendError(res, 400, { code: "validation_error", message: "معرّف الهدف غير صالح" });
      return null;
    }
    return targetId;
  };

  const actionLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: () => Number(process.env.STAFF_APP_PUBLISHERS_RATE_LIMIT) || 60,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
    keyGenerator: (req) => `staff-app-publishers:${(req as StaffRequest).staffAuth?.user.id ?? "anonymous"}`,
    handler: (_req, res) =>
      sendError(res, 429, { code: "rate_limited", message: "محاولات كثيرة خلال فترة قصيرة؛ انتظر قليلاً" }),
  });

  const handle = (res: Response, error: unknown, fallback: string) => {
    if (error instanceof StaffPublishersError) {
      return sendError(res, error.status, { code: error.code, message: error.message });
    }
    if (error instanceof PublisherApplicationError) {
      const code = error.status === 404 ? "not_found" : error.status === 409 ? "conflict" : "validation_error";
      return sendError(res, error.status, { code, message: error.message });
    }
    console.error("[StaffApp publishers]", fallback, error);
    return sendError(res, 500, { code: "server_error", message: fallback });
  };

  const parseBody = <T>(
    res: Response,
    schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues?: ReadonlyArray<{ message?: string }> } } },
    body: unknown,
  ): T | null => {
    const parsed = schema.safeParse(body ?? {});
    if (!parsed.success) {
      sendError(res, 400, {
        code: "validation_error",
        message: parsed.error.issues?.[0]?.message ?? "مدخلات غير صالحة",
      });
      return null;
    }
    return parsed.data;
  };

  const resultError = (res: Response, result: { status: number; message: string }) =>
    sendError(res, result.status, {
      code: result.status === 404 ? "not_found" : result.status === 409 ? "conflict" : "validation_error",
      message: result.message,
    });

  const actor = (req: StaffRequest) => req.staffAuth!.user.id;

  // ── مفاتيح الإشعارات («حسابي») ────────────────────────────────────

  router.get("/publishers/prefs", requireStaffAuth, requireView, async (req: StaffRequest, res: Response) => {
    try {
      res.json({ prefs: await getPublishersPushPrefs(actor(req)) });
    } catch (error) {
      handle(res, error, "تعذر تحميل إعدادات الإشعارات");
    }
  });

  router.put("/publishers/prefs", requireStaffAuth, requireView, actionLimiter, async (req: StaffRequest, res: Response) => {
    const body = parseBody(res, staffPublishersPushPrefsSchema, req.body);
    if (!body) return;
    try {
      res.json({ prefs: await savePublishersPushPrefs(actor(req), body) });
    } catch (error) {
      handle(res, error, "تعذر حفظ إعدادات الإشعارات");
    }
  });

  // ── القراءة ───────────────────────────────────────────────────────

  router.get("/publishers/home", requireStaffAuth, requireView, async (_req: StaffRequest, res: Response) => {
    try {
      res.json(await getStaffPublishersHome());
    } catch (error) {
      handle(res, error, "تعذر تحميل طابور الناشرين");
    }
  });

  // قراءة إضافية bounded للطابور؛ تبقى /home متوافقة مع الإصدارات القديمة.
  router.get("/publishers/queue", requireStaffAuth, requireView, async (req: StaffRequest, res: Response) => {
    const { kind } = req.query;
    if ((kind !== undefined && kind !== "tweet") ||
        (req.query.limit !== undefined && typeof req.query.limit !== "string") ||
        (req.query.cursor !== undefined && typeof req.query.cursor !== "string")) {
      return sendError(res, 400, { code: "validation_error", message: "خيارات الطابور غير صالحة" });
    }
    const rawLimit = typeof req.query.limit === "string" ? req.query.limit : undefined;
    const rawCursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
    if (rawLimit !== undefined && !/^\d+$/.test(rawLimit)) {
      return sendError(res, 400, { code: "validation_error", message: "limit يجب أن يكون رقمًا صحيحًا" });
    }
    if (rawCursor !== undefined && (rawCursor.length === 0 || rawCursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(rawCursor))) {
      return sendError(res, 400, { code: "validation_error", message: "cursor غير صالح" });
    }
    const limit = rawLimit === undefined ? undefined : Number(rawLimit);
    if (limit !== undefined && (limit < 1 || limit > 50)) {
      return sendError(res, 400, { code: "validation_error", message: "limit بين 1 و50" });
    }
    try {
      res.json(await getStaffPublishersQueuePage({ limit, cursor: rawCursor, ...(kind === "tweet" ? { kind: "tweet" } : {}) }));
    } catch (error) {
      handle(res, error, "تعذر تحميل صفحة طابور الناشرين");
    }
  });

  router.get("/publishers/agencies", requireStaffAuth, requireView, async (_req: StaffRequest, res: Response) => {
    try {
      const agencies = await listStaffPublisherAgencies();
      // النبض إضافي: لو تعذر كله تعود القائمة كما كانت.
      const pulses = await loadAgencyPulses(agencies.map((a) => a.id)).catch(() => new Map());
      res.json({ agencies: agencies.map((a) => (pulses.has(a.id) ? { ...a, pulse: pulses.get(a.id) } : a)) });
    } catch (error) {
      handle(res, error, "تعذر تحميل الوكالات");
    }
  });

  router.get("/publishers/agencies/:id", requireStaffAuth, requireView, requireId, async (req: StaffRequest, res: Response) => {
    try {
      const [detail, daily] = await Promise.all([
        getStaffPublisherDetail(req.params.id),
        loadDailyThisMonth(req.params.id).catch(() => undefined),
      ]);
      res.json(daily ? { ...detail, stats: { ...detail.stats, dailyThisMonth: daily } } : detail);
    } catch (error) {
      handle(res, error, "تعذر تحميل ملف الوكالة");
    }
  });

  router.get("/publishers/articles/:id", requireStaffAuth, requireView, requireId, async (req: StaffRequest, res: Response) => {
    try {
      res.json(await getStaffPublisherArticle(req.params.id));
    } catch (error) {
      handle(res, error, "تعذر تحميل المادة");
    }
  });

  router.get("/publishers/requests/history", requireStaffAuth, requireView, async (req: StaffRequest, res: Response) => {
    const targetId = optionalTargetId(req, res);
    if (targetId === null) return;
    try {
      res.json(await listStaffPublisherHistory(targetId));
    } catch (error) {
      handle(res, error, "تعذر تحميل سجل الطلبات");
    }
  });

  router.get("/publishers/requests", requireStaffAuth, requireView, async (req: StaffRequest, res: Response) => {
    const targetId = optionalTargetId(req, res);
    if (targetId === null) return;
    try {
      res.json(await listStaffPublisherRequests(targetId));
    } catch (error) {
      handle(res, error, "تعذر تحميل الطلبات");
    }
  });

  // ── مواد الوكالات: تعميد أو إعادة ─────────────────────────────────

  router.post(
    "/publishers/articles/:id/approve",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      try {
        const { article, published } = await approveStaffPublisherArticle(req.params.id, actor(req));
        await audit(req, {
          action: "approve_publish",
          entityType: "publisher_article",
          entityId: article.id,
          oldValue: { status: article.status, publisherStatus: article.publisherStatus },
          newValue: { status: "published", publisherId: article.publisherId },
        });
        res.json({ message: "عُمّدت المادة ونُشرت", slug: published?.slug ?? article.slug });
      } catch (error) {
        handle(res, error, "تعذر تعميد المادة");
      }
    },
  );

  router.post(
    "/publishers/articles/:id/return",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      const body = parseBody(res, staffPublisherReturnSchema, req.body);
      if (!body) return;
      try {
        const { article, message } = await returnStaffPublisherArticle(req.params.id, actor(req), body.notes);
        await audit(req, {
          action: "request_changes",
          entityType: "publisher_article",
          entityId: article.id,
          newValue: { publisherStatus: "needs_changes" },
          extraMetadata: { notes: body.notes },
        });
        res.json({ message });
      } catch (error) {
        handle(res, error, "تعذر إعادة المادة");
      }
    },
  );

  // ── طلبات الوكالات (تجديد، تمديد، غيره) ───────────────────────────

  router.post(
    "/publishers/requests/:id/close",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      try {
        const closed = await resolvePublisherRequest(req.params.id, actor(req), "close");
        if (!closed) return sendError(res, 404, { code: "not_found", message: "الطلب غير موجود أو معالج بالفعل" });
        await audit(req, { action: "close", entityType: "publisher_request", entityId: req.params.id });
        res.json({ message: "أُغلق الطلب" });
      } catch (error) {
        handle(res, error, "تعذر إغلاق الطلب");
      }
    },
  );

  router.post(
    "/publishers/requests/:id/reject",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      const body = parseBody(res, staffPublisherRequestRejectSchema, req.body);
      if (!body) return;
      try {
        const rejected = await resolvePublisherRequest(req.params.id, actor(req), "reject", body.note);
        if (!rejected) return sendError(res, 404, { code: "not_found", message: "الطلب غير موجود أو معالج بالفعل" });
        await audit(req, { action: "reject", entityType: "publisher_request", entityId: req.params.id });
        res.json({ message: "رُفض الطلب وأُبلغت الوكالة" });
      } catch (error) {
        handle(res, error, "تعذر رفض الطلب");
      }
    },
  );

  router.post(
    "/publishers/requests/:id/offer",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      const body = parseBody(res, staffPublisherOfferSchema, req.body);
      if (!body) return;
      try {
        const result = await sendRenewalOffer(req.params.id, actor(req), body, { notifyMembers: notifyPublisherMembers });
        if (!result.ok) return resultError(res, result);
        await audit(req, {
          action: "renewal_offer",
          entityType: "publisher_request",
          entityId: req.params.id,
          newValue: { packageType: body.packageType, durationMonths: body.durationMonths },
        });
        res.json({ message: result.message });
      } catch (error) {
        handle(res, error, "تعذر إرسال العرض");
      }
    },
  );

  router.post(
    "/publishers/requests/:id/activate",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      try {
        const result = await activateRenewal(req.params.id, actor(req), { notifyMembers: notifyPublisherMembers });
        if (!result.ok) return resultError(res, result);
        await audit(req, { action: "renewal_activate", entityType: "publisher_request", entityId: req.params.id });
        res.json({ message: result.message });
      } catch (error) {
        handle(res, error, "تعذر تفعيل الباقة");
      }
    },
  );

  // ── طلبات الانضمام ────────────────────────────────────────────────

  router.post(
    "/publishers/applications/:id/approve",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      // Unknown keys are refused (REVIEW.md A4), without touching the web schema.
      const body = parseBody(res, approvePublisherApplicationSchema.strict(), req.body);
      if (!body) return;
      try {
        const result = await approvePublisherApplication(req.params.id, actor(req), body);
        // Approval is durable even when the provider refuses the welcome
        // email. Never put the temporary password or provider error in the
        // audit record; the boolean is enough for operators to follow up.
        let mailSent = false;
        try {
          const mail = await sendPublisherApplicationApproved(result.application, result.temporaryPassword, result.readerUpgraded);
          mailSent = Boolean(mail?.success);
        } catch {
          mailSent = false;
        }
        await audit(req, {
          action: "approve",
          entityType: "publisher_application",
          entityId: req.params.id,
          newValue: { status: "approved", publisherId: result.publisher.id, mailSent },
          extraMetadata: { mailSent, mailDelivery: mailSent ? "sent" : "failed" },
        });
        res.json({
          message: mailSent
            ? "قُبلت الوكالة وأُرسل بريد الترحيب إليها"
            : "قُبلت الوكالة، لكن تعذر إرسال البريد. يمكنك إعادة المحاولة من سجل الطلبات.",
          publisherId: result.publisher.id,
          mailSent,
        });
      } catch (error) {
        handle(res, error, "تعذر قبول الطلب");
      }
    },
  );

  router.post(
    "/publishers/applications/:id/reject",
    requireStaffAuth, requireView, requireDecide, requireId, actionLimiter,
    async (req: StaffRequest, res: Response) => {
      const body = parseBody(res, staffPublisherApplicationRejectSchema, req.body);
      if (!body) return;
      try {
        const application = await rejectPublisherApplication(req.params.id, actor(req), body.reason);
        await audit(req, {
          action: "reject",
          entityType: "publisher_application",
          entityId: req.params.id,
          newValue: { status: "rejected" },
        });
        await sendPublisherApplicationRejected(application, body.reason);
        res.json({ message: "أُبلغت الوكالة بالاعتذار" });
      } catch (error) {
        handle(res, error, "تعذر رفض الطلب");
      }
    },
  );
}
