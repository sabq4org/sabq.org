// تنسيق الوقت والأرقام في مكتب الويب: أرقام لاتينية وتقويم ميلادي بتوقيت الجهاز
// (قاعدة لوحة التحكم منذ #2230).

const LOCALE = "ar-u-nu-latn-ca-gregory";

const clockFmt = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit", hour12: false });
const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" });
const shortFmt = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

function toDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function clock(iso: string | null | undefined): string {
  const d = toDate(iso);
  return d ? clockFmt.format(d) : "";
}

export function dayLabel(d: Date): string {
  return dayFmt.format(d);
}

/** «الآن» · «قبل 5 د» · «14:20» اليوم · «3 ديسمبر 14:20» لغيره. */
export function when(iso: string | null | undefined, now: Date = new Date()): string {
  const d = toDate(iso);
  if (!d) return "";
  const diff = now.getTime() - d.getTime();
  if (diff >= 0 && diff < 60_000) return "الآن";
  if (diff >= 0 && diff < 60 * 60_000) return `قبل ${Math.round(diff / 60_000)} د`;
  if (d.toDateString() === now.toDateString()) return clockFmt.format(d);
  return shortFmt.format(d);
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  return h >= 4 && h < 12 ? "صباح الخير" : "مساء الخير";
}

/** قيمة حقل datetime-local من ISO (بتوقيت الجهاز). */
export function toLocalInput(iso: string | null | undefined): string {
  const d = toDate(iso) ?? new Date(Date.now() + 60 * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** ISO مع المنطقة من حقل datetime-local، أو null إن كان فارغًا أو غير صالح. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function money(value: number | null | undefined, unit = "usd"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (unit === "characters") return `${Math.round(value).toLocaleString("en-US")} حرف`;
  const sym = unit === "cny" ? "¥" : "$";
  return `${sym}${value.toLocaleString("en-US", { maximumFractionDigits: value < 100 ? 2 : 0 })}`;
}

export function pad2(n: number): string {
  return String(Math.max(0, n)).padStart(2, "0");
}

/** نص صافٍ من HTML لعرض مقتطف. */
export function plain(html: string | null | undefined, max = 220): string {
  if (!html) return "";
  const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
