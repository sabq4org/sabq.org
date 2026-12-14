import { Router } from "express";
import { requireAuth, requireRole } from "../rbac";
import {
  getPublisherNotificationFile,
  getPublisherNotificationOverview,
  listPublisherNotificationLog,
} from "../services/publisherNotificationLogService";
import { isEmailStatusFilter, isPublisherNotificationGroup } from "@shared/publisherNotificationLog";

/**
 * سجل الإشعارات المرسلة للوكالات (2026-12-14) — لمسؤول النظام فقط.
 * - GET /api/admin/publisher-notifications/overview: آخر فحص يومي + أرقام 30 يومًا + من سيتأثر.
 * - GET /api/admin/publisher-notifications: السجل مع الفلاتر.
 * - GET /api/admin/publisher-notifications/agency/:id: ملف وكالة (ما أُرسل + التالي المتوقع).
 * قراءة فقط: لا شيء هنا يرسل إشعارًا.
 */
const router = Router();
const adminOnly = requireRole("admin");

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

router.get("/api/admin/publisher-notifications/overview", requireAuth, adminOnly, async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await getPublisherNotificationOverview());
  } catch (error) {
    console.error("[Publisher Notifications] overview failed:", error);
    res.status(500).json({ message: "تعذر جلب ملخص الإشعارات" });
  }
});

router.get("/api/admin/publisher-notifications", requireAuth, adminOnly, async (req, res) => {
  try {
    const status = typeof req.query.status === "string" && isEmailStatusFilter(req.query.status) ? req.query.status : undefined;
    const group = typeof req.query.group === "string" && isPublisherNotificationGroup(req.query.group) ? req.query.group : undefined;
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : undefined;
    const publisherId = typeof req.query.publisherId === "string" && req.query.publisherId ? req.query.publisherId : undefined;
    res.setHeader("Cache-Control", "private, no-store");
    res.json(
      await listPublisherNotificationLog({
        status,
        group,
        q: q || undefined,
        publisherId,
        limit: clampInt(req.query.limit, 50, 1, 200),
        offset: clampInt(req.query.offset, 0, 0, 10_000),
      }),
    );
  } catch (error) {
    console.error("[Publisher Notifications] list failed:", error);
    res.status(500).json({ message: "تعذر جلب سجل الإشعارات" });
  }
});

router.get("/api/admin/publisher-notifications/agency/:id", requireAuth, adminOnly, async (req, res) => {
  try {
    const file = await getPublisherNotificationFile(String(req.params.id));
    if (!file) return res.status(404).json({ message: "الوكالة غير موجودة" });
    res.setHeader("Cache-Control", "private, no-store");
    res.json(file);
  } catch (error) {
    console.error("[Publisher Notifications] agency file failed:", error);
    res.status(500).json({ message: "تعذر جلب ملف إشعارات الوكالة" });
  }
});

export default router;
