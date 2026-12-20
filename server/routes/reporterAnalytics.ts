import { Router, type Request } from "express";
import { memoryCache } from "../memoryCache";
import { requireAuth, userHasAnyRole } from "../rbac";
import { getReporterAnalytics } from "../services/reporterAnalyticsService";

const router = Router();

router.get("/api/reporter/analytics", requireAuth, async (req: Request, res) => {
  try {
    const userId = (req.user as { id?: string } | undefined)?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    if (!(await userHasAnyRole(userId, ["reporter"]))) {
      return res.status(403).json({ error: "هذا الـ endpoint خاص بالمراسلين فقط" });
    }

    const cacheKey = `contributor:analytics:reporter:${userId}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) return res.json(cached);

    const response = await getReporterAnalytics(userId);
    memoryCache.set(cacheKey, response, 5 * 60 * 1000);
    return res.json(response);
  } catch (error) {
    console.error("Error fetching reporter analytics:", error);
    return res.status(500).json({ message: "فشل في جلب الإحصائيات" });
  }
});

export default router;
