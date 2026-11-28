/**
 * حساب مواعيد المناسبات (تقويم سبق + الأيام العالمية) بتوقيت الرياض.
 *
 * مصدر واحد لـ«الموعد القادم» للمناسبات السنوية، يستخدمه الخادم
 * (`/api/world-days/upcoming`، مهمة التذكير) والواجهة (إدارة الأيام العالمية،
 * ودجت الأيام القادمة، تقويم سبق) حتى لا يختلف العدّاد بين شاشة وأخرى.
 *
 * - «اليوم» دائمًا يوم الرياض (Asia/Riyadh)، لا يوم المتصفح ولا يوم الخادم (UTC على Render).
 * - التواريخ الصرفة (`YYYY-MM-DD` من عمود `date`) تُقرأ حرفيًا دون تحويل منطقة زمنية،
 *   لأن `new Date("2026-11-21")` تُقرأ منتصف ليل UTC وتنزلق يومًا في بعض المناطق.
 * - 29 فبراير في سنة غير كبيسة يقع في 28 فبراير.
 * - الهجري بتقويم أم القرى عبر `Intl` (`islamic-umalqura`) دون مكتبة إضافية.
 */

export const RIYADH_TIME_ZONE = "Asia/Riyadh";

/** الرياض على UTC+3 طوال العام (لا توقيت صيفي). */
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Ymd {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

const riyadhPartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: RIYADH_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** تاريخ اليوم (أو أي لحظة) كما يُرى في الرياض. */
export function riyadhYmd(at: Date = new Date()): Ymd {
  const parts = riyadhPartsFormatter.formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

export function ymdToIso(ymd: Ymd): string {
  const mm = String(ymd.month).padStart(2, "0");
  const dd = String(ymd.day).padStart(2, "0");
  return `${String(ymd.year).padStart(4, "0")}-${mm}-${dd}`;
}

const ISO_DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * يقرأ تاريخًا إلى يوم تقويمي.
 * - نص `YYYY-MM-DD` يُقرأ حرفيًا.
 * - لحظة زمنية (Date أو نص ISO كامل) تُحوَّل إلى يومها في الرياض.
 */
export function toYmd(value: string | Date | null | undefined): Ymd | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") {
    const m = ISO_DATE_ONLY.exec(value.trim());
    if (m) return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return riyadhYmd(d);
}

function ymdUtcMs(ymd: Ymd): number {
  return Date.UTC(ymd.year, ymd.month - 1, ymd.day);
}

/** عدد الأيام من `from` إلى `to` (سالب إذا كان `to` قبل `from`). */
export function daysBetween(from: Ymd, to: Ymd): number {
  return Math.round((ymdUtcMs(to) - ymdUtcMs(from)) / DAY_MS);
}

export function addDays(ymd: Ymd, days: number): Ymd {
  const d = new Date(ymdUtcMs(ymd) + days * DAY_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function compareYmd(a: Ymd, b: Ymd): number {
  return ymdUtcMs(a) - ymdUtcMs(b);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** يوم الشهر نفسه في سنة معيّنة، مع إنزال 29 فبراير (أو يوم غير موجود) إلى آخر الشهر. */
export function annualDateInYear(year: number, month: number, day: number): Ymd {
  const safeMonth = Math.min(12, Math.max(1, Math.trunc(month)));
  const safeDay = Math.min(daysInMonth(year, safeMonth), Math.max(1, Math.trunc(day)));
  return { year, month: safeMonth, day: safeDay };
}

/** بداية يوم الرياض كلحظة UTC (00:00 الرياض = 21:00 UTC في اليوم السابق). */
export function riyadhStartOfDay(ymd: Ymd): Date {
  return new Date(ymdUtcMs(ymd) - RIYADH_OFFSET_MS);
}

/** نهاية يوم الرياض كلحظة UTC (23:59:59.999 الرياض). */
export function riyadhEndOfDay(ymd: Ymd): Date {
  return new Date(ymdUtcMs(ymd) + DAY_MS - RIYADH_OFFSET_MS - 1);
}

export interface AnnualOccasionInput {
  month?: number | null;
  day?: number | null;
  eventDate?: string | Date | null;
  /** غير محدد = سنوي (السلوك الافتراضي لجدول world_days). */
  isRecurring?: boolean | null;
}

export interface OccasionOccurrence {
  /** الموعد القادم (أو اليوم). null إذا كانت مناسبة غير متكررة انتهت أو بلا تاريخ. */
  next: Ymd | null;
  nextIso: string | null;
  /** أيام حتى الموعد القادم: 0 = اليوم. null إذا لا يوجد موعد قادم. */
  daysUntil: number | null;
  isToday: boolean;
  /** مناسبة غير متكررة مضى تاريخها. */
  isPast: boolean;
  /** آخر موعد مضى (للسنوية: موعد هذه السنة إن مرّ، وإلا السنة الماضية). */
  previous: Ymd | null;
  daysSincePrevious: number | null;
}

/**
 * الدالة الموحّدة لـ«الموعد القادم».
 * للسنوية: موعد هذه السنة إن لم يمرّ بعد (أو اليوم)، وإلا موعد السنة القادمة.
 * لغير المتكررة: التاريخ المخزَّن كما هو، وإن مضى تُعلَّم `isPast`.
 */
export function resolveAnnualOccurrence(
  input: AnnualOccasionInput,
  now: Date = new Date(),
): OccasionOccurrence {
  const today = riyadhYmd(now);
  const stored = toYmd(input.eventDate ?? null);
  const recurring = input.isRecurring !== false;

  if (!recurring) {
    if (!stored) return emptyOccurrence();
    const diff = daysBetween(today, stored);
    if (diff >= 0) {
      return {
        next: stored,
        nextIso: ymdToIso(stored),
        daysUntil: diff,
        isToday: diff === 0,
        isPast: false,
        previous: null,
        daysSincePrevious: null,
      };
    }
    return {
      next: null,
      nextIso: null,
      daysUntil: null,
      isToday: false,
      isPast: true,
      previous: stored,
      daysSincePrevious: -diff,
    };
  }

  const month = input.month || stored?.month;
  const day = input.day || stored?.day;
  if (!month || !day) return emptyOccurrence();

  const thisYear = annualDateInYear(today.year, month, day);
  const diffThisYear = daysBetween(today, thisYear);
  const next = diffThisYear >= 0 ? thisYear : annualDateInYear(today.year + 1, month, day);
  const previous = diffThisYear > 0 ? annualDateInYear(today.year - 1, month, day) : diffThisYear < 0 ? thisYear : null;
  const daysUntil = daysBetween(today, next);

  return {
    next,
    nextIso: ymdToIso(next),
    daysUntil,
    isToday: daysUntil === 0,
    isPast: false,
    previous,
    daysSincePrevious: previous ? daysBetween(previous, today) : null,
  };
}

function emptyOccurrence(): OccasionOccurrence {
  return {
    next: null,
    nextIso: null,
    daysUntil: null,
    isToday: false,
    isPast: false,
    previous: null,
    daysSincePrevious: null,
  };
}

/** ترتيب: اليوم ثم الأقرب، والمنتهية (غير المتكررة) في الآخر بالأحدث أولًا. */
export function compareOccurrences(a: OccasionOccurrence, b: OccasionOccurrence): number {
  if (a.daysUntil !== null && b.daysUntil !== null) return a.daysUntil - b.daysUntil;
  if (a.daysUntil !== null) return -1;
  if (b.daysUntil !== null) return 1;
  return (a.daysSincePrevious ?? Infinity) - (b.daysSincePrevious ?? Infinity);
}

export const GREGORIAN_MONTHS_AR = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
] as const;

const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] as const;

/** «21 نوفمبر 2027» بأرقام لاتينية. */
export function formatGregorianAr(ymd: Ymd, opts: { weekday?: boolean } = {}): string {
  const base = `${ymd.day} ${GREGORIAN_MONTHS_AR[ymd.month - 1]} ${ymd.year}`;
  if (!opts.weekday) return base;
  const weekday = WEEKDAYS_AR[new Date(ymdUtcMs(ymd)).getUTCDay()];
  return `${weekday}، ${base}`;
}

const hijriFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * التاريخ الهجري بتقويم أم القرى وأرقام لاتينية، مثل «18 جمادى الآخرة 1448 هـ».
 * `parts: "month-year"` يعطي «جمادى الآخرة 1448 هـ».
 */
export function formatHijriUmmAlQura(
  ymd: Ymd,
  parts: "full" | "month-year" = "full",
): string {
  let fmt = hijriFormatters.get(parts);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", {
      timeZone: "UTC",
      ...(parts === "full" ? { day: "numeric" } : {}),
      month: "long",
      year: "numeric",
    });
    hijriFormatters.set(parts, fmt);
  }
  // منتصف اليوم UTC حتى لا ينزلق اليوم الهجري عند الحدود.
  return fmt.format(new Date(ymdUtcMs(ymd) + 12 * 60 * 60 * 1000));
}

/** «اليوم» / «غدًا» / «خلال يومين» / «خلال 5 أيام» / «خلال 358 يومًا». */
export function formatDaysUntilAr(daysUntil: number): string {
  if (daysUntil === 0) return "اليوم";
  if (daysUntil === 1) return "غدًا";
  if (daysUntil === 2) return "خلال يومين";
  if (daysUntil >= 3 && daysUntil <= 10) return `خلال ${daysUntil} أيام`;
  return `خلال ${daysUntil} يومًا`;
}

/** «مرّت أمس» / «مرّت قبل يومين» / «مرّت قبل 7 أيام» / «مرّت قبل 40 يومًا». */
export function formatDaysAgoAr(daysAgo: number): string {
  if (daysAgo <= 0) return "اليوم";
  if (daysAgo === 1) return "مرّت أمس";
  if (daysAgo === 2) return "مرّت قبل يومين";
  if (daysAgo <= 10) return `مرّت قبل ${daysAgo} أيام`;
  return `مرّت قبل ${daysAgo} يومًا`;
}
