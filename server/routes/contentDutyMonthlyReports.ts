// «التقرير الشهري» لمدراء المحتوى (docs/systems/editorial/SYSTEM.md § غرفة المناوبة).
// المسؤول (superuser): يصدر ويحرر ويعتمد ويعيد الفتح لكل الزملاء.
// الزميل: يرى تقاريره المعتمدة فقط ويكتب تعليقه عليها. المسودة لا يراها غير المسؤول.
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { isAuthenticated } from "../auth";
import { ContentDutyNotReadyError } from "../services/contentDuty/dutyRosterStore";
import { resolveDutyViewer, rosteredIdsNow } from "../services/contentDuty/dutyMetricsService";
import {
  MonthlyReportInputError,
  availableMonths,
  commentOnMonthlyReport,
  generateMonthlyAiSummary,
  generateMonthlyReports,
  getMonthlyReport,
  listMonthlyReports,
  setMonthlyReportStatus,
  updateMonthlyReport,
} from "../services/contentDuty/dutyMonthlyReportService";
import { isMonthKey } from "@shared/contentDutyMonthlyReport";

const router = Router();
const BASE = "/api/admin/content-duty/monthly-reports";

function noStore(_req: Request, res: Response, next: () => void) {
  res.set("Cache-Control", "private, no-store");
  next();
}

async function who(req: Request, res: Response): Promise<{ userId: string; lead: boolean } | null> {
  const userId = (req.user as { id?: string } | undefined)?.id;
  if (!userId) {
    res.status(401).json({ message: "Unauthorized" });
    return null;
  }
  const viewer = await resolveDutyViewer(userId, await rosteredIdsNow());
  return { userId, lead: viewer?.access === "lead" };
}

function fail(res: Response, error: unknown, label: string) {
  if (error instanceof ContentDutyNotReadyError) {
    return res.status(503).json({ error: error.code, message: "جدول التقارير الشهرية غير مفعّل بعد" });
  }
  if (error instanceof MonthlyReportInputError) {
    return res.status(400).json({ error: "MONTHLY_REPORT_INVALID", message: error.message });
  }
  console.error(`[ContentDutyMonthly] ${label} failed`, (error as Error)?.message);
  return res.status(500).json({ message: "تعذر تحميل التقرير الشهري" });
}

router.get(BASE, isAuthenticated, noStore, async (req, res) => {
  try {
    const me = await who(req, res);
    if (!me) return;
    if (me.lead) {
      const months = await availableMonths();
      const month = isMonthKey(req.query.month) ? req.query.month : months[0];
      const reports = month ? await listMonthlyReports({ month }) : [];
      return res.json({ access: "lead", month: month ?? null, months, reports });
    }
    const reports = await listMonthlyReports({ userId: me.userId, approvedOnly: true });
    return res.json({ access: "self", month: null, months: [], reports });
  } catch (error) {
    return fail(res, error, "list");
  }
});

router.post(`${BASE}/generate`, isAuthenticated, async (req, res) => {
  try {
    const me = await who(req, res);
    if (!me) return;
    if (!me.lead) return res.status(403).json({ message: "Forbidden" });
    const body = z.object({ month: z.string() }).safeParse(req.body);
    if (!body.success || !isMonthKey(body.data.month)) return res.status(400).json({ message: "الشهر غير صحيح" });
    return res.json(await generateMonthlyReports(body.data.month, me.userId));
  } catch (error) {
    return fail(res, error, "generate");
  }
});

async function readable(req: Request, res: Response) {
  const me = await who(req, res);
  if (!me) return null;
  const report = await getMonthlyReport(String(req.params.id).slice(0, 64));
  // المسودة وتقرير غيرك: 404 لا 403 حتى لا يُعرف وجودها.
  if (!report || (!me.lead && (report.userId !== me.userId || report.status !== "approved"))) {
    res.status(404).json({ message: "التقرير غير موجود" });
    return null;
  }
  return { me, report };
}

router.get(`${BASE}/:id`, isAuthenticated, noStore, async (req, res) => {
  try {
    const r = await readable(req, res);
    if (!r) return;
    return res.json({ access: r.me.lead ? "lead" : "self", report: r.report });
  } catch (error) {
    return fail(res, error, "read");
  }
});

const patchSchema = z.object({
  managerNote: z.string().max(2000).nullable().optional(),
  aiSummary: z.string().max(1500).nullable().optional(),
});

router.patch(`${BASE}/:id`, isAuthenticated, async (req, res) => {
  try {
    const r = await readable(req, res);
    if (!r) return;
    if (!r.me.lead) return res.status(403).json({ message: "Forbidden" });
    const body = patchSchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "بيانات غير صحيحة" });
    const clean = (v: string | null | undefined) => (v === undefined ? undefined : v === null || !v.trim() ? null : v.trim());
    const ok = await updateMonthlyReport(r.report.id, { managerNote: clean(body.data.managerNote), aiSummary: clean(body.data.aiSummary) });
    if (!ok) return res.status(409).json({ message: "التقرير معتمد: أعد فتحه للتعديل" });
    return res.json({ report: await getMonthlyReport(r.report.id) });
  } catch (error) {
    return fail(res, error, "update");
  }
});

router.post(`${BASE}/:id/ai`, isAuthenticated, async (req, res) => {
  try {
    const r = await readable(req, res);
    if (!r) return;
    if (!r.me.lead) return res.status(403).json({ message: "Forbidden" });
    return res.json({ report: await generateMonthlyAiSummary(r.report.id) });
  } catch (error) {
    if (!(error instanceof MonthlyReportInputError) && !(error instanceof ContentDutyNotReadyError)) {
      console.error("[ContentDutyMonthly] ai failed", (error as Error)?.message);
      return res.status(502).json({ message: "تعذر توليد القراءة الآلية الآن، جرّب بعد قليل" });
    }
    return fail(res, error, "ai");
  }
});

router.post(`${BASE}/:id/status`, isAuthenticated, async (req, res) => {
  try {
    const r = await readable(req, res);
    if (!r) return;
    if (!r.me.lead) return res.status(403).json({ message: "Forbidden" });
    const body = z.object({ status: z.enum(["draft", "approved"]) }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "الحالة غير صحيحة" });
    await setMonthlyReportStatus(r.report.id, body.data.status, r.me.userId);
    return res.json({ report: await getMonthlyReport(r.report.id) });
  } catch (error) {
    return fail(res, error, "status");
  }
});

router.post(`${BASE}/:id/comment`, isAuthenticated, async (req, res) => {
  try {
    const r = await readable(req, res);
    if (!r) return;
    if (r.report.userId !== r.me.userId) return res.status(403).json({ message: "التعليق لصاحب التقرير فقط" });
    const body = z.object({ comment: z.string().max(2000).nullable() }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "التعليق غير صحيح" });
    const text = body.data.comment?.trim() || null;
    const ok = await commentOnMonthlyReport(r.report.id, r.me.userId, text);
    if (!ok) return res.status(409).json({ message: "التعليق متاح بعد اعتماد التقرير" });
    return res.json({ report: await getMonthlyReport(r.report.id) });
  } catch (error) {
    return fail(res, error, "comment");
  }
});

export default router;
