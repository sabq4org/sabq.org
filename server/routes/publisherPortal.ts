import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getUserPermissions, requireAuth } from "../rbac";
import {
  addPublisherMemberByEmail,
  createGuideSection,
  createPublisherMember,
  createPublisherRequest,
  deleteGuideSection,
  deletePortalArticle,
  deletePublisherRequest,
  getPortalArticle,
  getPortalArticles,
  getPortalCreditLogs,
  getPortalCreditPackages,
  getPortalOverview,
  getPublishedGuideSections,
  getPublishersSummary,
  notifyAdmins,
  notifyPublisherMembers,
  listAgencyReviewQueue,
  getPublisherHealthCounts,
  getPublisherKindCounts,
  listGuideSectionsAdmin,
  listOwnPublisherRequests,
  listPublisherRequests,
  listPublisherMembers,
  listPublishersRich,
  resolvePublisherRequest,
  type PublisherRequestStatus,
  removePublisherMember,
  requestArticleChanges,
  resolvePublisherForUser,
  runPublisherDailyAlerts,
  seedDefaultGuideSections,
  sendPublisherMonthlyReports,
  submitPortalArticle,
  updateGuideSection,
} from "../services/publisherPortalService";
import { loadAgencyPulses } from "../services/staffPublisherPulse";
import { getAgencyFile } from "../services/publisherAgencyFileService";
import { getPublisherAnalytics, type AnalyticsRange } from "../services/publisherAnalyticsService";
import {
  getPortalArticleReport,
  getPortalMonthlyReport,
  getPortalStatement,
  isValidMonth,
} from "../services/publisherInsightsService";
import {
  agencySocialMode,
  getAgencySocialStatus,
  listAgencySocialPosts,
  saveAgencySocialPost,
  suggestAgencySocialText,
  withdrawAgencySocialPost,
} from "../services/publisherSocialService";
import { SocialPublishValidationError } from "../services/socialPublishing/socialPublishingService";
import {
  agencyFreeTweetModeEffective,
  getAgencyFreeTweetStatus,
  saveAgencyFreeTweet,
} from "../services/publisherFreeTweetService";
import {
  activateRenewal,
  defaultRenewalStart,
  getPortalRenewal,
  respondToRenewalOffer,
  sendRenewalOffer,
} from "../services/publisherRenewalService";

/**
 * بوابة الناشر — الأسطح الجديدة للوحة الوكالة.
 * الحراسة بالملكية: أي مستخدم يملك سجل publishers أو مرتبط عبر
 * linkedPublisherId (لا يُشترط دور publisher حصراً — بعض حسابات الوكالات
 * تحمل دور content_manager تاريخياً).
 */
const router = Router();
const requestUserId = (req: Request) => (req.user as { id: string }).id;

router.use("/api/publisher/portal", requireAuth, async (req, res, next) => {
  try {
    const publisher = await resolvePublisherForUser(requestUserId(req));
    if (!publisher) {
      return res.status(404).json({ message: "لم يتم العثور على حساب ناشر مرتبط بهذا المستخدم" });
    }
    // وكالة معلقة = البوابة محجوبة عن كل أعضائها (مالكاً وموظفين)
    if (!publisher.isActive) {
      return res.status(403).json({
        message: "حساب الوكالة معلق حالياً. يرجى التواصل مع إدارة سبق.",
        code: "SUSPENDED",
      });
    }
    (req as any).publisher = publisher;
    next();
  } catch (error) {
    console.error("[Publisher Portal] resolve failed:", error);
    res.status(500).json({ message: "تعذر التحقق من حساب الناشر" });
  }
});

router.get("/api/publisher/portal/overview", async (req, res) => {
  try {
    const overview = await getPortalOverview(requestUserId(req));
    if (!overview) {
      return res.status(404).json({ message: "لم يتم العثور على حساب الناشر" });
    }
    res.json(overview);
  } catch (error) {
    console.error("[Publisher Portal] overview failed:", error);
    res.status(500).json({ message: "تعذر تجهيز لوحة الناشر" });
  }
});

const articlesQuerySchema = z.object({
  status: z.string().optional(),
  searchQuery: z.string().optional(),
  page: z.coerce.number().int().min(1).catch(1),
  limit: z.coerce.number().int().min(1).max(100).catch(20),
});

router.get("/api/publisher/portal/articles", async (req, res) => {
  try {
    const query = articlesQuerySchema.parse(req.query);
    res.json(await getPortalArticles((req as any).publisher, query));
  } catch (error) {
    console.error("[Publisher Portal] articles failed:", error);
    res.status(500).json({ message: "تعذر جلب مواد الناشر" });
  }
});

const creditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).catch(1),
  limit: z.coerce.number().int().min(1).max(100).catch(20),
});

router.get("/api/publisher/portal/credit-logs", async (req, res) => {
  try {
    const query = creditLogsQuerySchema.parse(req.query);
    res.json(await getPortalCreditLogs((req as any).publisher, query));
  } catch (error) {
    console.error("[Publisher Portal] credit logs failed:", error);
    res.status(500).json({ message: "تعذر جلب سجل الرصيد" });
  }
});

router.get("/api/publisher/portal/credit-packages", async (req, res) => {
  try {
    res.json(await getPortalCreditPackages((req as any).publisher));
  } catch (error) {
    console.error("[Publisher Portal] credit packages failed:", error);
    res.status(500).json({ message: "تعذر جلب باقات الرصيد" });
  }
});

router.get("/api/publisher/portal/articles/:id", async (req, res) => {
  try {
    const article = await getPortalArticle(
      requestUserId(req),
      req.params.id,
      (req as any).publisher,
    );
    if (!article) return res.status(404).json({ message: "المادة غير موجودة" });
    res.json(article);
  } catch (error) {
    console.error("[Publisher Portal] article fetch failed:", error);
    res.status(500).json({ message: "تعذر جلب المادة" });
  }
});

// إرسال للمراجعة — أو نشر فوري إذا كان الناشر موثوقاً (auto_publish)
router.post("/api/publisher/portal/articles/:id/submit", async (req, res) => {
  try {
    const result = await submitPortalArticle(requestUserId(req), req.params.id);
    if (!result.ok) {
      return res.status(result.status).json({ message: result.message, code: result.code });
    }
    res.json({ message: result.message, published: result.published });
  } catch (error) {
    console.error("[Publisher Portal] submit failed:", error);
    res.status(500).json({ message: "تعذر إرسال المادة" });
  }
});

router.delete("/api/publisher/portal/articles/:id", async (req, res) => {
  try {
    const result = await deletePortalArticle(
      requestUserId(req),
      req.params.id,
      (req as any).publisher,
    );
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ message: result.message });
  } catch (error) {
    console.error("[Publisher Portal] delete failed:", error);
    res.status(500).json({ message: "تعذر حذف المادة" });
  }
});

// إجراء إداري: إعادة مادة الناشر بملاحظات («تحتاج تعديلات») بدل الرفض النهائي.
// خارج بادئة /api/publisher/portal عمداً — لا يمر بحارس ملكية الناشر.
const requestChangesSchema = z.object({
  notes: z.string().trim().min(5, "الملاحظات مطلوبة (٥ أحرف على الأقل)").max(2000),
});

/** حارس صلاحيات إدارة الناشرين للمسارات الإدارية في هذه الوحدة */
async function requirePublisherManagement(req: Request, res: any, next: () => void) {
  try {
    const permissions = await getUserPermissions((req.user as { id: string }).id);
    if (!permissions.includes("publishers.manage") && !permissions.includes("articles.review")) {
      return res.status(403).json({ message: "ليست لديك صلاحية إدارة الناشرين" });
    }
    next();
  } catch (error) {
    console.error("[Publisher Portal] permission check failed:", error);
    res.status(500).json({ message: "تعذر التحقق من الصلاحيات" });
  }
}

router.post(
  "/api/admin/publishers/articles/:id/request-changes",
  requireAuth,
  requirePublisherManagement,
  async (req, res) => {
    try {
      const parsed = requestChangesSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات غير صحيحة" });
      }

      const result = await requestArticleChanges(
        req.params.id,
        (req.user as { id: string }).id,
        parsed.data.notes,
      );
      if (!result.ok) return res.status(result.status).json({ message: result.message });
      res.json({ message: result.message });
    } catch (error) {
      console.error("[Publisher Portal] request-changes failed:", error);
      res.status(500).json({ message: "تعذر إعادة المادة للناشر" });
    }
  },
);

// ============================================
// إدارة مستخدمي الوكالة (إداري)
// ============================================

router.get(
  "/api/admin/publishers/:id/members",
  requireAuth,
  requirePublisherManagement,
  async (req, res) => {
    try {
      const members = await listPublisherMembers(req.params.id);
      if (!members) return res.status(404).json({ message: "الوكالة غير موجودة" });
      res.json({ members });
    } catch (error) {
      console.error("[Publisher Portal] members list failed:", error);
      res.status(500).json({ message: "تعذر جلب مستخدمي الوكالة" });
    }
  },
);

// «ملف الوكالة» للإدارة (تصور 2026-12-15): أرقام الأداء وعدّاد الحالات. قراءة فقط.
router.get("/api/admin/publishers/:id/file", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    res.json(await getAgencyFile(req.params.id));
  } catch (error) {
    console.error("[Publisher Portal] agency file failed:", error);
    res.status(500).json({ message: "تعذر جلب أداء الوكالة" });
  }
});

const addMemberSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("link"),
    email: z.string().email("البريد الإلكتروني غير صحيح"),
  }),
  z.object({
    mode: z.literal("create"),
    email: z.string().email("البريد الإلكتروني غير صحيح"),
    password: z.string().min(8, "كلمة المرور 8 أحرف على الأقل"),
    firstName: z.string().trim().min(2, "الاسم الأول مطلوب"),
    lastName: z.string().trim().min(2, "اسم العائلة مطلوب"),
  }),
]);

router.post(
  "/api/admin/publishers/:id/members",
  requireAuth,
  requirePublisherManagement,
  async (req, res) => {
    try {
      const parsed = addMemberSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات غير صحيحة" });
      }

      const result = parsed.data.mode === "link"
        ? await addPublisherMemberByEmail(req.params.id, parsed.data.email)
        : await createPublisherMember(req.params.id, parsed.data);
      if (!result.ok) return res.status(result.status).json({ message: result.message });
      res.status(201).json({ message: result.message });
    } catch (error) {
      console.error("[Publisher Portal] add member failed:", error);
      res.status(500).json({ message: "تعذر إضافة المستخدم للوكالة" });
    }
  },
);

router.delete(
  "/api/admin/publishers/:id/members/:userId",
  requireAuth,
  requirePublisherManagement,
  async (req, res) => {
    try {
      const result = await removePublisherMember(req.params.id, req.params.userId);
      if (!result.ok) return res.status(result.status).json({ message: result.message });
      res.json({ message: result.message });
    } catch (error) {
      console.error("[Publisher Portal] remove member failed:", error);
      res.status(500).json({ message: "تعذر فك ربط المستخدم" });
    }
  },
);

// تشغيل يدوي للتنبيهات/التقارير (للاختبار والتشغيل الفوري من الإدارة).
// منع التكرار مدمج في المحرك نفسه، فالاستدعاء المتكرر آمن.
router.post(
  "/api/admin/publishers/alerts/run",
  requireAuth,
  requirePublisherManagement,
  async (_req, res) => {
    try {
      res.json(await runPublisherDailyAlerts());
    } catch (error) {
      console.error("[Publisher Portal] manual alerts run failed:", error);
      res.status(500).json({ message: "تعذر تشغيل التنبيهات" });
    }
  },
);

router.post(
  "/api/admin/publishers/monthly-reports/run",
  requireAuth,
  requirePublisherManagement,
  async (_req, res) => {
    try {
      res.json(await sendPublisherMonthlyReports());
    } catch (error) {
      console.error("[Publisher Portal] manual monthly reports failed:", error);
      res.status(500).json({ message: "تعذر إرسال التقارير الشهرية" });
    }
  },
);

// ============================================
// دليل الناشر
// ============================================

router.get("/api/publisher/portal/guide", async (_req, res) => {
  try {
    res.json({ sections: await getPublishedGuideSections() });
  } catch (error) {
    console.error("[Publisher Portal] guide failed:", error);
    res.status(500).json({ message: "تعذر جلب دليل الناشر" });
  }
});

const guideSectionSchema = z.object({
  title: z.string().trim().min(2, "العنوان مطلوب"),
  content: z.string().trim().min(10, "المحتوى مطلوب (10 أحرف على الأقل)"),
  displayOrder: z.coerce.number().int().min(0).optional(),
  isPublished: z.boolean().optional(),
});

router.get("/api/admin/publishers/guide", requireAuth, requirePublisherManagement, async (_req, res) => {
  try {
    res.json({ sections: await listGuideSectionsAdmin() });
  } catch (error) {
    console.error("[Publisher Portal] admin guide list failed:", error);
    res.status(500).json({ message: "تعذر جلب أقسام الدليل" });
  }
});

router.post("/api/admin/publishers/guide", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const parsed = guideSectionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات غير صحيحة" });
    }
    const section = await createGuideSection((req.user as { id: string }).id, parsed.data);
    res.status(201).json(section);
  } catch (error) {
    console.error("[Publisher Portal] guide create failed:", error);
    res.status(500).json({ message: "تعذر إضافة القسم" });
  }
});

/** زراعة المحتوى الاحترافي الافتراضي — يتخطى العناوين الموجودة */
router.post("/api/admin/publishers/guide/seed-defaults", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const result = await seedDefaultGuideSections((req.user as { id: string }).id);
    res.status(201).json(result);
  } catch (error) {
    console.error("[Publisher Portal] guide seed failed:", error);
    res.status(500).json({ message: "تعذر زراعة أقسام الدليل الافتراضية" });
  }
});

router.patch("/api/admin/publishers/guide/:id", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const parsed = guideSectionSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات غير صحيحة" });
    }
    const section = await updateGuideSection((req.user as { id: string }).id, req.params.id, parsed.data);
    if (!section) return res.status(404).json({ message: "القسم غير موجود" });
    res.json(section);
  } catch (error) {
    console.error("[Publisher Portal] guide update failed:", error);
    res.status(500).json({ message: "تعذر تحديث القسم" });
  }
});

router.delete("/api/admin/publishers/guide/:id", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const deleted = await deleteGuideSection(req.params.id);
    if (!deleted) return res.status(404).json({ message: "القسم غير موجود" });
    res.json({ message: "حُذف القسم" });
  } catch (error) {
    console.error("[Publisher Portal] guide delete failed:", error);
    res.status(500).json({ message: "تعذر حذف القسم" });
  }
});

// ============================================
// طلبات الناشرين (تجديد الباقة ...)
// ============================================

const portalRequestSchema = z.object({
  type: z.enum(["renewal", "window_extension", "other"]).optional(),
  message: z.string().trim().max(1000).optional(),
});

router.get("/api/publisher/portal/requests", async (req, res) => {
  try {
    const publisher = (req as any).publisher as { id: string };
    res.json({ requests: await listOwnPublisherRequests(publisher.id) });
  } catch (error) {
    console.error("[Publisher Portal] own requests failed:", error);
    res.status(500).json({ message: "تعذر جلب طلباتكم" });
  }
});

router.post("/api/publisher/portal/requests", async (req, res) => {
  try {
    const parsed = portalRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات غير صحيحة" });
    }
    const result = await createPublisherRequest(
      (req as any).publisher,
      requestUserId(req),
      parsed.data,
    );
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.status(201).json({ message: result.message });
  } catch (error) {
    console.error("[Publisher Portal] request create failed:", error);
    res.status(500).json({ message: "تعذر إرسال الطلب" });
  }
});

router.post("/api/publisher/portal/requests/:id/respond", async (req, res) => {
  try {
    const parsed = z.object({ response: z.enum(["accepted", "contact"]) }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ message: "بيانات غير صحيحة" });
    const result = await respondToRenewalOffer(
      (req as any).publisher,
      req.params.id,
      requestUserId(req),
      parsed.data.response,
      { notifyAdmins },
    );
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ message: result.message });
  } catch (error) {
    console.error("[Publisher Portal] renewal respond failed:", error);
    res.status(500).json({ message: "تعذر إرسال ردكم" });
  }
});

// ============================================
// تقارير الوكالة: تقرير الخبر، التقرير الشهري، كشف الحساب، التجديد
// ============================================

router.get("/api/publisher/portal/articles/:id/report", async (req, res) => {
  try {
    const report = await getPortalArticleReport((req as any).publisher, req.params.id);
    if (!report) return res.status(404).json({ message: "الخبر غير موجود" });
    res.json(report);
  } catch (error) {
    console.error("[Publisher Portal] article report failed:", error);
    res.status(500).json({ message: "تعذر تجهيز تقرير الخبر" });
  }
});

router.get("/api/publisher/portal/reports/monthly", async (req, res) => {
  try {
    const now = new Date();
    const fallback = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const requested = typeof req.query.month === "string" ? req.query.month : undefined;
    const month = isValidMonth(requested) ? requested : fallback;
    res.json(await getPortalMonthlyReport((req as any).publisher, month));
  } catch (error) {
    console.error("[Publisher Portal] monthly report failed:", error);
    res.status(500).json({ message: "تعذر تجهيز التقرير الشهري" });
  }
});

router.get("/api/publisher/portal/statement", async (req, res) => {
  try {
    res.json({ months: await getPortalStatement((req as any).publisher) });
  } catch (error) {
    console.error("[Publisher Portal] statement failed:", error);
    res.status(500).json({ message: "تعذر تجهيز كشف الحساب" });
  }
});

router.get("/api/publisher/portal/renewal", async (req, res) => {
  try {
    res.json(await getPortalRenewal((req as any).publisher));
  } catch (error) {
    console.error("[Publisher Portal] renewal failed:", error);
    res.status(500).json({ message: "تعذر جلب حالة التجديد" });
  }
});

// ============================================
// النشر الاجتماعي للوكالة (X على حساب سبق)
// ============================================

function socialError(res: Response, error: unknown, fallback: string) {
  if (error instanceof SocialPublishValidationError) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error(`[Publisher Portal] ${fallback}:`, error);
  res.status(500).json({ message: fallback });
}

router.get("/api/publisher/portal/social/settings", async (req, res) => {
  const publisher = (req as any).publisher;
  res.json({ mode: agencySocialMode(publisher), freeTweetMode: await agencyFreeTweetModeEffective(publisher) });
});

router.get("/api/publisher/portal/social/posts", async (req, res) => {
  try {
    res.json({ posts: await listAgencySocialPosts((req as any).publisher) });
  } catch (error) {
    socialError(res, error, "تعذر جلب المنشورات الاجتماعية");
  }
});

router.get("/api/publisher/portal/articles/:id/social", async (req, res) => {
  try {
    const status = await getAgencySocialStatus((req as any).publisher, req.params.id);
    if (!status) return res.status(404).json({ message: "الخبر غير موجود" });
    res.json(status);
  } catch (error) {
    socialError(res, error, "تعذر جلب حالة النشر الاجتماعي");
  }
});

const agencySocialSchema = z.object({
  text: z.string().trim().min(1, "نص التغريدة مطلوب").max(2000, "النص طويل جدًا"),
  textSource: z.enum(["title", "custom", "ai"]),
  includeLink: z.boolean(),
  media: z.enum(["article", "images", "video", "none"]),
  mediaUrls: z.array(z.string().min(1).max(2000)).max(4).default([]),
  requestedAt: z.string().datetime({ offset: true }).nullish(),
  action: z.enum(["submit", "publish_now", "schedule"]),
});

router.post("/api/publisher/portal/articles/:id/social", async (req, res) => {
  try {
    const parsed = agencySocialSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات غير صحيحة" });
    }
    const { requestedAt, ...input } = parsed.data;
    const result = await saveAgencySocialPost((req as any).publisher, requestUserId(req), req.params.id, {
      ...input,
      requestedAt: requestedAt ? new Date(requestedAt) : null,
    });
    res.status(result.outcome === "submitted" ? 201 : 200).json(result);
  } catch (error) {
    socialError(res, error, "تعذر حفظ التغريدة");
  }
});

router.post("/api/publisher/portal/articles/:id/social/suggest", async (req, res) => {
  try {
    res.json(await suggestAgencySocialText((req as any).publisher, requestUserId(req), req.params.id));
  } catch (error) {
    socialError(res, error, "تعذر توليد النص، يمكنكم كتابته يدويًا");
  }
});

router.post("/api/publisher/portal/social/posts/:id/withdraw", async (req, res) => {
  try {
    await withdrawAgencySocialPost((req as any).publisher, requestUserId(req), req.params.id);
    res.json({ message: "سُحبت التغريدة" });
  } catch (error) {
    socialError(res, error, "تعذر سحب التغريدة");
  }
});

// التغريدة المفردة (بلا خبر): يفعّلها فريق سبق لكل وكالة
router.get("/api/publisher/portal/social/free", async (req, res) => {
  try {
    const postId = typeof req.query.post === "string" && req.query.post ? req.query.post : null;
    res.json(await getAgencyFreeTweetStatus((req as any).publisher, postId));
  } catch (error) {
    socialError(res, error, "تعذر جلب إعداد التغريدات المفردة");
  }
});

const agencyFreeTweetSchema = z.object({
  postId: z.string().min(1).max(100).nullish(),
  text: z.string().trim().min(1, "نص التغريدة مطلوب").max(2000, "النص طويل جدًا"),
  linkUrl: z.string().trim().max(2000).nullish(),
  media: z.enum(["none", "images", "video"]),
  mediaUrls: z.array(z.string().min(1).max(2000)).max(4).default([]),
  requestedAt: z.string().datetime({ offset: true }).nullish(),
  action: z.enum(["submit", "publish_now", "schedule"]),
}).strict();

router.post("/api/publisher/portal/social/free", async (req, res) => {
  try {
    const parsed = agencyFreeTweetSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const message = issue?.code === "unrecognized_keys"
        ? `حقول غير معروفة: ${issue.keys.join("، ")}`
        : issue?.message ?? "بيانات غير صحيحة";
      return res.status(400).json({ message });
    }
    const { requestedAt, postId, linkUrl, ...input } = parsed.data;
    const result = await saveAgencyFreeTweet(
      (req as any).publisher,
      requestUserId(req),
      { ...input, linkUrl: linkUrl ?? null, requestedAt: requestedAt ? new Date(requestedAt) : null },
      postId ?? null,
    );
    res.status(result.outcome === "submitted" ? 201 : 200).json(result);
  } catch (error) {
    socialError(res, error, "تعذر حفظ التغريدة");
  }
});

// رابط رفع موقّع لفيديو التغريدة، نفس مسار صفحة النشر الاجتماعي
router.post("/api/publisher/portal/social/media/upload-url", async (req, res) => {
  try {
    const publisher = (req as any).publisher;
    if (agencySocialMode(publisher) === "off" && (await agencyFreeTweetModeEffective(publisher)) === "off") {
      return res.status(403).json({ message: "النشر الاجتماعي غير مفعّل لوكالتكم" });
    }
    const { ObjectStorageService } = await import("../objectStorage");
    res.json({ uploadURL: await new ObjectStorageService().getObjectEntityUploadURL() });
  } catch (error) {
    socialError(res, error, "تعذر إنشاء رابط الرفع");
  }
});

const REQUEST_STATUSES: readonly (PublisherRequestStatus | "all")[] = [
  "open",
  "offered",
  "accepted",
  "closed",
  "rejected",
  "all",
];

router.get("/api/admin/publishers/requests", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const requested = req.query.status as PublisherRequestStatus | "all" | undefined;
    const status = requested && REQUEST_STATUSES.includes(requested) ? requested : "open";
    const requests = await listPublisherRequests(status);
    // بداية الباقة الجديدة المقترحة في نموذج العرض: لحظة انتهاء الحالية
    const withDefaults = await Promise.all(
      requests.map(async (r) =>
        r.type === "renewal" && (r.status === "open" || r.status === "offered")
          ? { ...r, defaultStartDate: await defaultRenewalStart(r.publisherId) }
          : r,
      ),
    );
    res.json({ requests: withDefaults, status });
  } catch (error) {
    console.error("[Publisher Portal] requests list failed:", error);
    res.status(500).json({ message: "تعذر جلب الطلبات" });
  }
});

const rejectRequestSchema = z.object({ note: z.string().trim().max(500).optional() });

router.post("/api/admin/publishers/requests/:id/close", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const closed = await resolvePublisherRequest(req.params.id, (req.user as { id: string }).id, "close");
    if (!closed) return res.status(404).json({ message: "الطلب غير موجود أو معالج بالفعل" });
    res.json({ message: "أُغلق الطلب" });
  } catch (error) {
    console.error("[Publisher Portal] request close failed:", error);
    res.status(500).json({ message: "تعذر إغلاق الطلب" });
  }
});

router.post("/api/admin/publishers/requests/:id/reject", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const parsed = rejectRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ message: "بيانات غير صحيحة" });

    const rejected = await resolvePublisherRequest(
      req.params.id,
      (req.user as { id: string }).id,
      "reject",
      parsed.data.note,
    );
    if (!rejected) return res.status(404).json({ message: "الطلب غير موجود أو معالج بالفعل" });
    res.json({ message: "رُفض الطلب وأُبلغت الوكالة" });
  } catch (error) {
    console.error("[Publisher Portal] request reject failed:", error);
    res.status(500).json({ message: "تعذر رفض الطلب" });
  }
});

const offerSchema = z.object({
  packageType: z.enum(["unlimited", "limited"]),
  totalCredits: z.number().int().positive().max(100_000).nullable().optional(),
  durationMonths: z.number().int().min(1).max(36),
  startDate: z.string().datetime().nullable().optional(),
  price: z.number().nonnegative().max(100_000_000).nullable().optional(),
  currency: z.string().trim().max(8).optional(),
  validUntil: z.string().datetime(),
  note: z.string().trim().max(1000).nullable().optional(),
});

router.post("/api/admin/publishers/requests/:id/offer", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const parsed = offerSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message ?? "بيانات العرض غير صحيحة" });
    }
    const result = await sendRenewalOffer(req.params.id, (req.user as { id: string }).id, parsed.data, {
      notifyMembers: notifyPublisherMembers,
    });
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ message: result.message });
  } catch (error) {
    console.error("[Publisher Portal] renewal offer failed:", error);
    res.status(500).json({ message: "تعذر إرسال العرض" });
  }
});

router.post("/api/admin/publishers/requests/:id/activate", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const result = await activateRenewal(req.params.id, (req.user as { id: string }).id, {
      notifyMembers: notifyPublisherMembers,
    });
    if (!result.ok) return res.status(result.status).json({ message: result.message });
    res.json({ message: result.message, creditId: result.creditId });
  } catch (error) {
    console.error("[Publisher Portal] renewal activate failed:", error);
    res.status(500).json({ message: "تعذر تفعيل الباقة" });
  }
});

router.delete("/api/admin/publishers/requests/:id", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const deleted = await deletePublisherRequest(req.params.id);
    if (!deleted) return res.status(404).json({ message: "الطلب غير موجود" });
    res.json({ message: "حُذف الطلب" });
  } catch (error) {
    console.error("[Publisher Portal] request delete failed:", error);
    res.status(500).json({ message: "تعذر حذف الطلب" });
  }
});

// ============================================
// قائمة الناشرين الغنية (بطاقات الإدارة)
// ============================================

// طابور مراجعة مواد الوكالات — GET كان مفقوداً كلياً (الواجهة كانت
// تسقط على مسار /:id القديم). المعلقة الأقدم إرسالاً أولاً (SLA).
router.get("/api/admin/publishers/articles", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const rawState = String(req.query.reviewState ?? "");
    const reviewState = rawState === "pending" || rawState === "needs_changes" ? rawState : undefined;
    const rawArticle = typeof req.query.articleId === "string" ? req.query.articleId.trim() : "";
    const articleId = rawArticle && rawArticle.length <= 64 ? rawArticle : undefined;
    res.json(await listAgencyReviewQueue({ page, limit, status: req.query.status as string | undefined, reviewState, articleId }));
  } catch (error) {
    console.error("[Publisher Portal] review queue failed:", error);
    res.status(500).json({ message: "تعذر جلب طابور المراجعة" });
  }
});

router.get("/api/admin/publishers/analytics", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const raw = String(req.query.range ?? "month");
    const range: AnalyticsRange = raw === "30d" || raw === "all" ? raw : "month";
    res.json(await getPublisherAnalytics(range));
  } catch (error) {
    console.error("[Publisher Portal] analytics failed:", error);
    res.status(500).json({ message: "تعذر جلب تحليلات الناشرين" });
  }
});

router.get("/api/admin/publishers/rich-list", requireAuth, requirePublisherManagement, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit as string) || 24));
    const isActive = req.query.isActive === "true" ? true : req.query.isActive === "false" ? false : undefined;
    const rawKind = String(req.query.kind ?? "");
    const kind = rawKind === "individual" || rawKind === "organization" ? rawKind : undefined;
    const list = await listPublishersRich({ page, limit, isActive, kind });
    // «نبض» كل وكالة (نشر الشهر + آخر 14 يومًا) لخط النشاط في القائمة. قراءة فقط،
    // وفشله لا يُسقط القائمة: تعود الوكالة بلا نبض.
    const [pulses, healthCounts, kindCounts] = await Promise.all([
      loadAgencyPulses(list.publishers.map((p) => p.id)).catch(() => new Map()),
      // شريط الصحة على كل الوكالات لا الصفحة الحالية
      getPublisherHealthCounts().catch(() => null),
      getPublisherKindCounts().catch(() => null),
    ]);
    res.json({
      ...list,
      healthCounts,
      kindCounts,
      publishers: list.publishers.map((p) => (pulses.has(p.id) ? { ...p, pulse: pulses.get(p.id) } : p)),
    });
  } catch (error) {
    console.error("[Publisher Portal] rich list failed:", error);
    res.status(500).json({ message: "تعذر جلب قائمة الناشرين" });
  }
});

router.get("/api/admin/publishers/summary", requireAuth, requirePublisherManagement, async (_req, res) => {
  try {
    res.json(await getPublishersSummary());
  } catch (error) {
    console.error("[Publisher Portal] summary failed:", error);
    res.status(500).json({ message: "تعذر جلب ملخص الناشرين" });
  }
});

export default router;
