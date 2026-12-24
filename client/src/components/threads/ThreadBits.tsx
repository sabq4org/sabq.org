import { Link } from "wouter";
import {
  mediaChipText,
  partsText,
  type ThreadFilmFrame,
  type ThreadSeriesCard,
} from "@shared/threadSeries";
import { doneParts, useThreadStore, type ThreadProgress } from "@/lib/threadProgress";
import "@/styles/threads.css";

export const RAWI_IMAGE = "/desk-assets/mascots/sprig.webp";

export function PlayGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5.2v13.6L19 12z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** خيط السلسلة: قطعة لكل جزء، والمقروء بالأزرق. */
export function ThreadMeter({ total, done }: { total: number; done: number }) {
  return (
    <span className="th-meter" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? "on" : undefined} />)}
    </span>
  );
}

export function MediaChip({ children }: { children: React.ReactNode }) {
  return <span className="th-chip"><PlayGlyph size={16} />{children}</span>;
}

export function Cover({ src, eager = false }: { src: string | null; eager?: boolean }) {
  return src
    ? <img src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async" />
    : <span className="th-nocover"><img src={RAWI_IMAGE} alt="" loading="lazy" /></span>;
}

function dayText(iso: string): string {
  const date = new Date(iso);
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    timeZone: "Asia/Riyadh",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);
}

export function SeriesCard({ series, variant }: { series: ThreadSeriesCard; variant?: "mini" }) {
  const store = useThreadStore();
  const done = doneParts(store, series.slug, series.parts);
  const state = done >= series.parts ? "قرأتها كاملة" : done ? `وصلت إلى الجزء ${done}` : partsText(series.parts);
  return (
    <Link href={`/threads/${series.slug}`} className={`th-card${variant ? ` ${variant}` : ""}`}>
      <span className="th-pic"><Cover src={series.coverUrl} /><MediaChip>{mediaChipText(series)}</MediaChip></span>
      <ThreadMeter total={series.parts} done={done} />
      <h3>{series.title}</h3>
      <p>{[series.topic, state, dayText(series.publishedAt)].filter(Boolean).join(" · ")}</p>
    </Link>
  );
}

/** لقطات أجزاء السلسلة المتصدرة، كل لقطة تفتح جزءها. */
export function Filmstrip({ slug, film }: { slug: string; film: ThreadFilmFrame[] }) {
  return (
    <div className="th-film">
      {film.map((frame, i) => (
        <Link key={i} href={`/threads/${slug}?part=${i + 1}`} aria-label={`الجزء ${i + 1}: ${frame.label}`}>
          <span><Cover src={frame.thumbUrl} /></span>
          <b>{frame.label}</b>
        </Link>
      ))}
    </div>
  );
}

function whenText(at: number): string {
  const day = (ms: number) => Math.floor((ms + 3 * 3600_000) / 86_400_000);
  const days = day(Date.now()) - day(at);
  if (days <= 0) return "اليوم";
  if (days === 1) return "أمس";
  if (days === 2) return "أول أمس";
  return days <= 10 ? `قبل ${days} أيام` : `قبل ${days} يومًا`;
}

export function ResumeBar({ slug, entry }: { slug: string; entry: ThreadProgress }) {
  const left = entry.total - entry.done;
  const leftText = left === 1 ? "وبقي لك جزء واحد" : left === 2 ? "وبقي لك جزآن" : `وبقي لك ${partsText(left)}`;
  return (
    <Link href={`/threads/${slug}?part=${entry.done + 1}`} className="th-resume" data-testid="link-thread-resume">
      <img src={RAWI_IMAGE} alt="راوي، بوت السلاسل" />
      <span className="body">
        <strong>أكمل «{entry.title}» من الجزء {entry.done + 1}</strong>
        <small>راوي حفظ مكانك {whenText(entry.at)}، {leftText}</small>
        <ThreadMeter total={entry.total} done={entry.done} />
      </span>
      <span className="go">أكمل</span>
    </Link>
  );
}
