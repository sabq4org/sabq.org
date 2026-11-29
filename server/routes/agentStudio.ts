/**
 * استوديو بوتات سبق — مسارات اللوحة (/api/admin/agent-studio/*).
 * كل مسار خلف requireAuth + صلاحية (المشرفون يمرون بالـwildcard).
 * القدرات وأدوات المحادثة قراءة. الكتابة الوحيدة على نظام آخر: طلبات التنفيذ (المرحلة 3)،
 * ولا تُنفَّذ إلا بـ«نفّذ» ممن طلبها، بصلاحياته، عبر نفس منطق شاشات اللوحة.
 */
import { Router, type Response } from "express";
import { z } from "zod";
import { requireAuth, requirePermission } from "../rbac";
import {
  AGENT_CAPABILITIES,
  AGENT_MASCOTS,
  AGENT_MAX_DAILY_RUN_LIMIT,
  AGENT_MAX_MONTHLY_BUDGET_USD,
  AGENT_MODELS,
  AGENT_SCHEDULES,
  AGENT_STUDIO_PERMISSIONS as P,
} from "@shared/agentStudio";
import {
  AgentStudioError,
  chat,
  createAgent,
  decideAction,
  deleteAgent,
  getCostEstimate,
  getOverview,
  listMessages,
  runCapability,
  setStudioPaused,
  updateAgent,
} from "../services/agentStudio";

const BASE = "/api/admin/agent-studio";
const router: Router = Router();
router.use(BASE, requireAuth, (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

function userId(req: { user?: unknown }): string {
  return ((req.user ?? {}) as { id?: string }).id ?? "unknown";
}

function fail(res: Response, err: unknown, fallback: string) {
  if (err instanceof AgentStudioError) {
    res.status(err.status).json({ message: err.message });
    return;
  }
  console.error("[agent-studio]", err);
  res.status(500).json({ message: fallback });
}

function bad(res: Response, err: z.ZodError) {
  const issue = err.issues[0];
  // الحقول غير المعروفة تُرفض صراحة (REVIEW.md A4) بدل تجاهلها بصمت
  if (issue?.code === "unrecognized_keys") {
    res.status(400).json({ code: "UNKNOWN_FIELD", message: `حقل غير معروف: ${issue.keys.join("، ")}` });
    return;
  }
  res.status(400).json({ code: "INVALID_BODY", message: issue?.message ?? "بيانات غير صالحة" });
}

const assignmentSchema = z
  .object({
    capabilityKey: z.string().max(64),
    schedule: z.enum(AGENT_SCHEDULES),
    isEnabled: z.boolean(),
  })
  .strict();

const agentFields = {
  name: z.string().trim().min(2, "الاسم قصير").max(80),
  avatarKey: z.enum(AGENT_MASCOTS),
  roleDescription: z.string().trim().max(2000),
  modelId: z.string().max(80),
  assignments: z.array(assignmentSchema).max(20),
  // null = بلا سقف
  monthlyBudgetUsd: z.number().min(0).max(AGENT_MAX_MONTHLY_BUDGET_USD).nullable(),
  dailyRunLimit: z.number().int().min(0).max(AGENT_MAX_DAILY_RUN_LIMIT).nullable(),
};

const agentSchema = z
  .object({
    ...agentFields,
    roleDescription: agentFields.roleDescription.default(""),
    assignments: agentFields.assignments.default([]),
    monthlyBudgetUsd: agentFields.monthlyBudgetUsd.optional(),
    dailyRunLimit: agentFields.dailyRunLimit.optional(),
  })
  .strict();

router.get(`${BASE}/overview`, requirePermission(P.view), async (_req, res) => {
  try {
    res.json(await getOverview());
  } catch (err) {
    // قبل تنفيذ ملف SQL: الواجهة تعرض «غير مهيأ» بدل خطأ عام
    if (err instanceof AgentStudioError && err.status === 503) {
      res.json({ ready: false, paused: false, agents: [], counts: { running: 0, waiting: 0, error: 0, paused: 0 }, costTodayUsd: 0, costMonthUsd: 0 });
      return;
    }
    fail(res, err, "تعذر تحميل الاستوديو");
  }
});

router.get(`${BASE}/catalog`, requirePermission(P.view), (_req, res) => {
  res.json({ capabilities: AGENT_CAPABILITIES, models: AGENT_MODELS });
});

router.get(`${BASE}/cost-estimate`, requirePermission(P.view), async (_req, res) => {
  try {
    res.json(await getCostEstimate());
  } catch (err) {
    fail(res, err, "تعذر حساب التقدير");
  }
});

router.post(`${BASE}/agents`, requirePermission(P.manage), async (req, res) => {
  const parsed = agentSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error);
  try {
    res.status(201).json(await createAgent(parsed.data, userId(req)));
  } catch (err) {
    fail(res, err, "تعذر إنشاء البوت");
  }
});

// بلا قيم افتراضية عمدًا: zod 4 يطبق default داخل partial()، فطلب «أوقف» وحده كان سيمسح المهام والوصف
const patchSchema = z
  .object(agentFields)
  .partial()
  .extend({ status: z.enum(["active", "paused"]).optional() })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: "لا توجد حقول للتعديل" });

router.patch(`${BASE}/agents/:id`, requirePermission(P.manage), async (req, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error);
  try {
    await updateAgent(req.params.id, parsed.data);
    res.json({ ok: true });
  } catch (err) {
    fail(res, err, "تعذر حفظ التعديل");
  }
});

const deleteSchema = z.object({ confirmName: z.string().max(80) }).strict();

router.delete(`${BASE}/agents/:id`, requirePermission(P.manage), async (req, res) => {
  const parsed = deleteSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error);
  try {
    await deleteAgent(req.params.id, parsed.data.confirmName, userId(req));
    res.json({ ok: true });
  } catch (err) {
    fail(res, err, "تعذر حذف البوت");
  }
});

router.get(`${BASE}/agents/:id/messages`, requirePermission(P.view), async (req, res) => {
  try {
    res.json(await listMessages(req.params.id, 80, userId(req)));
  } catch (err) {
    fail(res, err, "تعذر تحميل المحادثة");
  }
});

const messageSchema = z.object({ text: z.string().trim().min(1, "الرسالة فارغة").max(2000) }).strict();

router.post(`${BASE}/agents/:id/messages`, requirePermission(P.chat), async (req, res) => {
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error);
  try {
    await chat(req.params.id, parsed.data.text, userId(req));
    res.json(await listMessages(req.params.id, 80, userId(req)));
  } catch (err) {
    fail(res, err, "تعذر إرسال الرسالة");
  }
});

const runSchema = z.object({ capabilityKey: z.string().max(64) }).strict();

router.post(`${BASE}/agents/:id/run`, requirePermission(P.chat), async (req, res) => {
  const parsed = runSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error);
  try {
    res.json(await runCapability(req.params.id, parsed.data.capabilityKey, "manual", userId(req)));
  } catch (err) {
    fail(res, err, "تعذر تشغيل المهمة");
  }
});

const decideSchema = z.object({ decision: z.enum(["confirm", "cancel"]) }).strict();

router.post(`${BASE}/agents/:id/actions/:actionId/decide`, requirePermission(P.chat), async (req, res) => {
  const parsed = decideSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error);
  try {
    const action = await decideAction(req.params.id, req.params.actionId, parsed.data.decision, {
      userId: userId(req),
      ip: req.ip,
      userAgent: req.get("user-agent") ?? undefined,
    });
    res.json({ action, messages: await listMessages(req.params.id, 80, userId(req)) });
  } catch (err) {
    fail(res, err, "تعذر تنفيذ الطلب");
  }
});

const settingsSchema = z.object({ paused: z.boolean() }).strict();

router.patch(`${BASE}/settings`, requirePermission(P.manage), async (req, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return bad(res, parsed.error);
  try {
    await setStudioPaused(parsed.data.paused);
    res.json({ ok: true });
  } catch (err) {
    fail(res, err, "تعذر حفظ الإعداد");
  }
});

export default router;
