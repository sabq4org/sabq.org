/**
 * كتلة «محتوى تفاعلي»: تضمين صفحات sabq.org/interactive/* داخل متن المقال.
 *
 * الصفحات ملفات ثابتة في client/public/interactive/ (مستثناة من دالة Pages في
 * client/public/_routes.json). المحرر يحفظ الإطار بمسار نسبي `/interactive/...`
 * ليبقى من الأصل نفسه في الإنتاج ومعاينات Pages، فيتحقق مستمع الارتفاع من
 * `event.origin === location.origin` دون استثناءات.
 *
 * منطق نقي بلا DOM: يستخدمه المحرر وصفحات العرض والمعقّم على الخادم والاختبارات.
 */

export const INTERACTIVE_PUBLIC_ORIGIN = "https://sabq.org";
export const INTERACTIVE_PATH_PREFIX = "/interactive/";
export const INTERACTIVE_DEFAULT_HEIGHT = 1800;
export const INTERACTIVE_MIN_HEIGHT = 200;
export const INTERACTIVE_MAX_HEIGHT = 20000;
export const INTERACTIVE_FALLBACK_LABEL = "استعرض المحتوى التفاعلي";
export const INTERACTIVE_FALLBACK_CLASS = "interactive-embed-fallback";

const INTERACTIVE_HOSTS = new Set(["sabq.org", "www.sabq.org"]);
// اسم الصفحة: حروف لاتينية وأرقام وشرطات ونقاط وشرطة سفلية فقط، مع لاحقة .html اختيارية.
const INTERACTIVE_PATH = /^\/interactive\/[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*\/?$/;

/**
 * يطبّع رابط صفحة تفاعلية ويعيد مسارها النسبي (`/interactive/...` مع الاستعلام
 * والمرساة إن وجدا)، أو null إن لم يكن رابطًا مقبولًا.
 *
 * يقبل فقط: `https://sabq.org/interactive/...` (أو www) والمسار النسبي
 * `/interactive/...`. يُحلل الرابط بـ`new URL` ثم يُفحص الأصل والمسار، لا النص الخام،
 * فلا تمر `//evil.com/interactive/x` ولا `https://sabq.org.evil.com/...` ولا `javascript:`.
 */
export function normalizeInteractiveUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const input = raw.trim();
  if (!input || input.length > 2048) return null;
  // أي محرف تحكم أو مسافة داخل الرابط يُرفض (يمنع حيل التحليل مثل "java\tscript:").
  if (/[\u0000- \u007f\\]/.test(input)) return null;

  const isRelative = input.startsWith("/") && !input.startsWith("//");
  const isAbsolute = /^https:\/\//i.test(input);
  if (!isRelative && !isAbsolute) return null;

  let url: URL;
  try {
    url = new URL(input, INTERACTIVE_PUBLIC_ORIGIN);
  } catch {
    return null;
  }

  if (url.protocol !== "https:") return null;
  if (url.username || url.password || url.port) return null;
  if (!INTERACTIVE_HOSTS.has(url.hostname.toLowerCase())) return null;
  if (!url.pathname.startsWith(INTERACTIVE_PATH_PREFIX)) return null;
  if (!INTERACTIVE_PATH.test(url.pathname)) return null;

  return `${url.pathname}${url.search}${url.hash}`;
}

/** الرابط المطلق للصفحة التفاعلية (للزواحف والتطبيقات والرابط البديل). */
export function interactiveAbsoluteUrl(raw: unknown): string | null {
  const path = normalizeInteractiveUrl(raw);
  return path ? `${INTERACTIVE_PUBLIC_ORIGIN}${path}` : null;
}

/** ارتفاع مقبول بين الحدين، أو الافتراضي. */
export function clampInteractiveHeight(value: unknown, fallback = INTERACTIVE_DEFAULT_HEIGHT): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? parseInt(value, 10) : NaN;
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(INTERACTIVE_MAX_HEIGHT, Math.max(INTERACTIVE_MIN_HEIGHT, Math.round(n)));
}

// مزودو الفيديو الذين يدرجهم VideoEmbed اليوم (يوتيوب وديلي موشن)، مع فيميو.
const VIDEO_IFRAME_HOSTS = new Set([
  "www.youtube.com",
  "youtube.com",
  "m.youtube.com",
  "www.youtube-nocookie.com",
  "youtube-nocookie.com",
  "geo.dailymotion.com",
  "www.dailymotion.com",
  "dailymotion.com",
  "player.vimeo.com",
]);

/**
 * هل يُسمح بإطار iframe بهذا المصدر داخل متن المقال؟
 * المسموح: مشغلات يوتيوب/ديلي موشن/فيميو (https أو http أو بلا بروتوكول)، وصفحات sabq.org/interactive
 * (مطلقة أو نسبية). كل ما عداه يُحذف عند العرض.
 */
export function isAllowedArticleIframeSrc(src: unknown): boolean {
  if (typeof src !== "string") return false;
  const value = src.trim();
  if (!value) return false;
  if (normalizeInteractiveUrl(value)) return true;
  // أرشيف قديم يحمل أحيانًا مشغلات بروابط بلا بروتوكول (`//www.youtube.com/embed/...`).
  const absolute = value.startsWith("//") ? `https:${value}` : value;
  if (!/^https?:\/\//i.test(absolute)) return false;
  try {
    const url = new URL(absolute);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return false;
    return VIDEO_IFRAME_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}
