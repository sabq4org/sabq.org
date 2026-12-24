/**
 * السلسلة من الداخل /threads/:slug — مشغّل واحد يمر على الأجزاء، وراوي يقف عند مكان القارئ.
 * يطابق اللوحتين المعتمدتين «Series» و«MobileSeries» (artifact SjZ69u24dhUeZTLNWLRqW2).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bookmark, ChevronRight, Share } from "lucide-react";
import { Link, useParams, useSearch } from "wouter";
import {
  formatClock,
  stillSeconds,
  type ThreadPublicPart,
  type ThreadSeriesView,
} from "@shared/threadSeries";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { PlayGlyph, RAWI_IMAGE } from "@/components/threads/ThreadBits";
import { useIsMobile } from "@/hooks/use-mobile";
import { useToast } from "@/hooks/use-toast";
import { useCanonical } from "@/hooks/useCanonical";
import { recordThreadProgress, toggleThreadSaved, useThreadStore } from "@/lib/threadProgress";
import NotFound from "@/pages/not-found";

const TICK_MS = 100;

function PauseGlyph() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.5 6v12M15.5 6v12" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  );
}

/** الملء يقص الأطراف؛ مقبول حين يقترب شكل الوسيط من شكل المسرح، وإلا يظهر كاملًا. */
function fillsStage(part: ThreadPublicPart, stageRatio: number): boolean {
  if (!part.width || !part.height) return part.type !== "video";
  const relative = part.width / part.height / stageRatio;
  return part.type === "video" ? relative > 0.75 && relative < 1.35 : relative > 0.55 && relative < 2;
}

export default function ThreadSeriesPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { data, isLoading, isError, error, refetch } = useQuery<ThreadSeriesView | null>({ queryKey: [`/api/threads/${slug}`] });

  if (isLoading) return <div className="th-page" dir="rtl"><Header /><div className="th-loading" role="status" aria-label="جارٍ تحميل السلسلة" /></div>;
  // رسالة الخادم تصل بدل رمز الحالة.
  if (isError && !/404|غير موجودة/.test(String(error))) {
    return (
      <div className="th-page" dir="rtl">
        <Header />
        <main className="th-empty">
          <img src={RAWI_IMAGE} alt="" />
          <h1>تعذر تحميل السلسلة</h1>
          <button type="button" className="th-btn" onClick={() => void refetch()}>حاول مرة أخرى</button>
        </main>
      </div>
    );
  }
  if (!data?.partsList?.length) return <NotFound />;
  return <SeriesPlayer key={slug} series={data} />;
}

function SeriesPlayer({ series }: { series: ThreadSeriesView }) {
  const parts = series.partsList;
  const total = parts.length;
  const search = useSearch();
  const isMobile = useIsMobile();
  const { toast } = useToast();
  const store = useThreadStore();
  const saved = store.saved.includes(series.slug);

  const [index, setIndex] = useState(() => {
    const asked = Number(new URLSearchParams(search).get("part"));
    return Number.isInteger(asked) && asked >= 1 && asked <= total ? asked - 1 : 0;
  });
  const [playing, setPlaying] = useState(false);
  const [fraction, setFraction] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [videoStarted, setVideoStarted] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  const part = parts[index];
  const isVideo = part.type === "video" && Boolean(part.videoUrl);
  const seconds = isVideo ? duration ?? part.durationSec ?? 0 : stillSeconds(part.type);

  useCanonical(`https://sabq.org/threads/${series.slug}`);
  useEffect(() => { document.title = `${series.title} | سلاسل سبق`; }, [series.title]);

  const go = useCallback((next: number) => {
    const target = Math.max(0, Math.min(total - 1, next));
    setFraction(0);
    // اختيار الجزء الحالي يعيده من أوله: مصدر الفيديو لم يتبدّل، فلا نُخفيه خلف غلافه.
    if (target === index) {
      if (video.current) video.current.currentTime = 0;
      return;
    }
    setIndex(target);
    setDuration(null);
    setVideoStarted(false);
  }, [index, total]);

  const finishPart = useCallback(() => {
    if (index < total - 1) {
      go(index + 1);
      return;
    }
    setPlaying(false);
    setFraction(1);
    recordThreadProgress(series.slug, series.title, total, total);
  }, [go, index, series.slug, series.title, total]);

  // الوصول إلى جزء يعني إكمال ما قبله. الجزء الأخير بلا فيديو يكتمل برؤيته.
  useEffect(() => {
    const done = index === total - 1 && !isVideo ? total : index;
    recordThreadProgress(series.slug, series.title, done, total);
  }, [index, isVideo, series.slug, series.title, total]);

  // عنصر فيديو واحد يبدّل مصدره: سفاري يسمح له بمتابعة التشغيل بين الأجزاء بعد أول ضغطة.
  useEffect(() => {
    const el = video.current;
    if (!el || !isVideo) return;
    let stale = false;
    if (playing) {
      el.play().catch(() => { if (!stale) setPlaying(false); });
    } else {
      el.pause();
    }
    return () => { stale = true; };
  }, [playing, isVideo, index]);

  useEffect(() => {
    if (!playing || isVideo) return;
    const id = window.setInterval(() => {
      setFraction((f) => Math.min(1, f + TICK_MS / 1000 / seconds));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playing, isVideo, seconds]);

  useEffect(() => {
    if (playing && !isVideo && fraction >= 1) finishPart();
  }, [playing, isVideo, fraction, finishPart]);

  const toggle = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (index === total - 1 && fraction >= 1) go(0);
    setPlaying(true);
  };

  const share = async () => {
    const url = `https://sabq.org/threads/${series.slug}`;
    if (navigator.share) {
      await navigator.share({ title: series.title, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "نُسخ رابط السلسلة" });
    } catch {
      toast({ title: "تعذر نسخ الرابط", description: url, variant: "destructive" });
    }
  };

  const save = () => {
    toast({ title: toggleThreadSaved(series.slug) ? "حُفظت السلسلة على جهازك" : "أُزيلت من المحفوظة" });
  };

  const stageRatio = isMobile ? 0.92 : 1.5;
  const fill = fillsStage(part, stageRatio);
  const position = ((index + fraction) / total) * 100;

  const stage = (
    <div className={`th-stage${playing ? " playing" : ""}`} onClick={toggle}>
      {parts.map((p, i) => Math.abs(i - index) <= 1 && p.imageUrl && (
        <div key={p.id} className={`frame${i === index ? " on" : ""}`} aria-hidden={i !== index}>
          {!fillsStage(p, stageRatio) && <img className="back" src={p.thumbUrl ?? p.imageUrl} alt="" />}
          <img className={fillsStage(p, stageRatio) ? "fill" : "fit"} src={p.imageUrl} alt={i === index ? p.label : ""} />
        </div>
      ))}
      <video
        ref={video}
        className={fill ? "fill" : "fit"}
        style={{ opacity: isVideo && videoStarted ? 1 : 0 }}
        src={isVideo ? part.videoUrl ?? undefined : undefined}
        preload={isVideo ? "metadata" : "none"}
        playsInline
        aria-label={isVideo ? `فيديو: ${part.label}` : undefined}
        aria-hidden={!isVideo}
        onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
        onPlaying={() => setVideoStarted(true)}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (isVideo && el.duration > 0) setFraction(Math.min(1, el.currentTime / el.duration));
        }}
        onEnded={finishPart}
        onError={() => { if (isVideo) setPlaying(false); }}
      />
      {part.type === "none" && <p className="words">{part.text}</p>}
      <button
        type="button"
        className="play"
        aria-label={playing ? "إيقاف" : "تشغيل"}
        onClick={(e) => { e.stopPropagation(); toggle(); }}
        data-testid="button-thread-play"
      >
        <span className="k">{playing ? <><PauseGlyph />إيقاف</> : <><PlayGlyph size={22} />تشغيل</>}</span>
        <span className="t" dir={isVideo ? "ltr" : undefined}>
          {isVideo ? `${formatClock(seconds * fraction)} / ${formatClock(seconds)}` : part.type === "image" ? "صورة" : "نص"}
        </span>
      </button>
    </div>
  );

  const timeline = (
    <div className="th-line">
      <img src={RAWI_IMAGE} alt="راوي يقف عند مكانك في السلسلة" style={{ "--at": `${position}%` } as React.CSSProperties} />
      <div className={total > 9 ? "segs many" : "segs"}>
        {parts.map((p, i) => (
          <button
            key={p.id}
            type="button"
            aria-label={`الجزء ${i + 1}: ${p.label}`}
            aria-current={i === index ? "step" : undefined}
            onClick={() => go(i)}
          >
            <span className="bar"><i style={{ width: i < index ? "100%" : i === index ? `${fraction * 100}%` : "0%" }} /></span>
            <span className="n">{p.label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const source = (
    <p className="th-source">
      نُشرت على حساب {series.authorHandle.toLowerCase() === "sabqorg" ? "سبق" : <bdi dir="ltr">@{series.authorHandle}</bdi>} في إكس ·{" "}
      <a href={series.sourceUrl} target="_blank" rel="noopener noreferrer">افتح التغريدة الأصلية</a>
    </p>
  );

  const related = series.related.length > 0 && (
    <section className="th-related">
      <h2>اقرأ أيضًا في سبق</h2>
      <div>
        {series.related.map((a) => (
          <Link key={a.id} href={`/article/${a.slug}`}>
            {a.imageUrl && <img src={a.imageUrl} alt="" loading="lazy" />}
            {a.title}
          </Link>
        ))}
      </div>
    </section>
  );

  if (isMobile) {
    return (
      <div className="th-page th-phone" dir="rtl">
        <main>
          <div className="screen">
            <header>
              <Link href="/threads" aria-label="رجوع إلى السلاسل"><ChevronRight aria-hidden="true" /></Link>
              <h1>{series.title}</h1>
              <button type="button" aria-label="احفظ" aria-pressed={saved} onClick={save}><Bookmark aria-hidden="true" /></button>
              <button type="button" aria-label="شارك" onClick={() => void share()}><Share aria-hidden="true" /></button>
            </header>
            <div className="show">{stage}{timeline}</div>
            <div className="now" aria-live="polite">
              <strong>الجزء {index + 1} من {total} · {part.label}</strong>
              {part.type !== "none" && <p>{part.text}</p>}
            </div>
            <div className="moves">
              <button type="button" className="th-btn" disabled={index === total - 1} onClick={() => go(index + 1)}>الجزء التالي</button>
              <button type="button" className="soft" disabled={index === 0} onClick={() => go(index - 1)}>السابق</button>
            </div>
          </div>
          <div className="after">{source}{related}</div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="th-page" dir="rtl">
      <Header />
      <main className="th-series">
        <Link href="/threads" className="up">سلاسل سبق</Link>
        <div className="title">
          <h1>{series.title}</h1>
          <div className="acts">
            <button type="button" aria-pressed={saved} onClick={save}><Bookmark aria-hidden="true" />{saved ? "محفوظة" : "احفظ"}</button>
            <button type="button" onClick={() => void share()}><Share aria-hidden="true" />شارك</button>
          </div>
        </div>
        {series.intro && <p className="intro">{series.intro}</p>}
        <div className="cols">
          <div className="right">{stage}{timeline}</div>
          <ol>
            {parts.map((p, i) => (
              <li key={p.id}>
                <button type="button" className={i === index ? "on" : undefined} aria-current={i === index ? "step" : undefined} onClick={() => go(i)}>
                  <span className="h">
                    <span>{i + 1}. {p.label}</span>
                    <small>{p.type === "video" ? (p.durationSec ? formatClock(p.durationSec) : "فيديو") : p.type === "image" ? "صورة" : "نص"}</small>
                  </span>
                  {i === index && p.text && <span className="x">{p.text}</span>}
                </button>
              </li>
            ))}
            <li>{source}</li>
          </ol>
        </div>
        {related}
      </main>
      <Footer />
    </div>
  );
}
