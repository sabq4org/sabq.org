/**
 * «إعلانات سبق» — الخدمة الموحدة للإعلانات (docs/systems/ads/SYSTEM.md).
 * لوحة التحكم: /api/sabq-ads/* (مدير/محرر). العموم: serve + event + report/:token.
 * لا استيراد لـ db هنا (ADR-001): الاستعلامات في server/services/sabqAdsService.ts.
 */
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth, requireRole } from "../rbac";
import { cfKeyGenerator, cfValidate, getRealIp } from "../utils/rateLimiting";
import {
  SABQ_AD_EVENT_TYPES,
  SABQ_AD_KINDS,
  SABQ_AD_PLACEMENTS,
  isSabqAdPlacement,
} from "@shared/sabqAds";
import {
  SabqAdsError,
  createAd,
  decideAd,
  getOverview,
  getReportByToken,
  getReportForAdmin,
  getStats,
  recordEvent,
  serveAds,
  clearServeCache,
  paidHalalasForAd,
} from "../services/sabqAdsService";
import { autofillFromUrl } from "../services/sabqAdsAutofill";
import { emailAdvertiserDecision, notifyRefundNeeded } from "../services/sabqAdsNotify";

const router = Router();

const staffOnly = [requireAuth, requireRole("admin", "editor", "superadmin", "chief_editor")];

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
}

function userIdOf(req: Request): string {
  return String((req.user as { id?: string } | undefined)?.id ?? "");
}

function fail(res: Response, err: unknown, where: string) {
  if (err instanceof SabqAdsError) return res.status(err.httpStatus).json({ message: err.message });
  console.error(`[sabq-ads] ${where} failed`, err);
  return res.status(500).json({ message: "تعذر إكمال الطلب" });
}

const eventLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 900,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: cfKeyGenerator,
  validate: cfValidate,
  message: { ok: false },
});

const autofillLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: cfKeyGenerator,
  validate: cfValidate,
  message: { message: "محاولات كثيرة. حاول بعد قليل." },
});

// ─── للقراء ───

router.get("/api/sabq-ads/serve", async (req, res) => {
  const placement = String(req.query.placement || "");
  if (!isSabqAdPlacement(placement)) return res.status(400).json({ ads: [] });
  const limit = Math.min(3, Math.max(1, Number(req.query.limit) || 1));
  const category = typeof req.query.category === "string" ? req.query.category.slice(0, 80) : null;
  try {
    const ads = await serveAds({ placement, category, userAgent: req.get("user-agent") || "", limit });
    res.set("Cache-Control", "public, max-age=30, s-maxage=60");
    res.set("Vary", "User-Agent");
    return res.json({ ads });
  } catch (err) {
    console.error("[sabq-ads] serve failed", err);
    res.set("Cache-Control", "no-store");
    return res.json({ ads: [] });
  }
});

const eventSchema = z.object({
  adId: z.string().min(1).max(64),
  type: z.enum(SABQ_AD_EVENT_TYPES),
  category: z.string().max(80).optional().nullable(),
});

router.post("/api/sabq-ads/event", eventLimiter, async (req, res) => {
  noStore(res);
  let body: unknown = req.body;
  // sendBeacon يرسل text/plain أحيانًا.
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false });
    }
  }
  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) return res.status(400).json({ ok: false });
  try {
    const r = await recordEvent({
      adId: parsed.data.adId,
      type: parsed.data.type,
      ip: getRealIp(req),
      userAgent: req.get("user-agent") || "",
      categorySlug: parsed.data.category ?? null,
    });
    // الإعلانات ذات الميزانية اليومية: تُحتسب النقرة المعدودة في الإنفاق ويُعلَّم الإعلان عند بلوغ حده.
    if (r.counted && parsed.data.type === "click" && r.dailyBudgetEnabled) {
      const { checkAndUpdateDailySpend } = await import("./nativeAds");
      await checkAndUpdateDailySpend(parsed.data.adId, "click", r.costPerClick ?? 0).catch((err) =>
        console.error("[sabq-ads] daily spend failed", err),
      );
    }
    return res.json({ ok: true, counted: r.counted });
  } catch (err) {
    console.error("[sabq-ads] event failed", err);
    return res.json({ ok: false });
  }
});

router.get("/api/sabq-ads/report/:token", async (req, res) => {
  noStore(res);
  res.set("X-Robots-Tag", "noindex, nofollow");
  try {
    const report = await getReportByToken(String(req.params.token || ""));
    if (!report) return res.status(404).json({ message: "التقرير غير موجود" });
    return res.json(report);
  } catch (err) {
    return fail(res, err, "public report");
  }
});

// ─── لوحة التحكم ───

router.get("/api/sabq-ads/overview", ...staffOnly, async (_req, res) => {
  noStore(res);
  try {
    return res.json(await getOverview());
  } catch (err) {
    return fail(res, err, "overview");
  }
});

router.get("/api/sabq-ads/stats", ...staffOnly, async (_req, res) => {
  noStore(res);
  try {
    return res.json(await getStats());
  } catch (err) {
    return fail(res, err, "stats");
  }
});

router.get("/api/sabq-ads/ads/:id/report", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const report = await getReportForAdmin(String(req.params.id));
    if (!report) return res.status(404).json({ message: "الإعلان غير موجود" });
    return res.json(report);
  } catch (err) {
    return fail(res, err, "admin report");
  }
});

const httpsUrl = z
  .string()
  .trim()
  .url()
  .max(2000)
  .refine((v) => /^https:\/\//i.test(v), "الرابط يجب أن يبدأ بـ https");

// صورة من رابط https، أو مرفوعة عبر رفع صور المعلنين (/public-objects/advertiser-ads/ أو /uploads/advertiser-ads/).
const imageUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => /^https:\/\/[^\s]+$/i.test(v) || /^\/(public-objects|uploads)\/advertiser-ads\/[A-Za-z0-9._-]+$/.test(v), "الصورة غير صالحة");

const createSchema = z.object({
  title: z.string().trim().min(4).max(120),
  description: z.string().trim().max(300).optional().nullable(),
  imageUrl: imageUrlSchema,
  destinationUrl: httpsUrl,
  advertiserName: z.string().trim().min(2).max(120),
  advertiserEmail: z.string().trim().email().max(200).optional().nullable().or(z.literal("")),
  callToAction: z.string().trim().max(40).optional().nullable(),
  adKind: z.enum(SABQ_AD_KINDS),
  placement: z.enum(SABQ_AD_PLACEMENTS),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional().nullable(),
  goalImpressions: z.number().int().min(1000).max(10_000_000).optional().nullable(),
  publish: z.boolean().default(false),
});

router.post("/api/sabq-ads", ...staffOnly, async (req, res) => {
  noStore(res);
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات ناقصة" });
  try {
    const ad = await createAd(
      {
        ...parsed.data,
        advertiserEmail: parsed.data.advertiserEmail || null,
        endDate: parsed.data.endDate ?? null,
        goalImpressions: parsed.data.goalImpressions ?? null,
      },
      userIdOf(req),
    );
    clearServeCache();
    return res.status(201).json(ad);
  } catch (err) {
    return fail(res, err, "create");
  }
});

const decisionSchema = z.object({
  decision: z.enum(["approve", "reject", "pause", "resume"]),
  reason: z.string().trim().max(300).optional().nullable(),
});

router.post("/api/sabq-ads/:id/decision", ...staffOnly, async (req, res) => {
  noStore(res);
  const parsed = decisionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: "قرار غير معروف" });
  try {
    const ad = await decideAd({ id: String(req.params.id), ...parsed.data, userId: userIdOf(req) });
    clearServeCache();
    if (parsed.data.decision === "approve") void emailAdvertiserDecision(ad);
    if (parsed.data.decision === "reject") {
      // طلب مدفوع من «أعلن معنا»: نعيد المبلغ كاملًا (يدويًا من Tap) ونخبر المعلن والإدارة.
      const paidSar = ad.isSelfServe ? Math.round((await paidHalalasForAd(ad.id).catch(() => 0)) / 100) : 0;
      if (paidSar > 0) notifyRefundNeeded(ad, paidSar);
      void emailAdvertiserDecision(ad, { refundSar: paidSar || undefined });
    }
    return res.json({ id: ad.id, status: ad.status });
  } catch (err) {
    return fail(res, err, "decision");
  }
});

router.post("/api/sabq-ads/autofill", ...staffOnly, autofillLimiter, async (req, res) => {
  noStore(res);
  const url = typeof req.body?.url === "string" ? req.body.url : "";
  if (!url || url.length > 2000) return res.status(400).json({ message: "ألصق رابط المعلن" });
  try {
    return res.json(await autofillFromUrl(url));
  } catch (err) {
    const message = err instanceof Error && /[؀-ۿ]/.test(err.message) ? err.message : "تعذر قراءة الصفحة";
    return res.status(422).json({ message });
  }
});

export default router;
