/**
 * قطع صغيرة لوجه الوكالة في بوابة الناشرين (تصور 2026-12-15).
 */
import { useState } from "react";

/** اسم الشهر الميلادي بالعربية من «YYYY-MM». */
export function monthName(ym: string): string {
  const d = new Date(`${ym}-01T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return ym;
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { month: "long", timeZone: "UTC" }).format(d);
}

/** «6 ديسمبر · 11:26 م» بأرقام لاتينية وتوقيت الرياض. */
export function shortDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { day: "numeric", month: "long", timeZone: "Asia/Riyadh" }).format(d);
  const time = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Riyadh" }).format(d);
  return `${day} · ${time}`;
}

/** «2027/01/18» بأرقام لاتينية. */
export function slashDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const p = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Riyadh" }).format(d);
  return p.replace(/-/g, "/");
}

/** «صباح الخير» أو «مساء الخير» بتوقيت الرياض. */
export function greetingWord(): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Riyadh" }).format(new Date()));
  return h >= 4 && h < 12 ? "صباح الخير" : "مساء الخير";
}

/** صورة مصغرة للخبر، أو مربع هادئ إن لم توجد. */
export function Thumb({ src, size }: { src?: string | null; size?: { w: number; h: number } }) {
  const [failed, setFailed] = useState(false);
  const style = size ? { width: size.w, height: size.h } : undefined;
  if (!src || failed) return <div className="pp-thumb" style={style} aria-hidden="true" />;
  return <img className="pp-thumb" src={src} alt="" style={style} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

/** «10.5×» من نسبة المقارنة بالمعتاد. */
export function ratioText(ratio: number): string {
  return `${ratio.toLocaleString("en-US", { maximumFractionDigits: 1 })}×`;
}

export const days = (n: number) => `${n} ${n >= 3 && n <= 10 ? "أيام" : n === 1 ? "يوم" : "يومًا"}`;
