/**
 * حالة الحفظ وعدّ الأحرف في محرر الأخبار (منطق صافٍ بلا React).
 * - عدّ واحد: أزرار الذكاء والعدّاد الظاهر يعدّان النص الصافي نفسه (بلا وسوم التنسيق).
 * - حالة حفظ صادقة: «غير محفوظة» حتى ينجح حفظ فعلي على الخادم، و«تعذّر» عند فشل الحفظ التلقائي.
 */
import { stripHtmlToPlain } from "@/lib/articleAutosave";

/** حد التدقيق اللغوي (أحرف من النص الظاهر). */
export const PROOFREAD_MIN_CHARS = 20;
/** حد «تحرير وتوليد شامل» و«توليد ذكي شامل». */
export const GENERATE_MIN_CHARS = 100;

/** طول النص الظاهر كما يعرضه العدّاد: بلا وسوم، والمسافات المتتالية مسافة واحدة. */
export function visibleTextLength(html: string | null | undefined): number {
  return stripHtmlToPlain(html || "").length;
}

export type AiGateHint = { ok: boolean; percent: number; label: string };

/** سبب ظاهر تحت زر الذكاء: «باقي N حرفًا» أو «جاهز». */
export function aiGateHint(length: number, min: number): AiGateHint {
  const n = Math.max(0, Math.floor(length));
  if (n >= min) return { ok: true, percent: 100, label: "جاهز" };
  const percent = Math.round((n / min) * 100);
  if (n === 0) return { ok: false, percent: 0, label: `يعمل بعد ${min} حرفًا` };
  const left = min - n;
  return { ok: false, percent, label: `باقي ${left} ${left === 1 ? "حرف" : left === 2 ? "حرفان" : left <= 10 ? "أحرف" : "حرفًا"}` };
}

export type EditorSaveView = "hidden" | "dirty" | "saving" | "saved" | "failed";

/**
 * ما تعرضه شارة الحفظ. الأولوية: جارٍ الحفظ، ثم التعذّر (ما دام هناك ما لم يُحفظ)،
 * ثم «غير محفوظة»، ثم «حُفظت». الخبر الجديد الفارغ لا يعرض شيئًا.
 */
export function editorSaveView(input: {
  saving: boolean;
  failed: boolean;
  dirty: boolean;
  isNewArticle: boolean;
}): EditorSaveView {
  if (input.saving) return "saving";
  if (input.dirty) return input.failed ? "failed" : "dirty";
  if (input.isNewArticle) return "hidden";
  return "saved";
}

/** الوقت بالساعة والدقيقة وبالأرقام اللاتينية (09:14). */
export function formatSaveTime(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/**
 * بصمة الحقول لمقارنة «ما في الشاشة» بـ«آخر ما حُفظ». المتن يُقارن بـHTML كاملًا
 * (التنسيق والروابط والصور تعديل حقيقي) مع تجاهل فروق المسافات فقط؛ تطبيع المحرر
 * عند الفتح تغطيه نافذة الاستقرار في المحرر.
 */
export function fieldsSignature(fields: Record<string, unknown>): string {
  const normalized: Record<string, unknown> = {};
  for (const key of Object.keys(fields).sort()) {
    const value = fields[key];
    if (key === "content") normalized[key] = normalizeHtmlWhitespace(String(value ?? ""));
    else if (typeof value === "string") normalized[key] = value.trim();
    else if (value === undefined) normalized[key] = null;
    else normalized[key] = value;
  }
  return JSON.stringify(normalized);
}

function normalizeHtmlWhitespace(html: string): string {
  return html.replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();
}

/** رابط داخلي يستحق سؤال «لديك تغييرات لم تُحفظ» قبل الانتقال إليه. */
export function isGuardedInternalHref(href: string | null, currentPath: string): boolean {
  if (!href || !href.startsWith("/") || href.startsWith("//")) return false;
  const path = href.split(/[?#]/)[0];
  return path !== currentPath;
}
