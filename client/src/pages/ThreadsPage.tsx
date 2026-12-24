/** أرشيف «سلاسل سبق» /threads — يطابق اللوحة المعتمدة (artifact SjZ69u24dhUeZTLNWLRqW2). */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { partsText, videosText, type ThreadSeriesList } from "@shared/threadSeries";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import {
  Cover,
  Filmstrip,
  MediaChip,
  PlayGlyph,
  RAWI_IMAGE,
  ResumeBar,
  SeriesCard,
} from "@/components/threads/ThreadBits";
import { useCanonical } from "@/hooks/useCanonical";
import { useThreadStore } from "@/lib/threadProgress";

const ALL = "الكل";
const SAVED = "المحفوظة";

export default function ThreadsPage() {
  const { data, isLoading, isError, refetch } = useQuery<ThreadSeriesList | null>({ queryKey: ["/api/threads"] });
  const items = useMemo(() => (Array.isArray(data?.items) ? data.items : []), [data]);
  const lead = data?.lead ?? null;
  const store = useThreadStore();
  const [picked, setPicked] = useState(ALL);

  useCanonical("https://sabq.org/threads");
  useEffect(() => { document.title = "سلاسل سبق"; }, []);

  const saved = items.filter((s) => store.saved.includes(s.slug));
  const topics = [...new Set(items.flatMap((s) => (s.topic ? [s.topic] : [])))];
  const filters = [ALL, ...topics, ...(saved.length ? [SAVED] : [])];
  const showFilters = topics.length > 1 || saved.length > 0;
  const active = filters.includes(picked) ? picked : ALL;
  // المتصدرة معروضة أعلى الصفحة، فلا تتكرر في «الكل».
  const shown = active === SAVED ? saved
    : active === ALL ? items.filter((s) => s.slug !== lead?.slug)
    : items.filter((s) => s.topic === active);

  const resume = items
    .flatMap((s) => {
      const entry = store.progress[s.slug];
      return entry && entry.done > 0 && entry.done < s.parts
        ? [{ slug: s.slug, entry: { ...entry, title: s.title, total: s.parts } }]
        : [];
    })
    .sort((a, b) => b.entry.at - a.entry.at)[0];

  return (
    <div className="th-page" dir="rtl">
      <Header />
      {isLoading && <div className="th-loading" role="status" aria-label="جارٍ تحميل السلاسل" />}
      {!isLoading && !lead && (
        <main className="th-empty">
          <img src={RAWI_IMAGE} alt="راوي، بوت السلاسل" />
          <h1>سلاسل سبق</h1>
          {isError
            ? <><p>تعذر تحميل السلاسل</p><button type="button" className="th-btn" onClick={() => void refetch()}>حاول مرة أخرى</button></>
            : <p>أول سلسلة في الطريق إليك</p>}
        </main>
      )}
      {lead && (
        <>
          <section className="th-hero">
            <Cover src={lead.coverUrl} eager />
            <div className="in">
              <div>
                <p>
                  <span>سلاسل سبق</span>
                  <span className="wide"> · {partsText(lead.parts)}{lead.videos ? `، منها ${videosText(lead.videos)}` : ""}</span>
                </p>
                <h1>{lead.title}</h1>
              </div>
              <Link href={`/threads/${lead.slug}`} className="th-btn" data-testid="link-thread-lead"><PlayGlyph />شاهد السلسلة</Link>
            </div>
            <Link href={`/threads/${lead.slug}`} className="cover-link" aria-label={`شاهد ${lead.title}`}>
              <MediaChip>{lead.videos ? `شاهد · ${videosText(lead.videos)}` : "شاهد"}</MediaChip>
            </Link>
          </section>
          <Filmstrip slug={lead.slug} film={lead.film} />
          <main className="th-main">
            {resume && <ResumeBar {...resume} />}
            {(shown.length > 0 || showFilters) && (
              <>
                <div className="th-head">
                  <h2>كل السلاسل</h2>
                  {showFilters && (
                    <div className="th-filters">
                      {filters.map((f) => (
                        <button key={f} type="button" aria-pressed={f === active} onClick={() => setPicked(f)}>{f}</button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="th-grid">{shown.map((s) => <SeriesCard key={s.slug} series={s} />)}</div>
              </>
            )}
          </main>
        </>
      )}
      <Footer />
    </div>
  );
}
