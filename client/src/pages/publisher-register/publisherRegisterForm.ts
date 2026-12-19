// Pure pieces of the publisher registration page (/publisher/register): the
// steps of each kind, which field lives on which step, the guide bot's lines
// and the completion meter. Kept apart from the component so they can be
// unit-tested. The submit contract (POST /api/publisher-applications) and its
// zod schema stay in shared/publisherApplications.ts.
import type { PublisherKind } from "@shared/publisherApplications";
import { toLatinDigits } from "../correspondent/correspondentRegisterForm";

export type PublisherFields = {
  agencyName: string;
  agencyNameEn: string;
  contactPerson: string;
  contactPersonEn: string;
  email: string;
  phoneNumber: string;
  commercialRegistration: string;
  taxNumber: string;
  address: string;
  loginFirstName: string;
  loginLastName: string;
  loginEmail: string;
};

export type PublisherFieldKey = keyof PublisherFields | "logo" | "consent";

export const EMPTY_PUBLISHER_FIELDS: PublisherFields = {
  agencyName: "",
  agencyNameEn: "",
  contactPerson: "",
  contactPersonEn: "",
  email: "",
  phoneNumber: "",
  commercialRegistration: "",
  taxNumber: "",
  address: "",
  loginFirstName: "",
  loginLastName: "",
  loginEmail: "",
};

export const STEP_NAMES: Record<PublisherKind, string[]> = {
  organization: ["الجهة والشعار", "التواصل", "حساب الدخول والإرسال"],
  individual: ["اسمك وصورتك", "التواصل والإرسال"],
};

/** What each step holds, in order. The last step also holds the consent box. */
export const STEP_FIELDS: Record<PublisherKind, PublisherFieldKey[][]> = {
  organization: [
    ["logo", "agencyName", "agencyNameEn"],
    ["contactPerson", "contactPersonEn", "email", "phoneNumber", "commercialRegistration", "taxNumber", "address"],
    ["loginFirstName", "loginLastName", "loginEmail", "consent"],
  ],
  individual: [
    ["logo", "agencyName"],
    ["email", "phoneNumber", "consent"],
  ],
};

/** Required fields per kind (the schema enforces the same; this drives the blank check per step). */
export const REQUIRED_FIELDS: Record<PublisherKind, Array<keyof PublisherFields>> = {
  organization: ["agencyName", "contactPerson", "email", "phoneNumber", "loginFirstName", "loginLastName", "loginEmail"],
  individual: ["agencyName", "email", "phoneNumber"],
};

export const FIELD_LABELS: Record<PublisherFieldKey, string> = {
  agencyName: "اسم الجهة بالعربية",
  agencyNameEn: "اسم الجهة بالإنجليزية",
  contactPerson: "الشخص المسؤول",
  contactPersonEn: "الشخص المسؤول بالإنجليزية",
  email: "البريد الإلكتروني",
  phoneNumber: "رقم الجوال",
  commercialRegistration: "السجل التجاري",
  taxNumber: "الرقم الضريبي",
  address: "العنوان",
  loginFirstName: "الاسم الأول",
  loginLastName: "اسم العائلة",
  loginEmail: "بريد تسجيل الدخول",
  logo: "شعار الجهة",
  consent: "الإقرار",
};

export function fieldLabel(key: PublisherFieldKey, kind: PublisherKind): string {
  if (kind === "individual") {
    if (key === "agencyName") return "الاسم الذي يظهر تحت الخبر";
    if (key === "logo") return "صورتك المقترحة";
  }
  return FIELD_LABELS[key];
}

/** Zero-based step of a field, to jump back to it when the server or the final check flags it. */
export function stepOfField(kind: PublisherKind, key: string): number {
  const steps = STEP_FIELDS[kind];
  const i = steps.findIndex((fields) => (fields as string[]).includes(key));
  return i === -1 ? steps.length - 1 : i;
}

/** What سَنَد says on each step when nothing is wrong. */
export const BOT_LINES: Record<PublisherKind, string[]> = {
  organization: [
    "ارفع شعارًا مربعًا بخلفية شفافة إن وُجد. هكذا يظهر تحت كل خبر تنشره جهتكم، كما ترى هنا.",
    "السجل التجاري والرقم الضريبي اختياريان. المهم بريد وجوال يصل بهما فريق سبق إليكم.",
    "هذا من سيدخل لوحة الوكالة. لا كلمة مرور الآن، تصله كلمة مؤقتة على هذا البريد بعد الموافقة.",
  ],
  individual: [
    "الاسم هنا هو ما يقرؤه الناس تحت خبرك. صورة واضحة لوجهك تجعل خبرك أقرب.",
    "بريدك هذا هو بريد الدخول. بعد الموافقة تصلك عليه كلمة مرور مؤقتة.",
  ],
};

export const BOT_WELCOME =
  "أهلًا، أنا سَنَد. أرافقك في بوابة الناشرين من أول طلب حتى أول خبر. اختر كيف تنشر معنا، وأقول لك ما تحتاج قبل أن تبدأ.";
export const BOT_WELCOME_SHORT = "أهلًا، أنا سَنَد. اختر كيف تنشر معنا، وأقول لك ما تحتاج قبل أن تبدأ.";
export const BOT_DONE = "وصل طلبك! أراك في لوحة جهتكم حين يوافق فريق سبق، وسأرشدك إلى أول خبر.";
export const BOT_DONE_INDIVIDUAL = "وصل طلبك! أراك في لوحتك حين يوافق فريق سبق، وسأرشدك إلى أول خبر.";

/** The red line سَنَد says when a step has something wrong. */
export function botErrorLine(kind: PublisherKind, firstBad: PublisherFieldKey): string {
  return `بقي شيء صغير في «${fieldLabel(firstBad, kind)}». تجده بالأحمر.`;
}

/**
 * Arabic-Indic digits → Latin, keeping the spaces, dashes, brackets and + the
 * server's phone rule accepts (/^\+?[0-9\s\-()]{8,20}$/).
 */
export function normalizePhone(value: string): string {
  return toLatinDigits(value).trim();
}

/** Arabic-Indic digits → Latin for the optional numeric fields (commercial registration, tax number). */
export function normalizeDigits(value: string): string {
  return toLatinDigits(value).trim();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9\s\-()]{8,20}$/;

/** Share of the required items already filled, 0–100, for the live card meter. */
export function completionPercent(
  kind: PublisherKind,
  fields: PublisherFields,
  hasLogo: boolean,
  consent: boolean,
): number {
  const has = (v: string, min = 2) => v.trim().length >= min;
  const checks =
    kind === "individual"
      ? [hasLogo, has(fields.agencyName), EMAIL_RE.test(fields.email.trim()), PHONE_RE.test(normalizePhone(fields.phoneNumber)), consent]
      : [
          hasLogo,
          has(fields.agencyName),
          has(fields.contactPerson),
          EMAIL_RE.test(fields.email.trim()),
          PHONE_RE.test(normalizePhone(fields.phoneNumber)),
          has(fields.loginFirstName, 1),
          has(fields.loginLastName, 1),
          EMAIL_RE.test(fields.loginEmail.trim()),
          consent,
        ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function formatFileSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
