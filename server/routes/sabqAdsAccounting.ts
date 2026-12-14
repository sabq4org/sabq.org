/**
 * «محاسب سبق» في «إعلانات سبق» (docs/systems/ads/SYSTEM.md § محاسب سبق).
 * - للبوت (عبر الموصل /api/mcp فقط، وحساب البوت المختار في الإعدادات وحده):
 *   GET  /api/sabq-ads/accounting/queue                 ما ينتظر عرض سعر أو فاتورة
 *   GET  /api/sabq-ads/accounting/orders/:id            بيانات الطلب والفاتورة وروابط الملفين (10 دقائق)
 *   POST /api/sabq-ads/accounting/orders/:id/documents  رفع عرض السعر أو الفاتورة PDF
 * - للفريق: لوحة الحالة، معاينة المستند، «أرسل للمعلن»، «أعد تنبيهه».
 * - للمدير: إعدادات البوت والإرسال التلقائي والويب هوك.
 * - للمعلن: مستنداته في «الإيصالات»، ورابط البريد برمز طلبه.
 * لا استيراد لـ db هنا (ADR-001).
 */
import { Router, type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { requireAuth, requireRole } from "../rbac";
import { cfKeyGenerator, cfValidate } from "../utils/rateLimiting";
import { requireAdvertiserAuth } from "./advertiserAuth";
import { accountingDocUploadSchema, accountingSettingsSaveSchema, settingsView } from "@shared/sabqAdsAccounting";
import { SabqAdsError } from "../services/sabqAdsService";
import { listAwaitingPayment } from "../services/sabqAdsTransfer";
import {
  accountantActivity,
  accountingBoard,
  accountingCandidates,
  accountingOrderDetails,
  accountingQueue,
  advertiserDocs,
  docFileUrlForStaff,
  getAccountingSettings,
  isAccountantBot,
  notifyAccounting,
  rotateWebhookKey,
  saveAccountingSettings,
  sendAccountingDoc,
  sentDocFileUrl,
  uploadAccountingDoc,
} from "../services/sabqAdsAccounting";

const router = Router();

const staffOnly = [requireAuth, requireRole("admin", "editor", "superadmin", "chief_editor")];
const adminOnly = [requireAuth, requireRole("admin", "superadmin")];

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
}

function userIdOf(req: Request): string {
  return String((req.user as { id?: string } | undefined)?.id ?? "");
}

function fail(res: Response, err: unknown, where: string) {
  if (err instanceof SabqAdsError) return res.status(err.httpStatus).json({ message: err.message });
  console.error(`[sabq-ads] accounting ${where} failed`, err);
  return res.status(500).json({ message: "تعذر إكمال الطلب" });
}

/** حساب «محاسب سبق» المختار في الإعدادات فقط (والمحاسبة مفعلة). */
async function requireAccountant(req: Request, res: Response, next: NextFunction) {
  try {
    if (await isAccountantBot(userIdOf(req))) return next();
    return res.status(403).json({ message: "هذه العمليات لحساب «محاسب سبق» فقط" });
  } catch (err) {
    return fail(res, err, "guard");
  }
}

const idParam = (req: Request) => {
  const id = String(req.params.id || "");
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) throw new SabqAdsError("معرّف غير صحيح", 400);
  return id;
};

// ─── للبوت ───

router.get("/api/sabq-ads/accounting/queue", requireAuth, requireAccountant, async (_req, res) => {
  noStore(res);
  try {
    return res.json(await accountingQueue());
  } catch (err) {
    return fail(res, err, "queue");
  }
});

router.get("/api/sabq-ads/accounting/orders/:id", requireAuth, requireAccountant, async (req, res) => {
  noStore(res);
  try {
    return res.json(await accountingOrderDetails(idParam(req)));
  } catch (err) {
    return fail(res, err, "order");
  }
});

router.post("/api/sabq-ads/accounting/orders/:id/documents", requireAuth, requireAccountant, async (req, res) => {
  noStore(res);
  const parsed = accountingDocUploadSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    const r = await uploadAccountingDoc(idParam(req), parsed.data, userIdOf(req));
    return res.status(201).json(r);
  } catch (err) {
    return fail(res, err, "upload");
  }
});

// ─── للفريق ───

router.get("/api/sabq-ads/accounting/board", ...staffOnly, async (_req, res) => {
  noStore(res);
  try {
    const awaiting = await listAwaitingPayment();
    return res.json(await accountingBoard(awaiting.map((o) => o.id)));
  } catch (err) {
    return fail(res, err, "board");
  }
});

router.get("/api/sabq-ads/accounting/docs/:id/file", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const url = await docFileUrlForStaff(idParam(req));
    if (!url) return res.status(404).json({ message: "المستند غير موجود" });
    return res.redirect(302, url);
  } catch (err) {
    return fail(res, err, "file");
  }
});

router.post("/api/sabq-ads/accounting/docs/:id/send", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    return res.json(await sendAccountingDoc(idParam(req), userIdOf(req)));
  } catch (err) {
    return fail(res, err, "send");
  }
});

router.post("/api/sabq-ads/accounting/orders/:id/renotify", ...staffOnly, async (req, res) => {
  noStore(res);
  try {
    const id = idParam(req);
    const r = await notifyAccounting("order.created", id, { reminder: true });
    return res.json({ ok: true, email: r.email, webhook: r.webhook });
  } catch (err) {
    return fail(res, err, "renotify");
  }
});

// ─── للمدير ───

router.get("/api/sabq-ads/accounting/settings", ...adminOnly, async (_req, res) => {
  noStore(res);
  try {
    const [s, bots, activity] = await Promise.all([getAccountingSettings(), accountingCandidates(), accountantActivity()]);
    return res.json({ settings: settingsView(s), bots, activity });
  } catch (err) {
    return fail(res, err, "settings");
  }
});

router.put("/api/sabq-ads/accounting/settings", ...adminOnly, async (req, res) => {
  noStore(res);
  const parsed = accountingSettingsSaveSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    return res.json({ settings: settingsView(await saveAccountingSettings(parsed.data)) });
  } catch (err) {
    return fail(res, err, "settings-save");
  }
});

router.post("/api/sabq-ads/accounting/webhook-key", ...adminOnly, async (_req, res) => {
  noStore(res);
  try {
    // يظهر كاملًا مرة واحدة فقط.
    return res.json({ key: await rotateWebhookKey() });
  } catch (err) {
    return fail(res, err, "key");
  }
});

router.post("/api/sabq-ads/accounting/webhook-test", ...adminOnly, async (_req, res) => {
  noStore(res);
  try {
    const r = await notifyAccounting("test", null, { message: "حدث تجريبي من إعدادات الدفع في سبق" });
    return res.json(r);
  } catch (err) {
    return fail(res, err, "test");
  }
});

// ─── للمعلن ───

const docLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: cfKeyGenerator,
  validate: cfValidate,
  message: { message: "محاولات كثيرة. حاول بعد قليل." },
});

router.get("/api/advertiser/portal/documents", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  try {
    return res.json({ data: await advertiserDocs(req.session!.advertiserId!) });
  } catch (err) {
    return fail(res, err, "portal-docs");
  }
});

router.get("/api/advertiser/portal/documents/:id/file", requireAdvertiserAuth, async (req, res) => {
  noStore(res);
  try {
    const url = await sentDocFileUrl(idParam(req), { advertiserId: req.session!.advertiserId! });
    if (!url) return res.status(404).json({ message: "المستند غير موجود" });
    return res.redirect(302, url);
  } catch (err) {
    return fail(res, err, "portal-file");
  }
});

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

router.get("/api/sabq-ads/public/order/:token/documents/:id", docLimiter, async (req, res) => {
  noStore(res);
  try {
    const token = tokenSchema.safeParse(String(req.params.token || ""));
    if (!token.success) return res.status(404).json({ message: "المستند غير موجود" });
    const url = await sentDocFileUrl(idParam(req), { reportToken: token.data });
    if (!url) return res.status(404).json({ message: "المستند غير موجود" });
    return res.redirect(302, url);
  } catch (err) {
    return fail(res, err, "public-file");
  }
});

export default router;
