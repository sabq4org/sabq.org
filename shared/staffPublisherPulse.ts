/**
 * حساب «نبض» وكالة في «ناشرو سبق» من أوقات نشر أخبارها (منطق صرف بلا قاعدة بيانات).
 * بتوقيت الرياض (UTC+3 بلا توقيت صيفي).
 */
import type { StaffPublisherPulse } from "./staffPublishers";

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const PULSE_DAYS = 14;

/** مفتاح يوم الرياض YYYY-MM-DD. */
export function riyadhKey(date: Date): string {
  return new Date(date.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

/** أجزاء تاريخ الرياض. */
function riyadhParts(date: Date) {
  const r = new Date(date.getTime() + RIYADH_OFFSET_MS);
  return { y: r.getUTCFullYear(), m: r.getUTCMonth(), d: r.getUTCDate() };
}

/** منتصف ليل الرياض لتاريخ (y, m, d) بتوقيت UTC؛ يقبل m و d خارج المدى (Date.UTC يطبّعهما). */
function riyadhMidnight(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m, d) - RIYADH_OFFSET_MS);
}

export interface PulseWindow {
  monthStart: Date;
  prevMonthStart: Date;
  /** نهاية الفترة المماثلة من الشهر الماضي (حصرية): نفس عدد أيام الشهر الجاري حتى الآن. */
  prevSameEnd: Date;
  /** أول يوم من أيام النشاط الأربعة عشر (اليوم آخرها). */
  sparkStart: Date;
  /** أبكر نقطة يلزم قراءتها. */
  from: Date;
  dayOfMonth: number;
}

export function pulseWindow(now: Date): PulseWindow {
  const { y, m, d } = riyadhParts(now);
  const monthStart = riyadhMidnight(y, m, 1);
  const prevMonthStart = riyadhMidnight(y, m - 1, 1);
  const prevDays = Math.round((monthStart.getTime() - prevMonthStart.getTime()) / DAY_MS);
  const elapsed = now.getTime() - monthStart.getTime();
  const prevSameEnd = new Date(prevMonthStart.getTime() + Math.min(elapsed, prevDays * DAY_MS));
  const sparkStart = riyadhMidnight(y, m, d - (PULSE_DAYS - 1));
  const from = new Date(Math.min(prevMonthStart.getTime(), sparkStart.getTime()));
  return { monthStart, prevMonthStart, prevSameEnd, sparkStart, from, dayOfMonth: d };
}

/** يحوّل أوقات النشر إلى «نبض» وكالة. منفصل عن القاعدة ليُختبر. */
export function buildPulse(publishedAt: Date[], now: Date): StaffPublisherPulse {
  const w = pulseWindow(now);
  const keys = Array.from({ length: PULSE_DAYS }, (_, i) => riyadhKey(new Date(w.sparkStart.getTime() + i * DAY_MS)));
  const index = new Map(keys.map((k, i) => [k, i] as const));
  const last14 = new Array<number>(PULSE_DAYS).fill(0);
  let thisMonth = 0;
  let previous = 0;
  for (const at of publishedAt) {
    const t = at.getTime();
    if (t > now.getTime()) continue;
    if (t >= w.monthStart.getTime()) thisMonth += 1;
    else if (t >= w.prevMonthStart.getTime() && t < w.prevSameEnd.getTime()) previous += 1;
    const i = index.get(riyadhKey(at));
    if (i !== undefined) last14[i] += 1;
  }
  return { publishedThisMonth: thisMonth, publishedPreviousPeriod: previous, last14Days: last14 };
}

/** النشر اليومي للشهر الجاري حتى اليوم (اليوم الأول أولًا). */
export function buildDailyThisMonth(publishedAt: Date[], now: Date): number[] {
  const w = pulseWindow(now);
  const days = new Array<number>(w.dayOfMonth).fill(0);
  for (const at of publishedAt) {
    const t = at.getTime();
    if (t < w.monthStart.getTime() || t > now.getTime()) continue;
    const i = Math.floor((t - w.monthStart.getTime()) / DAY_MS);
    if (i >= 0 && i < days.length) days[i] += 1;
  }
  return days;
}


/**
 * النبض من عدّ مجمّع في القاعدة (لا حدّ لعدد الأخبار): `dayCounts` منشور كل
 * يوم رياض `YYYY-MM-DD` منذ `pulseWindow.from` حتى الآن، و`previousPeriod`
 * عدد الفترة المماثلة من الشهر الماضي محسوبًا بالوقت الدقيق.
 */
export function buildPulseFromDays(dayCounts: Map<string, number>, previousPeriod: number, now: Date): StaffPublisherPulse {
  const w = pulseWindow(now);
  const monthKey = riyadhKey(w.monthStart);
  let thisMonth = 0;
  dayCounts.forEach((n, key) => {
    if (key >= monthKey) thisMonth += n;
  });
  const last14 = Array.from({ length: PULSE_DAYS }, (_, i) =>
    dayCounts.get(riyadhKey(new Date(w.sparkStart.getTime() + i * DAY_MS))) ?? 0);
  return { publishedThisMonth: thisMonth, publishedPreviousPeriod: previousPeriod, last14Days: last14 };
}

/** النشر اليومي للشهر الجاري من العدّ المجمّع (اليوم الأول أولًا). */
export function buildDailyFromDays(dayCounts: Map<string, number>, now: Date): number[] {
  const w = pulseWindow(now);
  return Array.from({ length: w.dayOfMonth }, (_, i) =>
    dayCounts.get(riyadhKey(new Date(w.monthStart.getTime() + i * DAY_MS))) ?? 0);
}
