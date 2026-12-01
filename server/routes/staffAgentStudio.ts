// «شبكة البوتات» في تطبيق «مكتب سبق» — /api/v1/staff/agent-studio/* (2026-12-01).
// نفس منطق استوديو البوتات على الويب (server/services/agentStudio)، بمصادقة الموظف (Bearer
// في التطبيق، وجلسة الويب في /api/desk) وصلاحيات agent_studio.* المحسوبة في canAgentStudio.
// حسابات الناشرين والقراء تصلها صلاحيات فارغة (isDeskExternalOnly، #2302) فتُرفض هنا.
// الإنشاء والتعديل والحذف والميزانيات وإيقاف الاستوديو كله تبقى في لوحة الويب.
// التوثيق: docs/systems/agent-studio/SYSTEM.md § تطبيق مكتب سبق.

import type { NextFunction, Request, RequestHandler, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { StaffAgentStudioCapabilities, StaffAppErrorBody } from "@shared/staffApp";
import { canSeeDeskAgents, type DeskAgentsResponse } from "@shared/deskAgents";
import { AGENT_CAPABILITIES, AGENT_MODELS, type AgentStudioOverview } from "@shared/agentStudio";
import type { StaffAuthContext } from "../services/staffAppService";

type StaffRequest = Request & { staffAuth?: StaffAuthContext };

export interface StaffAgentStudioRouteDeps {
  requireStaffAuth: RequestHandler;
  sendError: (res: Response, status: number, body: StaffAppErrorBody) => unknown;
}

/** ما يعيده GET /agent-studio: الاستوديو + وكلاء سبق الآليون في طلب واحد لشاشة الشبكة. */
export interface StaffAgentStudioHome {
  capabilities: StaffAgentStudioCapabilities;
  studio: AgentStudioOverview;
  /** «غرفة الوكلاء» — null لمن لا يراها أو عند تعذّر قراءتها (لا تُسقط الشاشة). */
  room: DeskAgentsResponse | null;
  /** أسماء المهام وأسئلتها المقترحة (يعرضها التطبيق بدل نسخ الكتالوج داخله). */
  catalog: { key: string; labelAr: string; sampleQuestionAr: string }[];
  models: { modelId: string; label: string }[];
}

const CATALOG = AGENT_CAPABILITIES.map((c) => ({ key: c.key, labelAr: c.labelAr, sampleQuestionAr: c.sampleQuestionAr }));
const MODELS = AGENT_MODELS.map((m) => ({ modelId: m.modelId, label: m.label }));

// المحادثة تستدعي نموذجًا مدفوعًا: سقف لكل حساب فوق حدود كل بوت (5$ شهريًا و100 طلب يوميًا افتراضيًا).
const writeLimiter = rateLimit({
  windowMs: 60_000,
  limit: () => Number(process.env.STAFF_AGENT_STUDIO_WRITE_RATE_LIMIT) || 20,
  keyGenerator: (req) => (req as StaffRequest).staffAuth?.user.id ?? "anon",
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  handler: (_req, res) => {
    res.status(429).json({ code: "rate_limited", message: "طلبات كثيرة خلال دقيقة. انتظر قليلًا ثم أعد المحاولة." });
  },
});

const messageSchema = z.object({ text: z.string().trim().min(1, "الرسالة فارغة").max(2000) }).strict();
const runSchema = z.object({ capabilityKey: z.string().min(1).max(64) }).strict();
const decideSchema = z.object({ decision: z.enum(["confirm", "cancel"]) }).strict();
const statusSchema = z.object({ status: z.enum(["active", "paused"]) }).strict();

/** معرّفات البوت والطلب uuid؛ غير ذلك 404 قبل الوصول للقاعدة. */
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const loadService = () => import("../services/agentStudio");

export function registerStaffAgentStudioRoutes(router: Router, deps: StaffAgentStudioRouteDeps): void {
  const { requireStaffAuth, sendError } = deps;

  function requireStudio(key: keyof StaffAgentStudioCapabilities) {
    return (req: Request, res: Response, next: NextFunction) => {
      const ctx = (req as StaffRequest).staffAuth;
      if (!ctx) return sendError(res, 401, { code: "unauthorized", message: "يجب تسجيل الدخول" });
      if (!ctx.capabilities.canAgentStudio?.[key]) {
        return sendError(res, 403, { code: "forbidden", message: "لا تملك صلاحية استوديو البوتات" });
      }
      return next();
    };
  }

  function checkIds(req: Request, res: Response, next: NextFunction) {
    const { id, actionId } = req.params as { id?: string; actionId?: string };
    if ((id !== undefined && !ID_RE.test(id)) || (actionId !== undefined && !ID_RE.test(actionId))) {
      return sendError(res, 404, { code: "not_found", message: "البوت غير موجود" });
    }
    return next();
  }

  async function fail(res: Response, err: unknown, fallback: string) {
    const { AgentStudioError } = await loadService();
    if (err instanceof AgentStudioError) {
      const code = err.status === 404 ? "not_found" : err.status === 403 ? "forbidden" : err.status === 409 ? "conflict" : "validation_error";
      return sendError(res, err.status, { code, message: err.message } as StaffAppErrorBody);
    }
    console.error("[StaffAgentStudio]", err instanceof Error ? err.message : err);
    return sendError(res, 500, { code: "server_error", message: fallback });
  }

  function badBody(res: Response, err: z.ZodError) {
    return sendError(res, 400, { code: "validation_error", message: err.issues[0]?.message ?? "بيانات غير صالحة" });
  }

  const userId = (req: Request) => (req as StaffRequest).staffAuth!.user.id;

  router.get("/agent-studio", requireStaffAuth, requireStudio("view"), async (req: Request, res: Response) => {
    const ctx = (req as StaffRequest).staffAuth!;
    try {
      const svc = await loadService();
      const roomPromise = canSeeDeskAgents(ctx.capabilities)
        ? import("../services/deskAgentsService")
            .then((m) => m.getDeskAgents())
            .catch((e: unknown) => {
              console.error("[StaffAgentStudio] room failed:", e instanceof Error ? e.message : e);
              return null;
            })
        : Promise.resolve(null);
      const [studio, room] = await Promise.all([svc.getOverview(), roomPromise]);
      const body: StaffAgentStudioHome = {
        capabilities: ctx.capabilities.canAgentStudio,
        studio,
        room,
        catalog: CATALOG,
        models: MODELS,
      };
      return res.json(body);
    } catch (err) {
      return fail(res, err, "تعذر تحميل شبكة البوتات");
    }
  });

  router.get(
    "/agent-studio/agents/:id/messages",
    requireStaffAuth,
    requireStudio("view"),
    checkIds,
    async (req: Request, res: Response) => {
      try {
        const svc = await loadService();
        return res.json({ messages: await svc.listMessages(req.params.id, 80, userId(req)) });
      } catch (err) {
        return fail(res, err, "تعذر تحميل المحادثة");
      }
    },
  );

  router.post(
    "/agent-studio/agents/:id/messages",
    requireStaffAuth,
    requireStudio("chat"),
    checkIds,
    writeLimiter,
    async (req: Request, res: Response) => {
      const parsed = messageSchema.safeParse(req.body);
      if (!parsed.success) return badBody(res, parsed.error);
      try {
        const svc = await loadService();
        await svc.chat(req.params.id, parsed.data.text, userId(req));
        return res.json({ messages: await svc.listMessages(req.params.id, 80, userId(req)) });
      } catch (err) {
        return fail(res, err, "تعذر إرسال الرسالة");
      }
    },
  );

  router.post(
    "/agent-studio/agents/:id/run",
    requireStaffAuth,
    requireStudio("chat"),
    checkIds,
    writeLimiter,
    async (req: Request, res: Response) => {
      const parsed = runSchema.safeParse(req.body);
      if (!parsed.success) return badBody(res, parsed.error);
      try {
        const svc = await loadService();
        await svc.runCapability(req.params.id, parsed.data.capabilityKey, "manual", userId(req));
        return res.json({ messages: await svc.listMessages(req.params.id, 80, userId(req)) });
      } catch (err) {
        return fail(res, err, "تعذر تشغيل المهمة");
      }
    },
  );

  router.post(
    "/agent-studio/agents/:id/actions/:actionId/decide",
    requireStaffAuth,
    requireStudio("chat"),
    checkIds,
    writeLimiter,
    async (req: Request, res: Response) => {
      const parsed = decideSchema.safeParse(req.body);
      if (!parsed.success) return badBody(res, parsed.error);
      try {
        const svc = await loadService();
        const action = await svc.decideAction(req.params.id, req.params.actionId, parsed.data.decision, {
          userId: userId(req),
          ip: req.ip,
          userAgent: req.get("user-agent") ?? undefined,
        });
        return res.json({ action, messages: await svc.listMessages(req.params.id, 80, userId(req)) });
      } catch (err) {
        return fail(res, err, "تعذر تنفيذ الطلب");
      }
    },
  );

  router.patch(
    "/agent-studio/agents/:id/status",
    requireStaffAuth,
    requireStudio("manage"),
    checkIds,
    writeLimiter,
    async (req: Request, res: Response) => {
      const parsed = statusSchema.safeParse(req.body);
      if (!parsed.success) return badBody(res, parsed.error);
      try {
        const svc = await loadService();
        await svc.updateAgent(req.params.id, { status: parsed.data.status });
        return res.json({ messages: await svc.listMessages(req.params.id, 80, userId(req)) });
      } catch (err) {
        return fail(res, err, "تعذر تغيير حالة البوت");
      }
    },
  );
}
