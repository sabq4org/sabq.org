// «القائمة الجانبية الحية» — أرقام لوحة التحكم في طلب واحد (2026-12-16).
// HTTP فقط؛ الاستعلامات والحفظ المؤقت في services/sidebarPulseService.ts (ADR-001).
// الويب فقط (Passport). نسخة التطبيق تبقى GET /api/v1/staff/counts.

import { Router, type Request, type Response } from "express";
import { requireAuth } from "../rbac";
import { getSidebarPulse } from "../services/sidebarPulseService";

const router = Router();

router.get("/api/admin/sidebar-pulse", requireAuth, async (req: Request, res: Response) => {
  res.set("Cache-Control", "private, no-store");
  const user = (req as unknown as { user?: { id?: string; role?: string | null } }).user;
  if (!user?.id) return res.status(401).json({ message: "يجب تسجيل الدخول" });
  try {
    return res.json(await getSidebarPulse({ userId: user.id, legacyRole: user.role ?? null }));
  } catch (error) {
    console.error("[SidebarPulse] GET failed:", error instanceof Error ? error.message : error);
    return res.status(500).json({ message: "تعذر تحميل أرقام القائمة" });
  }
});

export default router;
