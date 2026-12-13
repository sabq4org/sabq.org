import { useId, useEffect, useRef, useState } from "react";
import { ChevronDown, Copy, ExternalLink } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { trackEvent } from "@/lib/analytics";
import { apiUrl } from "@/lib/queryClient";
import { assistantLink, fields, instruction, promptFor, providers, suggestions, usableStory, type Provider, type Story } from "./discussion";
import "@/styles/news-discussion.css";

export const sanad = "/desk-assets/mascots/scout.webp";
export async function publicNews(path: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetch(apiUrl("/api/newsroom/v1/" + path), {
    signal, credentials: "omit", cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("تعذّر تحميل الخبر");
  return (await res.json()).data;
}
const loadStory = async (slug: string, signal?: AbortSignal) => {
  const story = await publicNews("article?slug=" + encodeURIComponent(slug), signal);
  if (!usableStory(story)) return null;
  return story;
};

type PanelProps = { story: Story; section?: string; source?: "center" | "article" };
export function DiscussionPanel({ story, section, source = "center" }: PanelProps) {
  const mobile = useIsMobile();
  const group = useId();
  const { topic, questions } = suggestions(story.title, section, story.summary);
  const panelRef = useRef<HTMLElement>(null);
  const seen = useRef(false);
  useEffect(() => {
    const element = panelRef.current;
    if (!element || !window.IntersectionObserver || seen.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.2 || seen.current) return;
      seen.current = true;
      trackEvent("news_ai_view", source, topic);
      observer.disconnect();
    }, { threshold: 0.2 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [source, topic]);
  const [selected, select] = useState(0);
  const [custom, edit] = useState("");
  const [manualProvider, setManualProvider] = useState<Provider | null>(null);
  const [notice, inform] = useState("");
  const [manual, showManual] = useState("");
  const [blocked, block] = useState(false);
  const [checking, check] = useState(false);
  const [expanded, expand] = useState(false);
  const question = selected < 0 ? custom.trim() : questions[selected];
  const template = topic + "_" + (selected < 0 ? "custom" : selected + 1);
  const prompt = promptFor(story, question);
  const clear = () => { inform(""); showManual(""); setManualProvider(null); };
  const disabled = !question || checking || blocked;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  async function act(provider?: Provider) {
    if (disabled) return;
    clear();
    check(true);
    const link = provider && assistantLink(provider, prompt, selected < 0);
    const latest = loadStory(story.slug, AbortSignal.timeout(9000)).then(current => {
      if (!mounted.current || !current || current.updatedAt !== story.updatedAt ||
          promptFor(current, question) !== prompt) throw new Error("unavailable");
      return prompt;
    });
    // Clipboard permission and popups need the original click on mobile Safari.
    // Resolve the clipboard payload only after verification. Never copy on failure.
    const copy = async () => {
      if (typeof ClipboardItem === "function" && navigator.clipboard?.write) {
        const payload = latest.then(text => new Blob([text], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": payload })]);
      } else {
        await navigator.clipboard.writeText(await latest);
      }
    };
    const copied = link ? null : copy().then(() => true, () => false);
    const tab = provider ? window.open("about:blank", "_blank") : null;
    if (tab) tab.opener = null;
    try {
      await latest;
      if (copied && !(await copied)) {
        tab?.close();
        setManualProvider(provider ?? null);
        showManual(prompt);
        inform("تعذّر النسخ التلقائي. انسخ النص أدناه يدويًا.");
        return;
      }
      if (copied) trackEvent("news_ai_copy", source, template);
      if (!provider) {
        inform("نُسخ السؤال مع الموجز والرابط.");
      } else if (tab && !tab.closed) {
        tab.location.replace(link || providers[provider]);
        trackEvent("news_ai_open", source, provider + "_" + template);
        inform(link ? "فتحنا " + provider + ". راجع السؤال وتأكد من ظهور الموجز." : "نسخنا السؤال. الصقه في " + provider + ".");
      } else {
        inform("تعذّر فتح نافذة جديدة. انسخ السؤال وافتح المساعد من الرابط أدناه.");
        showManual(prompt);
        setManualProvider(provider);
      }
    } catch (error) {
      tab?.close();
      if (error instanceof Error && error.message === "unavailable") {
        block(true);
        inform("تغيّر الخبر أو لم يعد متاحًا. حدّث الصفحة لمراجعة النسخة الحالية.");
      } else inform("تعذّر التحقق من آخر تحديث للخبر. حاول مرة أخرى.");
    } finally {
      check(false);
    }
  }

  const title = "ناقش الخبر مع مساعدك";
  return <section ref={panelRef} className="nd nd-panel" dir="rtl" aria-label="ناقش الخبر">
    <div className="nd-heading">
      <img src={sanad} alt="سَنَد" width="46" height="46" />
      <div><h2>{title}</h2>
        <p>سَنَد يجهّز سؤالك مع موجز الخبر ورابطه، وأنت تختار أين ترسله.</p>
      </div>
    </div>
    <div className="nd-panes">
      <fieldset disabled={checking || blocked}>
        <legend>أسئلة تناسب {topic}</legend>
        {questions.map((q, i) => <label className="nd-option" key={q}>
          <input type="radio" name={group} checked={selected === i} onChange={() => { select(i); clear(); }} />
          {q}
        </label>)}
        <label className="nd-custom">سؤالك أنت
          <input type="text" autoComplete="off" maxLength={300} value={custom} placeholder="اكتب سؤالًا عن هذا الخبر"
            onFocus={() => { select(-1); clear(); }} onChange={e => { edit(e.target.value); select(-1); clear(); }} />
        </label>
      </fieldset>
      <div className="nd-preview">
        <button type="button" className="nd-preview-title" disabled={!mobile} aria-expanded={!mobile || expanded}
          onClick={() => expand(!expanded)}>
          {mobile ? "معاينة ما سيصل للمساعد" : "ما سيصل للمساعد بالضبط"}
          <span>الموجز {story.summary.trim().split(/\s+/).length} كلمة</span>
          {mobile && <ChevronDown size={15} />}
        </button>
        {(!mobile || expanded) && <>
          <strong dir="auto">{question || "اكتب سؤالك أو اختر أحد الأسئلة"}</strong>
          <p>{instruction}</p>
          <dl>{fields(story).map(([k,v]) => <div key={k}><dt>{k}</dt>
            <dd>{k === "الرابط" ? <bdi dir="ltr">{v}</bdi> : v}</dd></div>)}</dl>
        </>}
      </div>
    </div>
    <div className="nd-actions">
      <button type="button" disabled={disabled} className="nd-primary" onClick={() => void act()}><Copy size={16}/> انسخ السؤال</button>
      <small>تُشارك السؤال والموجز مع المساعد الذي تختاره. لا تُدخل بيانات شخصية.</small>
    </div>
    <div className="nd-providers" role="group" aria-label="افتح في مساعدك">
      <p>أو افتحه مباشرة في مساعدك</p>
      {(Object.keys(providers) as Provider[]).map(name =>
        <button type="button" key={name} disabled={disabled} onClick={() => void act(name)}>
          <bdi>{name} <ExternalLink size={13}/></bdi>
          <span>{assistantLink(name, prompt, selected < 0) ? "فتح بالسؤال" : "نسخ ثم فتح للصق"}</span>
        </button>)}
    </div>
    <div role="status">{checking ? "نتحقق من آخر تحديث…" : notice}</div>
    {manual && <div className="nd-manual"><textarea readOnly aria-label="السؤال للنسخ اليدوي" value={manual} onFocus={e => e.target.select()} />
      {manualProvider && <a href={providers[manualProvider]} target="_blank" rel="noreferrer">افتح {manualProvider}</a>}</div>}
  </section>;
}
