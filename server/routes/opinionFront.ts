// صفحة الرأي للقارئ: GET /api/opinion-front و GET /api/opinion-front/days (علني).
// ADR-001: الاستعلامات في opinionFrontService.
import { Router, type Request, type Response } from "express";
import { getOpinionFront, getOpinionFrontDaysWindow } from "../services/opinionFrontService";
import { isValidDayKey, OPINION_MAX_WINDOW_DAYS, OPINION_STRIP_DAYS, riyadhDayKey } from "@shared/opinionFront";

const router = Router();

router.get("/api/opinion-front", async (_req: Request, res: Response) => {
  try {
    const payload = await getOpinionFront();
    res.set("Cache-Control", "public, max-age=60, s-maxage=120, stale-while-revalidate=300");
    res.json(payload);
  } catch (error) {
    console.error("[OpinionFront] failed:", error);
    res.status(500).json({ message: "تعذر تحميل صفحة الرأي" });
  }
});

router.get("/api/opinion-front/days", async (req: Request, res: Response) => {
  try {
    const beforeRaw = typeof req.query.before === "string" ? req.query.before.trim() : "";
    if (!isValidDayKey(beforeRaw)) {
      return res.status(400).json({ message: "صيغة التاريخ غير صالحة (YYYY-MM-DD)" });
    }
    const now = new Date();
    const todayKey = riyadhDayKey(now);
    // منع طلب نوافذ مستقبلية تتجاوز اليوم التالي ليوم الرياض.
    if (beforeRaw > todayKey) {
      return res.status(400).json({ message: "التاريخ المطلوب في المستقبل" });
    }
    const countRaw = typeof req.query.count === "string" ? Number.parseInt(req.query.count, 10) : OPINION_STRIP_DAYS;
    const count = Number.isFinite(countRaw) && countRaw >= 1 ? Math.min(countRaw, OPINION_MAX_WINDOW_DAYS) : OPINION_STRIP_DAYS;

    const payload = await getOpinionFrontDaysWindow(beforeRaw, count, now);
    res.set("Cache-Control", "public, max-age=300, s-maxage=600, stale-while-revalidate=1800");
    res.json(payload);
  } catch (error) {
    console.error("[OpinionFront] days window failed:", error);
    res.status(500).json({ message: "تعذر تحميل الأيام السابقة" });
  }
});

export default router;
