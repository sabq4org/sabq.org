/**
 * «أعلن معنا» (/advertise).
 * الأسعار والطلب للمعلن المسجل دخوله فقط (قراره 2026-12-15: لا أسعار للعلن):
 * - GET  /api/sabq-ads/public/packages     الباقات مع الضريبة (جلسة معلن، وإلا 403 locked)
 * - POST /api/sabq-ads/public/order        إنشاء الطلب (جلسة معلن، حد لكل IP)
 * بلا تسجيل:
 * - POST /api/sabq-ads/public/autofill     «لافت» يقرأ رابط المعلن (حد لكل IP)
 * - GET  /api/sabq-ads/public/order/:token حالة الطلب بعد الدفع
 * - POST /api/sabq-ads/public/order/:token/receipt  إيصال التحويل البنكي (تخزين خاص، حد لكل IP)
 * - POST /api/sabq-ads/public/invoice-doc  الشهادة الضريبية أو العنوان الوطني (تخزين خاص، حد لكل IP)
 * - GET  /api/sabq-ads/public/invoice-saved  بيانات الفاتورة المحفوظة للمعلن المسجل دخوله فقط
 * لا استيراد لـ db هنا (ADR-001).
 */
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { cfKeyGenerator, cfValidate } from "../utils/rateLimiting";
import { SELF_SERVE_PLACEMENT, normalizeSaudiMobile, parseStartDay } from "@shared/sabqAds";
import { SabqAdsError } from "../services/sabqAdsService";
import { autofillFromUrl } from "../services/sabqAdsAutofill";
import multer from "multer";
import { createOrder, getAdvertiserEmail, getOrder, listOrderPackages } from "../services/sabqAdsOrders";
import {
  RECEIPT_MAX_BYTES,
  attachReceipt,
  currentPaymentMethod,
  findTransferOrderByToken,
  getPaymentSettings,
  orderPageUrl,
  verifyReceiptFile,
} from "../services/sabqAdsTransfer";
import { notifyAccounting } from "../services/sabqAdsAccounting";
import { emailAdvertiserOrderReceived, notifyNewTransferOrder, notifyReceiptUploaded } from "../services/sabqAdsNotify";
import { ObjectStorageService, isPrivateObjectStorageConfigured } from "../objectStorage";
import { invoiceInputSchema } from "@shared/sabqAdsInvoice";
import { getSavedInvoice, storeInvoiceDoc } from "../services/sabqAdsInvoice";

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
const receiptLimiter = limiter(10, "محاولات كثيرة. حاول بعد قليل.");
const invoiceDocLimiter = limiter(20, "محاولات رفع كثيرة. حاول بعد قليل.");
const receiptUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: RECEIPT_MAX_BYTES, files: 1 } });

function baseUrl(): string {
  return (process.env.FRONTEND_URL || "https://sabq.org").replace(/\/+$/, "");
}

/** 403 لا 401: 401 في الواجهة يعني «انتهت الجلسة» ويحوّل لصفحة الدخول العامة. */
const SIGNUP_FIRST = { message: "سجّل كمعلن لترى الباقات وأسعارها", locked: true };

router.get("/api/sabq-ads/public/packages", async (req, res) => {
  noStore(res);
  if (!sessionId(req)) return res.status(403).json(SIGNUP_FIRST);
  try {
    const [data, paymentMethod] = await Promise.all([listOrderPackages(), currentPaymentMethod()]);
    return res.json({ data, paymentMethod });
  } catch (err) {
    console.error("[sabq-ads] packages failed", err);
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
  // أسفل الخبر فقط: نسخ الصفحة القديمة المخزنة في المتصفح ترسل مكانًا آخر فيُتجاهل.
  placement: z.string().max(40).optional(),
  /** يوم البدء YYYY-MM-DD بتوقيت الرياض، أو فارغ = فور الموافقة. */
  startDay: z.string().max(10).optional().nullable(),
  packageId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(2, "اكتب اسمك").max(120),
  mobile: z.string().trim().max(20),
  email: z.string().trim().toLowerCase().email("البريد غير صحيح").max(200),
  company: z.string().trim().max(120).optional().nullable(),
  // الشهادة الضريبية والعنوان الوطني إلزاميان لكل طلب (قراره 2026-12-14).
  // نسخ الصفحة القديمة المخزنة في المتصفح قد لا ترسله: يُعامل كفاتورة مبسطة فيُرفض برسالة واضحة.
  invoice: z.preprocess(
    (v) => v ?? { type: "simplified" },
    invoiceInputSchema.refine((v) => v.type === "tax", "أرفق الشهادة الضريبية ووثيقة العنوان الوطني لإصدار الفاتورة"),
  ),
  // حقل مخفي: يملؤه الروبوت فقط.
  website: z.string().max(0).optional(),
});

/**
 * المعلن المسجل دخوله. مسار الطلب معفى من CSRF، فلا نثق بالجلسة إلا إن جاء الطلب من صفحة سبق نفسها
 * (Origin مطابق)، حتى لا يستعمل موقع آخر ملفات معلن محفوظة باسمه.
 */
function sessionId(req: Request): string | null {
  const id = (req.session as { advertiserId?: string } | undefined)?.advertiserId;
  return typeof id === "string" && id ? id : null;
}

function sessionAdvertiserId(req: Request): string | null {
  const id = sessionId(req);
  if (!id) return null;
  const origin = req.get("origin");
  if (!origin) return null;
  try {
    const host = new URL(origin).host;
    const allowed = new Set([new URL(baseUrl()).host, "sabq.org", "www.sabq.org"]);
    if (process.env.NODE_ENV !== "production") allowed.add(req.get("host") || "");
    return allowed.has(host) ? id : null;
  } catch {
    return null;
  }
}

router.post("/api/sabq-ads/public/order", orderLimiter, async (req, res) => {
  noStore(res);
  const signedIn = sessionId(req);
  if (!signedIn) return res.status(403).json(SIGNUP_FIRST);
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات ناقصة" });
  const mobile = normalizeSaudiMobile(parsed.data.mobile);
  if (!mobile) return res.status(400).json({ message: "اكتب رقم جوال سعودي يبدأ بـ 05" });
  let startAt: Date | null;
  try {
    startAt = parseStartDay(parsed.data.startDay);
  } catch (err) {
    return res.status(400).json({ message: err instanceof Error ? err.message : "تاريخ البدء غير صحيح" });
  }
  try {
    // الطلب يُربط بحساب الجلسة نفسه، لا ببريد آخر يُكتب في النموذج.
    const accountEmail = await getAdvertiserEmail(signedIn);
    if (!accountEmail) return res.status(403).json(SIGNUP_FIRST);
    parsed.data.email = accountEmail;
    const order = await createOrder(
      {
        destinationUrl: parsed.data.destinationUrl,
        title: parsed.data.title,
        description: parsed.data.description || null,
        imageUrl: parsed.data.imageUrl,
        callToAction: parsed.data.callToAction || null,
        placement: SELF_SERVE_PLACEMENT,
        startAt,
        packageId: parsed.data.packageId,
        name: parsed.data.name,
        mobile,
        email: parsed.data.email,
        company: parsed.data.company || null,
        invoice: parsed.data.invoice,
        sessionAdvertiserId: sessionAdvertiserId(req),
      },
      baseUrl(),
    );
    if (order.method === "bank") {
      const ad = { id: order.adId, title: parsed.data.title, advertiserName: parsed.data.company || parsed.data.name };
      const pkg = (await listOrderPackages().catch(() => [])).find((p) => p.id === parsed.data.packageId);
      const amountSar = pkg ? pkg.totalHalalas / 100 : 0;
      const alertEmail = (await getPaymentSettings().catch(() => null))?.alertEmail || null;
      notifyNewTransferOrder(ad, { amountSar, orderNumber: order.orderNumber, alertEmail });
      void emailAdvertiserOrderReceived(
        { title: parsed.data.title, advertiserName: parsed.data.name, advertiserEmail: parsed.data.email },
        { orderNumber: order.orderNumber, amountSar, orderUrl: orderPageUrl(order.token) },
      );
    }
    void notifyAccounting("order.created", order.adId);
    return res.status(201).json({ token: order.token, paymentUrl: order.paymentUrl, method: order.method, orderNumber: order.orderNumber });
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

router.post("/api/sabq-ads/public/order/:token/receipt", receiptLimiter, (req, res) => {
  noStore(res);
  receiptUpload.single("file")(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const tooBig = (uploadErr as { code?: string }).code === "LIMIT_FILE_SIZE";
      return res.status(400).json({ message: tooBig ? "الملف أكبر من 8 ميجا" : "تعذر قراءة الملف" });
    }
    if (!req.file) return res.status(400).json({ message: "اختر صورة الإيصال أو ملف PDF" });
    try {
      const found = await findTransferOrderByToken(String(req.params.token || ""));
      if (!found) return res.status(404).json({ message: "الطلب غير موجود" });
      if (found.ad.status !== "pending_payment" || !["pending", "failed"].includes(found.tx.status)) {
        return res.status(409).json({ message: "هذا الطلب لا ينتظر سدادًا" });
      }
      const file = await verifyReceiptFile(req.file.buffer);
      if (!isPrivateObjectStorageConfigured()) return res.status(503).json({ message: "رفع الملفات غير متاح الآن. أرسل الإيصال بالرد على بريد بيانات التحويل." });
      const key = `sabq-ads-receipts/${found.ad.id}/${Date.now()}.${file.ext}`;
      const stored = await new ObjectStorageService().uploadPrivateDocument(key, file.buffer, file.contentType);
      await attachReceipt(found.tx.id, stored.path, file.contentType);
      notifyReceiptUploaded({ id: found.ad.id, title: found.ad.title, advertiserName: found.ad.advertiserName });
      return res.json({ ok: true });
    } catch (err) {
      if (err instanceof SabqAdsError) return res.status(err.httpStatus).json({ message: err.message });
      console.error("[sabq-ads] receipt upload failed", err);
      return res.status(500).json({ message: "تعذر رفع الإيصال، حاول بعد قليل" });
    }
  });
});

router.post("/api/sabq-ads/public/invoice-doc", invoiceDocLimiter, (req, res) => {
  noStore(res);
  receiptUpload.single("file")(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const tooBig = (uploadErr as { code?: string }).code === "LIMIT_FILE_SIZE";
      return res.status(400).json({ message: tooBig ? "الملف أكبر من 8 ميجا" : "تعذر قراءة الملف" });
    }
    if (!req.file) return res.status(400).json({ message: "اختر صورة أو ملف PDF" });
    try {
      const doc = await storeInvoiceDoc(req.file.buffer);
      return res.status(201).json({ docId: doc.docId, kind: doc.contentType === "application/pdf" ? "pdf" : "image", size: req.file.size });
    } catch (err) {
      if (err instanceof SabqAdsError) return res.status(err.httpStatus).json({ message: err.message });
      console.error("[sabq-ads] invoice doc upload failed", err);
      return res.status(500).json({ message: "تعذر رفع الملف، حاول بعد قليل" });
    }
  });
});

router.get("/api/sabq-ads/public/invoice-saved", statusLimiter, async (req, res) => {
  noStore(res);
  // قراءة GET بالجلسة فقط: المتصفح لا يرسل Origin هنا، ومواقع أخرى لا تقرأ الرد (CORS).
  const id = sessionId(req);
  if (!id) return res.json({ saved: null });
  try {
    const saved = await getSavedInvoice(id);
    return res.json({ saved });
  } catch (err) {
    console.error("[sabq-ads] invoice saved read failed", err);
    return res.json({ saved: null });
  }
});

export default router;
