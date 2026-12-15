/**
 * قطع بوابة الناشرين المشتركة بين وجه المسؤول ووجه الوكالة (تصور 2026-12-15).
 */
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GuideBot, type PortalBotKey, type PortalTip } from "./GuideBot";
import { PORTAL_CSS } from "./portalStyles";

/** يحقن أنماط البوابة مرة واحدة ويضع الجذر .pp حول المحتوى. */
export function PortalRoot({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`pp ${className}`} dir="rtl">
      <style>{PORTAL_CSS}</style>
      {children}
    </div>
  );
}

/**
 * صفحة فيها بطاقة رئيسية وبوت. البوت يُرسم داخل الصفحة لأن مكانه نسبي إليها.
 * `bot` اختياري: صفحة بلا بطاقة لا تحتاجه.
 */
export function PortalPage({
  bot,
  tips = [],
  pageKey,
  children,
}: {
  bot?: PortalBotKey;
  tips?: PortalTip[];
  pageKey: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="pp-page" ref={ref}>
      {children}
      {bot ? <GuideBot bot={bot} tips={tips} pageRef={ref} pageKey={pageKey} /> : null}
    </div>
  );
}

export function PortalHero({
  eyebrow,
  big,
  unit,
  say,
  extra,
  aside,
  compact = false,
  testId,
}: {
  eyebrow?: ReactNode;
  big: ReactNode;
  unit?: ReactNode;
  say?: ReactNode;
  extra?: ReactNode;
  aside?: ReactNode;
  compact?: boolean;
  testId?: string;
}) {
  return (
    <section className={`pp-hero${compact ? " compact" : ""}`} data-testid={testId}>
      <div className="pp-dock" data-pp-dock />
      <div style={{ minWidth: 0 }}>
        {eyebrow ? <div className="pp-eyebrow">{eyebrow}</div> : null}
        <div className="pp-big">
          <strong>{big}</strong>
          {unit ? <span>{unit}</span> : null}
        </div>
        {say ? <p className="pp-say">{say}</p> : null}
        {extra}
      </div>
      {aside ? <div className="pp-aside">{aside}</div> : null}
    </section>
  );
}

export function AsideRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="r">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

export function Num({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <span className="pp-num" style={style}>
      {children}
    </span>
  );
}

export function PageTop({
  crumb,
  title,
  sub,
  actions,
  titleTestId = "text-page-title",
}: {
  crumb?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  titleTestId?: string;
}) {
  return (
    <>
      {crumb ? <div className="pp-crumb">{crumb}</div> : null}
      <div className="pp-top">
        <div>
          <h1 className="pp-h1" data-testid={titleTestId}>
            {title}
          </h1>
          {sub ? <p className="pp-sub">{sub}</p> : null}
        </div>
        {actions ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div> : null}
      </div>
    </>
  );
}

export function Sec({ title, aside }: { title: ReactNode; aside?: ReactNode }) {
  return (
    <div className="pp-sec">
      <h3>{title}</h3>
      {typeof aside === "string" ? <small>{aside}</small> : aside}
    </div>
  );
}

/** خط نشاط صغير: أقدم يوم يمين واليوم يسار (اتجاه القراءة). */
export function Spark({ values, color = "#1E9BE6", deskOnly = true }: { values: number[]; color?: string; deskOnly?: boolean }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const w = 84;
  const h = 26;
  const step = w / (values.length - 1);
  const points = values.map((v, i) => `${(w - i * step).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(" ");
  return (
    <svg className={`pp-spark${deskOnly ? " desk" : ""}`} viewBox="0 0 84 26" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const MARK_TONES = ["c-b", "c-v", "c-g", "c-a", "c-r", "c-n"];

function initials(name: string) {
  const words = name
    .replace(/^(وكالة|شركة|مؤسسة|منصة)\s+/, "")
    .split(/\s+/)
    .filter(Boolean);
  return (words[0] ?? name).slice(0, 2);
}

/** شعار الوكالة أو حرفان من اسمها بلون ثابت مشتق من الاسم. */
export function AgencyMark({ name, logoUrl, size = 46 }: { name: string; logoUrl?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const tone = MARK_TONES[hash % MARK_TONES.length];
  const style = { width: size, height: size, borderRadius: size * 0.3, fontSize: size * 0.32 };
  if (logoUrl && !failed) {
    return (
      <div className="pp-logo" style={{ ...style, boxShadow: "inset 0 0 0 1px #EEF2F6", background: "#fff" }}>
        <img src={logoUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      </div>
    );
  }
  return (
    <div className={`pp-logo ${tone}`} style={style} aria-hidden="true">
      {initials(name)}
    </div>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  shown?: ReactNode;
  on?: boolean;
}

export function Bars({ data, height = 170 }: { data: BarDatum[]; height?: number }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="pp-bars" style={{ height }}>
      {data.map((d) => (
        <div key={d.label} className={`b${d.on ? " on" : ""}`}>
          <b className="pp-num">{d.shown ?? d.value}</b>
          <i style={{ height: `${(d.value / max) * 100}%` }} />
          <small>{d.label}</small>
        </div>
      ))}
    </div>
  );
}

export function Donut({ percent, color, soft }: { percent: number; color: string; soft: string }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="pp-donut" style={{ background: `conic-gradient(${color} ${p}%, ${soft} 0)` }}>
      <span className="pp-num">{p}%</span>
    </div>
  );
}

export function Chip({
  on,
  onClick,
  children,
  count,
  testId,
}: {
  on?: boolean;
  onClick?: () => void;
  children: ReactNode;
  count?: number | null;
  testId?: string;
}) {
  return (
    <button type="button" className={`pp-chip${on ? " on" : ""}`} onClick={onClick} data-testid={testId} aria-pressed={on}>
      {children}
      {count !== undefined && count !== null ? (
        <em className="pp-num">{count}</em>
      ) : null}
    </button>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  testId,
  width,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  testId?: string;
  width?: number | string;
}) {
  return (
    <label className="pp-search" style={width ? { width } : undefined}>
      <svg className="pp-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4-4" />
      </svg>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} data-testid={testId} />
    </label>
  );
}

/** «منذ 3 س» قصيرة لبطاقات الانتظار، مع نبرة لونية بحسب العمر. */
export function waitAge(iso: string | null | undefined): { text: string; tone: string } {
  if (!iso) return { text: "—", tone: "t-n" };
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  const tone = mins >= 120 ? "t-r" : mins >= 45 ? "t-a" : "t-g";
  if (mins < 60) return { text: `منذ ${mins} د`, tone };
  const hours = Math.round(mins / 60);
  if (hours < 48) return { text: `منذ ${hours} س`, tone };
  const d = Math.round(hours / 24);
  const unit = d === 2 ? "يومين" : d <= 10 ? `${d} أيام` : `${d} يومًا`;
  return { text: `منذ ${unit}`, tone };
}

/** «الثلاثاء 15 ديسمبر 2026» بتقويم ميلادي وأرقام لاتينية. */
export function todayLong(): string {
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
}
