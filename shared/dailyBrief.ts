// «يومك في سبق» — منطق صرف مشترك بين الخادم والواجهة (بلا قاعدة بيانات ولا نماذج).
// الأيام والساعات بتوقيت الرياض (UTC+3 ثابت، بلا توقيت صيفي).

export const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** أقل عدد أخبار ليُعرض موجز اليوم؛ أقل منه (الصباح الباكر) نعرض موجز أمس. */
export const BRIEF_MIN_TODAY = 5;
export const BRIEF_TOP_COUNT = 5;

export type BriefArticle = {
  id: string;
  title: string;
  url: string;
  imageUrl: string | null;
  summary: string;
  section: { name: string; slug: string } | null;
  publishedAt: string;
  featured: boolean;
  breaking: boolean;
  views: number;
};

export type BriefStoryUpdate = { id: string; title: string; url: string; publishedAt: string };
export type BriefStory = { title: string; url: string; updates: BriefStoryUpdate[] };

export type DailyBriefPayload = {
  /** اليوم الذي يغطيه الموجز YYYY-MM-DD بتوقيت الرياض */
  date: string;
  mode: "today" | "yesterday";
  generatedAt: string;
  total: number;
  /** 24 خانة: عدد الأخبار المنشورة في كل ساعة بتوقيت الرياض */
  hourly: number[];
  /** معرّفات «الأهم الآن» بالترتيب */
  top: string[];
  /** كل أخبار اليوم، الأحدث أولًا */
  articles: BriefArticle[];
  story: BriefStory | null;
  /** في وضع «أمس» فقط: ما نُشر اليوم حتى الآن (أقل من BRIEF_MIN_TODAY). */
  todaySoFar: BriefArticle[];
};

/** بداية يوم الرياض (كتوقيت UTC) الذي يقع فيه now. */
export function riyadhDayStart(now: Date): Date {
  const local = now.getTime() + RIYADH_OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - RIYADH_OFFSET_MS);
}

export function riyadhDateKey(at: Date): string {
  return new Date(at.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

export function riyadhHour(at: Date | string): number {
  const t = (at instanceof Date ? at : new Date(at)).getTime();
  return new Date(t + RIYADH_OFFSET_MS).getUTCHours();
}

export function hourlyCounts(items: Pick<BriefArticle, "publishedAt">[]): number[] {
  const out = new Array<number>(24).fill(0);
  for (const item of items) {
    const h = riyadhHour(item.publishedAt);
    if (h >= 0 && h < 24) out[h] += 1;
  }
  return out;
}

/**
 * «الأهم الآن»: اختيار المحرر أولًا (مميز أو عاجل)، ثم الأكثر مشاهدة اليوم،
 * والأحدث عند التعادل. لا نموذج ذكاء.
 */
export function rankTop(items: BriefArticle[], count = BRIEF_TOP_COUNT): string[] {
  return [...items]
    .sort((a, b) => {
      const pa = a.featured || a.breaking ? 1 : 0;
      const pb = b.featured || b.breaking ? 1 : 0;
      if (pa !== pb) return pb - pa;
      if (a.views !== b.views) return b.views - a.views;
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    })
    .slice(0, count)
    .map((a) => a.id);
}

/** يقسم أخبار نافذة اليومين إلى اليوم وأمس، ويختار ما يُعرض. */
export type BriefDay = { mode: "today" | "yesterday"; date: string; items: BriefArticle[]; todaySoFar: BriefArticle[] };

export function pickBriefDay(items: BriefArticle[], now: Date): BriefDay {
  const todayStart = riyadhDayStart(now).getTime();
  const today = items.filter((a) => Date.parse(a.publishedAt) >= todayStart);
  const todayDay: BriefDay = { mode: "today", date: riyadhDateKey(now), items: today, todaySoFar: [] };
  if (today.length >= BRIEF_MIN_TODAY) return todayDay;
  const yStart = todayStart - DAY_MS;
  const yesterday = items.filter((a) => {
    const t = Date.parse(a.publishedAt);
    return t >= yStart && t < todayStart;
  });
  if (yesterday.length === 0) return todayDay;
  return { mode: "yesterday", date: riyadhDateKey(new Date(yStart)), items: yesterday, todaySoFar: today };
}

/** يقطع الملخص عند حد جملة أو كلمة قريب من الطول المطلوب. */
export function clipSummary(text: string, max = 280): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const stop = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("،"), cut.lastIndexOf("؛"));
  if (stop > max * 0.6) return cut.slice(0, stop + 1).trim();
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : cut).trim() + "…";
}

/** طول سلسلة الأيام المتتالية التي أنهى فيها القارئ «الأهم» وتنتهي اليوم أو أمس. */
export function streakLength(dayKeys: readonly string[], todayKey: string): number {
  const days = new Set(dayKeys);
  const step = (key: string) => new Date(Date.parse(`${key}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
  let cursor = days.has(todayKey) ? todayKey : step(todayKey);
  let n = 0;
  while (days.has(cursor)) {
    n += 1;
    cursor = step(cursor);
  }
  return n;
}
