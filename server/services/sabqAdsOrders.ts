/**
 * «أعلن معنا» (/advertise): طلب إعلان ذاتي بلا حساب ولا كلمة مرور.
 * المعلن يلصق رابطه، يختار الميزانية (الإعلان أسفل الخبر فقط)، يكتب اسمه وجواله وبريده، ثم يدفع عبر Tap.
 * بعد الدفع ينتقل الإعلان من pending_payment إلى pending_approval (settleAdvertiserTransaction)،
 * ويصل رابط التقرير إلى بريده. الرفض بعد الدفع = إعادة المبلغ يدويًا (sabqAdsNotify.notifyRefundNeeded).
 * النموذج المعتمد: https://claude.ai/artifact/Mwj2XxgXL9tGu5xyEPW8SR
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { InvoiceInput } from "@shared/sabqAdsInvoice";
import { resolveInvoice, saveProfileInvoice } from "./sabqAdsInvoice";
import bcrypt from "bcrypt";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "../db";
import { advertiserPackages, advertiserProfiles, advertiserTransactions, advertiserWallets, nativeAds } from "@shared/schema";
import {
  kindForPlacement,
  maskEmail,
  normalizeAdImageUrl,
  orderStatusOf,
  priceWithVat,
  type SabqAdOrderStatus,
  type SabqAdPlacement,
} from "@shared/sabqAds";
import * as tapService from "./tapPaymentService";
import { SabqAdsError } from "./sabqAdsService";
import { currentPaymentMethod } from "./sabqAdsTransfer";
import { receiptNumber } from "@shared/advertiserPortal";
import { transferStageOf, type SabqAdsPaymentMethod, type TransferMeta, type TransferStage } from "@shared/sabqAdsTransfer";

export interface OrderPackage {
  id: string;
  nameAr: string;
  priceHalalas: number;
  vatHalalas: number;
  totalHalalas: number;
  impressions: number;
  bonusImpressions: number;
  featured: boolean;
}

let pkgCache: { at: number; rows: OrderPackage[] } | null = null;

/** الباقات الفعالة مع الضريبة. لا تُنشئ باقات افتراضية (القراءة العامة لا تكتب). */
export async function listOrderPackages(): Promise<OrderPackage[]> {
  if (pkgCache && Date.now() - pkgCache.at < 60_000) return pkgCache.rows;
  const rows = await db
    .select()
    .from(advertiserPackages)
    .where(eq(advertiserPackages.isActive, true))
    .orderBy(asc(advertiserPackages.sortOrder), asc(advertiserPackages.priceHalalas))
    .limit(10);
  const out = rows.map((p) => {
    const v = priceWithVat(p.priceHalalas);
    return {
      id: p.id,
      nameAr: p.nameAr,
      priceHalalas: v.base,
      vatHalalas: v.vat,
      totalHalalas: v.total,
      impressions: p.impressions + p.bonusImpressions,
      bonusImpressions: p.bonusImpressions,
      featured: p.isFeatured,
    };
  });
  pkgCache = { at: Date.now(), rows: out };
  return out;
}

export interface CreateOrderInput {
  destinationUrl: string;
  title: string;
  description: string | null;
  imageUrl: string;
  callToAction: string | null;
  placement: SabqAdPlacement;
  /** null = يبدأ فور الموافقة. */
  startAt: Date | null;
  packageId: string;
  name: string;
  mobile: string; // 5XXXXXXXX
  email: string;
  company: string | null;
  invoice: InvoiceInput;
  /** معرّف المعلن في الجلسة إن كان مسجلًا دخوله، لإعادة استعمال ملفاته المحفوظة. */
  sessionAdvertiserId: string | null;
}

/** بريد المعلن المسجل دخوله: الطلب يُربط بحسابه هو لا ببريد يُكتب في النموذج. */
export async function getAdvertiserEmail(advertiserId: string): Promise<string | null> {
  const [row] = await db
    .select({ email: advertiserProfiles.email, isActive: advertiserProfiles.isActive })
    .from(advertiserProfiles)
    .where(eq(advertiserProfiles.id, advertiserId))
    .limit(1);
  return row && row.isActive ? row.email : null;
}

async function findOrCreateAdvertiser(input: CreateOrderInput): Promise<{ id: string; created: boolean }> {
  const email = input.email.toLowerCase();
  const [existing] = await db.select({ id: advertiserProfiles.id, isActive: advertiserProfiles.isActive }).from(advertiserProfiles).where(eq(advertiserProfiles.email, email)).limit(1);
  if (existing) {
    if (!existing.isActive) throw new SabqAdsError("هذا البريد موقوف عن الإعلان. تواصل معنا.", 403);
    return { id: existing.id, created: false };
  }
  // بلا كلمة مرور: نحفظ قيمة عشوائية مشفرة لأن العمود إلزامي. يستطيع المعلن لاحقًا استعادة كلمة المرور إن احتاج البوابة القديمة.
  const password = await bcrypt.hash(randomBytes(24).toString("base64url"), 12);
  const [row] = await db
    .insert(advertiserProfiles)
    .values({ email, password, name: input.name, phone: `+966${input.mobile}`, company: input.company })
    .onConflictDoNothing({ target: advertiserProfiles.email })
    .returning({ id: advertiserProfiles.id });
  if (row) return { id: row.id, created: true };
  const [again] = await db.select({ id: advertiserProfiles.id }).from(advertiserProfiles).where(eq(advertiserProfiles.email, email)).limit(1);
  if (!again) throw new SabqAdsError("تعذر حفظ بيانات المعلن", 500);
  return { id: again.id, created: false };
}

async function walletIdFor(advertiserId: string): Promise<string> {
  const [w] = await db.select({ id: advertiserWallets.id }).from(advertiserWallets).where(eq(advertiserWallets.advertiserId, advertiserId)).limit(1);
  if (w) return w.id;
  const [created] = await db.insert(advertiserWallets).values({ advertiserId }).returning({ id: advertiserWallets.id });
  return created.id;
}

export interface CreatedOrder {
  token: string;
  /** null = تحويل بنكي: لا دفع الآن، الفريق يتواصل مع المعلن. */
  paymentUrl: string | null;
  method: SabqAdsPaymentMethod;
  orderNumber: string;
  adId: string;
}

/** ينشئ الإعلان (بانتظار الدفع) وعملية الدفع، ثم رابط Tap أو (بلا دفع إلكتروني) طلب تحويل بنكي. */
export async function createOrder(input: CreateOrderInput, baseUrl: string): Promise<CreatedOrder> {
  const method = await currentPaymentMethod();
  const pkg = (await listOrderPackages()).find((p) => p.id === input.packageId);
  if (!pkg) throw new SabqAdsError("الباقة غير متاحة، حدّث الصفحة");
  const { id: advertiserId, created: advertiserCreated } = await findOrCreateAdvertiser(input);
  const invoice = await resolveInvoice(input.invoice, advertiserId, input.sessionAdvertiserId);
  const walletId = await walletIdFor(advertiserId);
  const token = randomBytes(18).toString("base64url");

  const [ad] = await db
    .insert(nativeAds)
    .values({
      title: input.title,
      description: input.description,
      imageUrl: input.imageUrl,
      destinationUrl: input.destinationUrl,
      callToAction: input.callToAction || "اعرف أكثر",
      advertiserName: input.company || input.name,
      advertiserEmail: input.email.toLowerCase(),
      advertiserPhone: `+966${input.mobile}`,
      advertiserCompany: input.company,
      isSelfServe: true,
      advertiserId,
      adKind: kindForPlacement(input.placement),
      placement: input.placement,
      // تأكيد السداد يأخذ الأبعد بين لحظته وهذا اليوم، فلا يبدأ الإعلان قبل اليوم الذي اختاره المعلن.
      startDate: input.startAt ?? new Date(),
      endDate: null,
      status: "pending_payment",
      reportToken: token,
      targetDevices: "all",
      priority: 5,
    })
    .returning({ id: nativeAds.id });

  const transactionId = randomUUID();
  await db.insert(advertiserTransactions).values({
    id: transactionId,
    advertiserId,
    walletId,
    packageId: pkg.id,
    adId: ad.id,
    type: "deposit",
    amountHalalas: pkg.totalHalalas,
    balanceBeforeHalalas: 0,
    balanceAfterHalalas: 0,
    description: `«أعلن معنا»: ${pkg.nameAr} (شامل ضريبة القيمة المضافة 15%)`,
    status: "pending",
    metadata: {
      packageName: pkg.nameAr,
      impressions: pkg.impressions,
      baseAmount: pkg.priceHalalas,
      vatAmount: pkg.vatHalalas,
      vatRate: "15%",
      source: "advertise_page",
      method,
      invoice,
    },
  });
  // الطلب العام لا يثبت ملكية البريد: لا نكتب على حساب قائم إلا من جلسة صاحبه، أو لحساب أنشأه هذا الطلب نفسه.
  if (advertiserCreated || (input.sessionAdvertiserId && input.sessionAdvertiserId === advertiserId)) {
    await saveProfileInvoice(advertiserId, invoice).catch((err) => console.error("[sabq-ads] save invoice info failed", err));
  }
  const orderNumber = receiptNumber(transactionId, new Date());
  if (method === "bank") return { token, paymentUrl: null, method, orderNumber, adId: ad.id };

  let charge: Awaited<ReturnType<typeof tapService.createCharge>>;
  try {
    charge = await tapService.createCharge({
      amountHalalas: pkg.totalHalalas,
      currency: "SAR",
      customer: { firstName: input.name, email: input.email.toLowerCase(), phone: { countryCode: "966", number: input.mobile } },
      redirectUrl: `${baseUrl}/advertise/done?order=${encodeURIComponent(token)}`,
      postUrl: `${baseUrl}/api/advertiser-payments/webhook`,
      description: `إعلان على سبق: ${pkg.nameAr} (شامل ضريبة القيمة المضافة 15%)`,
      metadata: { transactionId, advertiserId, packageId: pkg.id, adId: ad.id, source: "advertise_page" },
    });
  } catch (err) {
    console.error("[sabq-ads] tap charge failed", err);
    await db.update(advertiserTransactions).set({ status: "failed" }).where(eq(advertiserTransactions.id, transactionId));
    throw new SabqAdsError("تعذر فتح صفحة الدفع، حاول بعد قليل", 502);
  }
  await db.update(advertiserTransactions).set({ chargeId: charge.id }).where(eq(advertiserTransactions.id, transactionId));
  const paymentUrl = charge.transaction?.url;
  if (!paymentUrl) throw new SabqAdsError("تعذر فتح صفحة الدفع، حاول بعد قليل", 502);
  return { token, paymentUrl, method, orderNumber, adId: ad.id };
}

export interface OrderView {
  status: SabqAdOrderStatus;
  title: string;
  imageUrl: string;
  placement: string;
  adKind: string;
  maskedEmail: string;
  totalHalalas: number;
  impressions: number | null;
  rejectionReason: string | null;
  reportToken: string | null;
  paymentFailed: boolean;
  method: SabqAdsPaymentMethod;
  orderNumber: string | null;
  transferStage: TransferStage | null;
}

// سؤال Tap عن معاملة واحدة مرة كل 4 ثوانٍ على الأكثر، وبلا طلبين متزامنين، وبحد عام للاتصالات المتزامنة.
const verifying = new Set<string>();
const lastVerify = new Map<string, number>();
const MAX_CONCURRENT_VERIFY = 10;
function shouldVerify(txId: string): boolean {
  const now = Date.now();
  if (verifying.has(txId) || verifying.size >= MAX_CONCURRENT_VERIFY) return false;
  if (now - (lastVerify.get(txId) ?? 0) < 4000) return false;
  if (lastVerify.size > 5000) lastVerify.clear();
  lastVerify.set(txId, now);
  verifying.add(txId);
  return true;
}

/** حالة الطلب لصفحة ما بعد الدفع. إن بقيت العملية معلقة نسأل Tap ونسوّيها (لا ننتظر الإشعار). */
export async function getOrder(token: string): Promise<OrderView | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const load = async () => (await db.select().from(nativeAds).where(and(eq(nativeAds.reportToken, token), eq(nativeAds.isSelfServe, true))).limit(1))[0];
  let ad = await load();
  if (!ad) return null;
  const [tx] = await db
    .select()
    .from(advertiserTransactions)
    .where(and(eq(advertiserTransactions.adId, ad.id), eq(advertiserTransactions.type, "deposit")))
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(1);
  let txStatus = tx?.status ?? null;
  if (tx && tx.status === "pending" && tx.chargeId && shouldVerify(tx.id)) {
    const chargeId = tx.chargeId;
    try {
      const charge = await tapService.retrieveCharge(chargeId);
      // المطابقة نفسها في /verify و/webhook: لا تسوية لعملية لا يطابق معرّفها أو عملتها أو مبلغها المعاملة.
      if (charge.id !== chargeId || charge.currency !== "SAR" || Math.round(charge.amount * 100) !== tx.amountHalalas) {
        console.error("[sabq-ads] order charge mismatch", { transactionId: tx.id });
      } else {
        const { settleAdvertiserTransaction } = await import("../routes/advertiserPayments");
        await settleAdvertiserTransaction(tx, chargeId, charge.status);
        if (tapService.isPaymentSuccessful(charge.status)) txStatus = "completed";
        else if (tapService.isPaymentFailed(charge.status)) txStatus = "failed";
        ad = (await load()) ?? ad;
      }
    } catch (err) {
      // Tap بطيئة أو متعطلة: نعيد الحالة المحفوظة، والإشعار يسوّي لاحقًا.
      console.error("[sabq-ads] order verify failed", err);
    } finally {
      verifying.delete(tx.id);
    }
  }
  const meta = (tx?.metadata ?? null) as ({ impressions?: number } & TransferMeta) | null;
  const method: SabqAdsPaymentMethod = meta?.method === "bank" ? "bank" : "tap";
  return {
    status: orderStatusOf(ad),
    title: ad.title,
    imageUrl: normalizeAdImageUrl(ad.imageUrl),
    placement: ad.placement,
    adKind: ad.adKind,
    maskedEmail: maskEmail(ad.advertiserEmail),
    totalHalalas: tx?.amountHalalas ?? 0,
    impressions: Number.isFinite(Number(meta?.impressions)) ? Number(meta?.impressions) : ad.goalImpressions,
    rejectionReason: ad.status === "rejected" ? ad.rejectionReason : null,
    // رابط التقرير يظهر بعد الدفع فقط.
    reportToken: ad.status === "pending_payment" || ad.status === "cancelled" ? null : ad.reportToken,
    // طلب تحويل لا «يفشل»: ينتظر الفريق.
    paymentFailed: method === "tap" && txStatus === "failed",
    method,
    orderNumber: tx ? receiptNumber(tx.id, tx.createdAt) : null,
    transferStage: method === "bank" && ad.status === "pending_payment" ? transferStageOf(meta) : null,
  };
}
