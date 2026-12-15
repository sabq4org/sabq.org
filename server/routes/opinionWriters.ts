// مسارات إدارة كتّاب الرأي: القائمة الإدارية، اليوم المخصص، مقالات الكاتب،
// الموعد المقترح للجدولة، وبانر الكاتب في لوحته.
// ADR-001: لا وصول لقاعدة البيانات هنا — كل الاستعلامات في opinionWritersService.
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { PERMISSION_CODES } from "@shared/rbac-constants";
import { upsertOpinionWriterScheduleSchema } from "@shared/schema";
import {
  requireAuth,
  requirePermission,
  requireAnyPermission,
  userHasAnyRole,
  logActivity,
} from "../rbac";
import { ObjectStorageService } from "../objectStorage";
import { notifyOpinionAuthorArticleScheduled } from "../notificationEngine";
import { notifyArticleStakeholders } from "../services/editorialNotifications";
import {
  canSelfAssignSchedule,
  getNextSlotForWriter,
  getOpinionWeekBoard,
  getWriterActivePipelineArticle,
  getWriterArticlesWithStats,
  getWriterDayLoads,
  isWriterDayFull,
  OPINION_WRITERS_PER_DAY_CAP,
  getWriterMediaLicenseFileKey,
  getWriterScheduleBanner,
  listOpinionWriters,
  scheduleApprovedOpinionArticle,
  selfAssignWriterSchedule,
  upsertWriterSchedule,
} from "../services/opinionWritersService";
import {
  getOpinionWritersPulse,
  ReminderError,
  sendOpinionWriterReminder,
} from "../services/teamPulseService";

const router = Router();

const requestUserId = (req: Request) => (req.user as { id: string }).id;

// ── الجهة الإدارية ──

router.get(
  "/api/admin/opinion-writers",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (_req: Request, res: Response) => {
    try {
      res.json({ writers: await listOpinionWriters() });
    } catch (error) {
      console.error("[opinion-writers] list failed:", error);
      res.status(500).json({ message: "تعذر جلب قائمة الكتّاب" });
    }
  },
);

// نبض الكتّاب: حالة هذا الأسبوع، سلسلة 12 أسبوعًا، متوسط القراءة، وآخر تذكير
router.get(
  "/api/admin/opinion-writers/pulse",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (_req: Request, res: Response) => {
    try {
      res.setHeader("Cache-Control", "private, no-store");
      res.json(await getOpinionWritersPulse());
    } catch (error) {
      console.error("[opinion-writers] pulse failed:", error);
      res.status(500).json({ message: "تعذر جلب نشاط الكتّاب" });
    }
  },
);

// «ذكّره بموعده»: بريد واحد يرسله المسؤول بضغطة، لا إرسال آلي
router.post(
  "/api/admin/opinion-writers/:writerId/remind",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (req: Request, res: Response) => {
    try {
      res.json(await sendOpinionWriterReminder(req.params.writerId, requestUserId(req)));
    } catch (error) {
      if (error instanceof ReminderError) {
        return res.status(error.status).json({ message: error.message });
      }
      console.error("[opinion-writers] remind failed:", error);
      res.status(500).json({ message: "تعذر إرسال التذكير" });
    }
  },
);

router.put(
  "/api/admin/opinion-writers/:writerId/schedule",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (req: Request, res: Response) => {
    try {
      const parsed = upsertOpinionWriterScheduleSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ message: parsed.error.issues[0]?.message || "بيانات غير صالحة" });
      }
      const writerId = req.params.writerId;
      if (!(await userHasAnyRole(writerId, ["opinion_author"]))) {
        return res.status(400).json({ message: "المستخدم المحدد ليس كاتب رأي" });
      }
      // عند تفعيل يوم ممتلئ: ارفض إلا إن الكاتب أصلاً على نفس اليوم (تحديث وقت فقط)
      if (parsed.data.active !== false && parsed.data.weekday !== undefined) {
        const loads = await getWriterDayLoads();
        const currentBanner = await getWriterScheduleBanner(writerId).catch(() => null);
        // البانر يظهر فقط لجدول نشط — إن تطابق اليوم فالكاتب أصلاً عليه
        const alreadyOnDay = currentBanner?.weekday === parsed.data.weekday;
        if (!alreadyOnDay && isWriterDayFull(loads[parsed.data.weekday] ?? 0)) {
          return res.status(409).json({
            message: `يوم النشر ممتلئ (${OPINION_WRITERS_PER_DAY_CAP}/${OPINION_WRITERS_PER_DAY_CAP}) — غير متاح لنشر إضافي`,
          });
        }
      }
      const schedule = await upsertWriterSchedule(writerId, parsed.data, requestUserId(req));
      res.json({ schedule });
    } catch (error) {
      console.error("[opinion-writers] upsert schedule failed:", error);
      res.status(500).json({ message: "تعذر حفظ يوم النشر" });
    }
  },
);

router.get(
  "/api/admin/opinion-writers/:writerId/articles",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (req: Request, res: Response) => {
    try {
      const page = Math.max(1, parseInt(String(req.query.page)) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit)) || 20));
      const result = await getWriterArticlesWithStats(req.params.writerId, page, limit);
      if (!result.writer) return res.status(404).json({ message: "الكاتب غير موجود" });
      res.json(result);
    } catch (error) {
      console.error("[opinion-writers] writer articles failed:", error);
      res.status(500).json({ message: "تعذر جلب مقالات الكاتب" });
    }
  },
);

// رابط موقّت لملف الترخيص المهني المرفوع من مساحة الكاتب
router.get(
  "/api/admin/opinion-writers/:writerId/media-license-file",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (req: Request, res: Response) => {
    try {
      const key = await getWriterMediaLicenseFileKey(req.params.writerId);
      if (!key) {
        return res.status(404).json({ message: "لا يوجد ملف ترخيص لهذا الكاتب" });
      }
      const url = await new ObjectStorageService().getPrivateFileDownloadURL(key, 300);
      res.redirect(url);
    } catch (error) {
      console.error("[opinion-writers] media license file failed:", error);
      res.status(500).json({ message: "تعذر جلب ملف الترخيص" });
    }
  },
);

// طلب تصحيح ملف الترخيص — ملاحظة تظهر للكاتب حتى يعيد الرفع
router.post(
  "/api/admin/opinion-writers/:writerId/media-license-correction",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (req: Request, res: Response) => {
    try {
      const { requestMediaLicenseCorrection } = await import("../services/mediaLicenseService");
      const note = typeof req.body?.note === "string" ? req.body.note : "";
      const status = await requestMediaLicenseCorrection(
        req.params.writerId,
        requestUserId(req),
        note,
      );
      res.json({ ok: true, mediaLicense: status });
    } catch (error: any) {
      const msg = error?.message || "تعذر إرسال طلب التصحيح";
      const code = /ملاحظة|ملف ترخيص/.test(msg) ? 400 : 500;
      if (code === 500) console.error("[opinion-writers] license correction failed:", error);
      res.status(code).json({ message: msg });
    }
  },
);

// موافقة على ملف الترخيص بعد الاطلاع — يصبح مرخّصاً
router.post(
  "/api/admin/opinion-writers/:writerId/media-license-approve",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (req: Request, res: Response) => {
    try {
      const { approveMediaLicense } = await import("../services/mediaLicenseService");
      const status = await approveMediaLicense(req.params.writerId, requestUserId(req));
      res.json({ ok: true, mediaLicense: status });
    } catch (error: any) {
      const msg = error?.message || "تعذر اعتماد الترخيص";
      const code = /لا يوجد|بانتظار/.test(msg) ? 400 : 500;
      if (code === 500) console.error("[opinion-writers] license approve failed:", error);
      res.status(code).json({ message: msg });
    }
  },
);

// رفض الملف بعد الاطلاع — يعيد «يحتاج تصحيحاً» مع ملاحظة
router.post(
  "/api/admin/opinion-writers/:writerId/media-license-reject",
  requireAuth,
  requirePermission(PERMISSION_CODES.OPINION_REVIEW),
  async (req: Request, res: Response) => {
    try {
      const { rejectMediaLicense } = await import("../services/mediaLicenseService");
      const note = typeof req.body?.note === "string" ? req.body.note : "";
      const status = await rejectMediaLicense(req.params.writerId, requestUserId(req), note);
      res.json({ ok: true, mediaLicense: status });
    } catch (error: any) {
      const msg = error?.message || "تعذر رفض الترخيص";
      const code = /ملاحظة|ملف ترخيص/.test(msg) ? 400 : 500;
      if (code === 500) console.error("[opinion-writers] license reject failed:", error);
      res.status(code).json({ message: msg });
    }
  },
);

// جدولة مقال رأي معتمد لموعد محدد (بديل النشر الفوري في إدارة الرأي)
router.post(
  "/api/admin/opinion-writers/schedule-article/:articleId",
  requireAuth,
  requirePermission(PERMISSION_CODES.ARTICLES_PUBLISH),
  async (req: Request, res: Response) => {
    try {
      const parsed = z
        .object({ scheduledAt: z.string().datetime() })
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "تاريخ الجدولة غير صالح" });
      }
      const scheduledDate = new Date(parsed.data.scheduledAt);
      const result = await scheduleApprovedOpinionArticle(
        req.params.articleId,
        scheduledDate,
      );
      if (!result.ok) return res.status(result.status).json({ message: result.message });
      const actorId = requestUserId(req);
      await logActivity({
        userId: actorId,
        action: "scheduled_opinion",
        entityType: "article",
        entityId: req.params.articleId,
        newValue: { scheduledAt: parsed.data.scheduledAt },
        metadata: { ip: req.ip, userAgent: req.get("user-agent") },
      });
      res.json(result.article);

      setImmediate(async () => {
        try {
          await notifyArticleStakeholders(result.article, "scheduled", undefined, {
            excludeUserId: actorId,
          });
          await notifyOpinionAuthorArticleScheduled(result.article.id, scheduledDate);
        } catch (notifyErr) {
          console.error("[opinion-writers] schedule notification failed:", notifyErr);
        }
      });
    } catch (error) {
      console.error("[opinion-writers] schedule article failed:", error);
      res.status(500).json({ message: "تعذر جدولة المقال" });
    }
  },
);

// شريط أسبوع الكتّاب فوق قائمة المسودات: من المستحق كل يوم وهل وصل مقاله
router.get(
  "/api/admin/opinion-writers/week-board",
  requireAuth,
  requireAnyPermission(PERMISSION_CODES.OPINION_REVIEW, PERMISSION_CODES.ARTICLES_SCHEDULE),
  async (_req: Request, res: Response) => {
    try {
      res.setHeader("Cache-Control", "private, no-store");
      res.json({ days: await getOpinionWeekBoard() });
    } catch (error) {
      console.error("[opinion-writers] week-board failed:", error);
      res.status(500).json({ message: "تعذر جلب مواعيد الأسبوع" });
    }
  },
);

// الموعد المقترح القادم لكاتب — يستخدمه محرر المراجعة ومحرر المقال لتعبئة الجدولة
router.get(
  "/api/opinion-writers/:writerId/next-slot",
  requireAuth,
  requireAnyPermission(PERMISSION_CODES.OPINION_REVIEW, PERMISSION_CODES.ARTICLES_SCHEDULE),
  async (req: Request, res: Response) => {
    try {
      const excludeArticleId = typeof req.query.excludeArticleId === "string"
        ? req.query.excludeArticleId
        : undefined;
      res.json({ suggestion: await getNextSlotForWriter(req.params.writerId, excludeArticleId) });
    } catch (error) {
      console.error("[opinion-writers] next-slot failed:", error);
      res.status(500).json({ message: "تعذر حساب الموعد المقترح" });
    }
  },
);

// ── جهة الكاتب ──

router.get(
  "/api/opinion-author/schedule",
  requireAuth,
  async (req: Request, res: Response) => {
    try {
      const userId = requestUserId(req);
      if (!(await userHasAnyRole(userId, ["opinion_author"]))) {
        return res.status(403).json({ message: "هذه المساحة خاصة بكتّاب الرأي" });
      }
      const [banner, activeArticle] = await Promise.all([
        getWriterScheduleBanner(userId),
        getWriterActivePipelineArticle(userId),
      ]);
      if (banner) return res.json({ banner, activeArticle });
      // لا يوم محدداً: هل يختار بنفسه؟ ومعه ازدحام كل يوم ليتوزع الكتّاب طبيعياً
      const canChoose = await canSelfAssignSchedule(userId);
      res.json({
        banner: null,
        activeArticle,
        canChoose,
        dayLoads: canChoose ? await getWriterDayLoads() : undefined,
      });
    } catch (error) {
      console.error("[opinion-writers] writer banner failed:", error);
      res.status(500).json({ message: "تعذر جلب موعد النشر" });
    }
  },
);

// الكاتب يختار يومه بنفسه — مرة واحدة فقط، والتغيير بعدها للإدارة
router.post(
  "/api/opinion-author/schedule",
  requireAuth,
  async (req: Request, res: Response) => {
    try {
      const userId = requestUserId(req);
      if (!(await userHasAnyRole(userId, ["opinion_author"]))) {
        return res.status(403).json({ message: "هذه المساحة خاصة بكتّاب الرأي" });
      }
      const parsed = z.object({ weekday: z.number().int().min(0).max(6) }).safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "اليوم المحدد غير صالح" });
      }
      const result = await selfAssignWriterSchedule(userId, parsed.data.weekday);
      if (!result.ok) return res.status(result.status).json({ message: result.message });
      res.json({ schedule: result.schedule });
    } catch (error) {
      console.error("[opinion-writers] self-assign failed:", error);
      res.status(500).json({ message: "تعذر حفظ اليوم المحدد" });
    }
  },
);

export default router;
