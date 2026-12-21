/**
 * «متجر الناشرين» (shared/publisherStore.ts، docs/systems/publishers/SYSTEM.md § المتجر).
 * - الناشر (فرد أو جهة، بجلسة البوابة):
 *   GET  /api/publisher/store                     المنتجات والباقات المتاحة لنوع الحساب + رصيد التغريدات
 *   GET  /api/publisher/store/orders              طلباتي
 *   POST /api/publisher/store/orders              طلب جديد من السلة
 *   GET  /api/publisher/store/orders/:id          تفاصيل الطلب + بيانات التحويل بعد الاعتماد
 *   POST /api/publisher/store/orders/:id/receipt  رفع إيصال التحويل
 *   POST /api/publisher/store/orders/:id/cancel   إلغاء قبل السداد
 *   GET  /api/publisher/store/orders/:id/files/:kind  رابط مؤقت لعرض السعر أو الفاتورة
 * - الفريق (publishers.manage أو articles.review):
 *   /api/admin/publisher-store/items*  المنتجات والباقات
 *   /api/admin/publisher-store/orders* الطابور: اعتماد، رفض، تأكيد السداد، الملفات، إعادة تنبيه المحاسب
 * - «محاسب سبق» (عبر الموصل، حساب البوت المختار فقط):
 *   GET  /api/publisher-store/accounting/queue
 *   GET  /api/publisher-store/accounting/orders/:id
 *   POST /api/publisher-store/accounting/orders/:id/documents
 * لا استيراد لـ db هنا (ADR-001).
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { getUserPermissions, requireAuth } from "../rbac";
import { storeItemSaveSchema, storeOrderCreateSchema } from "@shared/publisherStore";
import { accountingDocUploadSchema } from "@shared/sabqAdsAccounting";
import { resolvePublisherForUser } from "../services/publisherPortalService";
import { isAccountantBot } from "../services/sabqAdsAccounting";
import { RECEIPT_MAX_BYTES } from "../services/sabqAdsTransfer";
import {
  PublisherStoreError,
  approveStoreOrder,
  attachStoreReceipt,
  cancelStoreOrderByPublisher,
  confirmStorePayment,
  createStoreItem,
  createStoreOrder,
  getPublisherStoreOrder,
  listPublisherStoreOrders,
  listStoreItemsForAdmin,
  listStoreItemsForPublisher,
  listStoreOrdersForAdmin,
  publisherDocUrl,
  rejectStoreOrder,
  renotifyAccountant,
  setStoreItemActive,
  staffFileUrl,
  storeAccountingOrder,
  storeAccountingQueue,
  storeBalanceForPublisher,
  updateStoreItem,
  uploadStoreAccountingDoc,
} from "../services/publisherStoreService";
import type { Publisher } from "@shared/schema";

const router = Router();
const receiptUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: RECEIPT_MAX_BYTES, files: 1 } });

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
}

function userIdOf(req: Request): string {
  return String((req.user as { id?: string } | undefined)?.id ?? "");
}

function fail(res: Response, err: unknown, where: string) {
  if (err instanceof PublisherStoreError) return res.status(err.status).json({ message: err.message });
  const code = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
  if (code === "42P01" || code === "42501") {
    return res.status(503).json({ message: "المتجر لم يُفعَّل على قاعدة البيانات بعد" });
  }
  console.error(`[publisher-store] ${where} failed`, err);
  return res.status(500).json({ message: "تعذر إكمال الطلب" });
}

const idOf = (req: Request) => {
  const id = String(req.params.id || "");
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) throw new PublisherStoreError("معرّف غير صحيح", 400);
  return id;
};

type PublisherRequest = Request & { publisher?: Publisher };

async function requirePublisher(req: Request, res: Response, next: NextFunction) {
  noStore(res);
  try {
    const publisher = await resolvePublisherForUser(userIdOf(req));
    if (!publisher) return res.status(404).json({ message: "لم يتم العثور على حساب ناشر مرتبط بهذا المستخدم" });
    if (!publisher.isActive) return res.status(403).json({ message: "حساب الناشر معلق حاليًا. تواصلوا مع إدارة سبق.", code: "SUSPENDED" });
    (req as PublisherRequest).publisher = publisher;
    return next();
  } catch (err) {
    return fail(res, err, "resolve publisher");
  }
}

async function requireStoreStaff(req: Request, res: Response, next: NextFunction) {
  noStore(res);
  try {
    const perms = await getUserPermissions(userIdOf(req));
    if (!perms.includes("*") && !perms.includes("publishers.manage") && !perms.includes("articles.review")) {
      return res.status(403).json({ message: "ليست لديك صلاحية إدارة الناشرين" });
    }
    return next();
  } catch (err) {
    return fail(res, err, "staff guard");
  }
}

async function requireAccountant(req: Request, res: Response, next: NextFunction) {
  noStore(res);
  try {
    if (await isAccountantBot(userIdOf(req))) return next();
    return res.status(403).json({ message: "هذه العمليات لحساب «محاسب سبق» فقط" });
  } catch (err) {
    return fail(res, err, "accountant guard");
  }
}

const pub = [requireAuth, requirePublisher];
const staff = [requireAuth, requireStoreStaff];
const pubOf = (req: Request) => (req as PublisherRequest).publisher!;

// ─── الناشر ───

router.get("/api/publisher/store", ...pub, async (req, res) => {
  try {
    const publisher = pubOf(req);
    const [items, balance] = await Promise.all([listStoreItemsForPublisher(publisher), storeBalanceForPublisher(publisher.id)]);
    return res.json({ items, balance, buyerKind: publisher.kind === "individual" ? "individual" : "organization", vatRate: 0.15 });
  } catch (err) {
    return fail(res, err, "catalog");
  }
});

router.get("/api/publisher/store/orders", ...pub, async (req, res) => {
  try {
    return res.json({ orders: await listPublisherStoreOrders(pubOf(req).id) });
  } catch (err) {
    return fail(res, err, "my orders");
  }
});

router.post("/api/publisher/store/orders", ...pub, async (req, res) => {
  const parsed = storeOrderCreateSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    return res.status(201).json({ order: await createStoreOrder(pubOf(req), userIdOf(req), parsed.data) });
  } catch (err) {
    return fail(res, err, "create order");
  }
});

router.get("/api/publisher/store/orders/:id", ...pub, async (req, res) => {
  try {
    return res.json({ order: await getPublisherStoreOrder(pubOf(req).id, idOf(req)) });
  } catch (err) {
    return fail(res, err, "order");
  }
});

router.post("/api/publisher/store/orders/:id/cancel", ...pub, async (req, res) => {
  try {
    return res.json({ order: await cancelStoreOrderByPublisher(pubOf(req).id, idOf(req), userIdOf(req)) });
  } catch (err) {
    return fail(res, err, "cancel");
  }
});

router.post("/api/publisher/store/orders/:id/receipt", ...pub, (req, res) => {
  receiptUpload.single("file")(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const tooBig = (uploadErr as { code?: string }).code === "LIMIT_FILE_SIZE";
      return res.status(400).json({ message: tooBig ? "الملف أكبر من 8 ميجا" : "تعذر قراءة الملف" });
    }
    if (!req.file) return res.status(400).json({ message: "اختاروا صورة الإيصال أو ملف PDF" });
    try {
      return res.json({ order: await attachStoreReceipt(pubOf(req), idOf(req), req.file.buffer, userIdOf(req)) });
    } catch (err) {
      return fail(res, err, "receipt");
    }
  });
});

router.get("/api/publisher/store/orders/:id/files/:kind", ...pub, async (req, res) => {
  const kind = req.params.kind === "invoice" ? "invoice" : req.params.kind === "quote" ? "quote" : null;
  if (!kind) return res.status(400).json({ message: "نوع الملف غير صحيح" });
  try {
    return res.json({ url: await publisherDocUrl(pubOf(req).id, idOf(req), kind) });
  } catch (err) {
    return fail(res, err, "doc link");
  }
});

// ─── الفريق ───

router.get("/api/admin/publisher-store/items", ...staff, async (_req, res) => {
  try {
    return res.json({ items: await listStoreItemsForAdmin() });
  } catch (err) {
    return fail(res, err, "admin items");
  }
});

router.post("/api/admin/publisher-store/items", ...staff, async (req, res) => {
  const parsed = storeItemSaveSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    return res.status(201).json({ item: await createStoreItem(parsed.data, userIdOf(req)) });
  } catch (err) {
    return fail(res, err, "create item");
  }
});

router.put("/api/admin/publisher-store/items/:id", ...staff, async (req, res) => {
  const parsed = storeItemSaveSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    return res.json({ item: await updateStoreItem(idOf(req), parsed.data, userIdOf(req)) });
  } catch (err) {
    return fail(res, err, "update item");
  }
});

const activeSchema = z.object({ isActive: z.boolean() }).strict();
router.patch("/api/admin/publisher-store/items/:id/active", ...staff, async (req, res) => {
  const parsed = activeSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: "بيانات غير صحيحة" });
  try {
    return res.json({ item: await setStoreItemActive(idOf(req), parsed.data.isActive, userIdOf(req)) });
  } catch (err) {
    return fail(res, err, "toggle item");
  }
});

router.get("/api/admin/publisher-store/orders", ...staff, async (req, res) => {
  try {
    const scope = req.query.scope === "all" ? "all" : "open";
    return res.json({ orders: await listStoreOrdersForAdmin(scope) });
  } catch (err) {
    return fail(res, err, "admin orders");
  }
});

router.post("/api/admin/publisher-store/orders/:id/approve", ...staff, async (req, res) => {
  try {
    return res.json({ order: await approveStoreOrder(idOf(req), userIdOf(req)) });
  } catch (err) {
    return fail(res, err, "approve");
  }
});

const rejectSchema = z.object({ reason: z.string().trim().min(3, "اكتب سبب الرفض").max(300) }).strict();
router.post("/api/admin/publisher-store/orders/:id/reject", ...staff, async (req, res) => {
  const parsed = rejectSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    return res.json({ order: await rejectStoreOrder(idOf(req), userIdOf(req), parsed.data.reason) });
  } catch (err) {
    return fail(res, err, "reject");
  }
});

router.post("/api/admin/publisher-store/orders/:id/confirm-payment", ...staff, async (req, res) => {
  try {
    return res.json({ order: await confirmStorePayment(idOf(req), userIdOf(req)) });
  } catch (err) {
    return fail(res, err, "confirm payment");
  }
});

router.post("/api/admin/publisher-store/orders/:id/renotify", ...staff, async (req, res) => {
  try {
    await renotifyAccountant(idOf(req));
    return res.json({ ok: true });
  } catch (err) {
    return fail(res, err, "renotify");
  }
});

router.get("/api/admin/publisher-store/orders/:id/files/:kind", ...staff, async (req, res) => {
  const k = req.params.kind;
  const kind = k === "receipt" || k === "quote" || k === "invoice" ? k : null;
  if (!kind) return res.status(400).json({ message: "نوع الملف غير صحيح" });
  try {
    return res.json({ url: await staffFileUrl(idOf(req), kind) });
  } catch (err) {
    return fail(res, err, "staff file");
  }
});

// ─── «محاسب سبق» ───

router.get("/api/publisher-store/accounting/queue", requireAuth, requireAccountant, async (_req, res) => {
  try {
    return res.json(await storeAccountingQueue());
  } catch (err) {
    return fail(res, err, "accounting queue");
  }
});

router.get("/api/publisher-store/accounting/orders/:id", requireAuth, requireAccountant, async (req, res) => {
  try {
    return res.json(await storeAccountingOrder(idOf(req)));
  } catch (err) {
    return fail(res, err, "accounting order");
  }
});

router.post("/api/publisher-store/accounting/orders/:id/documents", requireAuth, requireAccountant, async (req, res) => {
  const parsed = accountingDocUploadSchema.safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0]?.message || "بيانات غير صحيحة" });
  try {
    return res.status(201).json(await uploadStoreAccountingDoc(idOf(req), parsed.data, userIdOf(req)));
  } catch (err) {
    return fail(res, err, "accounting upload");
  }
});

export default router;
