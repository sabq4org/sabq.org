/**
 * «متجر الناشرين»: منتجات وباقات يضعها فريق سبق، يطلبها الناشر (فرد أو جهة)
 * من بوابته، ثم عرض سعر → سداد → فاتورة → يُفتح الرصيد.
 * منطق نقي مشترك بين الخادم والواجهة (لا قاعدة بيانات هنا).
 *
 * قاعدة التغريدات (قرار المالك 2026-12-21):
 * - تغريدة الخبر تابعة للخبر ولا تُحسب منفصلة؛ شراء الأخبار يفتح الأخبار فقط.
 * - «التغريدة المفردة» منتج مستقل برصيد مستقل (tweetCredits).
 * - لا تُخصم التغريدة المفردة إذا كانت باقة الأخبار السارية مفتوحة، وتُخصم إذا كانت محددة.
 */
import { z } from "zod";

export const STORE_VAT_RATE = 0.15;
export const STORE_MAX_QTY = 50;
export const STORE_MAX_LINES = 20;

export const STORE_ITEM_KINDS = ["product", "package"] as const;
export type StoreItemKind = (typeof STORE_ITEM_KINDS)[number];

export const STORE_AUDIENCES = ["all", "individual", "organization"] as const;
export type StoreAudience = (typeof STORE_AUDIENCES)[number];
export const STORE_AUDIENCE_LABELS: Record<StoreAudience, string> = {
  all: "الأفراد والجهات",
  individual: "الأفراد فقط",
  organization: "الجهات فقط",
};

export const STORE_ORDER_STATUSES = [
  "pending_review",
  "awaiting_payment",
  "payment_submitted",
  "paid",
  "rejected",
  "cancelled",
] as const;
export type StoreOrderStatus = (typeof STORE_ORDER_STATUSES)[number];
export const STORE_ORDER_STATUS_LABELS: Record<StoreOrderStatus, string> = {
  pending_review: "بانتظار مراجعة سبق",
  awaiting_payment: "بانتظار السداد",
  payment_submitted: "أُرسل الإيصال",
  paid: "مدفوع والرصيد مفتوح",
  rejected: "مرفوض",
  cancelled: "ملغى",
};
/** طلبات لم تنتهِ بعد (تظهر في طابور الفريق). */
export const STORE_OPEN_STATUSES: readonly StoreOrderStatus[] = ["pending_review", "awaiting_payment", "payment_submitted"];

/** خطوات رحلة الطلب الخمس كما في النموذج المعتمد. */
export const STORE_JOURNEY_STEPS = ["أرسلت الطلب", "عرض السعر", "السداد", "الفاتورة", "الرصيد مفتوح"] as const;

/** رقم الخطوة الحالية (0..4) لطلب، حسب الحالة ووجود المستندات. */
export function storeJourneyStep(o: { status: StoreOrderStatus; hasQuote: boolean; hasInvoice: boolean }): number {
  switch (o.status) {
    case "pending_review":
      return 0;
    case "awaiting_payment":
      return o.hasQuote ? 2 : 1;
    case "payment_submitted":
      return 2;
    case "paid":
      return o.hasInvoice ? 4 : 3;
    default:
      return 0;
  }
}

export type PublisherKind = "individual" | "organization";

export function audienceAllows(audience: string, kind: string | null | undefined): boolean {
  if (audience === "all") return true;
  const k: PublisherKind = kind === "individual" ? "individual" : "organization";
  return audience === k;
}

/** ما يفتحه البند بعد السداد. newsUnlimited = باقة أخبار مفتوحة طوال المدة. */
export interface StoreItemGrant {
  newsCredits: number;
  newsUnlimited: boolean;
  tweetCredits: number;
  validityMonths: number;
}

export interface StoreLineInput extends StoreItemGrant {
  itemId: string;
  name: string;
  kind: StoreItemKind;
  unitPriceHalalas: number;
  quantity: number;
}

export interface StoreOrderLine extends StoreLineInput {
  lineTotalHalalas: number;
}

export interface StoreTotals {
  subtotalHalalas: number;
  vatHalalas: number;
  totalHalalas: number;
}

export interface StoreGrantTotal {
  newsCredits: number;
  newsUnlimited: boolean;
  tweetCredits: number;
  validityMonths: number;
}

export function vatOf(subtotalHalalas: number): number {
  return Math.round(subtotalHalalas * STORE_VAT_RATE);
}

export function priceLines(lines: StoreLineInput[]): { lines: StoreOrderLine[]; totals: StoreTotals } {
  const out = lines.map((l) => ({ ...l, lineTotalHalalas: l.unitPriceHalalas * l.quantity }));
  const subtotalHalalas = out.reduce((s, l) => s + l.lineTotalHalalas, 0);
  const vatHalalas = vatOf(subtotalHalalas);
  return { lines: out, totals: { subtotalHalalas, vatHalalas, totalHalalas: subtotalHalalas + vatHalalas } };
}

/** مجموع ما يُفتح للطلب كله. المدة = أطول مدة بين البنود. */
export function grantOf(lines: Array<StoreItemGrant & { quantity: number }>): StoreGrantTotal {
  let newsCredits = 0;
  let newsUnlimited = false;
  let tweetCredits = 0;
  let validityMonths = 0;
  for (const l of lines) {
    const q = Math.max(1, Math.floor(l.quantity));
    if (l.newsUnlimited) newsUnlimited = true;
    else newsCredits += Math.max(0, l.newsCredits) * q;
    tweetCredits += Math.max(0, l.tweetCredits) * q;
    validityMonths = Math.max(validityMonths, l.validityMonths);
  }
  return { newsCredits: newsUnlimited ? 0 : newsCredits, newsUnlimited, tweetCredits, validityMonths: validityMonths || 12 };
}

/** سطر «ما سيُفتح لك» بالعربية. */
export function grantLabel(g: Pick<StoreGrantTotal, "newsCredits" | "newsUnlimited" | "tweetCredits">): string {
  const parts: string[] = [];
  if (g.newsUnlimited) parts.push("نشر أخبار مفتوح");
  else if (g.newsCredits > 0) parts.push(`${g.newsCredits} ${g.newsCredits === 1 ? "خبر" : g.newsCredits <= 10 ? "أخبار" : "خبر"}`);
  if (g.tweetCredits > 0) parts.push(`${g.tweetCredits} ${g.tweetCredits === 1 ? "تغريدة مفردة" : "تغريدات مفردة"}`);
  return parts.join(" + ") || "—";
}

export function sarText(halalas: number): string {
  return (halalas / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/** رقم طلب قصير مقروء: ST-261221-4821 */
export function storeOrderNumber(now: Date, rand: number): string {
  const y = String(now.getUTCFullYear()).slice(2);
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `ST-${y}${m}${d}-${String(Math.abs(Math.floor(rand)) % 10000).padStart(4, "0")}`;
}

/**
 * من يملك التغريدات المفردة الآن، ومتى تُخصم.
 * - manualMode ≠ off: إعداد الفريق اليدوي كما هو اليوم، بلا عدّ (قرار 12-21).
 * - وإلا: رصيد متجر ساري (باقي > 0، أو باقة أخبار مفتوحة مع باقة تغريدات سارية) = بموافقة سبق.
 * - الخصم فقط حين يأتي الحق من المتجر والباقة الإخبارية ليست مفتوحة.
 */
export function freeTweetAccess(input: {
  manualMode: "off" | "approval" | "direct";
  storeTweetsRemaining: number;
  hasActiveStoreTweetPackage: boolean;
  hasOpenNewsPackage: boolean;
}): { mode: "off" | "approval" | "direct"; metered: boolean; source: "manual" | "store" | "none" } {
  if (input.manualMode !== "off") return { mode: input.manualMode, metered: false, source: "manual" };
  if (input.hasActiveStoreTweetPackage && input.hasOpenNewsPackage) return { mode: "approval", metered: false, source: "store" };
  if (input.storeTweetsRemaining > 0) return { mode: "approval", metered: true, source: "store" };
  return { mode: "off", metered: false, source: "none" };
}

// ─── مدخلات الإدارة والناشر ───

const halalas = z.number().int().min(0).max(1_000_000_000);

export const storeItemSaveSchema = z
  .object({
    kind: z.enum(STORE_ITEM_KINDS),
    name: z.string().trim().min(2, "اكتب اسم المنتج").max(80),
    description: z.string().trim().max(400).optional().default(""),
    newsCredits: z.number().int().min(0).max(10_000),
    newsUnlimited: z.boolean().default(false),
    tweetCredits: z.number().int().min(0).max(10_000),
    validityMonths: z.number().int().min(1).max(36),
    priceHalalas: halalas.refine((v) => v > 0, "السعر مطلوب"),
    compareAtHalalas: halalas.nullable().optional(),
    audience: z.enum(STORE_AUDIENCES).default("all"),
    badge: z.string().trim().max(30).nullable().optional(),
    isActive: z.boolean().default(true),
    displayOrder: z.number().int().min(0).max(10_000).default(0),
  })
  .strict()
  .refine((v) => v.newsUnlimited || v.newsCredits > 0 || v.tweetCredits > 0, {
    message: "المنتج يجب أن يفتح خبرًا أو تغريدة على الأقل",
  });
export type StoreItemSave = z.infer<typeof storeItemSaveSchema>;

export const storeOrderCreateSchema = z
  .object({
    lines: z
      .array(z.object({ itemId: z.string().min(6).max(64), quantity: z.number().int().min(1).max(STORE_MAX_QTY) }).strict())
      .min(1, "السلة فارغة")
      .max(STORE_MAX_LINES),
    note: z.string().trim().max(500).optional().default(""),
  })
  .strict();
export type StoreOrderCreate = z.infer<typeof storeOrderCreateSchema>;

/** المستند المحفوظ على الطلب (عرض سعر أو فاتورة من «محاسب سبق»). */
export interface StoreOrderDoc {
  number: string;
  totalHalalas: number;
  vatHalalas: number | null;
  storageKey: string;
  uploadedAt: string;
  uploadedBy: string | null;
}

/** عمليات الموصل لبوت «محاسب سبق» في المتجر. */
export const STORE_ACCOUNTANT_READ_OPS = [
  "GET /api/publisher-store/accounting/queue",
  "GET /api/publisher-store/accounting/orders/:id",
] as const;
export const STORE_ACCOUNTANT_WRITE_OPS = ["POST /api/publisher-store/accounting/orders/:id/documents"] as const;
