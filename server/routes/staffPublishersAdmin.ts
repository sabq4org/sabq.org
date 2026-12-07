// تطبيق «ناشرو سبق» — إدارة الوكالة وأرشيف الأخبار (2026-12-07).
// /api/v1/staff/publishers/agencies/:id/manage|credits|members|editors و /publishers/news.
// الأرشيف لمن يملك الاطلاع، والإدارة كلها للمدير فقط (مثل requireRole('admin')
// على مسارات الويب نفسها). HTTP فقط؛ المنطق في services/staffPublishersAdminService.ts.
// التوثيق: docs/systems/editorial/STAFF_APP_API.md § الناشرون.

import type { NextFunction, Request, RequestHandler, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import type { StaffAppErrorBody, StaffAppErrorCode } from "@shared/staffApp";
import {
  staffPublisherCreditCreateSchema,
  staffPublisherCreditUpdateSchema,
  staffPublisherEditorGrantSchema,
  staffPublisherMemberAddSchema,
  staffPublisherNewsQuerySchema,
  staffPublisherUpdateSchema,
} from "@shared/staffPublishersAdmin";
import type { StaffAuthContext } from "../services/staffAppService";
import { StaffPublishersError } from "../services/staffPublishersService";
import {
  addStaffPublisherCredit,
  getStaffPublisherManage,
  listStaffPublisherNews,
  updateStaffPublisher,
  updateStaffPublisherCredit,
} from "../services/staffPublishersAdminService";
import {
  addPublisherMemberByEmail,
  createPublisherMember,
  removePublisherMember,
} from "../services/publisherPortalService";
import {
  PublisherAccessNotReadyError,
  grantPublisherEditor,
  revokePublisherEditor,
  searchEditorCandidates,
} from "../services/publisherOnBehalfService";

type StaffRequest = Request & { staffAuth?: StaffAuthContext };

export interface StaffPublishersAdminRouteDeps {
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

export function registerStaffPublishersAdminRoutes(router: Router, deps: StaffPublishersAdminRouteDeps): void {
  const { requireStaffAuth, sendError, audit } = deps;

  const requireView = (req: StaffRequest, res: Response, next: NextFunction) => {
    if (!req.staffAuth?.capabilities.canPublishers?.view) {
      return sendError(res, 403, { code: "forbidden", message: "قسم الناشرين لمن يملك صلاحية إدارة الناشرين" });
    }
    return next();
  };

  const requireDecide = (req: StaffRequest, res: Response, next: NextFunction) => {
    if (!req.staffAuth?.capabilities.canPublishers?.decide) {
      return sendError(res, 403, { code: "forbidden", message: "إدارة الوكالات للمدير فقط" });
    }
    return next();
  };

  const requireIds = (req: Request, res: Response, next: NextFunction) => {
    for (const key of ["id", "creditId", "userId"]) {
      const value = req.params[key];
      if (value !== undefined && !ID_PATTERN.test(String(value))) {
        return sendError(res, 400, { code: "validation_error", message: "معرّف غير صالح" });
      }
    }
    return next();
  };

  const actionLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: () => Number(process.env.STAFF_APP_PUBLISHERS_RATE_LIMIT) || 60,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
    keyGenerator: (req) => `staff-app-publishers-admin:${(req as StaffRequest).staffAuth?.user.id ?? "anonymous"}`,
    handler: (_req, res) =>
      sendError(res, 429, { code: "rate_limited", message: "محاولات كثيرة خلال فترة قصيرة؛ انتظر قليلاً" }),
  });

  const codeFor = (status: number): StaffAppErrorCode =>
    status === 404 ? "not_found" : status === 409 ? "conflict" : status === 503 ? "server_error" : "validation_error";

  const handle = (res: Response, error: unknown, fallback: string) => {
    if (error instanceof StaffPublishersError) {
      return sendError(res, error.status, { code: error.code, message: error.message });
    }
    if (error instanceof PublisherAccessNotReadyError) {
      return sendError(res, 503, { code: "server_error", message: "قائمة محرري سبق غير جاهزة على الخادم بعد" });
    }
    if (error && typeof error === "object" && (error as { name?: string }).name === "ZodError") {
      const issue = (error as { issues?: Array<{ message?: string }> }).issues?.[0]?.message;
      return sendError(res, 400, { code: "validation_error", message: issue ?? "مدخلات غير صالحة" });
    }
    console.error("[StaffApp publishers admin]", fallback, error);
    return sendError(res, 500, { code: "server_error", message: fallback });
  };

  const parse = <T>(
    res: Response,
    schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: any } },
    value: unknown,
  ): T | null => {
    const parsed = schema.safeParse(value ?? {});
    if (!parsed.success) {
      sendError(res, 400, { code: "validation_error", message: parsed.error.issues?.[0]?.message ?? "مدخلات غير صالحة" });
      return null;
    }
    return parsed.data;
  };

  const actor = (req: StaffRequest) => req.staffAuth!.user.id;
  const decide = [requireStaffAuth, requireView, requireDecide, requireIds] as const;

  // ── أرشيف الأخبار (اطلاع) ─────────────────────────────────────────

  router.get("/publishers/news", requireStaffAuth, requireView, async (req: StaffRequest, res: Response) => {
    const query = parse(res, staffPublisherNewsQuerySchema, req.query);
    if (!query) return;
    try {
      res.json(await listStaffPublisherNews(query));
    } catch (error) {
      handle(res, error, "تعذر تحميل الأخبار");
    }
  });

  // ── ملف الإدارة ───────────────────────────────────────────────────

  router.get("/publishers/agencies/:id/manage", ...decide, async (req: StaffRequest, res: Response) => {
    try {
      res.json(await getStaffPublisherManage(req.params.id));
    } catch (error) {
      handle(res, error, "تعذر تحميل إدارة الوكالة");
    }
  });

  // تعديل البيانات، نمط التغريدات، التعليق والتفعيل: نفس PATCH /api/admin/publishers/:id.
  router.patch("/publishers/agencies/:id", ...decide, actionLimiter, async (req: StaffRequest, res: Response) => {
    const body = parse(res, staffPublisherUpdateSchema, req.body);
    if (!body) return;
    try {
      const { oldValue } = await updateStaffPublisher(req.params.id, body);
      await audit(req, {
        action: "isActive" in body && Object.keys(body).length === 1 ? (body.isActive ? "activate" : "suspend") : "update",
        entityType: "publisher",
        entityId: req.params.id,
        oldValue,
        newValue: body,
      });
      const message =
        body.isActive === false && Object.keys(body).length === 1
          ? "عُلقت الوكالة: لن يدخل أعضاؤها البوابة ولن تصلها تنبيهات"
          : body.isActive === true && Object.keys(body).length === 1
            ? "عادت الوكالة نشطة"
            : "حُفظت التغييرات";
      res.json({ message, manage: await getStaffPublisherManage(req.params.id) });
    } catch (error) {
      handle(res, error, "تعذر حفظ التغييرات");
    }
  });

  // ── الباقات ───────────────────────────────────────────────────────

  router.post("/publishers/agencies/:id/credits", ...decide, actionLimiter, async (req: StaffRequest, res: Response) => {
    const body = parse(res, staffPublisherCreditCreateSchema, req.body);
    if (!body) return;
    try {
      const credit = await addStaffPublisherCredit(req.params.id, body);
      await audit(req, {
        action: "create",
        entityType: "publisher_credit",
        entityId: credit.id,
        newValue: { publisherId: req.params.id, ...body },
      });
      res.status(201).json({ message: "أُضيفت الباقة", credit });
    } catch (error) {
      handle(res, error, "تعذر إضافة الباقة");
    }
  });

  router.patch(
    "/publishers/agencies/:id/credits/:creditId",
    ...decide,
    actionLimiter,
    async (req: StaffRequest, res: Response) => {
      const body = parse(res, staffPublisherCreditUpdateSchema, req.body);
      if (!body) return;
      try {
        const { credit, before } = await updateStaffPublisherCredit(req.params.id, req.params.creditId, body);
        await audit(req, {
          action: body.isActive === false ? "deactivate" : "update",
          entityType: "publisher_credit",
          entityId: credit.id,
          oldValue: { expiryDate: before.expiryDate?.toISOString() ?? null, isActive: before.isActive },
          newValue: body,
        });
        res.json({ message: body.isActive === false ? "عُطلت الباقة" : "عُدّل تاريخ الانتهاء", credit });
      } catch (error) {
        handle(res, error, "تعذر تعديل الباقة");
      }
    },
  );

  // ── موظفو الوكالة ─────────────────────────────────────────────────

  router.post("/publishers/agencies/:id/members", ...decide, actionLimiter, async (req: StaffRequest, res: Response) => {
    const body = parse(res, staffPublisherMemberAddSchema, req.body);
    if (!body) return;
    try {
      const result =
        body.mode === "link"
          ? await addPublisherMemberByEmail(req.params.id, body.email)
          : await createPublisherMember(req.params.id, body);
      if (!result.ok) return sendError(res, result.status, { code: codeFor(result.status), message: result.message });
      await audit(req, {
        action: body.mode === "link" ? "member_link" : "member_create",
        entityType: "publisher",
        entityId: req.params.id,
        extraMetadata: { mode: body.mode },
      });
      res.status(201).json({ message: result.message });
    } catch (error) {
      handle(res, error, "تعذر إضافة الموظف");
    }
  });

  router.delete(
    "/publishers/agencies/:id/members/:userId",
    ...decide,
    actionLimiter,
    async (req: StaffRequest, res: Response) => {
      try {
        const result = await removePublisherMember(req.params.id, req.params.userId);
        if (!result.ok) return sendError(res, result.status, { code: codeFor(result.status), message: result.message });
        await audit(req, {
          action: "member_unlink",
          entityType: "publisher",
          entityId: req.params.id,
          extraMetadata: { userId: req.params.userId },
        });
        res.json({ message: result.message });
      } catch (error) {
        handle(res, error, "تعذر فك ربط الموظف");
      }
    },
  );

  // ── محررو سبق للوكالة ─────────────────────────────────────────────

  router.get("/publishers/agencies/:id/editor-candidates", ...decide, async (req: StaffRequest, res: Response) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
    try {
      const candidates = await searchEditorCandidates(req.params.id, q);
      res.json({
        candidates: candidates.map((c) => ({ id: c.id, name: c.name, role: c.role, alreadyAdded: c.alreadyAdded })),
      });
    } catch (error) {
      handle(res, error, "تعذر البحث");
    }
  });

  router.post("/publishers/agencies/:id/editors", ...decide, actionLimiter, async (req: StaffRequest, res: Response) => {
    const body = parse(res, staffPublisherEditorGrantSchema, req.body);
    if (!body) return;
    try {
      const result = await grantPublisherEditor(req.params.id, body.userId, actor(req));
      if (!result.ok) return sendError(res, result.status, { code: codeFor(result.status), message: result.message });
      await audit(req, {
        action: "editor_grant",
        entityType: "publisher",
        entityId: req.params.id,
        extraMetadata: { userId: body.userId },
      });
      res.status(201).json({ message: result.message });
    } catch (error) {
      handle(res, error, "تعذر إضافة الزميل");
    }
  });

  router.delete(
    "/publishers/agencies/:id/editors/:userId",
    ...decide,
    actionLimiter,
    async (req: StaffRequest, res: Response) => {
      try {
        const result = await revokePublisherEditor(req.params.id, req.params.userId);
        if (!result.ok) return sendError(res, result.status, { code: codeFor(result.status), message: result.message });
        await audit(req, {
          action: "editor_revoke",
          entityType: "publisher",
          entityId: req.params.id,
          extraMetadata: { userId: req.params.userId },
        });
        res.json({ message: result.message });
      } catch (error) {
        handle(res, error, "تعذر إزالة الزميل");
      }
    },
  );
}
