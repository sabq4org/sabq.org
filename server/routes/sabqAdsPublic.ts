/**
 * «أعلن معنا» (/advertise): مسارات عامة بلا تسجيل دخول.
 * - GET  /api/sabq-ads/public/packages     الباقات مع الضريبة
 * - POST /api/sabq-ads/public/autofill     «لافت» يقرأ رابط المعلن (حد لكل IP)
 * - POST /api/sabq-ads/public/order        إنشاء الطلب ورابط الدفع (حد لكل IP)
 * - GET  /api/sabq-ads/public/order/:token حالة الطلب بعد الدفع
 * لا استيراد لـ db هنا (ADR-001).
 */
import { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { cfKeyGenerator, cfValidate } from "../utils/rateLimiting";
import { SELF_SERVE_PLACEMENTS, normalizeSaudiMobile } from "@shared/sabqAds";
import { SabqAdsError } from "../services/sabqAdsService";
import { autofillFromUrl } from "../services/sabqAdsAutofill";
import { createOrder, getOrder, listOrderPackages } from "../services/sabqAdsOrders";

const router = Router();

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
}

const limiter = (limit: number, message: string) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: cfKeyGenerator,
    validate: cfValidate,
    message: { message },
  });

const autofillLimiter = limiter(20, "محاولات كثيرة. اكتب بيانات إعلانك بنفسك أو حاول بعد قليل.");
const orderLimiter = limiter(8, "طلبات كثيرة. حاول بعد قليل.");
const statusLimiter = limiter(120, "محاولات كثيرة. حاول بعد قليل.");

function baseUrl(): string {
  return (process.env.FRONTEND_URL || "https://sabq.org").replace(/\/+$/, "");
}

router.get("/api/sabq-ads/public/packages", async (_req, res) => {
  try {
    const data = await listOrderPackages();
    res.set("Cache-Control", "public, max-age=60");
    return res.json({ data });
  } catch (err) {
    console.error("[sabq-ads] packages failed", err);
    res.set("Cache-Control", "no-store");
    return res.status(503).json({ message: "تعذر تحميل الباقات" });
  }
});

router.post("/api/sabq-ads/public/autofill", autofillLimiter, async (req, res) => {
  noStore(res);
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!url || url.length > 2000) return res.status(400).json({ message: "ألصق رابط صفحتك أو منتجك" });
  try {
    return res.json(await autofillFromUrl(url));
  } catch (err) {
    const message = err instanceof Error && /[؀-ۿ]/.test(err.message) ? err.message : "تعذر قراءة الصفحة";
    return res.status(422).json({ message });
  }
});

const httpsUrl = z
  .string()
  .trim()
  .url("الرابط غير صحيح")
  .max(2000)
  .refine((v) => /^https:\/\//i.test(v), "الرابط يجب أن يبدأ بـ https");

const orderSchema = z.object({
  destinationUrl: httpsUrl,
  title: z.string().trim().min(8, "اكتب عنوانًا أوضح (8 أحرف على الأقل)").max(120, "العنوان طويل"),
  description: z.string().trim().max(300).optional().nullable(),
  imageUrl: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => /^https:\/\/[^\s]+$/i.test(v) || /^\/(public-objects|uploads)\/advertiser-ads\/[A-Za-z0-9._-]+$/.test(v), "أضف صورة للإعلان"),
  callToAction: z.string().trim().max(30).optional().nullable(),
  placement: z.enum(SELF_SERVE_PLACEMENTS as [string, ...string[]]),
  packageId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(2, "اكتب اسمك").max(120),
  mobile: z.string().trim().max(20),
  email: z.string().trim().toLowerCase().email("البريد غير صحيح").max(200),
  company: z.string().trim().max(120).optional().nullable(),
  // حقل مخفي: يملؤه الروبوت فقط.
  website: z.string().max(0).optional(),
});

router.post("/api/sabq-ads/public/order", orderLimiter, async (req, res) => {
  noStore(res);
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات ناقصة" });
  const mobile = normalizeSaudiMobile(parsed.data.mobile);
  if (!mobile) return res.status(400).json({ message: "اكتب رقم جوال سعودي يبدأ بـ 05" });
  try {
    const order = await createOrder(
      {
        destinationUrl: parsed.data.destinationUrl,
        title: parsed.data.title,
        description: parsed.data.description || null,
        imageUrl: parsed.data.imageUrl,
        callToAction: parsed.data.callToAction || null,
        placement: parsed.data.placement as (typeof SELF_SERVE_PLACEMENTS)[number],
        packageId: parsed.data.packageId,
        name: parsed.data.name,
        mobile,
        email: parsed.data.email,
        company: parsed.data.company || null,
      },
      baseUrl(),
    );
    return res.status(201).json(order);
  } catch (err) {
    if (err instanceof SabqAdsError) return res.status(err.httpStatus).json({ message: err.message });
    console.error("[sabq-ads] public order failed", err);
    return res.status(500).json({ message: "تعذر إكمال الطلب، حاول بعد قليل" });
  }
});

router.get("/api/sabq-ads/public/order/:token", statusLimiter, async (req, res) => {
  noStore(res);
  try {
    const order = await getOrder(String(req.params.token || ""));
    if (!order) return res.status(404).json({ message: "الطلب غير موجود" });
    return res.json(order);
  } catch (err) {
    console.error("[sabq-ads] order status failed", err);
    return res.status(500).json({ message: "تعذر قراءة الطلب" });
  }
});

export default router;
