import { z } from "zod";

// Pure pieces of the correspondent registration page: field lists, the zod
// schema (same rules as before the redesign) and the helpers the page uses.
// Kept apart from the component so they can be unit-tested.

export const SAUDI_REGIONS = [
  "الرياض",
  "مكة المكرمة",
  "المدينة المنورة",
  "القصيم",
  "المنطقة الشرقية",
  "عسير",
  "تبوك",
  "حائل",
  "الحدود الشمالية",
  "جازان",
  "نجران",
  "الباحة",
  "الجوف",
];

export const SPECIALIZATIONS = [
  "محليات",
  "سياسة",
  "اقتصاد",
  "رياضة",
  "تقنية",
  "ثقافة وفن",
  "صحة",
  "تعليم",
  "سياحة وسفر",
  "منوعات",
];

const todayIso = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
};

export const minLicenseDate = todayIso;

export const registrationSchema = z.object({
  arabicName: z.string().trim().min(3, "الاسم بالعربية يجب أن يكون 3 أحرف على الأقل"),
  englishName: z.string().trim().min(3, "الاسم بالإنجليزية يجب أن يكون 3 أحرف على الأقل"),
  email: z.string().trim().email("البريد الإلكتروني غير صحيح"),
  phone: z.string().trim().min(10, "رقم الجوال يجب أن يكون 10 أرقام على الأقل"),
  nationalId: z.string().regex(/^[12]\d{9}$/, "رقم الهوية أو الإقامة 10 أرقام ويبدأ بـ 1 أو 2"),
  region: z.string().min(1, "اختر المنطقة"),
  city: z.string().trim().min(2, "المدينة مطلوبة"),
  jobTitle: z.string().default("مراسل صحفي"),
  licenseNumber: z.string().trim().min(3, "رقم الترخيص المهني مطلوب"),
  licenseExpiresAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "تاريخ انتهاء الترخيص مطلوب")
    .refine((v) => v >= todayIso(), "الترخيص منتهٍ، اختر تاريخ انتهاء لاحقًا"),
  specializations: z.array(z.string()).min(1, "اختر مجال تغطية واحدًا على الأقل"),
  yearsOfExperience: z.string().optional(),
  currentEmployer: z.string().optional(),
  portfolioLinks: z.string().optional(),
  bio: z.string().optional(),
  consent: z.boolean().refine((v) => v === true, {
    message: "يجب الإقرار بصحة البيانات والموافقة على معالجتها",
  }),
});

export type RegistrationFormData = z.infer<typeof registrationSchema>;
export type StepNumber = 1 | 2 | 3;
export type FileKind = "photo" | "license" | "cv";

/** Fields validated when leaving each step (files are checked separately). */
export const STEP_FIELDS: Record<StepNumber, (keyof RegistrationFormData)[]> = {
  1: ["arabicName", "englishName", "email", "phone", "nationalId", "jobTitle", "region", "city"],
  2: ["licenseNumber", "licenseExpiresAt"],
  3: ["specializations", "yearsOfExperience", "currentEmployer", "portfolioLinks", "bio", "consent"],
};

export const STEP_FILES: Record<StepNumber, FileKind[]> = {
  1: ["photo"],
  2: ["license"],
  3: ["cv"],
};

export const FILE_REQUIRED_MESSAGE: Record<FileKind, string> = {
  photo: "أضف صورتك الشخصية",
  license: "أرفق صورة الترخيص المهني",
  cv: "أرفق سيرتك الذاتية (PDF)",
};

/** The step a field or file belongs to, to jump back to it on submit. */
export function stepOf(item: keyof RegistrationFormData | FileKind): StepNumber {
  for (const s of [1, 2, 3] as StepNumber[]) {
    if ((STEP_FIELDS[s] as string[]).includes(item) || (STEP_FILES[s] as string[]).includes(item)) return s;
  }
  return 3;
}

/**
 * Arabic-Indic (٠-٩) and Persian (۰-۹) digits → ASCII, and drops spaces and
 * dashes, so a number typed on an Arabic keyboard passes the same checks as the
 * server's /^[12]\d{9}$/.
 */
export function toLatinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeNumberInput(value: string, keepPlus = false): string {
  const latin = toLatinDigits(value);
  return keepPlus ? latin.replace(/[^\d+]/g, "") : latin.replace(/\D/g, "");
}

/** Share of the required items already filled, 0–100, for the press card bar. */
export function completionPercent(
  values: Partial<RegistrationFormData>,
  files: Record<FileKind, boolean>,
): number {
  const checks = [
    files.photo,
    (values.arabicName || "").trim().length >= 3,
    (values.englishName || "").trim().length >= 3,
    /\S+@\S+\.\S+/.test(values.email || ""),
    (values.phone || "").length >= 10,
    /^[12]\d{9}$/.test(values.nationalId || ""),
    !!values.region,
    (values.city || "").trim().length >= 2,
    (values.licenseNumber || "").trim().length >= 3,
    !!values.licenseExpiresAt,
    files.license,
    (values.specializations || []).length > 0,
    files.cv,
    values.consent === true,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} ميجابايت`;
  return `${Math.max(1, Math.round(bytes / 1024))} كيلوبايت`;
}

/** "2027-08-30" → "30 أغسطس 2027" (Gregorian, Latin digits). */
export function formatLicenseDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  const months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}
