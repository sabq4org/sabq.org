// تسجيل الناشرين من الرابط العام: قواعد التحقق المشتركة بين النموذج والخادم.
import { z } from "zod";

export const PUBLISHER_LOGO_MAX_BYTES = 10 * 1024 * 1024;
export const PUBLISHER_LOGO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PUBLISHER_LOGO_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

export const PUBLISHER_KINDS = ["organization", "individual"] as const;
export type PublisherKind = (typeof PUBLISHER_KINDS)[number];
export const INDIVIDUAL_PACKAGE_SIZES = [10, 15] as const;
export type IndividualPackageSize = (typeof INDIVIDUAL_PACKAGE_SIZES)[number];

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), trimmed(max).optional());

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "البريد الإلكتروني غير صحيح");

/** كلمة واحدة تصبح الاسم الأول واسم العائلة معًا، لأن حساب الدخول يطلب الاثنين. */
export function splitPersonName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) {
    const only = parts[0] || "ناشر";
    return { firstName: only, lastName: only };
  }
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function individualPackageName(size: IndividualPackageSize): string {
  return size === 10 ? "باقة 10 أخبار" : "باقة 15 خبرًا";
}

/** للفرد الباقة 10 أو 15 إلزامية عند القبول. للجهة تُتجاهل. */
export function individualApprovalProblem(
  kind: string | null | undefined,
  packageCredits: number | undefined,
): string | null {
  if (kind !== "individual") return null;
  if (packageCredits !== 10 && packageCredits !== 15) return "اختر باقة 10 أو 15 خبرًا";
  return null;
}

const kindField = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.enum(PUBLISHER_KINDS).optional().default("organization"),
);

const optionalName = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), trimmed(max).optional());

const optionalEmail = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  email.optional(),
);

export const publisherApplicationSchema = z
  .object({
    kind: kindField,
    agencyName: trimmed(160).min(2, "اسم الوكالة بالعربية مطلوب"),
    agencyNameEn: optionalText(160),
    contactPerson: optionalName(120),
    contactPersonEn: optionalText(120),
    email,
    phoneNumber: trimmed(30).regex(/^\+?[0-9\s\-()]{8,20}$/, "رقم الجوال غير صحيح"),
    commercialRegistration: optionalText(40),
    taxNumber: optionalText(40),
    address: optionalText(500),
    loginFirstName: optionalName(60),
    loginLastName: optionalName(60),
    loginEmail: optionalEmail,
    consent: z.preprocess((v) => v === true || v === "true", z.literal(true, { message: "يجب الإقرار بصحة البيانات والموافقة على معالجتها" })),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "individual") return;
    if (!data.contactPerson || data.contactPerson.length < 2) {
      ctx.addIssue({ code: "custom", path: ["contactPerson"], message: "اسم الشخص المسؤول مطلوب" });
    }
    if (!data.loginFirstName) {
      ctx.addIssue({ code: "custom", path: ["loginFirstName"], message: "الاسم الأول مطلوب" });
    }
    if (!data.loginLastName) {
      ctx.addIssue({ code: "custom", path: ["loginLastName"], message: "اسم العائلة مطلوب" });
    }
    if (!data.loginEmail) {
      ctx.addIssue({ code: "custom", path: ["loginEmail"], message: "البريد الإلكتروني غير صحيح" });
    }
  })
  .transform((data) => {
    if (data.kind === "individual") {
      const names = splitPersonName(data.agencyName);
      return {
        kind: "individual" as const,
        agencyName: data.agencyName,
        agencyNameEn: undefined,
        contactPerson: data.agencyName,
        contactPersonEn: undefined,
        email: data.email,
        phoneNumber: data.phoneNumber,
        commercialRegistration: undefined,
        taxNumber: undefined,
        address: undefined,
        loginFirstName: names.firstName,
        loginLastName: names.lastName,
        loginEmail: data.email,
        consent: data.consent,
      };
    }
    return {
      kind: "organization" as const,
      agencyName: data.agencyName,
      agencyNameEn: data.agencyNameEn,
      contactPerson: data.contactPerson as string,
      contactPersonEn: data.contactPersonEn,
      email: data.email,
      phoneNumber: data.phoneNumber,
      commercialRegistration: data.commercialRegistration,
      taxNumber: data.taxNumber,
      address: data.address,
      loginFirstName: data.loginFirstName as string,
      loginLastName: data.loginLastName as string,
      loginEmail: data.loginEmail as string,
      consent: data.consent,
    };
  });

export type PublisherApplicationInput = z.infer<typeof publisherApplicationSchema>;

/** فحص الشعار قبل الرفع (النوع والحجم) — يُستخدم في المتصفح والخادم. */
export function publisherLogoProblem(
  file: { type: string; size: number } | null | undefined,
  opts?: { individual?: boolean },
): string | null {
  const image = opts?.individual === true;
  if (!file) return image ? "الصورة المقترحة مطلوبة" : "شعار الوكالة مطلوب";
  if (!(PUBLISHER_LOGO_TYPES as readonly string[]).includes(file.type)) {
    return image ? "الصورة يجب أن تكون JPG أو PNG أو WebP" : "الشعار يجب أن يكون صورة JPG أو PNG أو WebP";
  }
  if (file.size > PUBLISHER_LOGO_MAX_BYTES) {
    return `الملف أكبر من 10 ميجا (${(file.size / 1024 / 1024).toFixed(1)} ميجا). صغّر حجمه أو اختر ملفًا آخر.`;
  }
  if (file.size === 0) return image ? "ملف الصورة فارغ" : "ملف الشعار فارغ";
  return null;
}

export const approvePublisherApplicationSchema = z.object({
  publishingEndsAt: z
    .preprocess((v) => (v === "" || v === null ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  autoPublish: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
  notes: optionalText(2000),
  packageCredits: z.preprocess(
    (v) => (v === "" || v == null ? undefined : typeof v === "string" && v.trim() !== "" ? Number(v) : v),
    z.union([z.literal(10), z.literal(15)]).optional(),
  ),
});

export type ApprovePublisherApplicationInput = z.infer<typeof approvePublisherApplicationSchema>;

/** رقم قصير يُعرض للمتقدم: PUB-XXXX من بداية المعرف. */
export function publisherApplicationRef(id: string): string {
  return `PUB-${id.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}
