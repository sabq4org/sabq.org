// GET /api/daily-brief/today — «يومك في سبق»: موجز واحد لكل الزوار.
// عام ومخزن (ذاكرة دقيقة + حافة دقيقتين)؛ لا بيانات شخصية ولا نماذج ذكاء.
import { Router } from "express";
import { withSWR } from "../memoryCache";
import { buildDailyBrief } from "../services/dailyBriefService";

const router: Router = Router();
const MEMORY_TTL_MS = 60_000;

router.get("/api/daily-brief/today", async (_req, res) => {
  try {
    const payload = await withSWR("daily-brief:today:v1", MEMORY_TTL_MS, MEMORY_TTL_MS * 2, () => buildDailyBrief());
    res.set("Cache-Control", "public, max-age=60, s-maxage=120, stale-while-revalidate=300");
    res.json(payload);
  } catch (error) {
    console.error("[DailyBrief] today failed:", error);
    res.set("Cache-Control", "no-store");
    res.status(503).json({ message: "تعذر تجهيز موجز اليوم مؤقتًا" });
  }
});

export default router;
