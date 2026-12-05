/**
 * من أرشف المادة — لسطر «سبب الأرشفة» في قائمة الأخبار.
 * GET /api/admin/articles/archivers?ids=a,b (حتى 200) → { [articleId]: { name, kind, at } }
 */
import { Router } from "express";
import { requireAnyPermission, requireAuth } from "../rbac";
import { archiversFor } from "../services/articleArchiverService";

const router = Router();

router.get(
  "/api/admin/articles/archivers",
  requireAuth,
  requireAnyPermission("articles.view", "articles.edit_any", "articles.archive", "articles.delete"),
  async (req, res) => {
    try {
      res.set("Cache-Control", "private, no-store");
      const raw = typeof req.query.ids === "string" ? req.query.ids : "";
      res.json(await archiversFor(raw.split(",").map((id) => id.trim()).filter(Boolean)));
    } catch (error) {
      console.error("[article-archivers] failed", error);
      res.status(500).json({ message: "تعذر جلب من أرشف المواد" });
    }
  },
);

export default router;
