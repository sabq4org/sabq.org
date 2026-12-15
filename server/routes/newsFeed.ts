// صفحة الأخبار للقارئ (/news): GET /api/news-feed و GET /api/news-feed/summary (علني).
// ADR-001: الاستعلامات في newsFeedService.
import { Router, type Request, type Response } from "express";
import { getNewsFeedSummary, listNewsFeed } from "../services/newsFeedService";
import {
  NEWS_FEED_MAX_LIMIT,
  NEWS_FEED_PAGE_SIZE,
  decodeNewsFeedCursor,
  isNewsFeedRange,
  normalizeNewsFeedQuery,
} from "@shared/newsFeed";

const router = Router();
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;

router.get("/api/news-feed", async (req: Request, res: Response) => {
  try {
    const range = isNewsFeedRange(req.query.range) ? req.query.range : "today";
    const categoryRaw = typeof req.query.category === "string" ? req.query.category.trim() : "";
    if (categoryRaw && categoryRaw !== "all" && !ID_RE.test(categoryRaw)) {
      return res.status(400).json({ message: "قسم غير صالح" });
    }
    const cursor = req.query.cursor === undefined ? null : decodeNewsFeedCursor(req.query.cursor);
    if (req.query.cursor !== undefined && !cursor) {
      return res.status(400).json({ message: "مؤشر غير صالح" });
    }
    const limitRaw = typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : NEWS_FEED_PAGE_SIZE;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(limitRaw, NEWS_FEED_MAX_LIMIT) : NEWS_FEED_PAGE_SIZE;
    const q = normalizeNewsFeedQuery(req.query.q);

    const page = await listNewsFeed({
      range,
      categoryId: categoryRaw && categoryRaw !== "all" ? categoryRaw : null,
      q,
      cursor,
      limit,
    });
    res.set("Cache-Control", "public, max-age=30, s-maxage=60, stale-while-revalidate=60");
    res.json(page);
  } catch (error) {
    console.error("[NewsFeed] list failed:", error);
    res.status(500).json({ message: "تعذر تحميل الأخبار" });
  }
});

router.get("/api/news-feed/summary", async (req: Request, res: Response) => {
  try {
    const range = isNewsFeedRange(req.query.range) ? req.query.range : "today";
    const q = normalizeNewsFeedQuery(req.query.q);
    const summary = await getNewsFeedSummary({ range, q });
    res.set("Cache-Control", "public, max-age=60, s-maxage=60, stale-while-revalidate=120");
    res.json(summary);
  } catch (error) {
    console.error("[NewsFeed] summary failed:", error);
    res.status(500).json({ message: "تعذر تحميل ملخص الأخبار" });
  }
});

export default router;
