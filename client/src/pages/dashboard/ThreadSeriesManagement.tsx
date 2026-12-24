/**
 * لوحة «سلاسل سبق» /dashboard/threads — رابط واحد، وراوي يجمع التغريدات جزءًا جزءًا.
 * تطابق اللوحة المعتمدة «AddSeries» (artifact SjZ69u24dhUeZTLNWLRqW2).
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Eye, EyeOff, Pencil, RotateCw, X } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import {
  formatClock,
  partsText,
  tweetsText,
  videosText,
  type ThreadAdminListItem,
  type ThreadAdminPart,
  type ThreadAdminSeries,
  type ThreadRelatedArticle,
  type ThreadSeriesStatus,
  type ThreadUpdateInput,
} from "@shared/threadSeries";
import { DashboardLayout } from "@/components/DashboardLayout";
import { RAWI_IMAGE } from "@/components/threads/ThreadBits";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import "@/styles/threads.css";
import "@/styles/threads-desk.css";

const API = "/api/threads/admin/series";
const PAGE = "/dashboard/threads";
const POLL_MS = 1500;
const STATUS_TEXT: Record<ThreadSeriesStatus, string> = { draft: "مسودة", published: "منشورة", hidden: "مخفية" };

const post = <T,>(url: string, body: unknown = {}) =>
  apiRequest<T>(url, { method: "POST", body: JSON.stringify(body), silent: true });
const messageOf = (error: unknown) => (error instanceof Error && error.message) || "تعذر تنفيذ الطلب";

export default function ThreadSeriesManagement() {
  const id = new URLSearchParams(useSearch()).get("series");
  return (
    <DashboardLayout>
      <div className="th-desk" dir="rtl">
        {!id ? <SeriesList /> : id === "new" ? <NewSeries /> : <SeriesEditor key={id} id={id} />}
      </div>
    </DashboardLayout>
  );
}

// ---------- القائمة ----------

function SeriesList() {
  const { data, isLoading, isError, refetch } = useQuery<ThreadAdminListItem[] | null>({ queryKey: [API] });
  const items = Array.isArray(data) ? data : [];
  return (
    <main>
      <div className="head">
        <h1>سلاسل سبق</h1>
        {items.length > 0 && <Link href={`${PAGE}?series=new`} className="main-btn" data-testid="link-new-thread">سلسلة جديدة</Link>}
      </div>
      {isLoading && <p className="note" role="status">جارٍ التحميل</p>}
      {isError && <p className="note">تعذر تحميل السلاسل <button type="button" className="text-btn" onClick={() => void refetch()}>حاول مرة أخرى</button></p>}
      {!isLoading && !isError && items.length === 0 && (
        <section className="sheet blank">
          <img src={RAWI_IMAGE} alt="راوي، بوت السلاسل" />
          <h2>لا توجد سلاسل بعد</h2>
          <p>ألصق رابط أول تغريدة، وراوي يجمع الباقي ويحفظ الفيديوهات في سبق.</p>
          <Link href={`${PAGE}?series=new`} className="main-btn">سلسلة جديدة</Link>
        </section>
      )}
      {items.length > 0 && (
        <section className="sheet list">
          {items.map((s) => (
            <Link key={s.id} href={`${PAGE}?series=${s.id}`}>
              {s.coverUrl ? <img src={s.coverUrl} alt="" loading="lazy" /> : <span className="ph" />}
              <span className="b">
                <strong>{s.title}</strong>
                <small>{[s.topic, partsText(s.parts), s.videos ? videosText(s.videos) : ""].filter(Boolean).join(" · ")}</small>
              </span>
              <span className={`state ${s.status}`}>{STATUS_TEXT[s.status]}</span>
            </Link>
          ))}
        </section>
      )}
    </main>
  );
}

// ---------- الجمع من رابط ----------

function LinkForm({ initial = "" }: { initial?: string }) {
  const [url, setUrl] = useState(initial);
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const collect = useMutation({
    mutationFn: () => post<{ series: ThreadAdminSeries; complete: boolean; existed: boolean }>(API, { url }),
    onSuccess: ({ series, complete, existed }) => {
      queryClient.setQueryData([`${API}/${series.id}`], series);
      void queryClient.invalidateQueries({ queryKey: [API] });
      navigate(`${PAGE}?series=${series.id}`);
      if (existed) toast({ title: "هذه السلسلة عندك من قبل", description: "أضاف راوي ما استجد فيها" });
      else if (!complete) toast({ title: "قد تكون السلسلة ناقصة", description: "ألصق رابط آخر تغريدة فيها، وراوي يكمل ما بينهما" });
    },
    onError: (error) => toast({ title: messageOf(error), variant: "destructive" }),
  });
  return (
    <form className="collect" onSubmit={(e) => { e.preventDefault(); if (url.trim()) collect.mutate(); }}>
      <label>
        رابط أول تغريدة في السلسلة
        <input
          type="text"
          inputMode="url"
          dir="ltr"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://x.com/sabqorg/status/…"
          data-testid="input-thread-url"
        />
      </label>
      <button type="submit" className="main-btn" disabled={collect.isPending || !url.trim()} data-testid="button-collect-thread">
        {collect.isPending ? "راوي يبحث عنها" : "اجمع السلسلة"}
      </button>
    </form>
  );
}

function NewSeries() {
  return (
    <main>
      <Link href={PAGE} className="up">سلاسل سبق</Link>
      <h1>سلسلة جديدة</h1>
      <LinkForm />
      <section className="sheet blank">
        <img src={RAWI_IMAGE} alt="راوي، بوت السلاسل" />
        <h2>راوي ينتظر الرابط</h2>
        <p>يجمع تغريدات الحساب نفسه، ويحفظ نسخة من الفيديوهات والصور في سبق. أضف ما تملكه سبق أو لديها إذن بنشره.</p>
      </section>
    </main>
  );
}

// ---------- المحرر ----------

type PartEdit = Partial<Pick<ThreadAdminPart, "label" | "text" | "hidden">>;
interface Edits {
  fields: Partial<Pick<ThreadAdminSeries, "title" | "intro" | "topic" | "coverPartId" | "onHome" | "inArticles" | "related">>;
  parts: Record<string, PartEdit>;
}
const NO_EDITS: Edits = { fields: {}, parts: {} };

function toUpdate(edits: Edits, parts: ThreadAdminPart[]): ThreadUpdateInput {
  const { related, ...fields } = edits.fields;
  return {
    ...fields,
    ...(related ? { relatedArticleIds: related.map((a) => a.id) } : {}),
    ...(Object.keys(edits.parts).length
      ? { parts: parts.map((p) => ({ id: p.id, label: p.label, text: p.text, hidden: p.hidden })) }
      : {}),
  };
}

function SeriesEditor({ id }: { id: string }) {
  const key = `${API}/${id}`;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: server, isLoading, isError, error, refetch } = useQuery<ThreadAdminSeries | null>({
    queryKey: [key],
    refetchInterval: (query) => {
      const parts = query.state.data?.parts ?? [];
      return parts.some((p) => p.saveStatus === "pending" || p.saveStatus === "saving") ? POLL_MS : false;
    },
  });
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const asked = useRef(new Set<string>());
  const dirty = Object.keys(edits.fields).length > 0 || Object.keys(edits.parts).length > 0;

  const accept = (series: ThreadAdminSeries) => {
    queryClient.setQueryData([key], series);
    void queryClient.invalidateQueries({ queryKey: [API], exact: true });
    void queryClient.invalidateQueries({ queryKey: ["/api/threads"] });
  };

  // جزء بعد جزء: التالي يبدأ حين ينتهي الذي قبله.
  const next = server?.parts.some((p) => p.saveStatus === "saving")
    ? undefined
    : server?.parts.find((p) => p.saveStatus === "pending")?.id;
  useEffect(() => {
    if (!next || asked.current.has(next)) return;
    asked.current.add(next);
    post(`${key}/parts/${next}/save`)
      .catch(() => asked.current.delete(next))
      .finally(() => void queryClient.invalidateQueries({ queryKey: [key] }));
  }, [next, key, queryClient]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const parts = (server?.parts ?? []).map((p) => ({ ...p, ...edits.parts[p.id] }));

  const submit = useMutation({
    mutationFn: async (action: "save" | "publish" | "hide") => {
      let result: ThreadAdminSeries | null = null;
      if (dirty) {
        result = await apiRequest<ThreadAdminSeries>(key, {
          method: "PATCH",
          body: JSON.stringify(toUpdate(edits, parts)),
          silent: true,
        });
        accept(result);
        setEdits(NO_EDITS);
      }
      if (action !== "save") result = await post<ThreadAdminSeries>(`${key}/${action}`);
      return { action, result };
    },
    onSuccess: ({ action, result }) => {
      if (result) accept(result);
      toast({ title: action === "publish" ? "نُشرت السلسلة" : action === "hide" ? "أُخفيت السلسلة عن القراء" : "حُفظت التعديلات" });
    },
    onError: (e) => toast({ title: messageOf(e), variant: "destructive" }),
  });

  const retry = useMutation({
    mutationFn: (partId: string) => post(`${key}/parts/${partId}/save`),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: [key] }),
    onError: (e) => toast({ title: messageOf(e), variant: "destructive" }),
  });

  if (isLoading) return <main><p className="note" role="status">جارٍ التحميل</p></main>;
  if (isError || !server) {
    return (
      <main>
        <Link href={PAGE} className="up">سلاسل سبق</Link>
        <p className="note">{isError ? messageOf(error) : "السلسلة غير موجودة"} <button type="button" className="text-btn" onClick={() => void refetch()}>حاول مرة أخرى</button></p>
      </main>
    );
  }

  const series = { ...server, ...edits.fields };
  const setField = (fields: Edits["fields"]) => setEdits((e) => ({ ...e, fields: { ...e.fields, ...fields } }));
  const setPart = (partId: string, edit: PartEdit) =>
    setEdits((e) => ({ ...e, parts: { ...e.parts, [partId]: { ...e.parts[partId], ...edit } } }));

  const visible = parts.filter((p) => !p.hidden);
  const collecting = parts.some((p) => p.saveStatus === "pending" || p.saveStatus === "saving");
  const failed = visible.filter((p) => p.saveStatus === "failed").length;
  const ready = visible.length > 0 && visible.every((p) => p.saveStatus === "saved") && series.title.trim().length > 0;
  const covers = visible.filter((p) => p.previewUrl);
  const cover = covers.find((p) => p.id === series.coverPartId) ?? covers[0];
  const published = server.status === "published";

  return (
    <main>
      <Link href={PAGE} className="up">سلاسل سبق</Link>
      <div className="head">
        <h1>{server.publishedAt ? series.title || "سلسلة بلا عنوان" : "سلسلة جديدة"}</h1>
        {published && <a className="text-btn" href={`/threads/${server.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />شاهدها في الموقع</a>}
      </div>
      {!server.publishedAt && <LinkForm initial={server.sourceUrl} />}
      <div className="cols">
        <Collected parts={parts} collecting={collecting} failed={failed} onPart={setPart} onRetry={(p) => retry.mutate(p)}>
          <AddTweet seriesId={id} onAdded={accept} />
        </Collected>
        <section className="sheet form">
          <label>عنوان السلسلة<input className="big" value={series.title} maxLength={160} onChange={(e) => setField({ title: e.target.value })} data-testid="input-thread-title" /></label>
          <label>القسم<input value={series.topic} maxLength={40} placeholder="تراث" onChange={(e) => setField({ topic: e.target.value })} /></label>
          <label>مقدمة قصيرة (اختياري)<textarea rows={2} value={series.intro} maxLength={400} onChange={(e) => setField({ intro: e.target.value })} /></label>
          {covers.length > 0 && (
            <div>
              <span className="lbl">الغلاف</span>
              <div className="covers">
                {covers.map((p) => (
                  <button key={p.id} type="button" aria-pressed={p.id === cover?.id} aria-label={`اجعل صورة «${p.label}» غلافًا`} onClick={() => setField({ coverPartId: p.id })}>
                    <img src={p.previewUrl!} alt="" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <Toggle title="الصفحة الرئيسية" hint="تتصدر قسم سلاسل سبق" checked={series.onHome} onChange={(onHome) => setField({ onHome })} />
            <Toggle title="داخل الأخبار المرتبطة" hint="بطاقة صغيرة في آخر الخبر" checked={series.inArticles} onChange={(inArticles) => setField({ inArticles })} />
          </div>
          <RelatedPicker value={series.related} onChange={(related) => setField({ related })} />
          {published ? (
            <>
              <button type="button" className="main-btn wide" disabled={!dirty || !ready || submit.isPending} onClick={() => submit.mutate("save")}>احفظ التعديلات</button>
              <button type="button" className="text-btn center" disabled={submit.isPending} onClick={() => submit.mutate("hide")}>أخفِ السلسلة عن القراء</button>
            </>
          ) : (
            <>
              <button type="button" className="main-btn wide" disabled={!ready || submit.isPending} onClick={() => submit.mutate("publish")} data-testid="button-publish-thread">
                {collecting ? "النشر بعد اكتمال الجمع" : failed ? "عالج الأجزاء المتعثرة أولًا" : "انشر السلسلة"}
              </button>
              {dirty && <button type="button" className="text-btn center" disabled={submit.isPending || !series.title.trim()} onClick={() => submit.mutate("save")}>احفظ كمسودة</button>}
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function Toggle({ title, hint, checked, onChange }: { title: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span><strong>{title}</strong><small>{hint}</small></span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function kindText(p: ThreadAdminPart): string {
  if (p.type === "video") return p.durationSec ? `فيديو ${formatClock(p.durationSec)}` : "فيديو";
  return p.type === "image" ? "صورة" : "نص";
}

function stateText(p: ThreadAdminPart): string {
  if (p.hidden) return "مخفي عن القراء";
  return { saved: "محفوظ في سبق", saving: "جارٍ الحفظ", pending: "في الانتظار", failed: "تعذر الحفظ" }[p.saveStatus];
}

function Collected({ parts, collecting, failed, onPart, onRetry, children }: {
  parts: ThreadAdminPart[];
  collecting: boolean;
  failed: number;
  onPart: (id: string, edit: PartEdit) => void;
  onRetry: (id: string) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = useRef<Array<HTMLLIElement | null>>([]);
  const [line, setLine] = useState({ at: 0, end: 0 });

  const waiting = parts.findIndex((p) => p.saveStatus === "pending" || p.saveStatus === "saving");
  const at = waiting === -1 ? parts.length - 1 : waiting;

  // راوي يقف بجانب الجزء الذي يجمعه، مهما كان ارتفاع الصفوف.
  useEffect(() => {
    const measure = () => setLine({
      at: rows.current[at]?.offsetTop ?? 0,
      end: rows.current[parts.length - 1]?.offsetTop ?? 0,
    });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [at, parts.length, open]);

  const videos = parts.filter((p) => p.type === "video").length;
  const tweets = new Set(parts.map((p) => p.tweetUrl)).size;
  const status = collecting
    ? `راوي يجمع الجزء ${at + 1} من ${parts.length}`
    : failed
      ? `تعذر حفظ ${partsText(failed)}`
      : `اكتملت: ${tweetsText(tweets)}${videos ? ` و${videosText(videos)}` : ""}`;

  return (
    <section className="sheet collected">
      <h2 aria-live="polite">{status}</h2>
      <div className="track">
        <span className="rail" style={{ height: line.end }} aria-hidden="true" />
        <span className="rail done" style={{ height: line.at }} aria-hidden="true" />
        <img className="bot" src={RAWI_IMAGE} alt="راوي يجمع التغريدات" style={{ transform: `translateY(${line.at}px)` }} />
        <ol>
          {parts.map((p, i) => (
            <li key={p.id} ref={(el) => { rows.current[i] = el; }} className={`${p.saveStatus}${p.hidden ? " off" : ""}`}>
              <div className="row">
                {p.previewUrl ? <img src={p.previewUrl} alt="" /> : <span className="ph">نص</span>}
                <div className="b">
                  <strong>{p.label}</strong>
                  <small>{p.text}</small>
                </div>
                <div className="s">
                  <b>{kindText(p)}</b>
                  <span className={p.saveStatus === "failed" ? "bad" : undefined}>{stateText(p)}</span>
                </div>
                <div className="a">
                  {p.saveStatus === "failed" && <button type="button" aria-label={`أعد حفظ «${p.label}»`} title={p.saveError ?? "أعد الحفظ"} onClick={() => onRetry(p.id)}><RotateCw aria-hidden="true" /></button>}
                  <button type="button" aria-label={`عدّل «${p.label}»`} aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}><Pencil aria-hidden="true" /></button>
                  <button type="button" aria-label={p.hidden ? `أظهر «${p.label}»` : `أخفِ «${p.label}»`} onClick={() => onPart(p.id, { hidden: !p.hidden })}>{p.hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</button>
                </div>
              </div>
              {p.saveStatus === "failed" && p.saveError && <p className="bad">{p.saveError}</p>}
              {open === p.id && (
                <div className="edit">
                  <label>اسم الجزء<input value={p.label} maxLength={40} onChange={(e) => onPart(p.id, { label: e.target.value })} /></label>
                  <label>النص<textarea rows={4} value={p.text} maxLength={4000} onChange={(e) => onPart(p.id, { text: e.target.value })} /></label>
                  <a href={p.tweetUrl} target="_blank" rel="noopener noreferrer">افتح التغريدة</a>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
      {children}
    </section>
  );
}

function AddTweet({ seriesId, onAdded }: { seriesId: string; onAdded: (series: ThreadAdminSeries) => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const { toast } = useToast();
  const add = useMutation({
    mutationFn: () => post<ThreadAdminSeries>(`${API}/${seriesId}/tweets`, { url }),
    onSuccess: (series) => { onAdded(series); setUrl(""); setOpen(false); },
    onError: (e) => toast({ title: messageOf(e), variant: "destructive" }),
  });
  if (!open) return <p className="missing">ناقصة تغريدة؟ <button type="button" className="text-btn" onClick={() => setOpen(true)}>أضفها برابطها</button></p>;
  const submit = (e: FormEvent) => { e.preventDefault(); if (url.trim()) add.mutate(); };
  return (
    <form className="collect small" onSubmit={submit}>
      <label>رابط التغريدة الناقصة<input autoFocus type="text" inputMode="url" dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
      <button type="submit" className="main-btn" disabled={add.isPending || !url.trim()}>{add.isPending ? "جارٍ الإضافة" : "أضفها"}</button>
    </form>
  );
}

function RelatedPicker({ value, onChange }: { value: ThreadRelatedArticle[]; onChange: (v: ThreadRelatedArticle[]) => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), 350);
    return () => window.clearTimeout(id);
  }, [text]);
  const { data } = useQuery<ThreadRelatedArticle[] | null>({
    queryKey: [`/api/articles/search-simple?q=${encodeURIComponent(q)}`],
    enabled: q.length >= 2,
  });
  const found = q.length >= 2 && Array.isArray(data) ? data.filter((a) => !value.some((v) => v.id === a.id)).slice(0, 5) : [];
  return (
    <div className="related">
      <label>الأخبار المرتبطة<input value={text} placeholder="ابحث بعنوان الخبر" disabled={value.length >= 12} onChange={(e) => setText(e.target.value)} data-testid="input-thread-related" /></label>
      {found.map((a) => (
        <button key={a.id} type="button" className="hit" onClick={() => {
          onChange([...value, { id: a.id, title: a.title, slug: a.slug, imageUrl: a.imageUrl }]);
          setText("");
          setQ("");
        }}>{a.title}</button>
      ))}
      {q.length >= 2 && Array.isArray(data) && data.length === 0 && <p className="note">لا نتائج لهذا العنوان</p>}
      {value.map((a) => (
        <div key={a.id} className="picked">
          <span>{a.title}</span>
          <button type="button" aria-label={`أزل «${a.title}»`} onClick={() => onChange(value.filter((v) => v.id !== a.id))}><X aria-hidden="true" /></button>
        </div>
      ))}
    </div>
  );
}
