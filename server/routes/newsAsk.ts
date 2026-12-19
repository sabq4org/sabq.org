// «اسأل سبق عن الخبر»: سؤال عام بلا تسجيل دخول عن خبر منشور في سبق.
// الحماية: حد 15 سؤالًا في الساعة لكل IP هنا، والسقف اليومي والتشغيل في newsAskService.
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { validateQuestion } from "@shared/newsAsk";
import { askSanad, NewsAskError, suggestQuestions } from "../services/newsAsk/newsAskService";
import { getRealIp } from "../utils/trustedProxyIp";

const router = Router();

const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getRealIp(req as never),
  validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
  message: { code: "ASK_RATE_LIMIT", message: "سألت كثيرًا الآن، جرّب بعد قليل." },
});

const STATUS: Record<NewsAskError["code"], number> = {
  ASK_DISABLED: 503,
  ASK_DAILY_LIMIT: 429,
  ASK_NOT_FOUND: 404,
  ASK_FAILED: 503,
};

router.post("/api/news-ask", askLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const slug = typeof req.body?.slug === "string" ? req.body.slug.trim() : "";
  if (!slug || slug.length > 300) return res.status(400).json({ code: "ASK_BAD_INPUT", message: "الخبر غير معروف." });
  const check = validateQuestion(req.body?.question);
  if (!check.ok) return res.status(400).json({ code: "ASK_BAD_INPUT", message: check.message });
  try {
    const { result, cached } = await askSanad(slug, check.question);
    return res.json({ ...result, cached });
  } catch (err) {
    if (err instanceof NewsAskError) return res.status(STATUS[err.code]).json({ code: err.code, message: err.message });
    console.error("[news-ask] unexpected:", (err as Error).message);
    return res.status(503).json({ code: "ASK_FAILED", message: "تعذر على سَنَد الإجابة الآن." });
  }
});

const questionsLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getRealIp(req as never),
  validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
  message: { questions: [] },
});

// أسئلة مقترحة خاصة بالخبر. الجواب نفسه لكل القراء، فيُحفظ في المتصفح والحافة دقائق.
router.get("/api/news-ask/questions", questionsLimiter, async (req, res) => {
  const slug = typeof req.query.slug === "string" ? req.query.slug.trim() : "";
  if (!slug || slug.length > 300) return res.status(400).json({ questions: [] });
  try {
    const questions = await suggestQuestions(slug);
    res.setHeader("Cache-Control", questions.length ? "public, max-age=300, s-maxage=900" : "public, max-age=60");
    return res.json({ questions });
  } catch (err) {
    console.error("[news-ask] questions unexpected:", (err as Error).message);
    res.setHeader("Cache-Control", "no-store");
    return res.json({ questions: [] });
  }
});

export default router;
