// «لمحہ بہ لمحہ» الأوردية: GET /api/ur/live/updates و GET /api/ur/live/breaking.
import { Router } from "express";
import { cacheControl } from "../cacheMiddleware";
import { withSWR } from "../memoryCache";
import { paginationOrReject } from "../utils/pagination";
import { fetchUrLiveBreaking, fetchUrLiveUpdates } from "../services/urLiveNewsService";
import { parseEnLiveCategory, parseEnLiveCursor } from "../services/enLiveNewsFormat";

const router: Router = Router();

router.get("/api/ur/live/updates", cacheControl({ maxAge: 30, staleWhileRevalidate: 60 }), async (req, res) => {
  try {
    const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: 20, maxLimit: 20 });
    if (!pg) return;
    const cursor = parseEnLiveCursor(req.query.cursor);
    if (!cursor.ok) {
      res.status(400).json({ message: "Invalid cursor" });
      return;
    }
    const category = parseEnLiveCategory(req.query.category);
    if (!category.ok) {
      res.status(400).json({ message: "Invalid category" });
      return;
    }
    const filter = req.query.filter === "breaking" ? "breaking" : undefined;
    const opts = { limit: pg.limit, cursor: cursor.cursor, filter, categoryId: category.categoryId };

    if (!opts.cursor && !opts.categoryId) {
      const payload = await withSWR(`ur-live-updates:${filter || "all"}:${pg.limit}`, 15_000, 30_000, () =>
        fetchUrLiveUpdates(opts),
      );
      res.json(payload);
      return;
    }
    res.json(await fetchUrLiveUpdates(opts));
  } catch (error) {
    console.error("Error fetching Urdu live updates:", error);
    res.status(500).json({ message: "Failed to fetch live updates" });
  }
});

router.get("/api/ur/live/breaking", async (_req, res) => {
  try {
    res.json(await fetchUrLiveBreaking());
  } catch (error) {
    console.error("Error fetching Urdu breaking news:", error);
    res.status(500).json({ message: "Failed to fetch breaking news" });
  }
});

export default router;
