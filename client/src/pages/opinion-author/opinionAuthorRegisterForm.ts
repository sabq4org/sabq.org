import { z } from "zod";
import { minLicenseDate } from "../correspondent/correspondentRegisterForm";

// Pure pieces of the opinion-writer registration page: the zod schema (same
// fields and rules the server takes), step layout and the helpers the page
// uses. Kept apart from the component so they can be unit-tested.

export {
  formatFileSize,
  formatLicenseDate,
  minLicenseDate,
  normalizeNumberInput,
  toLatinDigits,
} from "../correspondent/correspondentRegisterForm";

export const OPINION_SPECIALIZATIONS = [
  "سياسة",
  "اقتصاد",
  "مجتمع",
  "ثقافة وفكر",
  "تعليم",
  "صحة",
  "تقنية",
  "رياضة",
  "إعلام",
  "شؤون دولية",
];

export const BIO_MAX_LENGTH = 300;

export const registrationSchema = z.object({
  arabicName: z.string().trim().min(3, "الاسم بالعربية يجب أن يكون 3 أحرف على الأقل"),
  englishName: z.string().trim().min(3, "الاسم بالإنجليزية يجب أن يكون 3 أحرف على الأقل"),
  email: z.string().trim().email("البريد الإلكتروني غير صحيح"),
  phone: z.string().trim().min(10, "رقم الجوال يجب أن يكون 10 أرقام على الأقل"),
  city: z.string().trim().min(2, "المدينة مطلوبة"),
  jobTitle: z.string().default("كاتب رأي"),
  licenseNumber: z.string().trim().min(3, "رقم الترخيص المهني مطلوب"),
  licenseExpiresAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "تاريخ انتهاء الترخيص مطلوب")
    .refine((v) => v >= minLicenseDate(), "الترخيص منتهٍ، اختر تاريخ انتهاء لاحقًا"),
  specializations: z.array(z.string()).default([]),
  bio: z.string().max(BIO_MAX_LENGTH, `النبذة حتى ${BIO_MAX_LENGTH} حرف`).optional(),
  consent: z.boolean().refine((v) => v === true, {
    message: "يجب الإقرار بصحة البيانات والموافقة على معالجتها",
  }),
});

export type RegistrationFormData = z.infer<typeof registrationSchema>;
export type StepNumber = 1 | 2 | 3;
export type FileKind = "photo" | "license";

/** Fields validated when leaving each step (files are checked separately). */
export const STEP_FIELDS: Record<StepNumber, (keyof RegistrationFormData)[]> = {
  1: ["arabicName", "englishName", "email", "phone", "city", "jobTitle"],
  2: ["licenseNumber", "licenseExpiresAt"],
  3: ["specializations", "bio", "consent"],
};

export const STEP_FILES: Record<StepNumber, FileKind[]> = {
  1: ["photo"],
  2: ["license"],
  3: [],
};

export const FILE_REQUIRED_MESSAGE: Record<FileKind, string> = {
  photo: "أضف صورتك الشخصية",
  license: "أرفق صورة الترخيص المهني",
};

/** The step a field or file belongs to, to jump back to it on submit. */
export function stepOf(item: keyof RegistrationFormData | FileKind): StepNumber {
  for (const s of [1, 2, 3] as StepNumber[]) {
    if ((STEP_FIELDS[s] as string[]).includes(item) || (STEP_FILES[s] as string[]).includes(item)) return s;
  }
  return 3;
}

/** Share of the required items already filled, 0–100, for the writer card bar. */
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
    (values.city || "").trim().length >= 2,
    (values.licenseNumber || "").trim().length >= 3,
    !!values.licenseExpiresAt,
    files.license,
    values.consent === true,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

/** Specializations as the one comma-joined string the server stores. */
export function specializationsText(list: string[]): string {
  return list.join("، ");
}
