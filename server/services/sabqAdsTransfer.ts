/**
 * «إعلانات سبق»: الدفع بتحويل بنكي (shared/sabqAdsTransfer.ts).
 * - إعدادات الدفع في system_settings (sabq_ads_payment): Tap يعمل فقط إن فُعّل وكان مفتاحه مضبوطًا، وإلا فالتحويل.
 * - «بانتظار السداد»: طلبات pending_payment من «أعلن معنا»، مجمّعة لكل معلن ورابط ومكان
 *   (محاولات Tap المتعطلة المتكررة تظهر طلبًا واحدًا).
 * - إرسال بيانات التحويل بالبريد، رفع المعلن للإيصال (تخزين خاص)، تأكيد السداد يدويًا، الإلغاء.
 * التأكيد يقيّد الدفعة كما يفعل Tap (settleAdvertiserTransaction): عملية مكتملة + المحفظة + هدف الظهور + pending_approval.
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "../db";
import { advertiserProfiles, advertiserTransactions, advertiserWallets, nativeAds, systemSettings } from "@shared/schema";
import {
  DEFAULT_PAYMENT_SETTINGS,
  SABQ_ADS_PAYMENT_SETTINGS_KEY,
  bankDetailsComplete,
  effectivePaymentMethod,
  parsePaymentSettings,
  transferMessageLines,
  transferStageOf,
  type SabqAdsPaymentMethod,
  type SabqAdsPaymentSettings,
  type TransferMeta,
  type TransferStage,
} from "@shared/sabqAdsTransfer";
import { normalizeAdImageUrl, normalizePlacement, type SabqAdPlacement } from "@shared/sabqAds";
import { receiptNumber, splitReceiptAmounts } from "@shared/advertiserPortal";
import { summarizeInvoice, type InvoiceSnapshot, type InvoiceSummary } from "@shared/sabqAdsInvoice";
import { SabqAdsError, decideAd, getAd } from "./sabqAdsService";

type AdRow = typeof nativeAds.$inferSelect;
type TxRow = typeof advertiserTransactions.$inferSelect;

export const CANCELLED_STATUS = "cancelled";
const SITE = (process.env.FRONTEND_URL || "https://sabq.org").replace(/\/+$/, "");

export function orderPageUrl(token: string): string {
  return `${SITE}/advertise/done?order=${encodeURIComponent(token)}`;
}

// ─── الإعدادات ───

export function tapConfigured(): boolean {
  return Boolean(process.env.TAP_SECRET_KEY);
}

let settingsCache: { at: number; value: SabqAdsPaymentSettings } | null = null;

export async function getPaymentSettings(): Promise<SabqAdsPaymentSettings> {
  if (settingsCache && Date.now() - settingsCache.at < 30_000) return settingsCache.value;
  const rows = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, SABQ_ADS_PAYMENT_SETTINGS_KEY)).limit(1);
  const value = rows[0] ? parsePaymentSettings(rows[0].value) : DEFAULT_PAYMENT_SETTINGS;
  settingsCache = { at: Date.now(), value };
  return value;
}

export async function currentPaymentMethod(): Promise<SabqAdsPaymentMethod> {
  try {
    return effectivePaymentMethod(await getPaymentSettings(), tapConfigured());
  } catch (err) {
    // تعذر قراءة الإعدادات: التحويل لا يخسر الطلب، Tap قد يفشل.
    console.error("[sabq-ads] payment settings read failed", err);
    return "bank";
  }
}

export async function savePaymentSettings(input: SabqAdsPaymentSettings): Promise<SabqAdsPaymentSettings> {
  const value = parsePaymentSettings(input);
  if (value.tapEnabled && !tapConfigured()) throw new SabqAdsError("الدفع الإلكتروني غير متاح: مفتاح Tap غير مضبوط على الخادم.");
  if (!value.tapEnabled && !bankDetailsComplete(value.bank) && (value.bank.iban || value.bank.beneficiary || value.bank.bankName)) {
    throw new SabqAdsError("أكمل بيانات الحساب: المستفيد والبنك وآيبان سعودي صحيح.");
  }
  await db
    .insert(systemSettings)
    .values({ key: SABQ_ADS_PAYMENT_SETTINGS_KEY, value, category: "ads", isPublic: false })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
  settingsCache = { at: Date.now(), value };
  return value;
}

// ─── بانتظار السداد ───

export interface AwaitingOrder {
  id: string;
  orderNumber: string;
  title: string;
  imageUrl: string;
  destinationUrl: string;
  placement: SabqAdPlacement;
  advertiserName: string;
  contactName: string;
  advertiserCompany: string | null;
  advertiserEmail: string | null;
  advertiserPhone: string | null;
  totalHalalas: number;
  packageName: string | null;
  createdAt: string;
  reportToken: string | null;
  stage: TransferStage;
  method: SabqAdsPaymentMethod;
  /** محاولات مكررة لنفس الإعلان (محاولات Tap المتعطلة غالبًا). */
  attempts: number;
  tapFailed: boolean;
  transferSentAt: string | null;
  transferSentCount: number;
  receiptAt: string | null;
  hasReceipt: boolean;
  transferText: string;
  /** بيانات الفاتورة كما أرسلها المعلن (بلا مفاتيح الملفات). */
  invoice: InvoiceSummary;
}

const iso = (d: Date | string | null | undefined) => (d == null ? null : new Date(d).toISOString());
const metaOf = (tx: TxRow | undefined) => ((tx?.metadata ?? {}) as TransferMeta & { packageName?: string });

async function latestDeposits(adIds: string[]): Promise<Map<string, TxRow>> {
  const out = new Map<string, TxRow>();
  if (!adIds.length) return out;
  const rows = await db
    .select()
    .from(advertiserTransactions)
    .where(and(inArray(advertiserTransactions.adId, adIds), eq(advertiserTransactions.type, "deposit")))
    .orderBy(desc(advertiserTransactions.createdAt));
  for (const r of rows) if (r.adId && !out.has(r.adId)) out.set(r.adId, r);
  return out;
}

/** اسم الشخص (لا الشركة) للتحية في رسالة التحويل. */
async function contactNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const list = Array.from(new Set(ids.filter((x): x is string => Boolean(x))));
  if (!list.length) return new Map();
  const rows = await db.select({ id: advertiserProfiles.id, name: advertiserProfiles.name }).from(advertiserProfiles).where(inArray(advertiserProfiles.id, list));
  return new Map(rows.filter((r) => r.name).map((r) => [r.id, r.name as string]));
}

const groupKey = (a: AdRow) => [a.advertiserId || a.advertiserEmail || a.id, a.destinationUrl.trim().toLowerCase(), normalizePlacement(a.placement)].join("|");

async function pendingAds(): Promise<AdRow[]> {
  return db
    .select()
    .from(nativeAds)
    .where(and(eq(nativeAds.status, "pending_payment"), eq(nativeAds.isSelfServe, true)))
    .orderBy(desc(nativeAds.createdAt))
    .limit(300);
}

export async function listAwaitingPayment(): Promise<AwaitingOrder[]> {
  const [ads, settings] = await Promise.all([pendingAds(), getPaymentSettings()]);
  const [deposits, names] = await Promise.all([latestDeposits(ads.map((a) => a.id)), contactNames(ads.map((a) => a.advertiserId))]);
  const groups = new Map<string, AdRow[]>();
  for (const a of ads) {
    const k = groupKey(a);
    const g = groups.get(k);
    if (g) g.push(a);
    else groups.set(k, [a]);
  }
  const out: AwaitingOrder[] = [];
  for (const g of Array.from(groups.values())) {
    // الأحدث هو الطلب؛ إن كان بينها طلب تحويل نُفضّله لأنه يحمل حالة التواصل.
    const primary = g.find((a) => metaOf(deposits.get(a.id)).method === "bank") ?? g[0];
    const tx = deposits.get(primary.id);
    const m = metaOf(tx);
    const total = tx?.amountHalalas ?? 0;
    const orderNumber = tx ? receiptNumber(tx.id, tx.createdAt) : receiptNumber(primary.id, primary.createdAt);
    out.push({
      id: primary.id,
      orderNumber,
      title: primary.title,
      imageUrl: normalizeAdImageUrl(primary.imageUrl),
      destinationUrl: primary.destinationUrl,
      placement: normalizePlacement(primary.placement),
      advertiserName: primary.advertiserName,
      contactName: (primary.advertiserId && names.get(primary.advertiserId)) || primary.advertiserName,
      advertiserCompany: primary.advertiserCompany,
      advertiserEmail: primary.advertiserEmail,
      advertiserPhone: primary.advertiserPhone,
      totalHalalas: total,
      packageName: m.packageName ?? null,
      createdAt: iso(primary.createdAt)!,
      reportToken: primary.reportToken,
      stage: transferStageOf(m),
      method: m.method === "bank" ? "bank" : "tap",
      attempts: g.length,
      tapFailed: g.some((a) => {
        const t = deposits.get(a.id);
        return metaOf(t).method !== "bank" && t?.status === "failed";
      }),
      transferSentAt: m.transferSentAt ?? null,
      transferSentCount: m.transferSentCount ?? 0,
      receiptAt: m.receiptAt ?? null,
      hasReceipt: Boolean(m.receiptKey),
      invoice: summarizeInvoice(((tx?.metadata ?? {}) as { invoice?: InvoiceSnapshot }).invoice ?? null),
      transferText: bankDetailsComplete(settings.bank)
        ? transferMessageLines({
            advertiserName: (primary.advertiserId && names.get(primary.advertiserId)) || primary.advertiserName,
            orderNumber,
            totalHalalas: total,
            bank: settings.bank,
            orderUrl: primary.reportToken ? orderPageUrl(primary.reportToken) : `${SITE}/advertise`,
          }).join("\n")
        : "",
    });
  }
  return out;
}

async function loadPending(adId: string): Promise<{ ad: AdRow; tx: TxRow; siblings: AdRow[] }> {
  const ad = await getAd(adId);
  if (!ad || !ad.isSelfServe) throw new SabqAdsError("الطلب غير موجود", 404);
  if (ad.status !== "pending_payment") throw new SabqAdsError("هذا الطلب لم يعد بانتظار السداد. حدّث الصفحة.", 409);
  const [tx] = await db
    .select()
    .from(advertiserTransactions)
    .where(and(eq(advertiserTransactions.adId, ad.id), eq(advertiserTransactions.type, "deposit")))
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(1);
  if (!tx) throw new SabqAdsError("لا توجد عملية دفع لهذا الطلب", 409);
  const key = groupKey(ad);
  const siblings = (await pendingAds()).filter((a) => a.id !== ad.id && groupKey(a) === key);
  return { ad, tx, siblings };
}

async function mergeMeta(txId: string, patch: TransferMeta): Promise<void> {
  await db
    .update(advertiserTransactions)
    .set({ metadata: sql`COALESCE(${advertiserTransactions.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` })
    .where(eq(advertiserTransactions.id, txId));
}

/** المحاولات المكررة تُغلق مع الطلب حتى لا تبقى في القائمة. */
async function closeSiblings(siblings: AdRow[]): Promise<void> {
  if (!siblings.length) return;
  await db
    .update(nativeAds)
    .set({ status: CANCELLED_STATUS, rejectionReason: "duplicate_attempt", updatedAt: new Date() })
    .where(and(inArray(nativeAds.id, siblings.map((s) => s.id)), eq(nativeAds.status, "pending_payment")));
  await db
    .update(advertiserTransactions)
    .set({ status: "cancelled" })
    .where(
      and(
        inArray(advertiserTransactions.adId, siblings.map((s) => s.id)),
        eq(advertiserTransactions.type, "deposit"),
        inArray(advertiserTransactions.status, ["pending", "failed"]),
      ),
    );
}

export async function prepareTransferDetails(adId: string, note: string | null) {
  const settings = await getPaymentSettings();
  if (!bankDetailsComplete(settings.bank)) throw new SabqAdsError("اكتب بيانات الحساب البنكي أولًا من «إعدادات الدفع».", 409);
  const { ad, tx } = await loadPending(adId);
  if (!ad.advertiserEmail) throw new SabqAdsError("لا يوجد بريد لهذا المعلن. انسخ النص وأرسله بواتساب.", 409);
  const orderNumber = receiptNumber(tx.id, tx.createdAt);
  const names = await contactNames([ad.advertiserId]);
  const lines = transferMessageLines({
    advertiserName: (ad.advertiserId && names.get(ad.advertiserId)) || ad.advertiserName,
    orderNumber,
    totalHalalas: tx.amountHalalas,
    bank: settings.bank,
    orderUrl: ad.reportToken ? orderPageUrl(ad.reportToken) : `${SITE}/advertise`,
    note,
  });
  return { ad, tx, orderNumber, lines, to: ad.advertiserEmail };
}

export async function markTransferSent(txId: string, userId: string, prevCount: number): Promise<void> {
  await mergeMeta(txId, { method: "bank", transferSentAt: new Date().toISOString(), transferSentBy: userId, transferSentCount: prevCount + 1 });
}

// ─── الإيصال ───

export const RECEIPT_MAX_BYTES = 8 * 1024 * 1024;

/** يتحقق من محتوى الملف الفعلي (لا من الاسم أو النوع المرسل): PDF أو صورة. */
export async function verifyReceiptFile(buffer: Buffer): Promise<{ buffer: Buffer; contentType: string; ext: string }> {
  if (buffer.length < 8 || buffer.length > RECEIPT_MAX_BYTES) throw new SabqAdsError("الملف كبير أو فارغ (الحد 8 ميجا)");
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") return { buffer, contentType: "application/pdf", ext: "pdf" };
  const sharp = (await import("sharp")).default;
  try {
    // نعيد ترميز الصورة: يزيل أي محتوى غير الصورة وبيانات الموقع.
    const out = await sharp(buffer, { failOn: "truncated" }).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
    return { buffer: out, contentType: "image/jpeg", ext: "jpg" };
  } catch {
    throw new SabqAdsError("ارفع صورة الإيصال أو ملف PDF");
  }
}

export async function findTransferOrderByToken(token: string): Promise<{ ad: AdRow; tx: TxRow } | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [ad] = await db.select().from(nativeAds).where(and(eq(nativeAds.reportToken, token), eq(nativeAds.isSelfServe, true))).limit(1);
  if (!ad) return null;
  const [tx] = await db
    .select()
    .from(advertiserTransactions)
    .where(and(eq(advertiserTransactions.adId, ad.id), eq(advertiserTransactions.type, "deposit")))
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(1);
  return tx ? { ad, tx } : null;
}

export async function attachReceipt(txId: string, key: string, contentType: string): Promise<void> {
  await mergeMeta(txId, { receiptKey: key, receiptType: contentType, receiptAt: new Date().toISOString() });
}

async function latestDepositOf(adId: string): Promise<TxRow | undefined> {
  const [tx] = await db
    .select()
    .from(advertiserTransactions)
    .where(and(eq(advertiserTransactions.adId, adId), eq(advertiserTransactions.type, "deposit")))
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(1);
  return tx;
}

const snapshotOf = (tx: TxRow | undefined) => ((tx?.metadata ?? {}) as { invoice?: InvoiceSnapshot }).invoice ?? null;

export interface AdInvoiceView {
  invoice: InvoiceSummary;
  orderNumber: string | null;
  totalHalalas: number;
  baseHalalas: number;
  vatHalalas: number;
  paid: boolean;
}

/** بيانات فاتورة طلب إعلان (أي حالة)، للفريق. */
export async function invoiceForAd(adId: string): Promise<AdInvoiceView | null> {
  const tx = await latestDepositOf(adId);
  if (!tx) return null;
  const split = splitReceiptAmounts(tx.amountHalalas, (tx.metadata ?? {}) as Record<string, unknown>);
  return {
    invoice: summarizeInvoice(snapshotOf(tx)),
    orderNumber: receiptNumber(tx.id, tx.createdAt),
    totalHalalas: split.total,
    baseHalalas: split.base,
    vatHalalas: split.vat,
    paid: tx.status === "completed",
  };
}

/** مفتاح الشهادة الضريبية أو وثيقة العنوان الوطني لطلب، من نسخة الطلب نفسه. */
export async function invoiceDocKeyForAd(adId: string, kind: "vat" | "address"): Promise<string | null> {
  const snap = snapshotOf(await latestDepositOf(adId));
  if (!snap || snap.type !== "tax") return null;
  return (kind === "vat" ? snap.vatCertificateKey : snap.nationalAddressKey) ?? null;
}

export async function receiptKeyForAd(adId: string): Promise<string | null> {
  const [tx] = await db
    .select({ metadata: advertiserTransactions.metadata })
    .from(advertiserTransactions)
    .where(and(eq(advertiserTransactions.adId, adId), eq(advertiserTransactions.type, "deposit")))
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(1);
  return metaOf(tx as TxRow | undefined).receiptKey ?? null;
}

// ─── التأكيد والإلغاء ───

export interface ConfirmInput {
  adId: string;
  receivedHalalas: number;
  transferDate: string;
  bankRef: string | null;
  approveNow: boolean;
  acceptDifferentAmount: boolean;
  userId: string;
}

export async function confirmTransferPayment(input: ConfirmInput): Promise<{ ad: AdRow; approved: boolean; totalHalalas: number }> {
  const { ad, tx, siblings } = await loadPending(input.adId);
  if (input.receivedHalalas !== tx.amountHalalas && !input.acceptDifferentAmount) {
    throw new SabqAdsError(`المبلغ يختلف عن المطلوب (${(tx.amountHalalas / 100).toFixed(2)} ر.س). أكّد أنك تقصده.`, 409);
  }
  const m = metaOf(tx) as TransferMeta & { baseAmount?: number; impressions?: number };
  // المبلغ المحاسبي = ما وصل فعلًا. عند اختلافه عن سعر الباقة نعيد حساب الأساس والضريبة منه،
  // فيطابق الإيصالُ والرصيدُ التحويلَ الحقيقي. مرات الظهور تبقى كما اختارها الموظف بقبوله المبلغ.
  const amountChanged = input.receivedHalalas !== tx.amountHalalas;
  const split = splitReceiptAmounts(input.receivedHalalas, amountChanged ? null : (m as Record<string, unknown>));
  const credit = amountChanged ? split.base : m.baseAmount || tx.amountHalalas;
  const impressions = Number.isFinite(Number(m.impressions)) ? Math.max(0, Math.round(Number(m.impressions))) : 0;
  const patch: TransferMeta & Record<string, unknown> = {
    method: "bank",
    confirmedAt: new Date().toISOString(),
    confirmedBy: input.userId,
    receivedHalalas: input.receivedHalalas,
    transferDate: input.transferDate,
    bankRef: input.bankRef,
    ...(amountChanged ? { packageAmountHalalas: tx.amountHalalas, baseAmount: split.base, vatAmount: split.vat } : {}),
  };

  await db.transaction(async (t) => {
    // تأكيد واحد فقط: طلبان متزامنان، أولهما يحجز العملية.
    const [claimed] = await t
      .update(advertiserTransactions)
      .set({
        status: "completed",
        chargeId: `manual:${randomUUID()}`,
        amountHalalas: input.receivedHalalas,
        metadata: sql`COALESCE(${advertiserTransactions.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`,
      })
      .where(and(eq(advertiserTransactions.id, tx.id), inArray(advertiserTransactions.status, ["pending", "failed"])))
      .returning({ id: advertiserTransactions.id });
    if (!claimed) throw new SabqAdsError("أُكّد هذا الطلب من قبل. حدّث الصفحة.", 409);
    const [wallet] = await t
      .update(advertiserWallets)
      .set({
        balanceHalalas: sql`${advertiserWallets.balanceHalalas} + ${credit}`,
        totalDepositedHalalas: sql`${advertiserWallets.totalDepositedHalalas} + ${credit}`,
        updatedAt: new Date(),
      })
      .where(eq(advertiserWallets.id, tx.walletId))
      .returning({ balanceHalalas: advertiserWallets.balanceHalalas });
    if (!wallet) throw new SabqAdsError("محفظة المعلن غير موجودة", 500);
    await t.update(advertiserTransactions).set({ balanceAfterHalalas: wallet.balanceHalalas }).where(eq(advertiserTransactions.id, tx.id));
    const [moved] = await t
      .update(nativeAds)
      .set({
        totalBudget: sql`COALESCE(${nativeAds.totalBudget}, 0) + ${credit}`,
        ...(impressions > 0 ? { goalImpressions: sql`COALESCE(${nativeAds.goalImpressions}, 0) + ${impressions}` } : {}),
        status: "pending_approval",
        // يوم البدء الذي اختاره المعلن يبقى إن كان بعد لحظة التأكيد.
        startDate: sql`GREATEST(now(), ${nativeAds.startDate})`,
        updatedAt: new Date(),
      })
      .where(and(eq(nativeAds.id, ad.id), eq(nativeAds.status, "pending_payment")))
      .returning({ id: nativeAds.id });
    if (!moved) throw new SabqAdsError("هذا الطلب لم يعد بانتظار السداد. حدّث الصفحة.", 409);
  });

  await closeSiblings(siblings).catch((err) => console.error("[sabq-ads] close siblings failed", err));
  let row = (await getAd(ad.id)) ?? ad;
  let approved = false;
  if (input.approveNow) {
    row = await decideAd({ id: ad.id, decision: "approve", userId: input.userId });
    approved = true;
  }
  return { ad: row, approved, totalHalalas: input.receivedHalalas };
}

export async function cancelTransferOrder(adId: string, userId: string): Promise<AdRow> {
  const { ad, tx, siblings } = await loadPending(adId);
  const [row] = await db
    .update(nativeAds)
    .set({ status: CANCELLED_STATUS, rejectionReason: "order_cancelled", updatedAt: new Date() })
    .where(and(eq(nativeAds.id, ad.id), eq(nativeAds.status, "pending_payment")))
    .returning();
  if (!row) throw new SabqAdsError("هذا الطلب لم يعد بانتظار السداد. حدّث الصفحة.", 409);
  await db
    .update(advertiserTransactions)
    .set({
      status: "cancelled",
      metadata: sql`COALESCE(${advertiserTransactions.metadata}, '{}'::jsonb) || ${JSON.stringify({ cancelledAt: new Date().toISOString(), cancelledBy: userId })}::jsonb`,
    })
    .where(and(eq(advertiserTransactions.id, tx.id), ne(advertiserTransactions.status, "completed")));
  await closeSiblings(siblings).catch((err) => console.error("[sabq-ads] close siblings failed", err));
  return row;
}

