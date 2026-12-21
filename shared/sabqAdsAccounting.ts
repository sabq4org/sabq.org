/**
 * «محاسب سبق» في «إعلانات سبق»: بوت محاسبة خارجي (Grok) يقرأ طلب الإعلان وبيانات فاتورته،
 * ويرفع عرض السعر قبل السداد والفاتورة الضريبية بعده (PDF من نظامه المحاسبي).
 * سبق يرسل المستند للمعلن بضغطة من اللوحة، أو تلقائيًا إن فُعّل المفتاح.
 * النموذج المعتمد: https://claude.ai/artifact/62DQJLF7SwQHqAcQscsgwp
 */
import { z } from "zod";

export const SABQ_ADS_ACCOUNTING_SETTINGS_KEY = "sabq_ads_accounting";

/** شخصية البوت في اللوحة (Fluf «Bea» الأصفر). */
export const ACCOUNTANT_BOT = { name: "محاسب سبق", mascot: "bea" } as const;

export const ACCOUNTING_DOC_KINDS = ["quote", "invoice"] as const;
export type AccountingDocKind = (typeof ACCOUNTING_DOC_KINDS)[number];
export const ACCOUNTING_DOC_LABELS: Record<AccountingDocKind, string> = { quote: "عرض سعر", invoice: "فاتورة ضريبية" };

export type AccountingDocStatus = "ready" | "sent" | "void";

export const ACCOUNTING_EVENTS = ["order.created", "payment.confirmed", "order.cancelled", "document.sent", "test"] as const;
export type AccountingEvent = (typeof ACCOUNTING_EVENTS)[number];
export const ACCOUNTING_EVENT_LABELS: Record<AccountingEvent, string> = {
  "order.created": "طلب إعلان جديد",
  "payment.confirmed": "تأكيد السداد",
  "order.cancelled": "إلغاء الطلب",
  "document.sent": "وصل المستند للمعلن",
  test: "حدث تجريبي",
};

/** الإعدادات المحفوظة (السر نفسه لا يخرج من الخادم). */
export interface AccountingSettings {
  enabled: boolean;
  /** حساب البوت (من «صلاحيات البوتات»). */
  botUserId: string | null;
  botEmail: string;
  emailAlerts: boolean;
  webhookUrl: string;
  /** يُخزَّن في الخادم فقط. */
  webhookKey: string;
  autoSendQuote: boolean;
  autoSendInvoice: boolean;
  lastWebhook: { at: string; event: string; status: number | null; ok: boolean } | null;
}

export const DEFAULT_ACCOUNTING_SETTINGS: AccountingSettings = {
  enabled: false,
  botUserId: null,
  botEmail: "",
  emailAlerts: true,
  webhookUrl: "",
  webhookKey: "",
  autoSendQuote: false,
  autoSendInvoice: false,
  lastWebhook: null,
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

export function parseAccountingSettings(raw: unknown): AccountingSettings {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const last = r.lastWebhook && typeof r.lastWebhook === "object" ? (r.lastWebhook as Record<string, unknown>) : null;
  return {
    enabled: bool(r.enabled, false),
    botUserId: str(r.botUserId, 80) || null,
    botEmail: str(r.botEmail, 200),
    emailAlerts: bool(r.emailAlerts, true),
    webhookUrl: str(r.webhookUrl, 500),
    webhookKey: str(r.webhookKey, 120),
    autoSendQuote: bool(r.autoSendQuote, false),
    autoSendInvoice: bool(r.autoSendInvoice, false),
    lastWebhook:
      last && typeof last.at === "string"
        ? { at: last.at, event: str(last.event, 40), status: typeof last.status === "number" ? last.status : null, ok: last.ok === true }
        : null,
  };
}

/** ما تراه اللوحة من الإعدادات: السر مخفي إلا آخر 4 خانات. */
export interface AccountingSettingsView extends Omit<AccountingSettings, "webhookKey"> {
  webhookKeyHint: string | null;
}

export function settingsView(s: AccountingSettings): AccountingSettingsView {
  const { webhookKey, ...rest } = s;
  return { ...rest, webhookKeyHint: webhookKey ? `••••${webhookKey.slice(-4)}` : null };
}

/** ما يرسله المدير للحفظ (السر يُولَّد في الخادم بزر مستقل). */
export const accountingSettingsSaveSchema = z
  .object({
    enabled: z.boolean(),
    botUserId: z.string().trim().max(80).nullable(),
    botEmail: z.union([z.literal(""), z.string().trim().email("بريد البوت غير صحيح").max(200)]),
    emailAlerts: z.boolean(),
    webhookUrl: z.union([z.literal(""), z.string().trim().url("رابط الويب هوك غير صحيح").max(500)]),
    autoSendQuote: z.boolean(),
    autoSendInvoice: z.boolean(),
  })
  .strict();
export type AccountingSettingsSave = z.infer<typeof accountingSettingsSaveSchema>;

export const ACCOUNTING_PDF_MAX_BYTES = 5 * 1024 * 1024;

/** ما يرفعه البوت. المبالغ بالريال. */
export const accountingDocUploadSchema = z
  .object({
    kind: z.enum(ACCOUNTING_DOC_KINDS),
    number: z
      .string()
      .trim()
      .min(1, "رقم المستند مطلوب")
      .max(60)
      .regex(/^[\p{L}\p{N}_./#-]+$/u, "رقم المستند: حروف وأرقام و - / فقط"),
    totalSar: z.number().positive().max(10_000_000),
    vatSar: z.number().min(0).max(10_000_000).optional().nullable(),
    pdfBase64: z.string().min(16).max(Math.ceil(ACCOUNTING_PDF_MAX_BYTES / 3) * 4 + 4),
    externalRef: z.string().trim().max(120).optional().nullable(),
  })
  .strict();
export type AccountingDocUpload = z.infer<typeof accountingDocUploadSchema>;

/** عمليات الموصل التي يحتاجها البوت (تُمنح له تلقائيًا عند اختياره في الإعدادات). */
// + عمليات «متجر الناشرين» (shared/publisherStore.ts): البوت نفسه يصدر عروض أسعاره وفواتيره.
export const ACCOUNTANT_READ_OPS = [
  "GET /api/sabq-ads/accounting/queue",
  "GET /api/sabq-ads/accounting/orders/:id",
  "GET /api/publisher-store/accounting/queue",
  "GET /api/publisher-store/accounting/orders/:id",
] as const;
export const ACCOUNTANT_WRITE_OPS = [
  "POST /api/sabq-ads/accounting/orders/:id/documents",
  "POST /api/publisher-store/accounting/orders/:id/documents",
] as const;

/** مستند كما يظهر للفريق والبوت. */
export interface AccountingDocView {
  id: string;
  kind: AccountingDocKind;
  number: string;
  totalHalalas: number;
  vatHalalas: number | null;
  status: AccountingDocStatus;
  sentAt: string | null;
  sentAuto: boolean;
  createdAt: string;
}

/** حالة المحاسبة لطلب واحد في «بانتظار السداد» و«بانتظار الفاتورة». */
export interface AccountingOrderState {
  adId: string;
  quote: AccountingDocView | null;
  invoice: AccountingDocView | null;
  /** آخر تنبيه أُرسل للبوت عن هذا الطلب. */
  notifiedAt: string | null;
}

/** «لم يرد البوت»: مضت 30 دقيقة على التنبيه بلا مستند. */
export const ACCOUNTANT_LATE_MS = 30 * 60 * 1000;

export function isAccountantLate(notifiedAt: string | null, hasDoc: boolean, now = Date.now()): boolean {
  if (hasDoc || !notifiedAt) return false;
  return now - new Date(notifiedAt).getTime() > ACCOUNTANT_LATE_MS;
}

/** بداية مقبولة لملف PDF. */
export function looksLikePdf(buf: Uint8Array): boolean {
  return buf.length > 8 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d;
}

/** سطر التوقيع: t=<ثوانٍ>,v1=<hex>، والموقَّع هو `${t}.${body}`. */
export function webhookSignedPayload(timestamp: number, body: string): string {
  return `${timestamp}.${body}`;
}
