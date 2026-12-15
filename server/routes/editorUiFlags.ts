// مفتاح «المحرر الجديد»: القراءة لأي عضو مسجل، والتبديل لمن يملك system.manage_settings.
import { Router } from "express";
import { requireAuth, requirePermission } from "../rbac";
import { getEditorUiFlags, setEditorV2 } from "../services/editorUiFlagsService";

const router = Router();

router.get("/api/editor-ui/flags", requireAuth, async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json(await getEditorUiFlags());
});

router.put(
  "/api/admin/editor-ui/flags",
  requireAuth,
  requirePermission("system.manage_settings"),
  async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    const enabled = req.body?.editorV2;
    if (typeof enabled !== "boolean") {
      return res.status(400).json({ message: "أرسل editorV2 بقيمة true أو false" });
    }
    try {
      res.json(await setEditorV2(enabled));
    } catch (error) {
      console.error("[editor-ui] flag write failed", error);
      res.status(500).json({ message: "تعذر حفظ المفتاح" });
    }
  },
);

export default router;
