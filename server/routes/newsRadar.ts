/**
 * رادار سبق للأخبار v2 — لوحة التحكم فقط، ومسؤول النظام فقط (نفس قيد الرادار القديم).
 * ADR-001: لا db هنا — كل شيء عبر services/newsRadar.
 */
import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../rbac";
import { setNewsRadarEnabled, setSourceActive } from "../services/newsRadar/repo";
import { CYCLE_BUSY, runNewsRadarCycle } from "../services/newsRadar/cycle";
import {
  checkAllSources,
  createDraftFromStory,
  getOverview,
  ignoreStory,
  listStoryViews,
} from "../services/newsRadar/service";

const SYSTEM_ADMIN_ONLY = requireRole("system_admin", "system.admin", "superadmin", "super_admin");

export function registerNewsRadarRoutes(app: Express): void {
  app.get("/api/news-radar/overview", requireAuth, SYSTEM_ADMIN_ONLY, async (_req, res) => {
    try {
      res.set("Cache-Control", "private, no-store");
      res.json(await getOverview());
    } catch (error) {
      console.error("[NewsRadar] overview failed:", error);
      res.status(500).json({ message: "تعذر تحميل حالة الرادار" });
    }
  });

  app.get("/api/news-radar/stories", requireAuth, SYSTEM_ADMIN_ONLY, async (_req, res) => {
    try {
      res.set("Cache-Control", "private, no-store");
      res.json({ stories: await listStoryViews() });
    } catch (error) {
      console.error("[NewsRadar] stories failed:", error);
      res.status(500).json({ message: "تعذر تحميل القصص" });
    }
  });

  app.patch("/api/news-radar/status", requireAuth, SYSTEM_ADMIN_ONLY, async (req, res) => {
    const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "enabled يجب أن يكون true أو false" });
    try {
      const enabled = await setNewsRadarEnabled(parsed.data.enabled);
      res.json({ enabled });
    } catch (error) {
      console.error("[NewsRadar] status update failed:", error);
      res.status(500).json({ message: "تعذر تغيير حالة الرادار" });
    }
  });

  // فحص جلب فقط — بلا ذكاء اصطناعي، ويعمل والرادار متوقف
  app.post("/api/news-radar/sources/check", requireAuth, SYSTEM_ADMIN_ONLY, async (_req, res) => {
    try {
      res.json(await checkAllSources());
    } catch (error) {
      console.error("[NewsRadar] source check failed:", error);
      res.status(500).json({ message: "تعذر فحص المصادر" });
    }
  });

  app.patch("/api/news-radar/sources/:id", requireAuth, SYSTEM_ADMIN_ONLY, async (req, res) => {
    const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "isActive مطلوب" });
    try {
      await setSourceActive(req.params.id, parsed.data.isActive);
      res.json({ ok: true });
    } catch (error) {
      console.error("[NewsRadar] source update failed:", error);
      res.status(500).json({ message: "تعذر تحديث المصدر" });
    }
  });

  app.post("/api/news-radar/run", requireAuth, SYSTEM_ADMIN_ONLY, async (_req, res) => {
    try {
      const summary = await runNewsRadarCycle();
      if (summary === CYCLE_BUSY) return res.status(409).json({ message: "دورة جارية الآن، انتظر دقيقة" });
      if (!summary) return res.status(503).json({ message: "الرادار متوقف" });
      res.json(summary);
    } catch (error) {
      console.error("[NewsRadar] manual run failed:", error);
      res.status(500).json({ message: "تعذر تشغيل الدورة" });
    }
  });

  app.post("/api/news-radar/stories/:id/ignore", requireAuth, SYSTEM_ADMIN_ONLY, async (req: any, res) => {
    try {
      const ok = await ignoreStory(req.params.id, req.user.id);
      if (!ok) return res.status(404).json({ message: "القصة غير موجودة" });
      res.json({ ok: true });
    } catch (error) {
      console.error("[NewsRadar] ignore failed:", error);
      res.status(500).json({ message: "تعذر التجاهل" });
    }
  });

  app.post("/api/news-radar/stories/:id/draft", requireAuth, SYSTEM_ADMIN_ONLY, async (req: any, res) => {
    try {
      const articleId = await createDraftFromStory(req.params.id, req.user.id);
      if (!articleId) return res.status(404).json({ message: "القصة غير موجودة" });
      res.json({ articleId });
    } catch (error) {
      console.error("[NewsRadar] draft failed:", error);
      res.status(500).json({ message: "تعذر إنشاء المسودة" });
    }
  });
}
