/**
 * من أرشف المادة — لسطر «سبب الأرشفة» في قائمة الأخبار.
 * GET /api/admin/articles/archivers?ids=a,b (حتى 200) → { [articleId]: { name, kind, at } }
 */
import { Router } from "express";
import { getEffectiveUserPermissions, requirePermission, requireAuth } from "../rbac";
import { archiversFor, type ArchiverViewerScope } from "../services/articleArchiverService";

const router = Router();

router.get(
  "/api/admin/articles/archivers",
  requireAuth,
  requirePermission("articles.view"),
  async (req, res) => {
    try {
      res.set("Cache-Control", "private, no-store");
      const user = req.user as { id?: string; role?: string; linkedPublisherId?: string | null } | undefined;
      if (!user?.id) return res.status(401).json({ message: "Unauthorized" });
      // نطاق قائمة GET /api/admin/articles نفسه: من لا يرى كل المواد يرى مواده ومواد ناشره فقط.
      const perms = await getEffectiveUserPermissions(user.id);
      const seesAll = perms.includes("*") || perms.includes("articles.view_all") || perms.includes("articles.manage")
        || ["admin", "system_admin", "editor", "chief_editor", "content_manager"].includes(user.role ?? "");
      const scope: ArchiverViewerScope = seesAll ? null : { userId: user.id, linkedPublisherId: user.linkedPublisherId ?? null };
      const raw = typeof req.query.ids === "string" ? req.query.ids : "";
      res.json(await archiversFor(raw.split(",").map((id) => id.trim()).filter(Boolean), scope));
    } catch (error) {
      console.error("[article-archivers] failed", error);
      res.status(500).json({ message: "تعذر جلب من أرشف المواد" });
    }
  },
);

export default router;
