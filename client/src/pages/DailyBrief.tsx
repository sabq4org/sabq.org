// «يومك في سبق» (/daily-brief): موجز أخبار اليوم لكل الزوار.
// البيانات من GET /api/daily-brief/today (مخزنة، بلا نماذج ذكاء). ما يخص القارئ
// (زيارته الأخيرة، ما قرأه، سلسلة أيامه) محفوظ على جهازه فقط.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Headphones, Play, RefreshCw } from "lucide-react";

import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { BriefStoryMode } from "@/components/daily-brief/BriefStoryMode";
import { BriefHourStrip } from "@/components/daily-brief/BriefHourStrip";
import {
  MULIM_IMAGE,
  briefDateLine,
  briefTime,
  briefWeekday,
  countLabel,
  dayCount,
  greeting,
  minutesShort,
  newCountLabel,
} from "@/components/daily-brief/briefText";
import { audioBulletinPlayer, useAudioBulletinPlayer, type AudioBulletin } from "@/lib/audioBulletinPlayer";
import { doneDays, markDayDone, markSeen, readArticleIds, takePreviousVisit } from "@/lib/dailyBriefLocal";
import { type BriefArticle, type DailyBriefPayload, riyadhDateKey, streakLength } from "@shared/dailyBrief";

type Fixture = {
  id: number;
  status: { label: string; live: boolean; finished: boolean };
  round?: string | null;
  home: { name: string };
  away: { name: string };
  goals: { home: number | null; away: number | null };
  competition?: string | null;
};

const CARD = "rounded-[22px] bg-white shadow-[0_1px_2px_rgba(27,43,58,0.06)]";
const MISSED_STEP = 5;

function BriefStyles() {
  return (
    <style>{`
@keyframes brief-bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-10px) rotate(2deg)}}
@keyframes brief-shadow{0%,100%{transform:scaleX(1);opacity:.35}50%{transform:scaleX(.8);opacity:.2}}
@keyframes brief-pop{0%{opacity:0;transform:translateY(6px) scale(.96)}100%{opacity:1;transform:none}}
@keyframes brief-rise{0%{opacity:0;transform:translateY(14px)}100%{opacity:1;transform:none}}
@keyframes brief-pulse{0%,100%{box-shadow:0 0 0 0 rgba(30,155,230,.45)}70%{box-shadow:0 0 0 10px rgba(30,155,230,0)}}
@keyframes brief-shimmer{0%{background-position:100% 0}100%{background-position:-100% 0}}
.brief-bot{animation:brief-bob 3.2s ease-in-out infinite}
.brief-botshadow{animation:brief-shadow 3.2s ease-in-out infinite}
.brief-bubble{animation:brief-pop .6s .3s both}
.brief-rise{animation:brief-rise .45s ease-out both}
.brief-now{animation:brief-pulse 2s infinite}
.brief-sk{background:linear-gradient(90deg,#EAF0F6 0%,#F6F9FC 50%,#EAF0F6 100%);background-size:200% 100%;animation:brief-shimmer 1.4s linear infinite;border-radius:10px}
.brief-row:hover{background:#F7FAFD}
@media (prefers-reduced-motion:reduce){.brief-bot,.brief-botshadow,.brief-bubble,.brief-rise,.brief-now,.brief-sk{animation:none}}
`}</style>
  );
}

function Pill({ children, tone = "blue" }: { children: React.ReactNode; tone?: "blue" | "amber" }) {
  return (
    <span
      className={
        tone === "amber"
          ? "rounded-full bg-[#FFF6E5] px-2.5 py-1 text-xs text-[#946000]"
          : "rounded-full bg-[#E6F4FD] px-2.5 py-1 text-xs text-[#0B6FA8]"
      }
    >
      {children}
    </span>
  );
}

function scoreLine(f: Fixture): string {
  // أزواج النتائج LTR: هدف الضيف يسارًا وهدف المضيف يمينًا بجوار اسمه.
  return `${f.goals.away ?? 0} - ${f.goals.home ?? 0}`;
}

function StorySection({ story }: { story: NonNullable<DailyBriefPayload["story"]> }) {
  return (
    <section className={`${CARD} px-[22px] py-5`} data-testid="brief-story">
      <div className="text-[13px] text-[#55667A]">قصة تتطور اليوم</div>
      <div className="mb-3.5 mt-0.5 text-lg font-bold">
        {story.title} <span className="text-sm font-normal text-[#55667A]">· {story.updates.length} تحديثات</span>
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        {story.updates.map((u, i) => (
          <li key={u.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`mt-1.5 h-3 w-3 rounded-full border-2 border-white shadow-[0_0_0_1px_#BFE0F6] ${i === 0 ? "brief-now" : ""}`}
                style={{ background: i < 2 ? "#1E9BE6" : "#BFE0F6" }}
              />
              <span className="w-0.5 flex-1 bg-[#E1ECF5]" />
            </div>
            <Link href={u.url} className="pb-3.5 text-[#1B2B3A] hover:text-[#0B6FA8]">
              <div className="text-right text-xs text-[#617183]" dir="ltr">{briefTime(u.publishedAt)}</div>
              <div className="text-sm leading-[1.6]">{u.title}</div>
            </Link>
          </li>
        ))}
      </ol>
      <Link href={story.url} className="text-sm font-semibold text-[#0B6FA8] hover:text-[#08557F]">تابع القصة كاملة</Link>
    </section>
  );
}

function ScoresSection({ fixtures }: { fixtures: Fixture[] }) {
  const evening = new Date().getHours() >= 18;
  return (
    <section className={`${CARD} px-[22px] py-5`} data-testid="brief-scores">
      <div className="text-[13px] text-[#55667A]">نتائج اليوم</div>
      <div className="mb-2 mt-0.5 text-lg font-bold">{evening ? "ملاعب الليلة" : "ملاعب اليوم"}</div>
      {fixtures.map((f) => (
        <div key={f.id} className="border-t border-[#EEF2F6] py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex-1 text-sm font-semibold">{f.home.name}</span>
            <span className="rounded-[10px] bg-[#F4F7FB] px-3 py-1 text-lg font-bold tabular-nums" dir="ltr">{scoreLine(f)}</span>
            <span className="flex-1 text-left text-sm">{f.away.name}</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#617183]">
            {f.status.live ? <span className="brief-now inline-block h-2 w-2 rounded-full bg-[#1E9BE6]" aria-hidden="true" /> : null}
            {[f.status.live ? `مباشر · ${f.status.label}` : null, f.competition, f.round].filter(Boolean).join(" · ")}
          </div>
        </div>
      ))}
    </section>
  );
}

function StreakCard({ streak, readTop, topCount, doneToday, finish }: { streak: number; readTop: number; topCount: number; doneToday: boolean; finish?: boolean }) {
  const title = finish ? "وصلت لنهاية موجز اليوم" : streak > 0 ? `${dayCount(streak)} متتالية` : "ابدأ سلسلتك";
  const body = doneToday
    ? `أكملت أهم ${topCount} اليوم${streak > 1 ? `، وسلسلتك ${dayCount(streak)}` : ""}. أراك غدًا بموجز جديد.`
    : streak > 0
      ? `${finish ? `${dayCount(streak)} متتالية. ` : `تابعت الموجز ${dayCount(streak)}. `}أكمل أهم ${topCount} لتحافظ على السلسلة${finish ? "، وأراك صباح الغد بموجز جديد" : ""}.`
      : `أكمل أهم ${topCount} اليوم لتبدأ سلسلة أيامك.`;
  return (
    <section className="flex items-center gap-3.5 rounded-[22px] bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE] p-[22px]" data-testid="brief-streak">
      <img src={MULIM_IMAGE} alt="" className="brief-bot h-[72px] w-[72px] shrink-0 object-contain" />
      <div className="flex flex-col gap-1.5">
        <div className="text-base font-bold">{title}</div>
        <div className="text-[13px] leading-[1.7] text-[#3A4B5E]">{body}</div>
        <div className="flex gap-1.5" aria-label={`قرأت ${readTop} من ${topCount}`}>
          {Array.from({ length: topCount }, (_, i) => (
            <span key={i} className="h-1.5 w-7 rounded-[3px]" style={{ background: i < readTop ? "#1E9BE6" : "#FFFFFF" }} />
          ))}
        </div>
      </div>
    </section>
  );
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-[22px]" aria-busy="true" aria-label="جارٍ تجهيز الموجز">
      <div className="brief-sk h-[230px] !rounded-[28px]" />
      <div className="brief-sk h-[170px] !rounded-[22px]" />
      <div className="flex flex-wrap gap-[22px]">
        <div className="brief-sk h-[420px] min-w-0 flex-[999_1_640px] !rounded-[22px]" />
        <div className="brief-sk h-[420px] min-w-0 flex-[1_1_320px] !rounded-[22px]" />
      </div>
    </div>
  );
}

export default function DailyBrief() {
  const { data: user } = useQuery<{ id: string; name?: string; email?: string; role?: string; profileImageUrl?: string | null } | null>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });
  const { data: brief, isLoading, isError, refetch, isFetching } = useQuery<DailyBriefPayload | null>({
    queryKey: ["/api/daily-brief/today"],
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
  });
  const { data: bulletinData } = useQuery<{ bulletin: AudioBulletin | null } | null>({
    queryKey: ["/api/audio-bulletin/current"],
    staleTime: 60_000,
  });
  const { data: sportsData } = useQuery<{ today?: Fixture[] } | null>({
    queryKey: ["/api/sports/today"],
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
  });
  const player = useAudioBulletinPlayer();

  const [lastVisit] = useState<number | null>(() => takePreviousVisit());
  const [readIds, setReadIds] = useState<Set<string>>(() => readArticleIds());
  const [days, setDays] = useState<string[]>(() => doneDays());
  const [section, setSection] = useState<string>("all");
  const [missedShown, setMissedShown] = useState(MISSED_STEP);
  const [storyOpen, setStoryOpen] = useState(false);

  useEffect(() => {
    // يعود القارئ من خبر فتحه: حدّث علامات القراءة.
    const refresh = () => setReadIds(readArticleIds());
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const articles: BriefArticle[] = useMemo(() => (Array.isArray(brief?.articles) ? brief!.articles : []), [brief]);
  const byId = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);
  const top = useMemo(
    () => (Array.isArray(brief?.top) ? brief!.top : []).map((id) => byId.get(id)).filter((a): a is BriefArticle => Boolean(a)),
    [brief, byId],
  );
  const storyIds = useMemo(() => new Set((brief?.story?.updates ?? []).map((u) => u.id)), [brief]);
  const isToday = brief?.mode !== "yesterday";
  const todayKey = riyadhDateKey(new Date());

  // «منذ زيارتك»: بعد الزيارة السابقة إن كانت داخل يوم الموجز، وإلا كل الأخبار.
  const sinceVisit = useMemo(() => {
    if (!isToday || lastVisit === null) return articles;
    const after = articles.filter((a) => Date.parse(a.publishedAt) > lastVisit);
    return after.length === articles.length ? articles : after;
  }, [articles, isToday, lastVisit]);
  const visitInsideDay = isToday && lastVisit !== null && sinceVisit.length < articles.length;

  const sections = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const a of sinceVisit) {
      if (!a.section) continue;
      const cur = counts.get(a.section.slug) ?? { name: a.section.name, count: 0 };
      cur.count += 1;
      counts.set(a.section.slug, cur);
    }
    return [...counts.entries()].map(([slug, v]) => ({ slug, ...v })).sort((a, b) => b.count - a.count);
  }, [sinceVisit]);
  const topIds = useMemo(() => new Set(top.map((a) => a.id)), [top]);
  const missedAll = useMemo(
    () => sinceVisit.filter((a) => !topIds.has(a.id) && (section === "all" || a.section?.slug === section)),
    [sinceVisit, topIds, section],
  );

  const readTop = top.filter((a) => readIds.has(a.id)).length;
  const doneToday = isToday && top.length > 0 && readTop === top.length;
  useEffect(() => {
    if (doneToday) setDays(markDayDone(todayKey));
  }, [doneToday, todayKey]);
  const streak = streakLength(days, todayKey);

  const onSeen = useCallback((id: string) => {
    markSeen(id);
    setReadIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);

  const fixtures = useMemo(() => {
    const list = Array.isArray(sportsData?.today) ? sportsData!.today : [];
    return list.filter((f) => f.status?.finished || f.status?.live).slice(0, 4);
  }, [sportsData]);

  const bulletin = bulletinData?.bulletin ?? null;
  const bulletinPlaying = Boolean(bulletin && player.bulletinId === bulletin.id && player.playing);

  const total = articles.length;
  const firstTop = top[0];
  const restTop = top.slice(1);

  const heroText = (() => {
    if (!brief) return null;
    if (!isToday) {
      const soFar = brief.todaySoFar?.length ?? 0;
      return (
        <>
          {soFar > 0 ? `نُشر ${countLabel(soFar)} حتى الآن.` : "لم يُنشر خبر بعد."} هذا موجز أمس {briefWeekday(brief.date)} لتبدأ منه.
        </>
      );
    }
    if (total === 0) return <>لم يُنشر خبر بعد اليوم. نعود إليك مع أول خبر.</>;
    if (!visitInsideDay) {
      return (
        <>
          {lastVisit === null || lastVisit < Date.parse(`${brief.date}T00:00:00+03:00`) ? "أول زيارة لك اليوم؟ " : ""}
          نُشر اليوم <b className="text-[#1B2B3A]">{countLabel(total)}</b>. اخترنا لك أهم {top.length}.
        </>
      );
    }
    return (
      <>
        نُشر اليوم <b className="text-[#1B2B3A]">{countLabel(total)}</b>. اخترنا لك أهم {top.length}، و
        <b className="text-[#1E9BE6]">{newCountLabel(sinceVisit.length)}</b> منذ زيارتك الأخيرة الساعة {briefTime(lastVisit!)}.
      </>
    );
  })();

  return (
    <>
      <Header user={user ?? undefined} />
      <BriefStyles />
      <main className="min-h-screen bg-[#F4F7FB] text-[#1B2B3A]" dir="rtl" data-testid="page-daily-brief">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-[18px] px-3.5 pb-16 pt-5 sm:gap-[22px] sm:px-6 sm:pt-7">
          {isLoading ? (
            <LoadingState />
          ) : isError || !brief ? (
            <section className={`${CARD} flex flex-col items-center gap-3 p-10 text-center`}>
              <img src={MULIM_IMAGE} alt="" className="h-24 w-24 object-contain" />
              <div className="text-lg font-bold">تعذر تجهيز الموجز الآن</div>
              <button type="button" onClick={() => refetch()} className="rounded-full bg-[#1E9BE6] px-5 py-2.5 font-semibold text-white">
                حاول مرة أخرى
              </button>
            </section>
          ) : (
            <>
              {/* البطل + مُلِمّ */}
              <section className="relative flex flex-wrap items-center gap-6 overflow-hidden rounded-[28px] border border-white bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE] px-5 py-6 sm:gap-8 sm:px-11 sm:py-10">
                <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-3 sm:gap-3.5">
                  <img src={MULIM_IMAGE} alt="مُلِمّ، بوت الموجز" className="brief-bot h-[72px] w-[72px] object-contain sm:hidden" />
                  <div className="text-[13px] text-[#55667A]">
                    {briefDateLine(isToday ? brief.date : todayKey)} · {greeting()}
                  </div>
                  <h1 className="m-0 text-[28px] font-bold leading-[1.3] sm:text-[44px] sm:leading-[1.25]">
                    {isToday ? "يومك في سبق، بخمس دقائق" : "اليوم بدأ للتو"}
                  </h1>
                  <p className="m-0 text-[15px] leading-[1.8] text-[#3A4B5E] sm:text-[17px]">{heroText}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                    {top.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setStoryOpen(true)}
                        className="inline-flex items-center gap-2 rounded-full bg-[#1E9BE6] px-[22px] py-3 text-[15px] font-semibold text-white shadow-[0_6px_16px_rgba(30,155,230,0.3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B2B3A]"
                        data-testid="button-start-brief"
                      >
                        <Play className="h-4 w-4 rotate-180 fill-current" aria-hidden="true" />
                        {isToday ? "ابدأ الموجز" : "ابدأ موجز أمس"}
                      </button>
                    ) : null}
                    {bulletin ? (
                      <button
                        type="button"
                        onClick={() => audioBulletinPlayer.toggle(bulletin)}
                        className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[15px] font-semibold text-[#0B6FA8]"
                        data-testid="button-brief-audio"
                      >
                        <Headphones className="h-4 w-4" aria-hidden="true" />
                        {bulletinPlaying ? "إيقاف النشرة" : `استمع لنشرة سبق · ${minutesShort(bulletin.durationSec)}`}
                      </button>
                    ) : null}
                    <span className="ms-1.5 inline-flex items-center gap-1.5 text-[13px] text-[#55667A]">
                      يُحدَّث تلقائيًا · آخر تحديث <span dir="ltr">{briefTime(brief.generatedAt)}</span>
                      <button type="button" onClick={() => refetch()} aria-label="تحديث الموجز" className="rounded-full p-1 hover:bg-white/70">
                        <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
                      </button>
                    </span>
                  </div>
                </div>
                <div className="relative hidden flex-[1_1_280px] flex-col items-center gap-1.5 sm:flex">
                  <div className="brief-bubble max-w-[260px] rounded-[20px_20px_6px_20px] bg-white px-[18px] py-3.5 text-sm leading-[1.7] shadow-[0_8px_24px_rgba(27,43,58,0.08)]">
                    أنا <b>مُلِمّ</b>. أرتّب لك يومك من أخبار سبق المنشورة فقط، ولا أكتب شيئًا من عندي.
                  </div>
                  <img src={MULIM_IMAGE} alt="مُلِمّ، بوت الموجز" className="brief-bot h-[150px] w-[150px] object-contain" />
                  <div className="brief-botshadow h-2.5 w-[90px] rounded-[50%] bg-[#9FB4C8]" />
                </div>
              </section>

              {!isToday && (brief.todaySoFar?.length ?? 0) > 0 ? (
                <section className={`${CARD} overflow-hidden`} data-testid="brief-today-so-far">
                  <div className="px-[22px] pt-4 text-[13px] text-[#55667A]">جديد اليوم</div>
                  {brief.todaySoFar.map((a) => (
                    <Link key={a.id} href={a.url} className="brief-row flex items-baseline gap-3.5 border-t border-[#EEF2F6] px-[22px] py-3.5 text-[#1B2B3A] first:border-t-0">
                      <span className="min-w-[44px] text-[13px] text-[#617183]" dir="ltr">{briefTime(a.publishedAt)}</span>
                      <span className="flex-1 text-[15px] leading-[1.6]">{a.title}</span>
                    </Link>
                  ))}
                </section>
              ) : null}

              {total > 0 ? <BriefHourStrip articles={articles} lastVisit={visitInsideDay ? lastVisit : null} /> : null}

              {total > 0 ? (
                <div className="flex flex-wrap items-start gap-[18px] sm:gap-[22px]">
                  <section className="flex min-w-0 flex-[999_1_640px] flex-col gap-3">
                    <div className="flex items-baseline justify-between">
                      <h2 className="m-0 text-[22px] font-bold">{isToday ? "الأهم الآن" : `موجز أمس · أهم ${top.length}`}</h2>
                      <span className="text-[13px] text-[#55667A]">قرأت {readTop} من {top.length}</span>
                    </div>

                    {firstTop ? (
                      <article className={`${CARD} flex flex-wrap overflow-hidden`} data-testid="brief-top-1">
                        {firstTop.imageUrl ? (
                          <img src={firstTop.imageUrl} alt="" className="max-h-[300px] min-h-[200px] w-full flex-[1_1_300px] object-cover sm:min-h-[260px]" />
                        ) : null}
                        <div className="flex flex-[1_1_320px] flex-col gap-2.5 px-5 py-5 sm:px-[26px] sm:py-6">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-[44px] font-bold leading-none" style={{ color: readIds.has(firstTop.id) ? "#9FB4C8" : "#1E9BE6" }}>1</span>
                            <Pill>{[firstTop.section?.name, briefTime(firstTop.publishedAt), readIds.has(firstTop.id) ? "قرأته" : null].filter(Boolean).join(" · ")}</Pill>
                            {storyIds.has(firstTop.id) && brief.story ? <Pill tone="amber">قصة تتطور · {brief.story.updates.length} تحديثات</Pill> : null}
                          </div>
                          <h3 className="m-0 text-[20px] font-bold leading-[1.5] sm:text-[22px]" style={{ color: readIds.has(firstTop.id) ? "#7A8A9B" : undefined }}>
                            <Link href={firstTop.url} className="text-inherit hover:text-[#0B6FA8]">{firstTop.title}</Link>
                          </h3>
                          {firstTop.summary ? <p className="m-0 text-[15px] leading-[1.85] text-[#3A4B5E]">{firstTop.summary}</p> : null}
                          <div className="mt-auto flex gap-4 text-sm font-semibold">
                            <Link href={firstTop.url} className="text-[#0B6FA8] hover:text-[#08557F]">اقرأ الخبر</Link>
                            <Link href={`${firstTop.url}#news-discussion`} className="text-[#0B6FA8] hover:text-[#08557F]">اسأل سَنَد عنه</Link>
                          </div>
                        </div>
                      </article>
                    ) : null}

                    {restTop.length > 0 ? (
                      <div className={`${CARD} overflow-hidden`}>
                        {restTop.map((a, i) => {
                          const read = readIds.has(a.id);
                          return (
                            <Link key={a.id} href={a.url} className="brief-row flex items-start gap-4 border-t border-[#EEF2F6] px-[18px] py-[18px] text-[#1B2B3A] first:border-t-0 sm:px-[22px]" data-testid={`brief-top-${i + 2}`}>
                              <span className="min-w-6 text-[30px] font-bold leading-none" style={{ color: read ? "#9FB4C8" : "#1E9BE6" }}>{i + 2}</span>
                              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                                <div className="text-xs text-[#55667A]">
                                  {[a.section?.name, briefTime(a.publishedAt), storyIds.has(a.id) ? "قصة تتطور" : null, read ? "قرأته" : null].filter(Boolean).join(" · ")}
                                </div>
                                <div className="text-[16px] font-semibold leading-[1.55] sm:text-[17px]" style={{ color: read ? "#7A8A9B" : undefined }}>{a.title}</div>
                                {a.summary ? <div className="hidden text-sm leading-[1.75] text-[#55667A] sm:block">{a.summary}</div> : null}
                              </div>
                              {a.imageUrl ? <img src={a.imageUrl} alt="" className="hidden h-[84px] w-[120px] flex-none rounded-[14px] object-cover sm:block" /> : null}
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}

                    {!user ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-[#E6F4FD] px-[18px] py-3.5 text-sm text-[#0B6FA8]" data-testid="brief-guest-prompt">
                        <span>ما قرأته محفوظ على جهازك. سجّل دخولك لتتابع قصصك واهتماماتك في سبق.</span>
                        <Link href="/login" className="rounded-full bg-white px-4 py-2 font-semibold text-[#0B6FA8]">تسجيل الدخول</Link>
                      </div>
                    ) : null}

                    {brief.story ? <div className="lg:hidden"><StorySection story={brief.story} /></div> : null}

                    {missedAll.length > 0 || sections.length > 0 ? (
                      <>
                        <div className="mt-2.5 flex items-center gap-3">
                          <span className="h-px flex-1 bg-[#CFE3F2]" />
                          <span className="rounded-full bg-[#E6F4FD] px-3.5 py-1.5 text-[13px] font-semibold text-[#0B6FA8]">
                            {!isToday ? `بقية أخبار أمس · ${countLabel(articles.length)}` : visitInsideDay ? `منذ زيارتك ${briefTime(lastVisit!)} · ${countLabel(sinceVisit.length)}` : `كل أخبار اليوم · ${countLabel(articles.length)}`}
                          </span>
                          <span className="h-px flex-1 bg-[#CFE3F2]" />
                        </div>
                        <div className="-mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="tablist" aria-label="الأقسام">
                          {[{ slug: "all", name: "الكل", count: sinceVisit.length }, ...sections].map((s) => {
                            const on = section === s.slug;
                            return (
                              <button
                                key={s.slug}
                                type="button"
                                role="tab"
                                aria-selected={on}
                                onClick={() => { setSection(s.slug); setMissedShown(MISSED_STEP); }}
                                className={
                                  on
                                    ? "shrink-0 rounded-full bg-[#1E9BE6] px-3.5 py-2 text-[13px] font-semibold text-white shadow-[0_4px_12px_rgba(30,155,230,0.3)]"
                                    : "shrink-0 rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1B2B3A] shadow-[0_1px_2px_rgba(27,43,58,0.08)]"
                                }
                              >
                                {s.name} <span className="opacity-75 tabular-nums">{s.count}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className={`${CARD} overflow-hidden`} data-testid="brief-missed">
                          {missedAll.length === 0 ? (
                            <div className="px-[22px] py-5 text-sm text-[#55667A]">كل أخبار هذا القسم ضمن «الأهم» أعلاه.</div>
                          ) : (
                            missedAll.slice(0, missedShown).map((a) => (
                              <Link key={a.id} href={a.url} className="brief-row flex items-baseline gap-3.5 border-t border-[#EEF2F6] px-[18px] py-3.5 text-[#1B2B3A] first:border-t-0 sm:px-[22px]">
                                <span className="min-w-[44px] text-[13px] text-[#617183]" dir="ltr">{briefTime(a.publishedAt)}</span>
                                <span className="flex-1 text-[15px] leading-[1.6]" style={{ color: readIds.has(a.id) ? "#7A8A9B" : undefined }}>{a.title}</span>
                                {a.section ? <span className="hidden text-xs text-[#55667A] sm:inline">{a.section.name}</span> : null}
                              </Link>
                            ))
                          )}
                          {missedAll.length > missedShown ? (
                            <button
                              type="button"
                              onClick={() => setMissedShown((n) => n + 10)}
                              className="w-full border-t border-[#EEF2F6] bg-white p-3.5 text-sm font-semibold text-[#0B6FA8]"
                              data-testid="button-brief-more"
                            >
                              {section === "all" ? "عرض بقية الأخبار" : "عرض بقية أخبار هذا القسم"} ({missedAll.length - missedShown})
                            </button>
                          ) : null}
                        </div>
                      </>
                    ) : null}

                    {fixtures.length > 0 ? <div className="lg:hidden"><ScoresSection fixtures={fixtures} /></div> : null}
                    {isToday && top.length > 0 ? (
                      <div className="lg:hidden"><StreakCard streak={streak} readTop={readTop} topCount={top.length} doneToday={doneToday} finish /></div>
                    ) : null}
                  </section>

                  <aside className="hidden min-w-0 flex-[1_1_320px] flex-col gap-4 lg:flex">
                    {brief.story ? <StorySection story={brief.story} /> : null}
                    {fixtures.length > 0 ? <ScoresSection fixtures={fixtures} /> : null}
                    {isToday && top.length > 0 ? <StreakCard streak={streak} readTop={readTop} topCount={top.length} doneToday={doneToday} /> : null}
                  </aside>
                </div>
              ) : null}
            </>
          )}
        </div>
      </main>
      <Footer />
      {storyOpen && top.length > 0 ? (
        <BriefStoryMode
          items={top}
          storyIds={storyIds}
          streak={streak}
          remaining={Math.max(0, total - top.length)}
          onSeen={onSeen}
          onClose={() => setStoryOpen(false)}
        />
      ) : null}
    </>
  );
}
