import { displayTimeZone } from "@/lib/displayTimeZone";

/** «مُلِمّ»، بوت الموجز (Bea من شخصيات سبق). */
export const MULIM_IMAGE = "/desk-assets/mascots/bea.webp";

const timeFmt = () =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: displayTimeZone() });
const hourFmt = () => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: displayTimeZone() });

/** HH:mm بأرقام لاتينية وبتوقيت جهاز القارئ. */
export function briefTime(value: string | number | Date): string {
  return timeFmt().format(new Date(value));
}

/** ساعة اللحظة (0–23) بتوقيت جهاز القارئ. */
export function briefHour(value: string | number | Date): number {
  return Number(hourFmt().format(new Date(value))) % 24;
}

/** «الأحد 13 ديسمبر 2026» — التاريخ التقويمي بتوقيت الرياض. */
export function briefDateLine(dateKey: string, withYear = true): string {
  const at = new Date(`${dateKey}T12:00:00+03:00`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "Asia/Riyadh",
  }).format(at);
}

export function briefWeekday(dateKey: string): string {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory", { weekday: "long", timeZone: "Asia/Riyadh" }).format(
    new Date(`${dateKey}T12:00:00+03:00`),
  );
}

export function greeting(now = new Date()): string {
  return briefHour(now) < 12 ? "صباح الخير" : "مساء الخير";
}

/** عدد الأخبار بصيغة عربية سليمة. */
export function countLabel(n: number): string {
  if (n === 1) return "خبر واحد";
  if (n === 2) return "خبران";
  if (n >= 3 && n <= 10) return `${n} أخبار`;
  return `${n} خبرًا`;
}

export function dayCount(n: number): string {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومان";
  if (n >= 3 && n <= 10) return `${n} أيام`;
  return `${n} يومًا`;
}

export function minutesShort(sec: number): string {
  return `${Math.max(1, Math.round(sec / 60))} د`;
}

/** «18 خبرًا جديدًا» / «3 أخبار جديدة» / «خبر واحد جديد». */
export function newCountLabel(n: number): string {
  if (n === 1) return "خبر واحد جديد";
  if (n === 2) return "خبران جديدان";
  if (n >= 3 && n <= 10) return `${n} أخبار جديدة`;
  return `${n} خبرًا جديدًا`;
}
