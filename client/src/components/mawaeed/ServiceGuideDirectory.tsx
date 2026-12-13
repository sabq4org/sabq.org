/**
 * فهرس «دليل سبق للخدمات» (/services/guide) للقارئ: بطاقة ترحيب ببحث ومُعين، ثم المواعيد القادمة،
 * ثم مواضيع الخدمات، ثم أسئلة أجاب عنها مُعين. التصميم المعتمد في 2026-12-13
 * (https://claude.ai/artifact/KnFfsHu1kdyKj7eNSZxj2u). نسخة الزواحف في web-next/components/ServiceGuideView.tsx.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote, ChevronLeft, Clock3, GraduationCap, Home, Landmark, Search, ShieldCheck, X, Zap, Building2,
} from "lucide-react";
import { apiUrl } from "@/lib/queryClient";
import { mawaeedApiPath, readRegion } from "@/lib/mawaeedRegion";
import { dayUnitWord, riyadhDateISO } from "@shared/mawaeed/dates";
import type { MawaeedView } from "@shared/mawaeed/present";
import type { GuidePage } from "@shared/servicePages/guides";
import { normalizeArabicTitle } from "@shared/servicePages/articleLink";
import { AskCard, MUEEN_IMG, askMood, useAskEnabled, useGuideAsk, type MueenMood } from "./ServiceGuideAsk";
import {
  answerLinks, directoryCount, filterGroups, linkKind, resultCount, searchWords, topicTone, upcomingDates,
  type DirectoryLink, type GuideTone, type UpcomingDate,
} from "@shared/servicePages/guideDirectory";

const CHIPS = ["حساب المواطن", "الراتب", "اعتراض الضمان", "حاسبة الكهرباء", "التقويم الدراسي"];
/** حين يعمل «اسأل مُعين»: أول اقتراح سؤال كامل يُرسل لمُعين، والبقية كلمات بحث كما كانت. */
const ASK_CHIPS = ["متى ينزل حساب المواطن؟", "موعد الراتب", "اعتراض الضمان", "حاسبة الكهرباء"];
const IDLE_LINES = [
  "اكتب سؤالك وأنا أدلك على الخطوات",
  "متى ينزل حساب المواطن؟ عندي الجواب",
  "أراجع الدليل كل صباح من المصادر الرسمية",
];
/** روابط تظهر في كل موضوع قبل «وN أخرى»: ثلاثة على الشاشات الواسعة واثنان على الجوال. */
const VISIBLE_WIDE = 3;
const VISIBLE_NARROW = 2;

const TONE_ICON: Record<GuideTone, ReactNode> = {
  salary: <Banknote aria-hidden="true" />,
  citizen: <Home aria-hidden="true" />,
  security: <ShieldCheck aria-hidden="true" />,
  pension: <Clock3 aria-hidden="true" />,
  edu: <GraduationCap aria-hidden="true" />,
  housing: <Building2 aria-hidden="true" />,
  gov: <Landmark aria-hidden="true" />,
  bills: <Zap aria-hidden="true" />,
};

const KIND_TONE: Record<string, GuideTone> = {
  salary: "salary", citizen_account: "citizen", social_security: "security", pension: "pension", school_holiday: "edu",
};

function arabicResults(n: number): string {
  if (n === 1) return "نتيجة واحدة";
  if (n === 2) return "نتيجتين";
  if (n >= 3 && n <= 10) return `${n} نتائج`;
  return `${n} نتيجة`;
}

function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const parts = text.split(" ");
  return <>{parts.map((part, i) => {
    const hit = words.some((word) => normalizeArabicTitle(part).includes(word));
    return <span key={i}>{i > 0 ? " " : ""}{hit ? <mark>{part}</mark> : part}</span>;
  })}</>;
}

function GuideRow({ link, words, extra }: { link: DirectoryLink; words: string[]; extra: "" | "is-wide-only" | "is-hidden" }) {
  const kind = linkKind(link);
  return <li className={extra || undefined}>
    <Link href={link.href}>
      <span className="sgd-q"><Highlight text={link.label} words={words} />
        {kind === "date" && <em className="sgd-badge is-date">موعد</em>}
        {kind === "answer" && <em className="sgd-badge is-answer">إجابة مُعين</em>}
      </span>
      <ChevronLeft aria-hidden="true" />
    </Link>
  </li>;
}

function useUpcoming(): { items: UpcomingDate[]; loading: boolean } {
  const region = useMemo(() => readRegion(""), []);
  // المفتاح نفسه في سطر الرئيسية وصفحة مواعيدك، فتأتي من الكاش إن سبق تحميلها.
  const { data, isLoading, refetch } = useQuery<MawaeedView>({
    queryKey: ["/api/mawaeed", { region }],
    queryFn: async () => {
      const res = await fetch(apiUrl(mawaeedApiPath(region)), { credentials: "include" });
      if (!res.ok) throw new Error(`تعذر تحميل المواعيد (${res.status})`);
      return (await res.json()) as MawaeedView;
    },
    staleTime: 10 * 60_000,
  });
  // بعد منتصف الليل بتوقيت الرياض يتغيّر اليوم: نعيد الحساب ونعيد الجلب ليتقدّم الموعد.
  const [today, setToday] = useState(() => riyadhDateISO(new Date()));
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = riyadhDateISO(new Date());
      if (now !== today) {
        setToday(now);
        void refetch();
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [refetch, today]);
  const series = Array.isArray(data?.series) ? data.series : [];
  const items = useMemo(() => upcomingDates(series, today), [series, today]);
  return { items, loading: isLoading };
}

function UpcomingStrip() {
  const { items, loading } = useUpcoming();
  if (!loading && !items.length) return null;
  return <section aria-labelledby="sgd-dates-h">
    <div className="sgd-sh">
      <div><h2 id="sgd-dates-h">المواعيد القادمة</h2><small>بتوقيت السعودية · يتحدث تلقائيًا</small></div>
      <Link href="/mawaeed">كل مواعيدك</Link>
    </div>
    <div className="sgd-dates" aria-busy={loading || undefined}>
      {loading ? Array.from({ length: 5 }, (_, i) => <span key={i} className="sgd-d is-skeleton" aria-hidden="true" />)
        : items.map((item, index) => {
          const tone = KIND_TONE[item.kind] ?? "edu";
          return <Link key={item.href} href={item.href} className="sgd-d" data-tone={tone}>
            <span className="sgd-k"><i aria-hidden="true" />{item.label}</span>
            {item.ongoing ? <span className="sgd-n"><strong>جارية الآن</strong></span>
              : item.days === 0 ? <span className="sgd-n"><strong>اليوم</strong></span>
              : <span className="sgd-n"><span>بعد</span><strong className="sgd-num">{item.days}</strong><span>{dayUnitWord(item.days)}</span></span>}
            {index === 0 && !item.ongoing && <span className="sgd-bar" aria-hidden="true"><b style={{ width: `${Math.max(8, Math.round(((30 - Math.min(item.days, 30)) / 30) * 100))}%` }} /></span>}
            <span className="sgd-w">{item.when}</span>
            <span className={`sgd-c ${item.certain ? "is-ok" : "is-ex"}`}>{item.certain ? "مؤكد" : "متوقع"}</span>
          </Link>;
        })}
    </div>
  </section>;
}

function Mueen({ line, hop, mood }: { line: string; hop: number; mood: MueenMood }) {
  return <div className="sgd-mueen" aria-hidden="true">
    <div key={line} className="sgd-bubble">{line}{mood === "think" && <span className="sgd-dots"><i /><i /><i /></span>}</div>
    <div key={`${hop}:${mood}`} className={`sgd-jojo ${hop || mood === "yay" ? "is-hop" : ""} ${mood === "look" ? "is-look" : ""} ${mood === "think" ? "is-think" : ""} ${mood === "tilt" ? "is-tilt" : ""}`}><img src={MUEEN_IMG} alt="" width={150} height={150} /></div>
    <div className="sgd-shadow" />
    <span className="sgd-tag"><b>مُعين</b> · دليلك في الخدمات</span>
  </div>;
}

export function ServiceGuideDirectory({ model }: { model: GuidePage }) {
  const groups = model.guide.groups;
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [idle, setIdle] = useState(0);
  const [hop, setHop] = useState(0);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const input = useRef<HTMLInputElement>(null);
  const askOn = useAskEnabled();
  const { state: askState, ask, reset: resetAsk } = useGuideAsk();
  const asking = askState.phase !== "idle";

  const words = useMemo(() => (query.trim() ? searchWords(query) : []), [query]);
  const results = useRef<HTMLElement>(null);
  const showResults = () => results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const matches = useMemo(() => filterGroups(groups, query), [groups, query]);
  const hits = resultCount(matches);
  const total = useMemo(() => directoryCount(groups), [groups]);
  const answers = useMemo(() => answerLinks(groups), [groups]);

  useEffect(() => {
    if (query || focused) return;
    const id = window.setInterval(() => setIdle((i) => (i + 1) % IDLE_LINES.length), 3600);
    return () => window.clearInterval(id);
  }, [query, focused]);

  useEffect(() => { if (words.length && matches.length) setHop((h) => h + 1); }, [words.length, matches.length, hits]);

  const mood = askMood(askState);
  const line = mood ? mood.line : !words.length ? (focused ? "تفضّل، اكتب سؤالك" : IDLE_LINES[idle])
    : !matches.length ? "ما وجدت شيئًا، جرّب كلمة أخرى"
    : `وجدت لك ${arabicResults(hits)}، تحت ↓`;

  const status = askState.phase === "thinking" ? "مُعين يبحث في الدليل"
    : askState.phase === "done" && askState.result.status === "answered" ? `إجابة مُعين: ${askState.result.answer}`
    : askState.phase === "done" ? "لم يجد مُعين إجابة، وهذه أقرب الخدمات"
    : askState.phase === "limit" || askState.phase === "failed" ? askState.message
    : !words.length ? "" : matches.length ? `نتائج البحث عن ${query}: ${arabicResults(hits)}` : "لا توجد نتائج";

  return <div className="sgd">
    <section className={`sgd-hero ${askOn ? "is-ask" : ""}`}>
      <div>
        <p className="sgd-eyebrow">دليل سبق للخدمات</p>
        <h1>{model.h1}</h1>
        <p className="sgd-intro">{model.description}</p>
        <form className={`sgd-search ${askOn ? "is-ask" : ""}`} role="search" onSubmit={(event) => {
          event.preventDefault();
          input.current?.blur();
          if (askOn && askState.phase !== "thinking") {
            void ask(query).then((started) => { if (!started) { setHop((h) => h + 1); showResults(); } });
          } else {
            setHop((h) => h + 1);
            showResults();
          }
        }}>
          {askOn ? <span className="sgd-askic" aria-hidden="true"><img src={MUEEN_IMG} alt="" width={30} height={30} /></span> : <Search aria-hidden="true" />}
          <input ref={input} type="search" value={query} maxLength={askOn ? 200 : undefined}
            placeholder={askOn ? "اكتب سؤالك، مثل: متى ينزل حساب المواطن؟" : "ابحث عن خدمة أو موعد، مثل: حساب المواطن"}
            aria-label={askOn ? "اسأل مُعين عن خدمة أو موعد" : "ابحث عن موعد أو خدمة"}
            onChange={(event) => { setQuery(event.currentTarget.value); if (asking) resetAsk(); }} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
          {query && <button type="button" className="sgd-clear" aria-label="مسح البحث" onClick={() => { setQuery(""); resetAsk(); input.current?.focus(); }}><X aria-hidden="true" /></button>}
          {askOn ? <button type="submit" className="sgd-go" disabled={askState.phase === "thinking"}>
            {askState.phase === "thinking" ? "يفكّر…" : <><span className="is-wide">اسأل مُعين</span><span className="is-narrow">اسأل</span></>}
          </button> : <button type="submit" className="sgd-go">ابحث</button>}
        </form>
        {askOn && <p className="sgd-hint">يجيب مُعين من دليل سبق فقط، مع رابط المصدر.</p>}
        <div className="sgd-chips">{(askOn ? ASK_CHIPS : CHIPS).map((chip) => <button key={chip} type="button" onClick={() => {
          setQuery(chip);
          if (askOn && chip.endsWith("؟")) void ask(chip);
          else { resetAsk(); window.setTimeout(showResults, 60); }
        }}>{chip}</button>)}</div>
        <div className="sgd-stat">
          <span><b className="sgd-num">{total}</b> خدمة وإجابة</span>
          <span><b className="sgd-num">{groups.length}</b> موضوعات</span>
          <span>آخر مراجعة <b><time dateTime={model.dateModified}>{model.dateModifiedLabel}</time></b></span>
        </div>
      </div>
      <Mueen line={line} hop={hop} mood={mood ? mood.mood : focused && !query ? "look" : "idle"} />
    </section>
    <p className="sr-only" role="status" aria-live="polite">{status}</p>

    {asking && <div className="sga"><AskCard state={askState} reviewed={model.dateModifiedLabel} /></div>}

    {!words.length && <UpcomingStrip />}

    <section aria-labelledby="sgd-topics-h" ref={results} className="sgd-results">
      <div className="sgd-sh"><div><h2 id="sgd-topics-h">{!words.length ? "اختر موضوعك" : asking ? (askState.phase === "done" && askState.result.status === "miss" ? "أقرب ما عندنا" : "خدمات قريبة من سؤالك") : "نتائج البحث"}</h2><small>{!words.length ? "كل موضوع له دليل كامل بالأسئلة والأخبار" : askState.phase === "thinking" && matches.length ? "تظهر فورًا بلا انتظار" : matches.length ? `${arabicResults(hits)} عن «${query.trim()}»` : `لا نتائج عن «${query.trim()}»`}</small></div></div>
      {!matches.length && askState.phase !== "thinking" && <div className="sgd-empty"><img src={MUEEN_IMG} alt="" width={60} height={60} /><span>لم أجد خدمة بهذا الاسم. جرّب كلمة أقصر.</span><button type="button" onClick={() => setQuery("")}>عرض كل الخدمات</button></div>}
      <div className="sgd-topics">
        {matches.map((group) => {
          const tone = topicTone(group);
          const expanded = group.matched || open.has(group.title);
          const restWide = expanded ? 0 : Math.max(0, group.links.length - VISIBLE_WIDE);
          const restNarrow = expanded ? 0 : Math.max(0, group.links.length - VISIBLE_NARROW);
          const head = <>
            <span className="sgd-ic">{TONE_ICON[tone]}</span>
            <span className="sgd-tt"><b><Highlight text={group.title} words={words} /></b><small>{group.summary}</small></span>
            {group.hub && <span className="sgd-hub"><span>دليل الموضوع</span><ChevronLeft aria-hidden="true" /></span>}
          </>;
          return <article key={group.title} className="sgd-tp" data-tone={tone}>
            {group.hub ? <Link href={group.hub.href} className="sgd-hd" aria-label={group.hub.label}>{head}</Link> : <div className="sgd-hd">{head}</div>}
            <ul>{group.links.map((link, index) => <GuideRow key={`${link.href}:${link.label}`} link={link} words={words}
              extra={expanded || index < VISIBLE_NARROW ? "" : index < VISIBLE_WIDE ? "is-wide-only" : "is-hidden"} />)}</ul>
            {restNarrow > 0 && <button type="button" className={`sgd-more ${restWide > 0 ? "" : "is-narrow-only"}`} onClick={() => setOpen((s) => new Set(s).add(group.title))}>
              {restWide > 0 && <span className="is-wide">و{restWide} أخرى</span>}
              <span className="is-narrow">و{restNarrow} أخرى</span>
            </button>}
          </article>;
        })}
      </div>
    </section>

    {words.length > 0 && <UpcomingStrip />}

    {answers.length > 0 && !words.length && <section aria-labelledby="sgd-ans-h">
      <div className="sgd-sh"><div><h2 id="sgd-ans-h">من إجابات مُعين</h2><small>أسئلة القراء بعد التحقق من الجهة الرسمية</small></div></div>
      <div className="sgd-answers">
        <div className="sgd-me"><img src={MUEEN_IMG} alt="" width={56} height={56} /><div><b>مُعين</b><small>يجيب ويحدّث الدليل يوميًا</small></div></div>
        <div className="sgd-alist">{answers.map((link) => <Link key={link.href} href={link.href}>{link.label}<small>{link.topic}</small></Link>)}</div>
      </div>
    </section>}

    <p className="sgd-review"><span>آخر مراجعة <time dateTime={model.dateModified}>{model.dateModifiedLabel}</time></span><span>المعلومات من الجهات الرسمية، والتطبيق من الجهة نفسها</span></p>
  </div>;
}
