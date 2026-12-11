// سرعة الأرشفة في Google: فحص كل خبر جديد عبر URL Inspection API بعد 10 دقائق وبعد ساعة من نشره.
// منطق نقي بلا قاعدة ولا شبكة؛ التنفيذ في server/services/seoIndexCheckService.ts.

export type IndexCheckLanguage = "ar" | "en" | "ur";
export type IndexCheckSlot = "10m" | "60m";
/** ok = فحص ناجح، error = فشل الفحص نفسه، missed = فات وقت الفحص (إعادة تشغيل أو نفاد الحصة). */
export type IndexCheckStatus = "ok" | "error" | "missed";

const MINUTE_MS = 60 * 1000;
const RIYADH_OFFSET_MS = 3 * 60 * MINUTE_MS;

/** متى يستحق كل فحص، ومتى يصبح متأخرًا فيُسجل "missed" بدل نتيجة مضللة. */
export const INDEX_CHECK_SLOTS: ReadonlyArray<{ slot: IndexCheckSlot; dueAfterMin: number; lateAfterMin: number }> = [
  { slot: "10m", dueAfterMin: 10, lateAfterMin: 25 },
  { slot: "60m", dueAfterMin: 60, lateAfterMin: 90 },
];

/** أبعد خبر يُنظر فيه: بعد انتهاء نافذة آخر فحص بقليل. */
export const INDEX_CHECK_LOOKBACK_MIN = 95;

export function articlePublicUrl(language: IndexCheckLanguage, canonicalSlug: string, origin = "https://sabq.org"): string {
  const prefix = language === "ar" ? "/article" : `/${language}/article`;
  return `${origin}${prefix}/${encodeURIComponent(canonicalSlug)}`;
}

export type DueSlot = { slot: IndexCheckSlot; late: boolean };

/** الفحوص المستحقة لخبر واحد الآن، باستثناء ما سُجّل له صف من قبل. */
export function dueSlots(publishedAt: Date, now: Date, done: ReadonlySet<IndexCheckSlot>): DueSlot[] {
  const ageMin = (now.getTime() - publishedAt.getTime()) / MINUTE_MS;
  const out: DueSlot[] = [];
  for (const s of INDEX_CHECK_SLOTS) {
    if (done.has(s.slot) || ageMin < s.dueAfterMin) continue;
    out.push({ slot: s.slot, late: ageMin > s.lateAfterMin });
  }
  return out;
}

/** هل فات موعد الفحص عند اللحظة at؟ يُعاد قبل كل طلب لأن الطلبات متتابعة وقد تطول. */
export function slotIsLate(slot: IndexCheckSlot, publishedAt: Date, at: Date): boolean {
  const def = INDEX_CHECK_SLOTS.find((s) => s.slot === slot);
  return !def || (at.getTime() - publishedAt.getTime()) / MINUTE_MS > def.lateAfterMin;
}

/** نافذة الاستدراك: بعد توقف طويل تُسجَّل المواعيد الفائتة "missed" بدل أن تختفي من التغطية. */
export const INDEX_CHECK_CATCHUP_MIN = 26 * 60;

/** "PASS" في indexStatusResult.verdict تعني أن الرابط في فهرس Google. */
export function isIndexedVerdict(verdict: string | null | undefined): boolean {
  return verdict === "PASS";
}

/** يوم الرياض (YYYY-MM-DD) لتاريخ UTC. */
export function riyadhDay(at: Date): string {
  return new Date(at.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

/** بداية يوم الرياض قبل (days - 1) يومًا من now، بتوقيت UTC. */
export function riyadhRangeStart(now: Date, days: number): Date {
  const riyadh = new Date(now.getTime() + RIYADH_OFFSET_MS);
  const midnight = Date.UTC(riyadh.getUTCFullYear(), riyadh.getUTCMonth(), riyadh.getUTCDate());
  return new Date(midnight - (Math.max(1, days) - 1) * 24 * 60 * MINUTE_MS - RIYADH_OFFSET_MS);
}

export type IndexCheckRowLike = {
  language: string;
  articleId: string;
  slot: string;
  status: string;
  verdict: string | null;
  publishedAt: Date;
  lastCrawlTime: Date | null;
};

export type SlotStats = {
  /** فحوص مكتملة (status = ok) — مقام النسبة. */
  checked: number;
  indexed: number;
  /** نسبة مئوية بمنزلة عشرية واحدة، أو null بلا فحوص مكتملة. */
  pct: number | null;
  missed: number;
  errors: number;
};

export type IndexSpeedDay = {
  day: string;
  /** أخبار لها صف فحص واحد على الأقل في هذا اليوم. */
  articles: number;
  at10m: SlotStats;
  at60m: SlotStats;
  /** وسيط الدقائق من النشر إلى أول زحف يذكره Google (من أي فحص)، أو null. */
  medianMinutesToFirstCrawl: number | null;
  crawlSamples: number;
};

function emptySlot(): SlotStats {
  return { checked: 0, indexed: 0, pct: null, missed: 0, errors: 0 };
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** ملخص يومي (بيوم نشر الخبر بتوقيت الرياض)، الأحدث أولًا. */
export function summarizeIndexChecks(rows: IndexCheckRowLike[]): IndexSpeedDay[] {
  type Acc = { articles: Set<string>; slots: Record<IndexCheckSlot, SlotStats>; crawl: Map<string, number> };
  const byDay = new Map<string, Acc>();
  for (const r of rows) {
    if (r.slot !== "10m" && r.slot !== "60m") continue;
    const day = riyadhDay(r.publishedAt);
    let acc = byDay.get(day);
    if (!acc) {
      acc = { articles: new Set(), slots: { "10m": emptySlot(), "60m": emptySlot() }, crawl: new Map() };
      byDay.set(day, acc);
    }
    const key = `${r.language}:${r.articleId}`;
    acc.articles.add(key);
    const s = acc.slots[r.slot];
    if (r.status === "ok") {
      s.checked++;
      if (isIndexedVerdict(r.verdict)) s.indexed++;
    } else if (r.status === "missed") {
      s.missed++;
    } else {
      s.errors++;
    }
    if (r.lastCrawlTime) {
      const minutes = (r.lastCrawlTime.getTime() - r.publishedAt.getTime()) / MINUTE_MS;
      // زحف قبل النشر يخص نسخة سابقة للرابط (أو ساعة غير متزامنة): لا يدخل الوسيط.
      if (minutes >= 0) {
        const prev = acc.crawl.get(key);
        if (prev === undefined || minutes < prev) acc.crawl.set(key, minutes);
      }
    }
  }
  const out: IndexSpeedDay[] = [];
  for (const [day, acc] of byDay) {
    for (const s of Object.values(acc.slots)) {
      s.pct = s.checked ? Math.round((s.indexed / s.checked) * 1000) / 10 : null;
    }
    const crawl = [...acc.crawl.values()];
    const med = median(crawl);
    out.push({
      day,
      articles: acc.articles.size,
      at10m: acc.slots["10m"],
      at60m: acc.slots["60m"],
      medianMinutesToFirstCrawl: med === null ? null : Math.round(med * 10) / 10,
      crawlSamples: crawl.length,
    });
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

export type InspectionErrorKind = "quota" | "no_access" | "api_disabled" | "other";

/** تصنيف رد خطأ من URL Inspection API لتقرير مفهوم وقرار التوقف. */
export function classifyInspectionError(status: number, message: string): InspectionErrorKind {
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) return "quota";
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(message)) return "api_disabled";
  if (status === 403 || status === 401) return "no_access";
  return "other";
}
