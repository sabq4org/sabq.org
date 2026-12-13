/**
 * بيانات الفاتورة الضريبية لطلب الإعلان (2026-12-13).
 * المنشأة المسجلة في ضريبة القيمة المضافة ترفق الشهادة الضريبية ووثيقة العنوان الوطني،
 * والفرد أو المنشأة غير المسجلة يأخذ فاتورة مبسطة بلا مرفقات.
 */
import { z } from "zod";

export type InvoiceType = "tax" | "simplified";

export interface NationalAddress {
  city: string;
  district: string;
  street: string;
  building: string;
  postalCode: string;
  additionalNumber: string;
}

export const EMPTY_ADDRESS: NationalAddress = { city: "", district: "", street: "", building: "", postalCode: "", additionalNumber: "" };

/** الأرقام العربية والفارسية إلى لاتينية، ويحذف المسافات والشرطات. */
export function latinDigits(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\s-]/g, "");
}

/** الرقم الضريبي السعودي: 15 رقمًا يبدأ وينتهي بـ 3. */
export function isValidSaudiVat(raw: string | null | undefined): boolean {
  return /^3\d{13}3$/.test(latinDigits(raw));
}

/** رسالة خطأ واضحة للرقم الضريبي، أو null إن كان سليمًا أو فارغًا. */
export function vatProblem(raw: string | null | undefined): string | null {
  const v = latinDigits(raw);
  if (!v) return null;
  if (!/^\d+$/.test(v)) return "الرقم الضريبي أرقام فقط.";
  if (v.length !== 15) return `الرقم الضريبي 15 رقمًا يبدأ وينتهي بـ 3. كتبت ${v.length} رقمًا.`;
  if (!isValidSaudiVat(v)) return "الرقم الضريبي يبدأ بـ 3 وينتهي بـ 3.";
  return null;
}

export function addressComplete(a: Partial<NationalAddress> | null | undefined): boolean {
  if (!a) return false;
  return Boolean(
    a.city?.trim() && a.district?.trim() && a.street?.trim() && /^\d{4}$/.test(latinDigits(a.building)) && /^\d{5}$/.test(latinDigits(a.postalCode)),
  );
}

/** «2134 طريق الملك فهد، العليا، الرياض 12211، الرقم الإضافي 8765» */
export function formatAddress(a: Partial<NationalAddress> | null | undefined): string {
  if (!a) return "";
  const first = [latinDigits(a.building), a.street?.trim()].filter(Boolean).join(" ");
  const city = [a.city?.trim(), latinDigits(a.postalCode)].filter(Boolean).join(" ");
  const parts = [first, a.district?.trim(), city].filter(Boolean);
  const extra = latinDigits(a.additionalNumber);
  return parts.join("، ") + (extra ? `، الرقم الإضافي ${extra}` : "");
}

const text = (max: number) => z.string().trim().max(max);

export const nationalAddressSchema = z
  .object({
    city: text(60).min(2, "اكتب المدينة"),
    district: text(80).min(2, "اكتب الحي"),
    street: text(120).min(2, "اكتب الشارع"),
    building: text(10).transform(latinDigits).refine((v) => /^\d{4}$/.test(v), "رقم المبنى 4 أرقام"),
    postalCode: text(10).transform(latinDigits).refine((v) => /^\d{5}$/.test(v), "الرمز البريدي 5 أرقام"),
    additionalNumber: text(10)
      .transform(latinDigits)
      .refine((v) => v === "" || /^\d{4}$/.test(v), "الرقم الإضافي 4 أرقام")
      .optional()
      .default(""),
  })
  .strict();

/** معرّف ملف مرفوع عبر /api/sabq-ads/public/invoice-doc. */
export const INVOICE_DOC_ID = /^[0-9a-f]{32}\.(pdf|jpg)$/;

export const invoiceInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("simplified") }).strict(),
  z
    .object({
      type: z.literal("tax"),
      legalName: text(160).min(3, "اكتب الاسم الرسمي للمنشأة"),
      vatNumber: text(30)
        .transform(latinDigits)
        .refine(isValidSaudiVat, "الرقم الضريبي 15 رقمًا يبدأ وينتهي بـ 3"),
      address: nationalAddressSchema,
      /** فارغ = استعمل الملف المحفوظ في حساب المعلن (للمعلن المسجل دخوله فقط). */
      vatCertificateDoc: z.string().regex(INVOICE_DOC_ID).nullable().optional(),
      nationalAddressDoc: z.string().regex(INVOICE_DOC_ID).nullable().optional(),
    })
    .strict(),
]);
export type InvoiceInput = z.infer<typeof invoiceInputSchema>;

/** ما يُحفظ مع الطلب ويعرضه الفريق. مفاتيح الملفات لا تخرج للمتصفح. */
export interface InvoiceSnapshot {
  type: InvoiceType;
  legalName?: string;
  vatNumber?: string;
  address?: NationalAddress;
  vatCertificateKey?: string | null;
  nationalAddressKey?: string | null;
}

export interface InvoiceSummary {
  type: InvoiceType;
  complete: boolean;
  legalName: string | null;
  vatNumber: string | null;
  addressText: string | null;
  hasVatCertificate: boolean;
  hasNationalAddress: boolean;
}

export function summarizeInvoice(s: InvoiceSnapshot | null | undefined): InvoiceSummary {
  if (!s || s.type !== "tax") {
    return { type: "simplified", complete: true, legalName: null, vatNumber: null, addressText: null, hasVatCertificate: false, hasNationalAddress: false };
  }
  const hasVatCertificate = Boolean(s.vatCertificateKey);
  const hasNationalAddress = Boolean(s.nationalAddressKey);
  return {
    type: "tax",
    complete: Boolean(s.legalName && isValidSaudiVat(s.vatNumber) && addressComplete(s.address) && hasVatCertificate && hasNationalAddress),
    legalName: s.legalName ?? null,
    vatNumber: s.vatNumber ?? null,
    addressText: formatAddress(s.address) || null,
    hasVatCertificate,
    hasNationalAddress,
  };
}
