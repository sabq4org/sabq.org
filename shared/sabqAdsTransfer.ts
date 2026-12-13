/**
 * «إعلانات سبق»: الدفع بتحويل بنكي (حين لا يتوفر الدفع الإلكتروني).
 * المعلن يرسل طلبه بلا دفع، والفريق يرسل له بيانات التحويل ويؤكد السداد من /dashboard/ads.
 * منطق نقي مشترك بين الخادم واللوحة (نص الرسالة، صيغة الآيبان، حالة الطلب).
 * النموذج المعتمد: https://claude.ai/artifact/NN3cuGjfwfFNqXFB7PC3Z7
 */

export const SABQ_ADS_PAYMENT_SETTINGS_KEY = "sabq_ads_payment";

export type SabqAdsPaymentMethod = "bank" | "tap";

export interface SabqAdsBankDetails {
  beneficiary: string;
  bankName: string;
  iban: string;
}

export interface SabqAdsPaymentSettings {
  /** الدفع الإلكتروني عبر Tap (يعمل فقط إن كان مفتاحه مضبوطًا على الخادم). */
  tapEnabled: boolean;
  bank: SabqAdsBankDetails;
  /** بريد يُنبَّه عند كل طلب تحويل جديد (اختياري). */
  alertEmail: string;
}

export const DEFAULT_PAYMENT_SETTINGS: SabqAdsPaymentSettings = {
  tapEnabled: false,
  bank: { beneficiary: "", bankName: "", iban: "" },
  alertEmail: "",
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** يقرأ قيمة system_settings كما هي (قد تكون ناقصة أو قديمة) إلى إعدادات كاملة. */
export function parsePaymentSettings(raw: unknown): SabqAdsPaymentSettings {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const b = o.bank && typeof o.bank === "object" ? (o.bank as Record<string, unknown>) : {};
  return {
    tapEnabled: o.tapEnabled === true,
    bank: { beneficiary: str(b.beneficiary, 160), bankName: str(b.bankName, 120), iban: normalizeIban(str(b.iban, 60)) },
    alertEmail: str(o.alertEmail, 200).toLowerCase(),
  };
}

/** يزيل المسافات ويحوّل الأرقام العربية ويكبّر الحروف: SA0380000000608010167519 */
export function normalizeIban(raw: string): string {
  return String(raw ?? "")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\s-]/g, "")
    .toUpperCase();
}

/** آيبان سعودي: SA + رقمان + 22 خانة، مع رقم التحقق (mod 97). */
export function isValidSaudiIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  if (!/^SA\d{2}[0-9A-Z]{20}$/.test(iban)) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

/** يعرض الآيبان على مجموعات من أربع خانات. */
export function formatIban(raw: string): string {
  return normalizeIban(raw).replace(/(.{4})/g, "$1 ").trim();
}

export function bankDetailsComplete(b: SabqAdsBankDetails): boolean {
  return Boolean(b.beneficiary && b.bankName && isValidSaudiIban(b.iban));
}

/** الطريقة الفعلية: Tap فقط إن فُعّل في الإعدادات وكان مفتاحه مضبوطًا. */
export function effectivePaymentMethod(s: Pick<SabqAdsPaymentSettings, "tapEnabled">, tapConfigured: boolean): SabqAdsPaymentMethod {
  return s.tapEnabled && tapConfigured ? "tap" : "bank";
}

/** ما يُحفظ في metadata عملية الإيداع لطلب التحويل. */
export interface TransferMeta {
  method?: SabqAdsPaymentMethod;
  transferSentAt?: string;
  transferSentBy?: string;
  transferSentCount?: number;
  receiptKey?: string;
  receiptType?: string;
  receiptAt?: string;
  confirmedAt?: string;
  confirmedBy?: string;
  receivedHalalas?: number;
  transferDate?: string;
  bankRef?: string | null;
  cancelledAt?: string;
  cancelledBy?: string;
}

export type TransferStage = "new" | "sent" | "receipt";

export function transferStageOf(m: TransferMeta | null | undefined): TransferStage {
  if (m?.receiptAt) return "receipt";
  if (m?.transferSentAt) return "sent";
  return "new";
}

export const TRANSFER_STAGE_LABELS: Record<TransferStage, string> = {
  new: "جديد",
  sent: "أُرسلت البيانات",
  receipt: "وصل إيصال",
};

const sar = (halalas: number) =>
  (Math.round(halalas) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface TransferMessageInput {
  advertiserName: string;
  orderNumber: string;
  totalHalalas: number;
  bank: SabqAdsBankDetails;
  orderUrl: string;
  note?: string | null;
}

/** نص رسالة بيانات التحويل (البريد ونسخة واتساب). */
export function transferMessageLines(i: TransferMessageInput): string[] {
  const first = i.advertiserName.trim().split(/\s+/)[0] || i.advertiserName;
  return [
    `مرحبًا ${first}،`,
    `شكرًا لطلبك الإعلان في سبق. لإكمال الطلب حوّل المبلغ إلى الحساب التالي:`,
    `المبلغ: ${sar(i.totalHalalas)} ر.س`,
    `المستفيد: ${i.bank.beneficiary}`,
    `البنك: ${i.bank.bankName}`,
    `الآيبان: ${formatIban(i.bank.iban)}`,
    `اكتب في ملاحظة التحويل: ${i.orderNumber}`,
    i.note?.trim() ? i.note.trim() : "",
    `بعد التحويل ارفع الإيصال من صفحة طلبك أو ردّ على هذه الرسالة بصورته: ${i.orderUrl}`,
    `ننشر إعلانك بعد تأكيد السداد ومراجعته.`,
  ].filter(Boolean);
}
