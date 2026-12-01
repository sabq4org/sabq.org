import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../rbac";
import {
  grantPublisherEditor,
  listPublisherChoices,
  listPublisherEditors,
  PublisherAccessNotReadyError,
  revokePublisherEditor,
  searchEditorCandidates,
} from "../services/publisherOnBehalfService";

/**
 * النشر نيابة عن الناشرين (2026-12-01).
 * - GET /api/publisher-choices: حقل «الناشر» في محرر الخبر.
 * - /api/admin/publishers/:id/editors: محررو سبق المسموح لهم بالنشر لهذه الوكالة.
 */
const router = Router();
const requestUserId = (req: Request) => (req.user as { id: string }).id;

function notReady(res: Response) {
  return res.status(503).json({
    message: "قائمة المسموح لهم تنتظر تنفيذ ملف SQL على قاعدة الإنتاج.",
    code: "PUBLISHER_ACCESS_NOT_READY",
  });
}

// نفس حراسة صفحة الناشرين نفسها في routes.ts (requireRole('admin') يمرّر مسؤولي النظام).
const requirePublishersManage = requireRole("admin");

router.get("/api/publisher-choices", requireAuth, async (req, res) => {
  try {
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await listPublisherChoices(requestUserId(req)));
  } catch (error) {
    console.error("[Publisher OnBehalf] choices failed:", error);
    res.status(500).json({ message: "تعذر جلب قائمة الناشرين" });
  }
});

router.get("/api/admin/publishers/:id/editors", requireAuth, requirePublishersManage, async (req, res) => {
  try {
    res.json({ editors: await listPublisherEditors(req.params.id) });
  } catch (error) {
    if (error instanceof PublisherAccessNotReadyError) return notReady(res);
    console.error("[Publisher OnBehalf] editors list failed:", error);
    res.status(500).json({ message: "تعذر جلب قائمة المسموح لهم" });
  }
});

router.get("/api/admin/publishers/:id/editor-candidates", requireAuth, requirePublishersManage, async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
    res.json({ candidates: await searchEditorCandidates(req.params.id, q) });
  } catch (error) {
    if (error instanceof PublisherAccessNotReadyError) return notReady(res);
    console.error("[Publisher OnBehalf] candidate search failed:", error);
    res.status(500).json({ message: "تعذر البحث" });
  }
});

const grantSchema = z.object({ userId: z.string().trim().min(1, "اختر الزميل") });

router.post("/api/admin/publishers/:id/editors", requireAuth, requirePublishersManage, async (req, res) => {
  try {
    const parsed = grantSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات غير صحيحة" });
    const result = await grantPublisherEditor(req.params.id, parsed.data.userId, requestUserId(req));
    res.status(result.status).json({ message: result.message });
  } catch (error) {
    if (error instanceof PublisherAccessNotReadyError) return notReady(res);
    console.error("[Publisher OnBehalf] grant failed:", error);
    res.status(500).json({ message: "تعذر إضافة الزميل" });
  }
});

router.delete("/api/admin/publishers/:id/editors/:userId", requireAuth, requirePublishersManage, async (req, res) => {
  try {
    const result = await revokePublisherEditor(req.params.id, req.params.userId);
    res.status(result.status).json({ message: result.message });
  } catch (error) {
    if (error instanceof PublisherAccessNotReadyError) return notReady(res);
    console.error("[Publisher OnBehalf] revoke failed:", error);
    res.status(500).json({ message: "تعذر إزالة الزميل" });
  }
});

export default router;
