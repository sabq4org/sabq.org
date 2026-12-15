/**
 * حساب المعلن الجديد (النموذج https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU):
 * - POST /api/advertiser/login-code/send     يرسل رمز دخول من 6 أرقام إلى البريد (حد لكل IP وبريد)
 * - POST /api/advertiser/signup-code/send    تسجيل معلن جديد: رمز على البريد، والحساب يُنشأ بعد التحقق
 * - POST /api/advertiser/login-code/verify   يتحقق ويفتح جلسة المعلن (للدخول والتسجيل)
 * - GET  /api/advertiser/portal              بيانات اللوحة: الأرقام والإعلانات وآخر 7 أيام
 * - POST /api/advertiser/portal/ads/:id/pause|resume
 * - GET  /api/advertiser/portal/receipts(/:id) إيصالات الدفع
 * - PATCH /api/advertiser/portal/profile     الاسم والجهة
 * الدخول بكلمة المرور القديم يبقى في advertiserAuth.ts. لا استيراد لـ db هنا (ADR-001).
 */
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { invoiceInputSchema } from "@shared/sabqAdsInvoice";
import { getSavedInvoice, resolveInvoice, saveProfileInvoice } from "../services/sabqAdsInvoice";
import { cfKeyGenerator, cfValidate } from "../utils/rateLimiting";
import { requireAdvertiserAuth } from "./advertiserAuth";
import {
  normalizeAdvertiserEmail,
  sendAdvertiserLoginCode,
  sendAdvertiserSignupCode,
  verifyAdvertiserLoginCode,
} from "../services/advertiserLoginCode";
import { normalizeSaudiMobile } from "@shared/sabqAds";
import { getPortal, getReceipt, listReceipts, setAdPausedByAdvertiser, updatePortalProfile } from "../services/advertiserPortalService";
import { SabqAdsError } from "../services/sabqAdsService";

const router = Router();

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
const sendLimiter = limiter(10, "طلبات كثيرة. حاول بعد قليل.");
const verifyLimiter = limiter(30, "محاولات كثيرة. حاول بعد قليل.");

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
}

function advertiserIdOf(req: Request): string {
  return req.session!.advertiserId!;
}

function fail(res: Response, err: unknown, label: string) {
  if (err instanceof SabqAdsError) return res.status(err.httpStatus).json({ message: err.message });
  console.error(`[advertiser-portal] ${label} failed`, err);
  return res.status(500).json({ message: "حدث خطأ، حاول بعد قليل" });
}

router.post("/api/advertiser/login-code/send", sendLimiter, async (req, res) => {
  noStore(res);
  const email = normalizeAdvertiserEmail(req.body?.email);
  if (!email) return res.status(400).json({ message: "اكتب بريدًا صحيحًا" });
  try {
    const r = await sendAdvertiserLoginCode(email);
    // 200 دائمًا مع ok: حد الإرسال يُعرض رسالةً للمعلن لا خطأً عامًّا.
    return res.json({ ok: r.ok, message: r.message, retryAfterSeconds: r.retryAfterSeconds ?? null });
  } catch (err) {
    return fail(res, err, "send code");
  }
});

const signupSchema = z.object({
  name: z.string().trim().min(2, "اكتب اسمك").max(120),
  company: z.string().trim().min(2, "اكتب اسم المنشأة").max(120),
  mobile: z.string().trim().max(20),
  email: z.string().trim().max(254),
  // حقل مخفي: يملؤه الروبوت فقط.
  website: z.string().max(0).optional(),
});

router.post("/api/advertiser/signup-code/send", sendLimiter, async (req, res) => {
  noStore(res);
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات ناقصة" });
  const email = normalizeAdvertiserEmail(parsed.data.email);
  if (!email) return res.status(400).json({ message: "اكتب بريدًا صحيحًا" });
  const mobile = normalizeSaudiMobile(parsed.data.mobile);
  if (!mobile) return res.status(400).json({ message: "اكتب رقم جوال سعودي يبدأ بـ 05" });
  try {
    const r = await sendAdvertiserSignupCode(email, { name: parsed.data.name, company: parsed.data.company, phone: `+966${mobile}` });
    return res.json({ ok: r.ok, message: r.message, retryAfterSeconds: r.retryAfterSeconds ?? null });
  } catch (err) {
    return fail(res, err, "signup code");
  }
});

router.post("/api/advertiser/login-code/verify", verifyLimiter, async (req, res) => {
  noStore(res);
  const email = normalizeAdvertiserEmail(req.body?.email);
  const code = typeof req.body?.code === "string" ? req.body.code : "";
  if (!email || !code) return res.status(400).json({ message: "اكتب البريد والرمز" });
  try {
    const r = await verifyAdvertiserLoginCode(email, code);
    // 400 لا 401: 401 في الواجهة يعني «انتهت الجلسة» ويحوّل لصفحة الدخول العامة.
    if (!r.ok) return res.status(400).json({ message: r.message });
    // جلسة جديدة لمنع تثبيت الجلسة، مثل الدخول بكلمة المرور.
    req.session.regenerate((err) => {
      if (err) return fail(res, err, "session");
      req.session.advertiserId = r.advertiserId;
      req.session.save((saveErr) => {
        if (saveErr) return fail(res, saveErr, "session save");
        return res.json({ ok: true });
      });
    });
  } catch (err) {
    return fail(res, err, "verify code");
  }
});

router.get("/api/advertiser/portal", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  try {
    const data = await getPortal(advertiserIdOf(req));
    if (!data) return res.status(401).json({ message: "الحساب غير موجود" });
    return res.json(data);
  } catch (err) {
    return fail(res, err, "portal");
  }
});

router.post("/api/advertiser/portal/ads/:id/:action(pause|resume)", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  try {
    await setAdPausedByAdvertiser(advertiserIdOf(req), String(req.params.id), req.params.action === "pause");
    return res.json({ ok: true });
  } catch (err) {
    return fail(res, err, "pause");
  }
});

router.get("/api/advertiser/portal/receipts", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  try {
    return res.json({ data: await listReceipts(advertiserIdOf(req)) });
  } catch (err) {
    return fail(res, err, "receipts");
  }
});

router.get("/api/advertiser/portal/receipts/:id", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  try {
    const r = await getReceipt(advertiserIdOf(req), String(req.params.id));
    if (!r) return res.status(404).json({ message: "الإيصال غير موجود" });
    return res.json(r);
  } catch (err) {
    return fail(res, err, "receipt");
  }
});

const profileSchema = z.object({
  name: z.string().trim().min(2, "الاسم قصير").max(120).optional(),
  company: z.string().trim().max(160).nullable().optional(),
}).strict().refine((v) => v.name !== undefined || v.company !== undefined, "لا شيء للحفظ");

router.patch("/api/advertiser/portal/profile", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  const parsed = profileSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    await updatePortalProfile(advertiserIdOf(req), { name: parsed.data.name, company: parsed.data.company === "" ? null : parsed.data.company });
    return res.json({ ok: true });
  } catch (err) {
    return fail(res, err, "profile");
  }
});

router.get("/api/advertiser/portal/invoice", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  try {
    const saved = await getSavedInvoice(advertiserIdOf(req));
    if (!saved) return res.status(401).json({ message: "الحساب غير موجود" });
    const { email: _email, ...rest } = saved;
    return res.json(rest);
  } catch (err) {
    return fail(res, err, "invoice");
  }
});

router.put("/api/advertiser/portal/invoice", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  const parsed = invoiceInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    const id = advertiserIdOf(req);
    const snap = await resolveInvoice(parsed.data, id, id);
    await saveProfileInvoice(id, snap, { explicit: true });
    return res.json({ ok: true });
  } catch (err) {
    return fail(res, err, "invoice save");
  }
});

export default router;
