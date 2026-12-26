import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Copy, ExternalLink } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { trackEvent } from "@/lib/analytics";
import { apiUrl } from "@/lib/queryClient";
import { splitCitations, validateQuestion, type NewsAskResult, type NewsAskSource } from "@shared/newsAsk";
import { sanad, publicNews } from "./DiscussArticle";
import { assistantLink, promptFor, providers, usableStory, type Provider, type Story } from "./discussion";
import "@/styles/ask-sabq.css";
import sabqMark from "../../../../public/branding/identity/sabq-mark.svg";

/**
 * روابط سبق الرسمية داخل المساعدات. تبقى null حتى يُعتمد وكيل سبق في ChatGPT
 * وإضافة سبق في دليل Claude؛ وحتى ذلك الحين تفتح البطاقة المساعد بسؤالك وموجز سبق ورابطه.
 */
export const SABQ_ASSISTANT_LINKS: Record<"ChatGPT" | "Claude", string | null> = {
  ChatGPT: null,
  Claude: null,
};

type AskReply = NewsAskResult & { cached?: boolean };

/** أسئلة يستطيع سَنَد إجابتها من الخبر وتغطيات سبق، حسب نوع الخبر. */
export function askSuggestions(title: string, section?: string): string[] {
  const headline = title.normalize("NFC").replace(/[ً-ٰٟ]/g, "");
  if (/إغلاق.*(طريق|شارع|جسر)|تحويلة|تحويلات مرورية/.test(headline)) {
    return ["متى يبدأ الإغلاق ومتى ينتهي؟", "ما المسارات البديلة؟", "من يتأثر بالإغلاق؟", "ما الذي تغيّر عن آخر إعلان؟"];
  }
  if (/الأهلية|الاستحقاق|الضمان|حساب المواطن|المعاش|التقاعد|الدعم السكني|التسجيل|تسجيل الطلاب|رواتب|الراتب/.test(headline)) {
    return ["من يشمله هذا الخبر؟", "ما الخطوات المطلوبة مني؟", "متى الموعد القادم؟", "ما الذي تغيّر عن آخر مرة؟"];
  }
  if (section === "sports" || /مبارا[ةت]|الدوري|المنتخب|ديربي|بطولة|كأس|المدرب|اللاعب/.test(headline)) {
    return ["لخّص الخبر في ثلاث نقاط", "ما النتيجة وما أبرز ما حدث؟", "ما الموعد المقبل؟", "ما الذي سبق هذا الخبر؟"];
  }
  if (section === "business" || /الأسهم|الموازنة|سوق|أرباح|الاقتصاد|النفط|التضخم|مليار|الميزانية/.test(headline)) {
    return ["ما الأرقام الأهم في الخبر؟", "ماذا يعني هذا للمواطن؟", "ما الذي تغيّر عن الفترة السابقة؟", "لخّص الخبر في ثلاث نقاط"];
  }
  return ["لخّص الخبر في ثلاث نقاط", "من يتأثر بهذا الخبر؟", "ما التواريخ المهمة فيه؟", "ما الذي سبق هذا الخبر؟"];
}

const loadStory = async (slug: string, signal?: AbortSignal) => {
  const story = await publicNews("article?slug=" + encodeURIComponent(slug), signal);
  return usableStory(story) ? story : null;
};

async function askSanad(slug: string, question: string): Promise<AskReply> {
  const res = await fetch(apiUrl("/api/news-ask"), {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug, question }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof body?.message === "string" ? body.message : "تعذر على سَنَد الإجابة الآن.");
  return body as AskReply;
}

function shortDate(value?: string): string {
  if (!value) return "";
  const date = new Date(value + "T12:00:00Z");
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long" }).format(date);
}

function sourceHref(source: NewsAskSource): string {
  return source.url.replace(/^https:\/\/sabq\.org/, "") || "/";
}

function Answer({ reply }: { reply: AskReply }) {
  if (reply.status === "personal") {
    return <p className="as-note">لا تكتب رقم هوية أو جوال أو بريدًا. اسأل عن الخبر نفسه.</p>;
  }
  if (reply.status === "miss") {
    return <p className="as-note">لم أجد الإجابة في هذا الخبر ولا في تغطيات سبق السابقة له. جرّب سؤالًا آخر عن الخبر.</p>;
  }
  return <>
    <p className="as-text">{splitCitations(reply.answer).map((part, index) => "cite" in part
      ? <a key={index} className="as-cite" href={`#as-src-${part.cite}`} aria-label={`المصدر ${part.cite}`}>{part.cite}</a>
      : <span key={index}>{part.text}</span>)}</p>
    <div className="as-sources">
      <div className="as-sources-title">المصادر من سبق</div>
      {reply.sources.map((source) => <a key={source.n} id={`as-src-${source.n}`} href={sourceHref(source)}
        onClick={() => trackEvent("news_ask_source", source.kind)}>
        <span className="as-n">{source.n}</span>
        <span className="as-src-title">{source.kind === "article" ? "هذا الخبر" : source.title}</span>
        <span className="as-src-meta">{source.kind === "guide" ? "دليل سبق" : shortDate(source.date)}</span>
      </a>)}
    </div>
  </>;
}

type TileProvider = "ChatGPT" | "Claude";
const tileText: Record<TileProvider, { official: string; fallback: string }> = {
  ChatGPT: { official: "وكيل سبق الموثّق يكمل حديثك عن الخبر", fallback: "يفتح ChatGPT بسؤالك وموجز سبق ورابط الخبر" },
  Claude: { official: "إضافة سبق الرسمية من دليل Claude", fallback: "يفتح Claude بسؤالك وموجز سبق ورابط الخبر" },
};

async function loadQuestions(slug: string, signal?: AbortSignal): Promise<string[]> {
  const res = await fetch(apiUrl("/api/news-ask/questions?slug=" + encodeURIComponent(slug)), {
    credentials: "omit",
    // AbortSignal.any غير موجود في سفاري الأقدم من 17.4؛ هناك نكتفي بمهلة 8 ثوانٍ.
    signal: signal && typeof AbortSignal.any === "function" ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const body = await res.json().catch(() => null);
  const list = Array.isArray(body?.questions) ? body.questions : [];
  return list.filter((q: unknown): q is string => typeof q === "string" && q.trim().length > 0).slice(0, 4);
}

export function AskSabqPanel({ slug, story, section, active = true }: { slug: string; story: Story | null; section?: string; active?: boolean }) {
  // أسئلة يكتبها سَنَد لهذا الخبر بعينه؛ وإن تعذّرت فالمجموعات الجاهزة حسب نوع الخبر.
  const generated = useQuery({
    queryKey: ["news-ask", "questions", slug], queryFn: ({ signal }) => loadQuestions(slug, signal),
    enabled: active && !!slug, retry: false, staleTime: 5 * 60_000, refetchOnWindowFocus: false,
  });
  const ready = Array.isArray(generated.data) && generated.data.length >= 3 ? generated.data : null;
  const waiting = active && generated.isLoading;
  const questions = ready ?? askSuggestions(story?.title ?? "", section);
  const [question, setQuestion] = useState("");
  const [picked, pick] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, inform] = useState("");
  const [checking, check] = useState(false);
  const ask = useMutation({ mutationFn: (q: string) => askSanad(slug, q) });
  const seen = useRef(false);
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = panelRef.current;
    if (!element || !window.IntersectionObserver || seen.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || seen.current) return;
      seen.current = true;
      trackEvent("news_ask_view", "article");
      observer.disconnect();
    }, { threshold: 0.2 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function send(text: string, chip: number | null) {
    const check = validateQuestion(text);
    if (!check.ok) { setError(check.message); return; }
    setError("");
    inform("");
    pick(chip);
    trackEvent("news_ask_question", chip === null ? "custom" : `chip_${chip + 1}`);
    ask.mutate(check.question);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    send(question, null);
  }

  const current = picked !== null ? questions[picked] : question.trim();
  async function openAssistant(provider: Provider) {
    const official = provider === "ChatGPT" || provider === "Claude" ? SABQ_ASSISTANT_LINKS[provider] : null;
    trackEvent("news_ask_assistant", provider + (official ? "_official" : ""));
    if (official) { window.open(official, "_blank", "noopener"); return; }
    if (!story || checking) return;
    const text = current || questions[0];
    const prompt = promptFor(story, text);
    const link = assistantLink(provider, prompt, picked === null && !!question.trim());
    // النافذة تُفتح مع النقرة نفسها (سفاري الجوال)، ثم نتحقق من آخر نسخة قبل أن نرسل أي شيء.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    check(true);
    inform("نتحقق من آخر تحديث للخبر…");
    try {
      const latest = await loadStory(story.slug, AbortSignal.timeout(9000));
      if (!latest || latest.updatedAt !== story.updatedAt || promptFor(latest, text) !== prompt) {
        tab?.close();
        inform("تغيّر الخبر أو لم يعد متاحًا. حدّث الصفحة ثم حاول مجددًا.");
        return;
      }
      if (link) {
        if (tab && !tab.closed) tab.location.replace(link);
        else window.open(link, "_blank", "noopener");
        inform("");
        return;
      }
      try {
        await navigator.clipboard.writeText(prompt);
        inform(`نسخنا السؤال مع موجز سبق ورابط الخبر. الصقه في ${provider}.`);
      } catch {
        inform(`افتح ${provider} واكتب سؤالك مع رابط الخبر.`);
      }
      if (tab && !tab.closed) tab.location.replace(providers[provider]);
    } catch {
      tab?.close();
      inform("تعذّر التحقق من آخر تحديث للخبر. حاول مرة أخرى.");
    } finally {
      check(false);
    }
  }

  const busy = ask.isPending;
  return <section ref={panelRef} className="as" dir="rtl" aria-label="اسأل سبق عن هذا الخبر">
    <div className="as-head">
      <img className="as-bot" src={sanad} alt="سَنَد" width="64" height="64" />
      <div className="as-head-text">
        <h2>اسأل سبق عن هذا الخبر</h2>
        <p>أنا سَنَد. أجيبك من أخبار سبق المنشورة فقط، ولكل معلومة مصدرها.</p>
      </div>
      <span className="as-badge">لا يغادر الموقع</span>
    </div>

    <div className="as-chips" role="group" aria-label="أسئلة مقترحة" aria-busy={waiting}>
      {waiting ? [0, 1, 2, 3].map((i) => <span key={i} className="as-chip as-chip-wait" aria-hidden="true" />) : questions.map((q, i) => <button type="button" key={q} disabled={busy} aria-pressed={picked === i}
        className={picked === i ? "as-chip is-on" : "as-chip"} onClick={() => send(q, i)}>{q}</button>)}
    </div>

    <form className="as-input" onSubmit={submit}>
      <label htmlFor="as-question" className="as-sr">سؤالك عن الخبر</label>
      <input id="as-question" type="text" autoComplete="off" maxLength={200} value={question} disabled={busy}
        placeholder="اكتب سؤالك عن الخبر" onChange={(e) => { setQuestion(e.target.value); pick(null); setError(""); }} />
      <button type="submit" disabled={busy || !question.trim()}>اسأل</button>
    </form>
    {error && <p className="as-error" role="alert">{error}</p>}

    {(busy || ask.data || ask.isError) && <div className="as-answer" aria-live="polite">
      <div className="as-answer-head"><span className={busy ? "as-dot is-busy" : "as-dot"} />
        {busy ? "سَنَد يقرأ الخبر وتغطيات سبق…" : "إجابة سَنَد من أخبار سبق"}</div>
      {busy ? <div className="as-skeleton"><span /><span /><span /></div>
        : ask.isError ? <p className="as-note">{(ask.error as Error).message} <button type="button" className="as-retry"
          onClick={() => current && send(current, picked)}>حاول مجددًا</button></p>
        : ask.data ? <Answer reply={ask.data} /> : null}
    </div>}

    <div className="as-out">
      <div className="as-out-title">أكمل مع سبق في مساعدك المفضّل</div>
      <div className="as-tiles">
        {(["ChatGPT", "Claude"] as const).map((provider) => <button type="button" key={provider} className="as-tile"
          disabled={checking || (!story && !SABQ_ASSISTANT_LINKS[provider])} onClick={() => void openAssistant(provider)}>
          <img src={sabqMark} alt="" width="40" height="40" />
          <span className="as-tile-text"><b>سبق داخل {provider}</b>
            <span>{SABQ_ASSISTANT_LINKS[provider] ? tileText[provider].official : tileText[provider].fallback}</span></span>
          <ExternalLink size={15} aria-hidden="true" />
        </button>)}
      </div>
      <p className="as-foot">
        <button type="button" disabled={!story || checking} onClick={() => void openAssistant("Gemini")}><Copy size={13} /> Gemini</button>
        <button type="button" disabled={!story || checking} onClick={() => void openAssistant("Grok")}><Copy size={13} /> Grok</button>
        ننسخ السؤال مع رابط الخبر لتلصقه. الإجابة هناك من مصادر عامة وليست من سبق.
      </p>
      <div role="status" className="as-status">{notice}</div>
    </div>
  </section>;
}

/** صندوق «اسأل سبق» بعد متن الخبر. يحمّل موجز الخبر فقط حين يقترب القارئ منه. */
export function AskSabq({ slug, section }: { slug: string; section?: string }) {
  const [active, activate] = useState(false);
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = target.current;
    if (!node || !window.IntersectionObserver) { activate(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { activate(true); observer.disconnect(); }
    }, { rootMargin: "240px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { data } = useQuery({
    queryKey: ["newsroom", "article", slug], queryFn: ({ signal }) => loadStory(slug, signal),
    enabled: active && !!slug, retry: false, staleTime: 60_000, refetchOnWindowFocus: false,
  });
  return <div className="as-wrap" id="news-discussion" ref={target} tabIndex={-1} onFocus={() => activate(true)}>
    <AskSabqPanel slug={slug} story={data ?? null} section={section} active={active} />
  </div>;
}

export function AskSabqShortcut() {
  function jump() {
    const panel = document.getElementById("news-discussion");
    if (!panel) return;
    panel.focus({ preventScroll: true });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "start" });
    trackEvent("news_ask_jump", "article");
  }
  return <button type="button" className="as-pill" aria-controls="news-discussion" onClick={jump}>
    <img src={sanad} alt="" width="28" height="28" /> اسأل سبق عن الخبر <ChevronDown size={15} />
  </button>;
}
