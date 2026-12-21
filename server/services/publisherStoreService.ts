/**
 * «متجر الناشرين» (shared/publisherStore.ts، docs/systems/publishers/SYSTEM.md § المتجر).
 * المسار: الناشر يطلب ← الفريق يراجع ويعتمد ← «محاسب سبق» يرفع عرض السعر ←
 * الناشر يحوّل ويرفع الإيصال ← الفريق يؤكد السداد فيُفتح الرصيد ← البوت يرفع الفاتورة.
 * التنبيهات «أفضل جهد»: لا تُفشل الخطوة الأصلية.
 */
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "../db";
import {
  publisherCreditLogs,
  publisherCredits,
  publishers,
  publisherStoreItems,
  publisherStoreOrders,
  publisherTweetCreditLogs,
  publisherTweetCredits,
  type Publisher,
  type PublisherStoreItem,
  type PublisherStoreOrder,
} from "@shared/schema";
import {
  STORE_ACCOUNTANT_READ_OPS,
  STORE_ACCOUNTANT_WRITE_OPS,
  STORE_OPEN_STATUSES,
  STORE_ORDER_STATUS_LABELS,
  audienceAllows,
  freeTweetAccess,
  grantLabel,
  grantOf,
  priceLines,
  sarText,
  storeJourneyStep,
  storeOrderNumber,
  type StoreItemSave,
  type StoreOrderCreate,
  type StoreOrderDoc,
  type StoreOrderLine,
  type StoreOrderStatus,
} from "@shared/publisherStore";
import { bankDetailsComplete, formatIban } from "@shared/sabqAdsTransfer";
import type { AccountingDocUpload } from "@shared/sabqAdsAccounting";
import { ObjectStorageService, isPrivateObjectStorageConfigured } from "../objectStorage";
import { notifyAdmins, notifyPublisherMembers } from "./publisherPortalService";
import { addMonths } from "./publisherRenewalService";
import { getPaymentSettings, verifyReceiptFile } from "./sabqAdsTransfer";
import { decodePdf, emailWithTimeout, getAccountingSettings, notifyAccountantBot } from "./sabqAdsAccounting";
import { grantBotOperations } from "./mcp/botsAdminService";

export class PublisherStoreError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const SITE = (process.env.FRONTEND_URL || "https://sabq.org").replace(/\/+$/, "");
const FILE_LINK_TTL_SEC = 600;
const iso = (d: Date | string | null | undefined) => (d == null ? null : new Date(d).toISOString());

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// ─── المنتجات والباقات ───

export interface StoreItemView {
  id: string;
  kind: string;
  name: string;
  description: string;
  newsCredits: number;
  newsUnlimited: boolean;
  tweetCredits: number;
  validityMonths: number;
  priceHalalas: number;
  compareAtHalalas: number | null;
  audience: string;
  badge: string | null;
  isActive: boolean;
  displayOrder: number;
  grantLabel: string;
  updatedAt: string | null;
}

function itemView(i: PublisherStoreItem): StoreItemView {
  return {
    id: i.id,
    kind: i.kind,
    name: i.name,
    description: i.description || "",
    newsCredits: i.newsCredits,
    newsUnlimited: i.newsUnlimited,
    tweetCredits: i.tweetCredits,
    validityMonths: i.validityMonths,
    priceHalalas: i.priceHalalas,
    compareAtHalalas: i.compareAtHalalas ?? null,
    audience: i.audience,
    badge: i.badge ?? null,
    isActive: i.isActive,
    displayOrder: i.displayOrder,
    grantLabel: grantLabel({ newsCredits: i.newsCredits, newsUnlimited: i.newsUnlimited, tweetCredits: i.tweetCredits }),
    updatedAt: iso(i.updatedAt),
  };
}

export async function listStoreItemsForAdmin(): Promise<StoreItemView[]> {
  const rows = await db.select().from(publisherStoreItems).orderBy(asc(publisherStoreItems.displayOrder), asc(publisherStoreItems.createdAt));
  return rows.map(itemView);
}

export async function listStoreItemsForPublisher(publisher: Pick<Publisher, "kind">): Promise<StoreItemView[]> {
  const rows = await db
    .select()
    .from(publisherStoreItems)
    .where(eq(publisherStoreItems.isActive, true))
    .orderBy(asc(publisherStoreItems.displayOrder), asc(publisherStoreItems.createdAt));
  return rows.filter((r) => audienceAllows(r.audience, publisher.kind)).map(itemView);
}

function itemValues(input: StoreItemSave) {
  return {
    kind: input.kind,
    name: input.name,
    description: input.description || null,
    newsCredits: input.newsUnlimited ? 0 : input.newsCredits,
    newsUnlimited: input.newsUnlimited,
    tweetCredits: input.tweetCredits,
    validityMonths: input.validityMonths,
    priceHalalas: input.priceHalalas,
    compareAtHalalas: input.compareAtHalalas ?? null,
    audience: input.audience,
    badge: input.badge || null,
    isActive: input.isActive,
    displayOrder: input.displayOrder,
  };
}

export async function createStoreItem(input: StoreItemSave, userId: string): Promise<StoreItemView> {
  const [row] = await db
    .insert(publisherStoreItems)
    .values({ ...itemValues(input), createdBy: userId, updatedBy: userId })
    .returning();
  return itemView(row);
}

export async function updateStoreItem(id: string, input: StoreItemSave, userId: string): Promise<StoreItemView> {
  const [row] = await db
    .update(publisherStoreItems)
    .set({ ...itemValues(input), updatedBy: userId, updatedAt: new Date() })
    .where(eq(publisherStoreItems.id, id))
    .returning();
  if (!row) throw new PublisherStoreError("المنتج غير موجود", 404);
  return itemView(row);
}

export async function setStoreItemActive(id: string, isActive: boolean, userId: string): Promise<StoreItemView> {
  const [row] = await db
    .update(publisherStoreItems)
    .set({ isActive, updatedBy: userId, updatedAt: new Date() })
    .where(eq(publisherStoreItems.id, id))
    .returning();
  if (!row) throw new PublisherStoreError("المنتج غير موجود", 404);
  return itemView(row);
}

// ─── عرض الطلب ───

export interface StoreOrderView {
  id: string;
  orderNumber: string;
  status: StoreOrderStatus;
  statusLabel: string;
  step: number;
  lines: StoreOrderLine[];
  subtotalHalalas: number;
  vatHalalas: number;
  totalHalalas: number;
  grantLabel: string;
  note: string | null;
  rejectReason: string | null;
  hasReceipt: boolean;
  receiptAt: string | null;
  quote: { number: string; totalHalalas: number; uploadedAt: string } | null;
  invoice: { number: string; totalHalalas: number; uploadedAt: string } | null;
  createdAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
}

function docOf(raw: unknown): StoreOrderDoc | null {
  const d = raw as StoreOrderDoc | null;
  return d && typeof d.storageKey === "string" ? d : null;
}

function linesOf(o: PublisherStoreOrder): StoreOrderLine[] {
  return Array.isArray(o.lines) ? (o.lines as StoreOrderLine[]) : [];
}

export function orderView(o: PublisherStoreOrder): StoreOrderView {
  const quote = docOf(o.quoteDoc);
  const invoice = docOf(o.invoiceDoc);
  const lines = linesOf(o);
  const status = o.status as StoreOrderStatus;
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    status,
    statusLabel: STORE_ORDER_STATUS_LABELS[status] ?? o.status,
    step: storeJourneyStep({ status, hasQuote: Boolean(quote), hasInvoice: Boolean(invoice) }),
    lines,
    subtotalHalalas: o.subtotalHalalas,
    vatHalalas: o.vatHalalas,
    totalHalalas: o.totalHalalas,
    grantLabel: grantLabel(grantOf(lines)),
    note: o.note ?? null,
    rejectReason: o.rejectReason ?? null,
    hasReceipt: Boolean(o.receiptKey),
    receiptAt: iso(o.receiptAt),
    quote: quote ? { number: quote.number, totalHalalas: quote.totalHalalas, uploadedAt: quote.uploadedAt } : null,
    invoice: invoice ? { number: invoice.number, totalHalalas: invoice.totalHalalas, uploadedAt: invoice.uploadedAt } : null,
    createdAt: iso(o.createdAt),
    approvedAt: iso(o.approvedAt),
    paidAt: iso(o.paidConfirmedAt),
  };
}

async function loadOrder(id: string): Promise<PublisherStoreOrder> {
  const [row] = await db.select().from(publisherStoreOrders).where(eq(publisherStoreOrders.id, id)).limit(1);
  if (!row) throw new PublisherStoreError("الطلب غير موجود", 404);
  return row;
}

async function loadPublisherOrder(publisherId: string, id: string): Promise<PublisherStoreOrder> {
  const row = await loadOrder(id);
  if (row.publisherId !== publisherId) throw new PublisherStoreError("الطلب غير موجود", 404);
  return row;
}

/** يغيّر الحالة فقط إن كانت ما زالت ضمن المتوقع (لا سباق بين ضغطتين). */
async function moveStatus(
  t: Tx | typeof db,
  id: string,
  from: readonly StoreOrderStatus[],
  set: Partial<typeof publisherStoreOrders.$inferInsert>,
): Promise<PublisherStoreOrder> {
  const [row] = await t
    .update(publisherStoreOrders)
    .set({ ...set, updatedAt: new Date() })
    .where(and(eq(publisherStoreOrders.id, id), inArray(publisherStoreOrders.status, [...from])))
    .returning();
  if (!row) throw new PublisherStoreError("تغيرت حالة الطلب، حدّث الصفحة", 409);
  return row;
}

// ─── الناشر ───

export async function createStoreOrder(publisher: Publisher, userId: string, input: StoreOrderCreate): Promise<StoreOrderView> {
  const ids = Array.from(new Set(input.lines.map((l) => l.itemId)));
  const items = await db.select().from(publisherStoreItems).where(inArray(publisherStoreItems.id, ids));
  const byId = new Map(items.map((i) => [i.id, i]));
  const merged = new Map<string, number>();
  for (const l of input.lines) merged.set(l.itemId, Math.min(50, (merged.get(l.itemId) ?? 0) + l.quantity));
  const lineInputs = Array.from(merged.entries()).map(([itemId, quantity]) => {
    const item = byId.get(itemId);
    if (!item || !item.isActive) throw new PublisherStoreError("أحد المنتجات لم يعد متاحًا، حدّث الصفحة", 409);
    if (!audienceAllows(item.audience, publisher.kind)) throw new PublisherStoreError("أحد المنتجات غير متاح لنوع حسابكم", 403);
    return {
      itemId,
      name: item.name,
      kind: item.kind === "package" ? ("package" as const) : ("product" as const),
      unitPriceHalalas: item.priceHalalas,
      quantity,
      newsCredits: item.newsCredits,
      newsUnlimited: item.newsUnlimited,
      tweetCredits: item.tweetCredits,
      validityMonths: item.validityMonths,
    };
  });
  const { lines, totals } = priceLines(lineInputs);

  let row: PublisherStoreOrder | undefined;
  for (let attempt = 0; attempt < 4 && !row; attempt++) {
    try {
      [row] = await db
        .insert(publisherStoreOrders)
        .values({
          orderNumber: storeOrderNumber(new Date(), Math.random() * 10000),
          publisherId: publisher.id,
          requestedBy: userId,
          status: "pending_review",
          buyerKind: publisher.kind === "individual" ? "individual" : "organization",
          lines,
          ...totals,
          note: input.note || null,
        })
        .returning();
    } catch (err) {
      if ((err as { code?: string }).code !== "23505") throw err;
    }
  }
  if (!row) throw new PublisherStoreError("تعذر إنشاء رقم الطلب، حاولوا مرة أخرى", 503);

  await notifyAdmins({
    title: `طلب متجر جديد من ${publisher.agencyName}`,
    body: `${row.orderNumber} · ${grantLabel(grantOf(lines))} · ${sarText(row.totalHalalas)} ر.س شامل الضريبة`,
    deeplink: "/dashboard/admin/publisher-store/orders",
  });
  return orderView(row);
}

export async function listPublisherStoreOrders(publisherId: string): Promise<StoreOrderView[]> {
  const rows = await db
    .select()
    .from(publisherStoreOrders)
    .where(eq(publisherStoreOrders.publisherId, publisherId))
    .orderBy(desc(publisherStoreOrders.createdAt))
    .limit(100);
  return rows.map(orderView);
}

export interface PublisherOrderDetails extends StoreOrderView {
  bank: { beneficiary: string; bankName: string; iban: string } | null;
}

export async function getPublisherStoreOrder(publisherId: string, id: string): Promise<PublisherOrderDetails> {
  const row = await loadPublisherOrder(publisherId, id);
  const view = orderView(row);
  let bank: PublisherOrderDetails["bank"] = null;
  if (row.status === "awaiting_payment" || row.status === "payment_submitted") {
    const s = await getPaymentSettings();
    if (bankDetailsComplete(s.bank)) bank = { beneficiary: s.bank.beneficiary, bankName: s.bank.bankName, iban: formatIban(s.bank.iban) };
  }
  return { ...view, bank };
}

export async function cancelStoreOrderByPublisher(publisherId: string, id: string, userId: string): Promise<StoreOrderView> {
  await loadPublisherOrder(publisherId, id);
  const row = await moveStatus(db, id, ["pending_review", "awaiting_payment"], {
    status: "cancelled",
    closedBy: userId,
    closedAt: new Date(),
  });
  return orderView(row);
}

export async function attachStoreReceipt(publisher: Publisher, id: string, file: Buffer, userId: string): Promise<StoreOrderView> {
  const order = await loadPublisherOrder(publisher.id, id);
  if (order.status !== "awaiting_payment" && order.status !== "payment_submitted") {
    throw new PublisherStoreError("الإيصال يُرفع بعد اعتماد الطلب وقبل تأكيد السداد", 409);
  }
  let verified: { buffer: Buffer; contentType: string; ext: string };
  try {
    verified = await verifyReceiptFile(file);
  } catch (err) {
    throw new PublisherStoreError((err as Error).message || "ارفعوا صورة الإيصال أو ملف PDF");
  }
  if (!isPrivateObjectStorageConfigured()) throw new PublisherStoreError("رفع الملفات غير متاح الآن", 503);
  const key = `publisher-store/${order.id}/receipt-${Date.now()}.${verified.ext}`;
  const stored = await new ObjectStorageService().uploadPrivateDocument(key, verified.buffer, verified.contentType);
  const row = await moveStatus(db, id, ["awaiting_payment", "payment_submitted"], {
    status: "payment_submitted",
    receiptKey: stored.path,
    receiptType: verified.contentType,
    receiptAt: new Date(),
  });
  void userId;
  await notifyAdmins({
    title: `إيصال تحويل من ${publisher.agencyName}`,
    body: `${row.orderNumber} · ${sarText(row.totalHalalas)} ر.س · راجع الإيصال وأكّد السداد`,
    deeplink: "/dashboard/admin/publisher-store/orders",
  });
  return orderView(row);
}

/** رابط مؤقت لعرض السعر أو الفاتورة للناشر. */
export async function publisherDocUrl(publisherId: string, id: string, kind: "quote" | "invoice"): Promise<string> {
  const order = await loadPublisherOrder(publisherId, id);
  const doc = docOf(kind === "quote" ? order.quoteDoc : order.invoiceDoc);
  if (!doc) throw new PublisherStoreError("المستند لم يصدر بعد", 404);
  return new ObjectStorageService().getPrivateFileDownloadURL(doc.storageKey, FILE_LINK_TTL_SEC);
}

// ─── الفريق ───

export interface AdminOrderView extends StoreOrderView {
  publisherId: string;
  publisherName: string;
  publisherKind: string;
  accountingNotifiedAt: string | null;
}

export async function listStoreOrdersForAdmin(scope: "open" | "all" = "open"): Promise<AdminOrderView[]> {
  const rows = await db
    .select({ o: publisherStoreOrders, name: publishers.agencyName, kind: publishers.kind })
    .from(publisherStoreOrders)
    .innerJoin(publishers, eq(publishers.id, publisherStoreOrders.publisherId))
    .where(scope === "open" ? inArray(publisherStoreOrders.status, [...STORE_OPEN_STATUSES]) : undefined)
    .orderBy(desc(publisherStoreOrders.createdAt))
    .limit(scope === "open" ? 200 : 300);
  return rows.map(({ o, name, kind }) => ({
    ...orderView(o),
    publisherId: o.publisherId,
    publisherName: name,
    publisherKind: kind,
    accountingNotifiedAt: iso(o.accountingNotifiedAt),
  }));
}

let storeOpsGrantedFor: string | null = null;

/** يمنح البوت عمليات المتجر مرة لكل بوت (الإعدادات القديمة سبقت المتجر). */
async function ensureAccountantStoreOps(): Promise<void> {
  try {
    const s = await getAccountingSettings();
    if (!s.enabled || !s.botUserId || storeOpsGrantedFor === s.botUserId) return;
    await grantBotOperations(s.botUserId, { read: STORE_ACCOUNTANT_READ_OPS, write: STORE_ACCOUNTANT_WRITE_OPS });
    storeOpsGrantedFor = s.botUserId;
  } catch (err) {
    console.error("[publisher-store] grant accountant ops failed", (err as Error).message);
  }
}

async function alertAccountant(order: PublisherStoreOrder, event: "store.order.approved" | "store.payment.confirmed"): Promise<void> {
  await ensureAccountantStoreOps();
  const label = event === "store.order.approved" ? "طلب متجر ينتظر عرض سعر" : "طلب متجر مدفوع ينتظر الفاتورة";
  const r = await notifyAccountantBot({
    event,
    subject: `محاسب سبق: ${label} ${order.orderNumber}`,
    lines: [
      `${label} · ${order.orderNumber}`,
      `المبلغ: ${sarText(order.totalHalalas)} ر.س شامل الضريبة`,
      `معرّف الطلب: ${order.id}`,
      "اقرأ التفاصيل عبر موصل سبق: sabq_call GET /api/publisher-store/accounting/orders/:id",
    ],
    payload: { order: { id: order.id, orderNumber: order.orderNumber, totalSar: order.totalHalalas / 100, kind: "publisher_store" } },
  });
  if (r.enabled) {
    await db.update(publisherStoreOrders).set({ accountingNotifiedAt: new Date() }).where(eq(publisherStoreOrders.id, order.id));
  }
}

export async function approveStoreOrder(id: string, adminId: string): Promise<StoreOrderView> {
  const row = await moveStatus(db, id, ["pending_review"], { status: "awaiting_payment", approvedBy: adminId, approvedAt: new Date() });
  await notifyPublisherMembers(row.publisherId, {
    title: "اعتمدنا طلبكم من المتجر",
    body: `${row.orderNumber} · المبلغ ${sarText(row.totalHalalas)} ر.س شامل الضريبة. يصلكم عرض السعر وبيانات التحويل في صفحة الطلب.`,
    deeplink: `/dashboard/publisher/orders?order=${row.id}`,
  });
  void alertAccountant(row, "store.order.approved");
  return orderView(row);
}

export async function rejectStoreOrder(id: string, adminId: string, reason: string): Promise<StoreOrderView> {
  const row = await moveStatus(db, id, ["pending_review", "awaiting_payment", "payment_submitted"], {
    status: "rejected",
    rejectReason: reason,
    closedBy: adminId,
    closedAt: new Date(),
  });
  await notifyPublisherMembers(row.publisherId, {
    title: "تعذر قبول طلبكم من المتجر",
    body: `${row.orderNumber} · ${reason}`,
    deeplink: `/dashboard/publisher/orders?order=${row.id}`,
  });
  return orderView(row);
}

/** تأكيد السداد: يفتح رصيد الأخبار والتغريدات المفردة في معاملة واحدة. */
export async function confirmStorePayment(id: string, adminId: string, now = new Date()): Promise<StoreOrderView> {
  const row = await db.transaction(async (t) => {
    const order = await moveStatus(t, id, ["awaiting_payment", "payment_submitted"], {
      status: "paid",
      paidConfirmedBy: adminId,
      paidConfirmedAt: now,
    });
    const lines = linesOf(order);
    const g = grantOf(lines);
    const expiryDate = addMonths(now, g.validityMonths);
    const names = lines.map((l) => (l.quantity > 1 ? `${l.name} ×${l.quantity}` : l.name)).join("، ");
    let newsCreditId: string | null = null;
    let tweetCreditId: string | null = null;

    if (g.newsUnlimited || g.newsCredits > 0) {
      const [credit] = await t
        .insert(publisherCredits)
        .values({
          publisherId: order.publisherId,
          packageName: `المتجر: ${names}`.slice(0, 200),
          totalCredits: g.newsCredits,
          usedCredits: 0,
          remainingCredits: g.newsCredits,
          isUnlimited: g.newsUnlimited,
          period: g.validityMonths === 1 ? "monthly" : g.validityMonths === 3 ? "quarterly" : g.validityMonths === 12 ? "yearly" : "one-time",
          startDate: now,
          expiryDate,
          price: order.totalHalalas / 100,
          currency: "SAR",
          isActive: true,
          notes: `متجر الناشرين — طلب ${order.orderNumber}`,
          createdBy: adminId,
        })
        .returning({ id: publisherCredits.id });
      newsCreditId = credit.id;
      await t.insert(publisherCreditLogs).values({
        publisherId: order.publisherId,
        creditPackageId: credit.id,
        actionType: "credit_added",
        creditsBefore: 0,
        creditsChanged: g.newsCredits,
        creditsAfter: g.newsCredits,
        performedBy: adminId,
        notes: `متجر: ${order.orderNumber}`,
      });
    }
    if (g.tweetCredits > 0) {
      const [tc] = await t
        .insert(publisherTweetCredits)
        .values({
          publisherId: order.publisherId,
          orderId: order.id,
          totalCredits: g.tweetCredits,
          remainingCredits: g.tweetCredits,
          startDate: now,
          expiryDate,
          createdBy: adminId,
        })
        .returning({ id: publisherTweetCredits.id });
      tweetCreditId = tc.id;
      await t.insert(publisherTweetCreditLogs).values({
        publisherId: order.publisherId,
        creditId: tc.id,
        actionType: "credit_added",
        creditsChanged: g.tweetCredits,
        creditsAfter: g.tweetCredits,
        performedBy: adminId,
        notes: `متجر: ${order.orderNumber}`,
      });
    }
    const [done] = await t
      .update(publisherStoreOrders)
      .set({ newsCreditId, tweetCreditId })
      .where(eq(publisherStoreOrders.id, order.id))
      .returning();
    return done;
  });

  const g = grantOf(linesOf(row));
  await notifyPublisherMembers(row.publisherId, {
    title: "استلمنا السداد وفُتح رصيدكم",
    body: `${row.orderNumber} · ${grantLabel(g)} · ساري حتى ${addMonths(now, g.validityMonths).toISOString().slice(0, 10)}`,
    deeplink: "/dashboard/publisher/credits",
  });
  void alertAccountant(row, "store.payment.confirmed");
  return orderView(row);
}

export async function staffFileUrl(id: string, kind: "receipt" | "quote" | "invoice"): Promise<string> {
  const order = await loadOrder(id);
  const key = kind === "receipt" ? order.receiptKey : docOf(kind === "quote" ? order.quoteDoc : order.invoiceDoc)?.storageKey;
  if (!key) throw new PublisherStoreError("الملف غير موجود", 404);
  return new ObjectStorageService().getPrivateFileDownloadURL(key, FILE_LINK_TTL_SEC);
}

export async function renotifyAccountant(id: string): Promise<void> {
  const order = await loadOrder(id);
  if (order.status === "paid") await alertAccountant(order, "store.payment.confirmed");
  else if (order.status === "awaiting_payment" || order.status === "payment_submitted") await alertAccountant(order, "store.order.approved");
  else throw new PublisherStoreError("الطلب لا ينتظر المحاسب", 409);
}

// ─── «محاسب سبق» (عبر الموصل) ───

export async function storeAccountingQueue() {
  const rows = await db
    .select({ o: publisherStoreOrders, name: publishers.agencyName })
    .from(publisherStoreOrders)
    .innerJoin(publishers, eq(publishers.id, publisherStoreOrders.publisherId))
    // شرط المستند الناقص في الاستعلام نفسه قبل الحد، حتى لا تملأ الطلبات المكتملة الطابور.
    .where(
      or(
        and(
          inArray(publisherStoreOrders.status, ["awaiting_payment", "payment_submitted"]),
          sql`(${publisherStoreOrders.quoteDoc} IS NULL OR ${publisherStoreOrders.quoteDoc} = 'null'::jsonb)`,
        ),
        and(
          eq(publisherStoreOrders.status, "paid"),
          sql`(${publisherStoreOrders.invoiceDoc} IS NULL OR ${publisherStoreOrders.invoiceDoc} = 'null'::jsonb)`,
        ),
      ),
    )
    .orderBy(asc(publisherStoreOrders.createdAt))
    .limit(300);
  const item = ({ o, name }: (typeof rows)[number]) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    buyer: name,
    totalSar: o.totalHalalas / 100,
    since: iso(o.status === "paid" ? o.paidConfirmedAt : o.approvedAt),
  });
  return {
    needsQuote: rows.filter((r) => r.o.status !== "paid" && !docOf(r.o.quoteDoc)).map(item),
    needsInvoice: rows.filter((r) => r.o.status === "paid" && !docOf(r.o.invoiceDoc)).map(item),
  };
}

export async function storeAccountingOrder(id: string) {
  const order = await loadOrder(id);
  if (!["awaiting_payment", "payment_submitted", "paid"].includes(order.status)) {
    throw new PublisherStoreError("الطلب لم يُعتمد بعد أو أُغلق", 409);
  }
  const [p] = await db.select().from(publishers).where(eq(publishers.id, order.publisherId)).limit(1);
  const storage = new ObjectStorageService();
  const link = async (d: StoreOrderDoc | null) => (d ? await storage.getPrivateFileDownloadURL(d.storageKey, FILE_LINK_TTL_SEC) : null);
  const quote = docOf(order.quoteDoc);
  const invoice = docOf(order.invoiceDoc);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    kind: "publisher_store",
    status: order.status,
    createdAt: iso(order.createdAt),
    paidAt: iso(order.paidConfirmedAt),
    buyer: p
      ? {
          type: p.kind === "individual" ? "individual" : "organization",
          name: p.agencyName,
          contactPerson: p.contactPerson,
          email: p.email,
          phone: p.phoneNumber,
          taxNumber: p.taxNumber ?? null,
          commercialRegistration: p.commercialRegistration ?? null,
          address: p.address ?? null,
        }
      : null,
    lines: linesOf(order).map((l) => ({
      name: l.name,
      quantity: l.quantity,
      unitPriceSar: l.unitPriceHalalas / 100,
      lineTotalSar: l.lineTotalHalalas / 100,
    })),
    subtotalSar: order.subtotalHalalas / 100,
    vatSar: order.vatHalalas / 100,
    totalSar: order.totalHalalas / 100,
    vatRate: 0.15,
    quote: quote ? { number: quote.number, totalSar: quote.totalHalalas / 100, fileUrl: await link(quote) } : null,
    invoice: invoice ? { number: invoice.number, totalSar: invoice.totalHalalas / 100, fileUrl: await link(invoice) } : null,
    expects: order.status === "paid" ? (invoice ? null : "invoice") : quote ? null : "quote",
  };
}

export async function uploadStoreAccountingDoc(id: string, input: AccountingDocUpload, botUserId: string) {
  const order = await loadOrder(id);
  const paid = order.status === "paid";
  if (input.kind === "quote" && !["awaiting_payment", "payment_submitted"].includes(order.status)) {
    throw new PublisherStoreError("عرض السعر يُرفع لطلب ينتظر السداد فقط.", 409);
  }
  if (input.kind === "invoice" && !paid) throw new PublisherStoreError("الفاتورة تُرفع بعد تأكيد السداد فقط.", 409);
  const totalHalalas = Math.round(input.totalSar * 100);
  if (Math.abs(totalHalalas - order.totalHalalas) > 100) {
    throw new PublisherStoreError(`المبلغ يختلف عن مبلغ الطلب (${sarText(order.totalHalalas)} ر.س).`, 409);
  }
  let pdf: Buffer;
  try {
    pdf = decodePdf(input.pdfBase64);
  } catch (err) {
    throw new PublisherStoreError((err as Error).message);
  }
  if (!isPrivateObjectStorageConfigured()) throw new PublisherStoreError("التخزين الخاص غير متاح الآن.", 503);
  const key = `publisher-store/${order.id}/${input.kind}-${Date.now()}.pdf`;
  const stored = await new ObjectStorageService().uploadPrivateDocument(key, pdf, "application/pdf");
  const doc: StoreOrderDoc = {
    number: input.number,
    totalHalalas,
    vatHalalas: input.vatSar == null ? null : Math.round(input.vatSar * 100),
    storageKey: stored.path,
    uploadedAt: new Date().toISOString(),
    uploadedBy: botUserId,
  };
  const field = input.kind === "quote" ? { quoteDoc: doc } : { invoiceDoc: doc };
  const allowed: StoreOrderStatus[] = input.kind === "quote" ? ["awaiting_payment", "payment_submitted"] : ["paid"];
  const row = await moveStatus(db, order.id, allowed, field);

  const label = input.kind === "quote" ? "عرض السعر" : "الفاتورة الضريبية";
  const page = `${SITE}/dashboard/publisher/orders?order=${row.id}`;
  await notifyPublisherMembers(row.publisherId, {
    title: `وصل ${label} لطلبكم`,
    body: `${row.orderNumber} · رقم ${doc.number} · ${sarText(doc.totalHalalas)} ر.س`,
    deeplink: `/dashboard/publisher/orders?order=${row.id}`,
  });
  const [p] = await db.select({ email: publishers.email, name: publishers.agencyName }).from(publishers).where(eq(publishers.id, row.publisherId)).limit(1);
  let emailed = false;
  if (p?.email) {
    emailed = await emailWithTimeout({
      to: p.email,
      subject: `${label} لطلبكم من متجر سبق: ${doc.number}`,
      lines: [
        `مرحبًا ${p.name}،`,
        input.kind === "quote"
          ? `${label} لطلبكم ${row.orderNumber}: رقم ${doc.number} بمبلغ ${sarText(doc.totalHalalas)} ريال شامل الضريبة. بيانات التحويل ورفع الإيصال في صفحة الطلب.`
          : `شكرًا لسدادكم. ${label} لطلبكم ${row.orderNumber}: رقم ${doc.number} بمبلغ ${sarText(doc.totalHalalas)} ريال.`,
        `صفحة الطلب: ${page}`,
      ],
      footer: "متجر سبق للناشرين",
    });
  }
  return { order: orderView(row), emailed };
}

// ─── التغريدات المفردة من المتجر ───

function usableTweetWhere(publisherId: string, now: Date) {
  return and(
    eq(publisherTweetCredits.publisherId, publisherId),
    eq(publisherTweetCredits.isActive, true),
    lte(publisherTweetCredits.startDate, now),
    or(isNull(publisherTweetCredits.expiryDate), gte(publisherTweetCredits.expiryDate, now)),
  );
}

export interface StoreTweetState {
  remaining: number;
  hasActivePackage: boolean;
  hasOpenNewsPackage: boolean;
}

export async function storeTweetState(publisherId: string, now = new Date()): Promise<StoreTweetState> {
  const [t] = await db
    .select({
      n: sql<number>`COUNT(*)::int`,
      remaining: sql<number>`COALESCE(SUM(${publisherTweetCredits.remainingCredits}), 0)::int`,
    })
    .from(publisherTweetCredits)
    .where(usableTweetWhere(publisherId, now));
  const [open] = await db
    .select({ id: publisherCredits.id })
    .from(publisherCredits)
    .where(
      and(
        eq(publisherCredits.publisherId, publisherId),
        eq(publisherCredits.isActive, true),
        eq(publisherCredits.isUnlimited, true),
        lte(publisherCredits.startDate, now),
        or(isNull(publisherCredits.expiryDate), gte(publisherCredits.expiryDate, now)),
      ),
    )
    .limit(1);
  return { remaining: Number(t?.remaining ?? 0), hasActivePackage: Number(t?.n ?? 0) > 0, hasOpenNewsPackage: Boolean(open) };
}

/** وضع التغريدات المفردة الفعلي (يدوي من الفريق، أو من رصيد المتجر). جدول غير موجود بعد = يدوي فقط. */
export async function effectiveFreeTweetAccess(publisher: Pick<Publisher, "id" | "freeTweetMode">) {
  const manual = publisher.freeTweetMode === "approval" || publisher.freeTweetMode === "direct" ? publisher.freeTweetMode : "off";
  if (manual !== "off") return { ...freeTweetAccess({ manualMode: manual, storeTweetsRemaining: 0, hasActiveStoreTweetPackage: false, hasOpenNewsPackage: false }), remaining: null as number | null };
  try {
    const st = await storeTweetState(publisher.id);
    return {
      ...freeTweetAccess({
        manualMode: "off",
        storeTweetsRemaining: st.remaining,
        hasActiveStoreTweetPackage: st.hasActivePackage,
        hasOpenNewsPackage: st.hasOpenNewsPackage,
      }),
      remaining: st.hasActivePackage ? st.remaining : null,
    };
  } catch (err) {
    console.error("[publisher-store] tweet state failed", (err as Error).message);
    return { mode: "off" as const, metered: false, source: "none" as const, remaining: null };
  }
}

/** يخصم تغريدة واحدة من أقرب رصيد ينتهي. null = لا رصيد. */
export async function chargeStoreTweet(publisherId: string, userId: string, now = new Date()): Promise<{ logId: string } | null> {
  return db.transaction(async (t) => {
    const [credit] = await t
      .select()
      .from(publisherTweetCredits)
      .where(and(usableTweetWhere(publisherId, now), gt(publisherTweetCredits.remainingCredits, 0)))
      .orderBy(asc(publisherTweetCredits.expiryDate))
      .limit(1)
      .for("update");
    if (!credit) return null;
    const [updated] = await t
      .update(publisherTweetCredits)
      .set({
        remainingCredits: sql`${publisherTweetCredits.remainingCredits} - 1`,
        usedCredits: sql`${publisherTweetCredits.usedCredits} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(publisherTweetCredits.id, credit.id), gt(publisherTweetCredits.remainingCredits, 0)))
      .returning();
    if (!updated) return null;
    const [log] = await t
      .insert(publisherTweetCreditLogs)
      .values({
        publisherId,
        creditId: credit.id,
        actionType: "credit_used",
        creditsChanged: -1,
        creditsAfter: updated.remainingCredits,
        performedBy: userId,
        notes: "تغريدة مفردة",
      })
      .returning({ id: publisherTweetCreditLogs.id });
    return { logId: log.id };
  });
}

export async function linkTweetChargeToPost(logId: string, postId: string): Promise<void> {
  await db.update(publisherTweetCreditLogs).set({ postId }).where(eq(publisherTweetCreditLogs.id, logId));
}

/** هل دُفعت هذه التغريدة من رصيد المتجر ولم تُرد؟ (تعديلها مسموح حتى لو نفد الرصيد بعدها) */
export async function isStorePaidTweet(publisherId: string, postId: string): Promise<boolean> {
  try {
    const [row] = await db
      .select({ id: publisherTweetCreditLogs.id })
      .from(publisherTweetCreditLogs)
      .where(
        and(
          eq(publisherTweetCreditLogs.publisherId, publisherId),
          eq(publisherTweetCreditLogs.postId, postId),
          eq(publisherTweetCreditLogs.actionType, "credit_used"),
        ),
      )
      .limit(1);
    return Boolean(row);
  } catch {
    return false;
  }
}

/** يعيد التغريدة للرصيد (فشل الإنشاء، أو رفض الفريق/إلغاؤها). مرة واحدة لكل تغريدة. */
export async function refundStoreTweet(ref: { logId?: string; postId?: string }, userId: string | null): Promise<boolean> {
  return db.transaction(async (t) => {
    const [used] = await t
      .select()
      .from(publisherTweetCreditLogs)
      .where(
        and(
          eq(publisherTweetCreditLogs.actionType, "credit_used"),
          ref.logId ? eq(publisherTweetCreditLogs.id, ref.logId) : eq(publisherTweetCreditLogs.postId, ref.postId ?? "-"),
        ),
      )
      .limit(1);
    if (!used) return false;
    if (used.postId) {
      const [already] = await t
        .select({ id: publisherTweetCreditLogs.id })
        .from(publisherTweetCreditLogs)
        .where(and(eq(publisherTweetCreditLogs.postId, used.postId), eq(publisherTweetCreditLogs.actionType, "credit_refunded")))
        .limit(1);
      if (already) return false;
    }
    const [updated] = await t
      .update(publisherTweetCredits)
      .set({
        remainingCredits: sql`${publisherTweetCredits.remainingCredits} + 1`,
        usedCredits: sql`GREATEST(${publisherTweetCredits.usedCredits} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(publisherTweetCredits.id, used.creditId))
      .returning();
    if (!updated) return false;
    await t.insert(publisherTweetCreditLogs).values({
      publisherId: used.publisherId,
      creditId: used.creditId,
      postId: used.postId,
      actionType: "credit_refunded",
      creditsChanged: 1,
      creditsAfter: updated.remainingCredits,
      performedBy: userId,
      notes: used.postId ? "أُلغيت التغريدة" : "تعذر إنشاء التغريدة",
    });
    if (!used.postId) {
      // سطر بلا تغريدة: نعلّمه حتى لا يُعاد مرتين.
      await t.update(publisherTweetCreditLogs).set({ actionType: "credit_used_refunded" }).where(eq(publisherTweetCreditLogs.id, used.id));
    }
    return true;
  });
}

/** ملخص رصيد الناشر من المتجر (للبوابة). */
export async function storeBalanceForPublisher(publisherId: string) {
  try {
    const st = await storeTweetState(publisherId);
    return { tweetsRemaining: st.remaining, hasTweetPackage: st.hasActivePackage, tweetsUnmetered: st.hasActivePackage && st.hasOpenNewsPackage };
  } catch {
    return { tweetsRemaining: 0, hasTweetPackage: false, tweetsUnmetered: false };
  }
}
