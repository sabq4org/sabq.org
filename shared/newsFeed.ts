/**
 * صفحة الأخبار للقارئ (/news): «شريط الزمن».
 * قواعد خالصة يستعملها الخادم (نافذة الفترة والمؤشر) والواجهة (مجموعات الوقت والجمع).
 * الأيام بتوقيت الرياض (UTC+3 ثابت، بلا توقيت صيفي).
 */

export const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export const NEWS_FEED_PAGE_SIZE = 20;
export const NEWS_FEED_MAX_LIMIT = 50;
export const NEWS_FEED_TOP_COUNT = 5;
export const NEWS_FEED_MAX_QUERY = 80;

/* أنواع الاستجابة (الخادم والواجهة). */
export type NewsFeedItem = {
  id: string;
  title: string;
  slug: string;
  englishSlug: string | null;
  excerpt: string | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  imageFocalPoint: unknown;
  infographicBannerUrl: string | null;
  articleType: string | null;
  newsType: string | null;
  isAiGeneratedImage: boolean | null;
  isAiGeneratedThumbnail: boolean | null;
  isVideoTemplate: boolean | null;
  views: number;
  publishedAt: string;
  updatedAt: string | null;
  category: { id: string; nameAr: string; slug: string; color: string | null } | null;
};

export type NewsFeedPage = { items: NewsFeedItem[]; nextCursor: string | null };

export type NewsFeedSummary = {
  range: NewsFeedRange;
  total: number;
  categories: { id: string; nameAr: string; slug: string; color: string | null; count: number }[];
  todayCount: number;
  lastPublishedAt: string | null;
  topToday: NewsFeedItem[];
};

export const NEWS_FEED_RANGES = ["today", "yesterday", "week"] as const;
export type NewsFeedRange = (typeof NEWS_FEED_RANGES)[number];

export function isNewsFeedRange(value: unknown): value is NewsFeedRange {
  return typeof value === "string" && (NEWS_FEED_RANGES as readonly string[]).includes(value);
}

/** بداية يوم الرياض الذي يقع فيه `now`، بالـUTC. */
export function riyadhStartOfDay(now: Date): Date {
  const shifted = now.getTime() + RIYADH_OFFSET_MS;
  return new Date(shifted - (shifted % DAY_MS) - RIYADH_OFFSET_MS);
}

/** حدود الفترة [from, to) بالـUTC. «الأسبوع» = اليوم و6 أيام قبله. */
export function newsFeedWindow(range: NewsFeedRange, now: Date): { from: Date; to: Date } {
  const today = riyadhStartOfDay(now);
  if (range === "today") return { from: today, to: new Date(now.getTime() + HOUR_MS) };
  if (range === "yesterday") return { from: new Date(today.getTime() - DAY_MS), to: today };
  return { from: new Date(today.getTime() - 6 * DAY_MS), to: new Date(now.getTime() + HOUR_MS) };
}

/** المؤشر = وقت النشر ومعرّف الخبر، لترتيب ثابت عند تساوي الوقت. */
export type NewsFeedCursor = { publishedAt: Date; id: string };

export function encodeNewsFeedCursor(cursor: NewsFeedCursor): string {
  return `${cursor.publishedAt.toISOString()}_${cursor.id}`;
}

export function decodeNewsFeedCursor(raw: unknown): NewsFeedCursor | null {
  if (typeof raw !== "string" || raw.length > 120) return null;
  const sep = raw.indexOf("_");
  if (sep < 20) return null;
  const iso = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || !/^[A-Za-z0-9-]{1,64}$/.test(id)) return null;
  return { publishedAt: date, id };
}

/** تنظيف نص البحث: مسافات مفردة، حد للطول، وحذف محارف LIKE الخاصة. */
export function normalizeNewsFeedQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[%_\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, NEWS_FEED_MAX_QUERY);
}

/**
 * مجموعة الوقت: آخر ساعة، صباح اليوم (من 6 صباحًا)، فجر اليوم (من منتصف الليل)،
 * وما قبل اليوم يجمّع بيوم الرياض (المفتاح YYYY-MM-DD).
 */
export function newsFeedGroupKey(publishedAt: Date, now: Date): string {
  const t = publishedAt.getTime();
  const today = riyadhStartOfDay(now).getTime();
  if (t >= now.getTime() - HOUR_MS) return "hour";
  if (t >= today + 6 * HOUR_MS) return "morning";
  if (t >= today) return "dawn";
  return new Date(t + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export function newsFeedGroupTitle(key: string, now: Date): { title: string; hint: string } {
  if (key === "hour") return { title: "آخر ساعة", hint: "" };
  if (key === "morning") return { title: "صباح اليوم", hint: "من 6 صباحًا" };
  if (key === "dawn") return { title: "فجر اليوم", hint: "من منتصف الليل" };
  const [y, m, d] = key.split("-").map(Number);
  const yesterdayKey = new Date(riyadhStartOfDay(now).getTime() - DAY_MS + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
  const label = `${d} ${AR_MONTHS[(m || 1) - 1]}${y !== new Date(now.getTime() + RIYADH_OFFSET_MS).getUTCFullYear() ? ` ${y}` : ""}`;
  return key === yesterdayKey ? { title: "أمس", hint: label } : { title: label, hint: "" };
}

/** «خبر واحد، خبران، 3 أخبار، 11 خبرًا». */
export function arabicNewsCount(n: number): string {
  if (n === 1) return "خبر واحد";
  if (n === 2) return "خبران";
  if (n >= 3 && n <= 10) return `${n} أخبار`;
  return `${n} خبرًا`;
}

/** «دقيقة، دقيقتان، 3 دقائق، 11 دقيقة». */
export function arabicMinutes(n: number): string {
  if (n <= 1) return "دقيقة";
  if (n === 2) return "دقيقتين";
  if (n <= 10) return `${n} دقائق`;
  return `${n} دقيقة`;
}

/** مدة منذ آخر خبر: «20 دقيقة»، «3 ساعات». */
export function arabicAgo(minutes: number): string {
  if (minutes < 60) return arabicMinutes(minutes);
  const h = Math.round(minutes / 60);
  if (h === 1) return "ساعة";
  if (h === 2) return "ساعتين";
  if (h <= 10) return `${h} ساعات`;
  return `${h} ساعة`;
}

/** «قبل 20 د» أو «قبل 3 س» أو الوقت إن تجاوز يومًا. */
export function newsFeedAgo(publishedAt: Date, now: Date): string {
  const m = Math.max(0, Math.round((now.getTime() - publishedAt.getTime()) / 60000));
  if (m < 1) return "الآن";
  if (m < 60) return `قبل ${m} د`;
  const h = Math.round(m / 60);
  if (h < 24) return `قبل ${h} س`;
  return riyadhClock(publishedAt);
}

/** «09:56» بتوقيت الرياض. */
export function riyadhClock(date: Date): string {
  const d = new Date(date.getTime() + RIYADH_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
