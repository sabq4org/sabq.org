/**
 * النشر نيابة عن الناشرين (2026-12-01) — المنطق النقي بلا قاعدة بيانات.
 *
 * من يختار الناشر في محرر الخبر و«نشر سبق»:
 *   - حساب الوكالة (مالكها أو موظف مرتبط): كل أخباره لوكالته تلقائيًا، بلا حقل.
 *   - مسؤول النظام: يختار من كل الناشرين.
 *   - زميل من فريق سبق له صفوف في user_publisher_access: يختار منها فقط.
 *   - غيرهم: لا حقل، والخبر لسبق.
 *
 * الخادم يقرر دائمًا؛ ما تعرضه الواجهة للعرض فقط.
 */

/** مفتاح جسم الطلب في مسارات الخبر — مختلف عن publisherId الذي يُنزع من أي طلب. */
export const ON_BEHALF_PUBLISHER_FIELD = "onBehalfPublisherId";

export type PublisherChoiceMode = "agency_account" | "choose" | "none";

export interface PublisherChoiceOption {
  id: string;
  name: string;
  logoUrl: string | null;
  /** false = موقوفة أو انتهت نافذة نشرها: تظهر ولا تُختار. */
  canPublish: boolean;
  /** سبب المنع حين canPublish=false. */
  blockedReason: string | null;
  isUnlimited: boolean;
  /** مجموع المتبقي في الباقات المحدودة الصالحة الآن (null = لا باقة صالحة). */
  remainingCredits: number | null;
  /** أقرب انتهاء لباقة صالحة (ISO). */
  expiresAt: string | null;
}

export interface PublisherChoicesResponse {
  mode: PublisherChoiceMode;
  /** وكالة الحساب نفسه في وضع agency_account. */
  agency: { id: string; name: string } | null;
  publishers: PublisherChoiceOption[];
  /** للزميل الذي له ناشر واحد صالح: يُختار تلقائيًا في خبر جديد. */
  defaultPublisherId: string | null;
  /** مسؤول النظام: يغيّر ناشر خبر منشور، ويُنقل الخصم من القديم للجديد. */
  canChangeAfterPublish?: boolean;
}

export type PublisherStampDecision =
  | { kind: "keep" }
  | { kind: "set"; publisherId: string }
  | { kind: "clear" }
  | { kind: "deny"; httpStatus: number; code: string; message: string };

export const PUBLISHER_LOCKED_MESSAGE = "لا يمكن تغيير الناشر بعد نشر الخبر. اطلب ذلك من مسؤول النظام.";
export const PUBLISHER_NOT_ALLOWED_MESSAGE = "هذا الناشر غير مسموح لك. اطلب من الإدارة إضافتك إليه.";

/** "" أو null = «خبر سبق (بدون ناشر)»، undefined = لم يُرسل الحقل. */
export function normalizeRequestedPublisher(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/**
 * يقرر ختم الناشر على الخبر عند الحفظ. لا يتحقق من حالة الوكالة نفسها
 * (نشطة/نافذة/رصيد) — ذلك في الخدمة بعد هذا القرار.
 */
export function decidePublisherStamp(input: {
  /** وكالة المستخدم نفسه (مالك أو موظف مرتبط) إن وُجدت. */
  agencyAccountId: string | null;
  requested: string | null | undefined;
  existing: { publisherId: string | null; status: string } | null;
  allowed: "all" | ReadonlySet<string>;
}): PublisherStampDecision {
  const { agencyAccountId, requested, existing, allowed } = input;
  if (agencyAccountId) return { kind: "set", publisherId: agencyAccountId };
  if (requested === undefined) return { kind: "keep" };

  const current = existing?.publisherId ?? null;
  if (requested === current) return { kind: "keep" };

  // بعد النشر: مسؤول النظام (ومن يعمل بطلبه مثل Grok) فقط، ويُنقل الخصم (قرار المالك 2026-12-01).
  if (existing?.status === "published" && allowed !== "all") {
    return { kind: "deny", httpStatus: 409, code: "PUBLISHER_LOCKED", message: PUBLISHER_LOCKED_MESSAGE };
  }
  const isAllowed = (id: string) => allowed === "all" || allowed.has(id);
  // نقل خبر من ناشر لا يملكه المستخدم (أو فكّه عنه) يحتاج صلاحية ذلك الناشر أيضًا.
  if (current && !isAllowed(current)) {
    return { kind: "deny", httpStatus: 403, code: "PUBLISHER_NOT_ALLOWED", message: PUBLISHER_NOT_ALLOWED_MESSAGE };
  }
  if (requested === null) return { kind: "clear" };
  if (!isAllowed(requested)) {
    return { kind: "deny", httpStatus: 403, code: "PUBLISHER_NOT_ALLOWED", message: PUBLISHER_NOT_ALLOWED_MESSAGE };
  }
  return { kind: "set", publisherId: requested };
}

/** الناشر المختار تلقائيًا لخبر جديد: فقط حين يكون للزميل ناشر واحد صالح. */
export function defaultPublisherFor(mode: PublisherChoiceMode, publishers: PublisherChoiceOption[]): string | null {
  if (mode !== "choose") return null;
  const usable = publishers.filter((p) => p.canPublish);
  return publishers.length === 1 && usable.length === 1 ? usable[0].id : null;
}

/** سطر الخصم قبل النشر. */
export function publisherChargeLine(option: Pick<PublisherChoiceOption, "name" | "isUnlimited" | "remainingCredits">): string {
  if (option.isUnlimited) return `سيُحسب هذا الخبر على «${option.name}» ضمن باقتها المفتوحة.`;
  if (option.remainingCredits && option.remainingCredits > 0) {
    return `سيُحسب هذا الخبر على «${option.name}» ويُخصم خبر واحد من رصيدها (يبقى ${option.remainingCredits - 1}).`;
  }
  return `رصيد «${option.name}» انتهى، فلن يُنشر الخبر باسمها حتى تُجدَّد الباقة.`;
}

/** سطر نقل الخصم حين يتغير ناشر خبر منشور. */
export function publisherMoveLine(fromName: string | null, toName: string | null): string {
  if (fromName && toName) return `سيُعاد الخبر إلى رصيد «${fromName}» ويُخصم من «${toName}».`;
  if (fromName) return `سيُعاد الخبر إلى رصيد «${fromName}» ويصبح خبرًا لسبق.`;
  if (toName) return `سيُخصم خبر واحد من رصيد «${toName}».`;
  return "";
}

/** وصف مختصر تحت اسم الناشر في القائمة. */
export function publisherOptionSubtitle(option: PublisherChoiceOption): string {
  if (!option.canPublish) return option.blockedReason ?? "لا يمكن النشر لها الآن";
  const expiry = option.expiresAt ? ` · تنتهي ${formatGregorianDate(option.expiresAt)}` : "";
  if (option.isUnlimited) return `باقة مفتوحة${expiry}`;
  if (option.remainingCredits && option.remainingCredits > 0) return `المتبقي ${option.remainingCredits} خبرًا${expiry}`;
  return "الرصيد منتهٍ";
}

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function formatGregorianDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${AR_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
