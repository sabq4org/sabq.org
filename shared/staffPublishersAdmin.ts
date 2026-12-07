// تطبيق «ناشرو سبق» — إدارة الوكالة وأرشيف الأخبار (2026-12-07).
// نفس ما تتيحه لوحة الويب للمدير: تعديل بيانات الوكالة، الباقات، موظفو
// الوكالة، محررو سبق، نمط التغريدات، التعليق والتفعيل. وأرشيف كل أخبار
// الوكالات بالحالة والوكالة والفترة والبحث.
// التوثيق: docs/systems/editorial/STAFF_APP_API.md § الناشرون.

import { z } from "zod";

// ── ملف الإدارة ───────────────────────────────────────────────────

export type StaffSocialPublishMode = "off" | "approval" | "direct";

export interface StaffPublisherProfile {
  agencyName: string;
  agencyNameEn: string | null;
  contactPerson: string | null;
  contactPersonEn: string | null;
  email: string | null;
  phoneNumber: string | null;
  commercialRegistration: string | null;
  taxNumber: string | null;
  address: string | null;
  notes: string | null;
  /** YYYY-MM-DD أو null (نشر مفتوح بلا نهاية). */
  publishingEndsAt: string | null;
  autoPublish: boolean;
  isActive: boolean;
  socialPublishMode: StaffSocialPublishMode;
}

export type StaffCreditState = "active" | "upcoming" | "exhausted" | "expired" | "disabled";

export interface StaffPublisherCreditPackage {
  id: string;
  packageName: string;
  isUnlimited: boolean;
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  period: string;
  startDate: string | null;
  expiryDate: string | null;
  isActive: boolean;
  price: number | null;
  notes: string | null;
  state: StaffCreditState;
}

export interface StaffPublisherMember {
  id: string;
  name: string;
  email: string | null;
  isOwner: boolean;
}

export interface StaffPublisherEditor {
  id: string;
  name: string;
  role: string | null;
  publishedThisMonth: number;
}

export interface StaffPublisherManage {
  profile: StaffPublisherProfile;
  credits: StaffPublisherCreditPackage[];
  members: StaffPublisherMember[];
  editors: StaffPublisherEditor[];
}

/** حالة الباقة كما تظهر في شاشة «الباقات» (نفس منطق صفحة الويب). */
export function creditState(
  credit: {
    isActive: boolean;
    isUnlimited: boolean;
    remainingCredits: number;
    startDate: Date | null;
    expiryDate: Date | null;
  },
  now: Date,
): StaffCreditState {
  if (!credit.isActive) return "disabled";
  if (credit.expiryDate && credit.expiryDate.getTime() < now.getTime()) return "expired";
  if (credit.startDate && credit.startDate.getTime() > now.getTime()) return "upcoming";
  if (!credit.isUnlimited && credit.remainingCredits <= 0) return "exhausted";
  return "active";
}

// ── مدخلات الكتابة (المفاتيح غير المعروفة مرفوضة، REVIEW.md A4) ──────

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = z.string().regex(DAY, "التاريخ بصيغة YYYY-MM-DD");
/** نص اختياري؛ الفارغ يمسح القيمة. */
const clearable = (max: number) => z.string().trim().max(max, `الحد ${max} حرفًا`);

export const staffPublisherUpdateSchema = z
  .object({
    agencyName: z.string().trim().min(2, "اسم الوكالة حرفان على الأقل").max(200),
    agencyNameEn: clearable(200),
    contactPerson: clearable(200),
    contactPersonEn: clearable(200),
    email: z.string().trim().email("البريد الإلكتروني غير صحيح").max(200).or(z.literal("")),
    phoneNumber: clearable(40),
    commercialRegistration: clearable(40),
    taxNumber: clearable(40),
    address: clearable(500),
    notes: clearable(2000),
    publishingEndsAt: day.nullable(),
    autoPublish: z.boolean(),
    isActive: z.boolean(),
    socialPublishMode: z.enum(["off", "approval", "direct"]),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, "لا توجد تغييرات");

export type StaffPublisherUpdateInput = z.infer<typeof staffPublisherUpdateSchema>;

export const STAFF_CREDIT_PERIODS = ["monthly", "quarterly", "yearly", "one-time"] as const;

export const staffPublisherCreditCreateSchema = z
  .object({
    packageName: z.string().trim().min(2, "اسم الباقة مطلوب").max(120),
    isUnlimited: z.boolean().default(false),
    totalCredits: z.number().int().min(0).max(100_000).default(0),
    period: z.enum(STAFF_CREDIT_PERIODS),
    startDate: day,
    expiryDate: day.nullable().optional(),
    price: z.number().min(0).max(10_000_000).nullable().optional(),
    notes: clearable(1000).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!v.isUnlimited && v.totalCredits < 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["totalCredits"], message: "عدد الأخبار 1 على الأقل" });
    }
    if (v.isUnlimited && !v.expiryDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["expiryDate"], message: "الباقة المفتوحة تحتاج تاريخ انتهاء" });
    }
    if (v.expiryDate && v.expiryDate < v.startDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["expiryDate"], message: "الانتهاء قبل البداية" });
    }
  });

export type StaffPublisherCreditCreateInput = z.infer<typeof staffPublisherCreditCreateSchema>;

export const staffPublisherCreditUpdateSchema = z
  .object({ expiryDate: day, isActive: z.literal(false) })
  .partial()
  .strict()
  .refine((v) => v.expiryDate !== undefined || v.isActive !== undefined, "لا توجد تغييرات");

export const staffPublisherMemberAddSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("link"), email: z.string().trim().email("البريد الإلكتروني غير صحيح") }).strict(),
  z
    .object({
      mode: z.literal("create"),
      email: z.string().trim().email("البريد الإلكتروني غير صحيح"),
      password: z.string().min(8, "كلمة المرور 8 أحرف على الأقل").max(200),
      firstName: z.string().trim().min(2, "الاسم الأول مطلوب").max(80),
      lastName: z.string().trim().min(2, "اسم العائلة مطلوب").max(80),
    })
    .strict(),
]);

export const staffPublisherEditorGrantSchema = z
  .object({ userId: z.string().trim().min(1, "اختر الزميل").max(64) })
  .strict();

// ── أرشيف الأخبار ─────────────────────────────────────────────────

export const STAFF_NEWS_FILTERS = ["all", "published", "scheduled", "pending", "returned", "deleted"] as const;
export type StaffNewsFilter = (typeof STAFF_NEWS_FILTERS)[number];
export const STAFF_NEWS_PERIODS = ["all", "today", "week", "month"] as const;
export type StaffNewsPeriod = (typeof STAFF_NEWS_PERIODS)[number];

export const staffPublisherNewsQuerySchema = z.object({
  status: z.enum(STAFF_NEWS_FILTERS).default("all"),
  period: z.enum(STAFF_NEWS_PERIODS).default("all"),
  publisherId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
  q: z.string().trim().max(80).optional(),
  cursor: z.string().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export type StaffPublisherNewsQuery = z.infer<typeof staffPublisherNewsQuerySchema>;

export type StaffNewsBucket = Exclude<StaffNewsFilter, "all"> | "other";

export interface StaffPublisherNewsItem {
  id: string;
  title: string;
  publisherId: string;
  agencyName: string;
  agencyLogoUrl: string | null;
  status: string;
  publisherStatus: string | null;
  bucket: StaffNewsBucket;
  statusLabel: string;
  tone: "success" | "info" | "warning" | "danger" | "neutral";
  /** تاريخ السطر: النشر للمنشور والمجدول، والإرسال أو آخر تعديل لغيرهما. */
  at: string;
  views: number;
  /** من أدخل الخبر (كاتبه، موظف الوكالة غالبًا). */
  enteredBy: string | null;
}

export interface StaffPublisherNewsPage {
  items: StaffPublisherNewsItem[];
  /** عدد كل النتائج بالمرشحات نفسها؛ في الصفحة الأولى فقط، وإلا null. */
  total: number | null;
  nextCursor: string | null;
}

/** تصنيف خبر الوكالة في الأرشيف (نفس تسميات ملف الوكالة في التطبيق). */
export function newsBucket(status: string, publisherStatus: string | null): {
  bucket: StaffNewsBucket;
  statusLabel: string;
  tone: StaffPublisherNewsItem["tone"];
} {
  if (status === "published") return { bucket: "published", statusLabel: "نُشر", tone: "success" };
  if (status === "scheduled") return { bucket: "scheduled", statusLabel: "مجدول", tone: "info" };
  if (status === "archived") return { bucket: "deleted", statusLabel: "محذوف", tone: "danger" };
  if (publisherStatus === "pending") return { bucket: "pending", statusLabel: "بانتظارك", tone: "warning" };
  if (publisherStatus === "needs_changes") return { bucket: "returned", statusLabel: "أُعيد للتعديل", tone: "warning" };
  if (publisherStatus === "rejected") return { bucket: "returned", statusLabel: "مرفوض", tone: "danger" };
  return { bucket: "other", statusLabel: "مسودة", tone: "neutral" };
}

/** مؤشر الصفحة التالية: «تاريخ|معرّف» (ترتيب ثابت حتى مع تساوي التاريخ). */
export function encodeNewsCursor(at: Date, id: string): string {
  return `${at.toISOString()}|${id}`;
}

export function decodeNewsCursor(cursor: string | undefined): { at: Date; id: string } | null {
  if (!cursor) return null;
  const [rawAt, id] = cursor.split("|");
  const at = new Date(rawAt ?? "");
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || Number.isNaN(at.getTime())) return null;
  return { at, id };
}

/** بداية الفترة بتوقيت الرياض (اليوم = منذ منتصف ليل الرياض). */
export function newsPeriodStart(period: StaffNewsPeriod, now: Date): Date | null {
  if (period === "all") return null;
  const riyadh = new Date(now.getTime() + 3 * 3_600_000);
  riyadh.setUTCHours(0, 0, 0, 0);
  const todayStart = new Date(riyadh.getTime() - 3 * 3_600_000);
  if (period === "today") return todayStart;
  const days = period === "week" ? 6 : 29;
  return new Date(todayStart.getTime() - days * 86_400_000);
}
