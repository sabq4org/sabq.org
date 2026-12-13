// «اسأل مُعين» في دليل الخدمات: سؤال عام بلا تسجيل دخول + لوحة «أسئلة الزوار» للمدير.
// الحماية: حد 10 أسئلة في الساعة لكل IP هنا، والسقف اليومي والتشغيل في serviceGuideAsk.
import { Router, type Request, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { validateQuestion } from "@shared/servicePages/guideAsk";
import { getEffectiveUserPermissions, requireAuth, requireRole } from "../rbac";
import { isMcpBridgeRequest } from "../services/mcp/bridge";
import {
  askMueen, dismissQuestion, recordFeedback, GuideAskError, readAskSettings, sendQuestionToDesk, visitorQuestionsView, writeAskSettings,
} from "../services/serviceGuideAsk";
import { getRealIp } from "../utils/trustedProxyIp";

const router = Router();

const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getRealIp(req as never),
  validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
  message: { code: "ASK_RATE_LIMIT", message: "سألت كثيرًا الآن، جرّب بعد قليل أو تصفح المواضيع تحت." },
});

async function isStaff(req: Request): Promise<boolean> {
  const id = (req.user as { id?: string } | undefined)?.id;
  if (!id || isMcpBridgeRequest(req)) return false;
  try {
    return (await getEffectiveUserPermissions(id)).includes("*");
  } catch {
    return false;
  }
}

router.get("/api/service-guide/ask/status", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const settings = await readAskSettings();
    res.json({ enabled: settings.enabled || (await isStaff(req)) });
  } catch {
    res.json({ enabled: false });
  }
});

router.post("/api/service-guide/ask", askLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const check = validateQuestion(req.body?.question);
  if (!check.ok) return res.status(400).json({ code: "ASK_BAD_INPUT", message: check.message });
  try {
    const { result, cached } = await askMueen(check.question, { staff: await isStaff(req) });
    return res.json({ ...result, cached });
  } catch (err) {
    if (err instanceof GuideAskError) {
      const status = err.code === "ASK_DAILY_LIMIT" ? 429 : 503;
      return res.status(status).json({ code: err.code, message: err.message });
    }
    console.error("[guide-ask] unexpected:", (err as Error).message);
    return res.status(503).json({ code: "ASK_FAILED", message: "تعذر على مُعين الإجابة الآن، وهذه أقرب الخدمات لسؤالك." });
  }
});

const feedbackLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getRealIp(req as never),
  validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
  message: { code: "ASK_RATE_LIMIT" },
});

router.post("/api/service-guide/ask/feedback", feedbackLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const check = validateQuestion(req.body?.question);
  if (!check.ok || typeof req.body?.helpful !== "boolean") return res.status(400).json({ code: "ASK_BAD_INPUT" });
  res.json(await recordFeedback(check.question, req.body.helpful));
});

// ── لوحة التحكم ──
const adminBase = "/api/admin/service-guide-questions";
const humanOnly: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (isMcpBridgeRequest(req)) return res.status(403).json({ error: "admin_only" });
  next();
};
const admin = [humanOnly, requireAuth, requireRole("admin")];
const wrap = (fn: (req: Request) => Promise<unknown>): RequestHandler => async (req, res, next) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: "invalid_request" });
    if (err instanceof GuideAskError && err.message === "not_found") return res.status(404).json({ error: "not_found" });
    next(err);
  }
};
const idParam = z.string().uuid();

router.get(adminBase, ...admin, wrap(() => visitorQuestionsView()));
router.put(adminBase + "/settings", ...admin, wrap((req) => writeAskSettings(req.body)));
router.post(adminBase + "/:id/desk", ...admin, wrap((req) => sendQuestionToDesk(idParam.parse(req.params.id), req.body)));
router.post(adminBase + "/:id/dismiss", ...admin, wrap((req) => dismissQuestion(idParam.parse(req.params.id))));

export default router;
