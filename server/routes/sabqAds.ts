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
import { notifyAccounting } from "../services/sabqAdsAccounting";
import { emailAdvertiserDecision, emailAdvertiserOrderPaid, emailTransferDetails, notifyRefundNeeded } from "../services/sabqAdsNotify";
import {
  cancelTransferOrder,
  confirmTransferPayment,
  getPaymentSettings,
  listAwaitingPayment,
  markTransferSent,
  prepareTransferDetails,
  receiptKeyForAd,
  invoiceDocKeyForAd,
  invoiceForAd,
  savePaymentSettings,
  tapConfigured,
} from "../services/sabqAdsTransfer";
import { ObjectStorageService } from "../objectStorage";

const router = Router();

const staffOnly = [requireAuth, requireRole("admin", "editor", "superadmin", "chief_editor")];
// بيانات الحساب البنكي وطرق الدفع: الإدارة فقط.
const adminOnly = [requireAuth, requireRole("admin", "superadmin")];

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

// ─── التحويل البنكي (shared/sabqAdsTransfer.ts) ───

router.get("/api/sabq-ads/awaiting", ...staffOnly, async (_req, res) => {
  noStore(res);
  try {
    const [orders, settings] = await Promise.all([listAwaitingPayment(), getPaymentSettings()]);
    return res.json({ orders, bankReady: Boolean(settings.bank.iban && settings.bank.beneficiary && settings.bank.bankName) });
  } catch (err) {
    return fail(res, err, "awaiting");
  }
});

const sendTransferSchema = z.object({ note: z.string().trim().max(300).optional().nullable() }).strict();

router.post("/api/sabq-ads/awaiting/:id/send-transfer", ...staffOnly, async (req, res) => {
  noStore(res);
  const parsed = sendTransferSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: "بيانات غير صحيحة" });
  try {
    const p = await prepareTransferDetails(String(req.params.id), parsed.data.note || null);
    // 422 لا 502: الواجهة تعرض رسالة الخادم كما هي بدل «الخادم غير متاح».
    const sent = await emailTransferDetails(p.to, p.lines);
    if (!sent) return res.status(422).json({ message: "تعذر إرسال البريد الآن. انسخ النص وأرسله بواتساب، أو حاول بعد قليل." });
    const prev = Number((p.tx.metadata as { transferSentCount?: number } | null)?.transferSentCount) || 0;
    await markTransferSent(p.tx.id, userIdOf(req), prev);
    return res.json({ ok: true });
  } catch (err) {
    return fail(res, err, "send-transfer");
  }
});

/** نسخ النص لواتساب يُسجَّل «أُرسلت البيانات» كذلك (الموظف أرسلها بنفسه). */
router.post("/api/sabq-ads/awaiting/:id/mark-sent", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const p = await prepareTransferDetails(String(req.params.id), null).catch(async (err) => {
      // بلا بريد للمعلن ما زال النسخ لواتساب ممكنًا.
      if (err instanceof SabqAdsError && err.httpStatus === 409 && /بريد/.test(err.message)) return null;
      throw err;
    });
    if (p) {
      const prev = Number((p.tx.metadata as { transferSentCount?: number } | null)?.transferSentCount) || 0;
      await markTransferSent(p.tx.id, userIdOf(req), prev);
    }
    return res.json({ ok: true });
  } catch (err) {
    return fail(res, err, "mark-sent");
  }
});

router.get("/api/sabq-ads/awaiting/:id/receipt", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const key = await receiptKeyForAd(String(req.params.id));
    if (!key) return res.status(404).json({ message: "لا يوجد إيصال" });
    const url = await new ObjectStorageService().getPrivateFileDownloadURL(key, 300);
    return res.redirect(302, url);
  } catch (err) {
    return fail(res, err, "receipt");
  }
});

router.get("/api/sabq-ads/ads/:id/invoice", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const view = await invoiceForAd(String(req.params.id));
    if (!view) return res.status(404).json({ message: "لا يوجد طلب دفع لهذا الإعلان" });
    return res.json(view);
  } catch (err) {
    return fail(res, err, "invoice");
  }
});

router.get("/api/sabq-ads/ads/:id/invoice-doc/:kind(vat|address)", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const key = await invoiceDocKeyForAd(String(req.params.id), req.params.kind === "vat" ? "vat" : "address");
    if (!key) return res.status(404).json({ message: "لا يوجد ملف" });
    const url = await new ObjectStorageService().getPrivateFileDownloadURL(key, 300);
    return res.redirect(302, url);
  } catch (err) {
    return fail(res, err, "invoice-doc");
  }
});

const confirmSchema = z
  .object({
    receivedSar: z.number().positive("اكتب المبلغ الواصل").max(1_000_000),
    transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "تاريخ التحويل غير صحيح"),
    bankRef: z.string().trim().max(80).optional().nullable(),
    approveNow: z.boolean().default(false),
    acceptDifferentAmount: z.boolean().default(false),
  })
  .strict();

router.post("/api/sabq-ads/awaiting/:id/confirm", ...staffOnly, async (req, res) => {
  noStore(res);
  const parsed = confirmSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    const r = await confirmTransferPayment({
      adId: String(req.params.id),
      receivedHalalas: Math.round(parsed.data.receivedSar * 100),
      transferDate: parsed.data.transferDate,
      bankRef: parsed.data.bankRef || null,
      approveNow: parsed.data.approveNow,
      acceptDifferentAmount: parsed.data.acceptDifferentAmount,
      userId: userIdOf(req),
    });
    clearServeCache();
    if (r.approved) void emailAdvertiserDecision(r.ad);
    else void emailAdvertiserOrderPaid(r.ad, Math.round(r.totalHalalas / 100));
    void notifyAccounting("payment.confirmed", r.ad.id);
    return res.json({ id: r.ad.id, status: r.ad.status });
  } catch (err) {
    return fail(res, err, "confirm");
  }
});

router.post("/api/sabq-ads/awaiting/:id/cancel", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const ad = await cancelTransferOrder(String(req.params.id), userIdOf(req));
    void notifyAccounting("order.cancelled", ad.id);
    return res.json({ id: ad.id, status: ad.status });
  } catch (err) {
    return fail(res, err, "cancel");
  }
});

router.get("/api/sabq-ads/payment-settings", ...adminOnly, async (_req, res) => {
  noStore(res);
  try {
    return res.json({ settings: await getPaymentSettings(), tapConfigured: tapConfigured() });
  } catch (err) {
    return fail(res, err, "payment-settings");
  }
});

const settingsSchema = z
  .object({
    tapEnabled: z.boolean(),
    bank: z.object({ beneficiary: z.string().max(160), bankName: z.string().max(120), iban: z.string().max(60) }).strict(),
    alertEmail: z.union([z.literal(""), z.string().trim().email("البريد غير صحيح").max(200)]),
  })
  .strict();

router.put("/api/sabq-ads/payment-settings", ...adminOnly, async (req, res) => {
  noStore(res);
  const parsed = settingsSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    return res.json({ settings: await savePaymentSettings(parsed.data), tapConfigured: tapConfigured() });
  } catch (err) {
    return fail(res, err, "payment-settings save");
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
