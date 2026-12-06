/**
 * «سجل الوعود» (/dashboard/promises): ما وعدت به الجهات في أخبار سبق المنشورة، بخط زمني،
 * وبوت الخدمة «وفيّ» يمشي بين السطور ويشير إلى الوعد الذي يتكلم عنه. النموذج المعتمد:
 * https://claude.ai/artifact/2BQ4XCiUSQYgG4YXsqXEGE (2026-12-06).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { WAFI_CSS, WafiBot, type WafiAccessory, type WafiMood, type WafiPlace } from "@/components/promises/WafiBot";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { formatGregorianAr, toYmd } from "@shared/occasionDates";
import {
  PROMISE_BOT,
  PROMISE_DATE_TYPE_LABELS,
  PROMISE_GROUPS,
  PROMISE_GROUP_LABELS,
  PROMISE_STATUS_LABELS,
  countdownAr,
  isPromiseDateType,
  type PromiseGroup,
} from "@shared/promiseTracker";

type ArticleRef = { id: string; title: string; slug: string; publishedAt: string | null; categoryName: string | null } | null;
type PromiseRow = {
  id: string;
  what: string;
  entity: string;
  entityKind: string | null;
  sector: string | null;
  quote: string | null;
  dateType: string;
  dueDate: string | null;
  dateBasis: string | null;
  previousDueDate: string | null;
  status: "open" | "postponed" | "fulfilled" | "cancelled";
  displayStatus: "open" | "postponed" | "fulfilled" | "cancelled" | "late";
  group: PromiseGroup;
  reviewState: string;
  confidence: number;
  ownerId: string | null;
  ownerName: string | null;
  source: string;
  createdAt: string;
  article: ArticleRef;
  remindersSent: Record<string, string>;
};
type Suggestion = {
  id: string;
  promiseId: string;
  outcome: string;
  newDueDate: string | null;
  note: string | null;
  articleId: string;
  articleTitle: string;
  articleSlug: string;
};
type ArchiveState = { running: boolean; days: number; scanned: number; added: number; pending: number; finishedAt: string | null; error: string | null };
type ListPayload = {
  today: string;
  promises: PromiseRow[];
  pending: PromiseRow[];
  suggestions: Suggestion[];
  viewerId: string;
  canManage: boolean;
  canScanArchive: boolean;
  paused: boolean;
  archiveScan: ArchiveState;
};
type DetailPayload = {
  promise: PromiseRow;
  links: Array<{ id: string; outcome: string; newDueDate: string | null; note: string | null; state: string; articleTitle: string; articleSlug: string; publishedAt: string | null }>;
};

const LIST_QUERY = ["/api/promises"];
const SEEN_PREF_ID = "promise-tracker-seen-at";

const STATUS_CLASS: Record<PromiseRow["displayStatus"], string> = {
  open: "bg-[#E6F4FD] text-[#0B6FA8]",
  postponed: "bg-[#EFEDFF] text-[#5A4CC4]",
  late: "bg-[#FFF3DF] text-[#A8650C]",
  fulfilled: "bg-[#E5F5EC] text-[#1B7F52]",
  cancelled: "bg-[#F0F2F5] text-[#5B6B7A]",
};
const OUTCOME_LABEL: Record<string, string> = { fulfilled: "تحقق", postponed: "تأجّل", cancelled: "أُلغي", related: "مرتبط" };

const fmtDate = (iso: string | null) => {
  const d = toYmd(iso);
  return d ? formatGregorianAr(d) : "بلا تاريخ";
};
const articleHref = (slug: string) => `/article/${slug}`;
const pluralPromises = (n: number) => (n === 1 ? "وعد واحد" : n === 2 ? "وعدان" : n <= 10 ? `${n} وعود` : `${n} وعدًا`);

function DateTypeChip({ type }: { type: string }) {
  const t = isPromiseDateType(type) ? type : "open";
  const cls = t === "explicit" ? "border-[#CFE3F2] text-[#0B6FA8]" : t === "estimated" ? "border-dashed border-[#CFE3F2] text-[#0B6FA8]" : "border-[#D5DCE3] text-[#5B6B7A]";
  return <span className={`rounded-full border px-2 text-xs ${cls}`}>{PROMISE_DATE_TYPE_LABELS[t]}</span>;
}

export default function PromiseTracker() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, isError, refetch } = useQuery<ListPayload>({ queryKey: LIST_QUERY, refetchInterval: (q) => (q.state.data?.archiveScan?.running ? 5000 : false) });
  const [filter, setFilter] = useState<"all" | "gov" | "private" | "mine">("all");
  const [term, setTerm] = useState("");
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("id"));

  const today = useMemo(() => toYmd(data?.today ?? null) ?? toYmd(new Date().toISOString().slice(0, 10))!, [data?.today]);
  const promises = Array.isArray(data?.promises) ? data!.promises : [];
  const pending = Array.isArray(data?.pending) ? data!.pending : [];
  const suggestions = Array.isArray(data?.suggestions) ? data!.suggestions : [];

  const visible = useMemo(() => {
    const t = term.trim();
    return promises.filter(
      (p) =>
        (filter === "all" || (filter === "mine" ? p.ownerId === data?.viewerId : p.entityKind === filter)) &&
        (!t || `${p.what} ${p.entity} ${p.sector ?? ""}`.includes(t)),
    );
  }, [promises, filter, term, data?.viewerId]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of promises) c[p.group] = (c[p.group] ?? 0) + 1;
    return c;
  }, [promises]);
  const active = promises.filter((p) => p.group !== "done").length;

  // ─── «وفيّ» ───
  const pageRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<WafiPlace | null>(null);
  const [mood, setMood] = useState<WafiMood>("drop");
  const [acc, setAcc] = useState<WafiAccessory>(null);
  const [bubble, setBubble] = useState<ReactNode | null>(null);
  const [pulse, setPulse] = useState(0);
  const [botAt, setBotAt] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<{ id: string; tone: "blue" | "amber" | "green" } | null>(null);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const bubbleTimer = useRef<number>();

  const say = useCallback((node: ReactNode, m: WafiMood = "idle", a: WafiAccessory = null, ms = 0) => {
    setBubble(node);
    setMood(m);
    setAcc(a);
    setPulse((n) => n + 1);
    window.clearTimeout(bubbleTimer.current);
    if (ms) bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  const rel = (el: Element) => {
    const a = el.getBoundingClientRect();
    const b = pageRef.current!.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
  };
  const narrow = () => window.innerWidth <= 640;

  const goHome = useCallback(() => {
    if (!heroRef.current || !pageRef.current) return;
    setBotAt(null);
    const h = rel(heroRef.current);
    const nb = window.innerWidth <= 980;
    const s = nb ? 92 : 124;
    setPlace({ x: nb ? h.x + 14 : h.x + 46, y: h.y + h.h - s - (nb ? 20 : 28), size: s, side: "r" });
  }, []);

  const goRow = useCallback(
    (id: string) => {
      const row = document.getElementById(`promise-${id}`);
      if (!row || !listRef.current || narrow()) {
        goHome();
        row?.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      setBotAt(id);
      const a = rel(row);
      const l = rel(listRef.current);
      setPlace({ x: l.x + l.w - 78, y: a.y + a.h / 2 - 36, size: 72, side: "l" });
      window.setTimeout(() => row.scrollIntoView({ block: "center", behavior: "smooth" }), 200);
    },
    [goHome],
  );

  useLayoutEffect(() => {
    const onResize = () => (botAt ? goRow(botAt) : goHome());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [botAt, goHome, goRow]);

  // أول تحميل: يهبط، يحيّي بملخص، ثم يذهب لأهم شيء (جديد ← متأخر ← هذا الأسبوع).
  const greeted = useRef(false);
  useEffect(() => {
    if (!data || greeted.current || !heroRef.current) return;
    greeted.current = true;
    requestAnimationFrame(goHome);
    let seenAt = 0;
    try {
      seenAt = Number(localStorage.getItem(SEEN_PREF_ID) || 0);
      localStorage.setItem(SEEN_PREF_ID, String(Date.now()));
    } catch {
      /* ignore */
    }
    if (data.paused) {
      say(<>أنا متوقف مؤقتًا. السجل يبقى كما هو.</>, "sleep", "zzz");
      return;
    }
    if (data.archiveScan?.running) {
      say(<>أقرأ الأرشيف الآن… قرأت <b>{data.archiveScan.scanned}</b> خبرًا.</>, "read", "paper");
      return;
    }
    if (!promises.length && !pending.length) {
      say(<>السجل فارغ. أقرأ كل خبر يُنشر، وأول وعد بتاريخ سيظهر هنا.</>, "sleep", "zzz");
      return;
    }
    const late = promises.filter((p) => p.group === "late");
    const week = promises.filter((p) => p.group === "week");
    const fresh = seenAt ? promises.filter((p) => new Date(p.createdAt).getTime() > seenAt) : [];
    say(
      <>
        صباح الخير! <b>{week.length}</b> {week.length === 1 ? "وعد يحل" : "وعود تحل"} هذا الأسبوع، و<b>{late.length}</b> متأخرة
        {pending.length ? <>، و<b>{pending.length}</b> تنتظر تأكيدك</> : null}.
      </>,
      "drop",
      null,
    );
    window.setTimeout(() => {
      if (fresh.length) {
        setNewIds(new Set(fresh.map((p) => p.id)));
        const first = fresh[0];
        goRow(first.id);
        setHighlight({ id: first.id, tone: "blue" });
        window.setTimeout(() => say(<>التقطت <b>{pluralPromises(fresh.length)}</b> منذ زيارتك الأخيرة.</>, "hop", "paper", 7000), 900);
      } else if (late.length) {
        const first = late[0];
        goRow(first.id);
        setHighlight({ id: first.id, tone: "amber" });
        window.setTimeout(
          () =>
            say(
              <>
                فات موعد «{first.what}» {countdownAr(first.dueDate, today).replace("فات ", "")}.
                <div className="mt-2 flex gap-2">
                  <button className="rounded-full bg-[#1E9BE6] px-3 py-1 text-[13px] font-medium text-white" onClick={() => setOpenId(first.id)}>
                    حدّث الحالة
                  </button>
                  <button className="rounded-full bg-[#F0F4F8] px-3 py-1 text-[13px]" onClick={() => { setBubble(null); setHighlight(null); goHome(); setMood("idle"); setAcc(null); }}>
                    لاحقًا
                  </button>
                </div>
              </>,
              "worry",
              "sweat",
            ),
          900,
        );
      } else if (week.length) {
        const first = week[0];
        goRow(first.id);
        setHighlight({ id: first.id, tone: "blue" });
        window.setTimeout(() => say(<>{countdownAr(first.dueDate, today)}: «{first.what}».</>, "idle", "bell", 7000), 900);
      }
    }, 4200);
  }, [data, goHome, goRow, pending.length, promises, say, today]);

  // ─── الأفعال ───
  const invalidate = () => qc.invalidateQueries({ queryKey: LIST_QUERY });
  const patch = useMutation({
    mutationFn: (v: { id: string; body: Record<string, unknown> }) =>
      apiRequest<DetailPayload>(`/api/promises/${v.id}`, { method: "PATCH", body: JSON.stringify(v.body), headers: { "Content-Type": "application/json" } }),
    onSuccess: async (res, v) => {
      await invalidate();
      qc.setQueryData(["/api/promises", v.id], res);
      const s = v.body.status;
      if (s === "fulfilled") {
        setOpenId(null);
        window.setTimeout(() => {
          goRow(v.id);
          setHighlight({ id: v.id, tone: "green" });
          say(<>تحقق! نقلته إلى «{PROMISE_GROUP_LABELS.done}».</>, "joy", "spark", 6000);
        }, 450);
      } else if (s === "postponed") say(<>أعدت جدولة التذكيرات على الموعد الجديد.</>, "hop", null, 5000);
      else if (s === "cancelled") say(<>سجلته ملغى. لن أذكّر به بعد الآن.</>, "hop", null, 5000);
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });
  const review = useMutation({
    mutationFn: (v: { id: string; accept: boolean }) =>
      apiRequest(`/api/promises/${v.id}/review`, { method: "POST", body: JSON.stringify({ accept: v.accept }), headers: { "Content-Type": "application/json" } }),
    onSuccess: async (_r, v) => {
      await invalidate();
      if (v.accept) {
        setNewIds(new Set([v.id]));
        window.setTimeout(() => {
          goRow(v.id);
          setHighlight({ id: v.id, tone: "blue" });
          say(<>تمام، سجلته.</>, "hop", "paper", 4500);
        }, 300);
      } else say(<>فهمت، ليس وعدًا.</>, "hop", null, 3500);
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });
  const decide = useMutation({
    mutationFn: (v: { id: string; accept: boolean; promiseId: string; outcome: string }) =>
      apiRequest(`/api/promises/links/${v.id}/decide`, { method: "POST", body: JSON.stringify({ accept: v.accept }), headers: { "Content-Type": "application/json" } }),
    onSuccess: async (_r, v) => {
      await invalidate();
      if (!v.accept) return;
      window.setTimeout(() => {
        goRow(v.promiseId);
        if (v.outcome === "fulfilled") {
          setHighlight({ id: v.promiseId, tone: "green" });
          say(<>تحقق! ربطت الخبرين.</>, "joy", "spark", 6000);
        } else say(<>ربطت الخبر بالوعد.</>, "hop", null, 4500);
      }, 300);
    },
  });
  const scan = useMutation({
    mutationFn: (days: number) => apiRequest("/api/promises/archive-scan", { method: "POST", body: JSON.stringify({ days }), headers: { "Content-Type": "application/json" } }),
    onSuccess: async () => {
      await invalidate();
      goHome();
      say(<>بدأت قراءة الأرشيف. سأضيف ما أجده تباعًا.</>, "read", "paper");
    },
    onError: (e: Error) => toast({ title: "تعذر بدء المسح", description: e.message, variant: "destructive" }),
  });

  // تقدم مسح الأرشيف
  const lastScan = useRef<ArchiveState | null>(null);
  useEffect(() => {
    const a = data?.archiveScan;
    if (!a) return;
    if (a.running) say(<>أقرأ الأرشيف… <b>{a.scanned}</b> خبرًا حتى الآن، وجدت <b>{a.added + a.pending}</b> وعدًا.</>, "read", "paper");
    else if (lastScan.current?.running) say(<>انتهيت من الأرشيف: <b>{a.added}</b> وعدًا في السجل و<b>{a.pending}</b> تنتظر تأكيدك.</>, "joy", "spark", 8000);
    lastScan.current = a;
  }, [data?.archiveScan, say]);

  const summary = () =>
    say(
      <>
        ملخص اليوم: <b>{counts.week ?? 0}</b> هذا الأسبوع، و<b>{counts.late ?? 0}</b> متأخرة، و<b>{pending.length}</b> تنتظر تأكيدك.
      </>,
      "hop",
      null,
      6000,
    );

  const rowTone = (id: string) =>
    highlight?.id === id
      ? highlight.tone === "amber"
        ? "bg-[#FFF8EC] shadow-[inset_0_0_0_2px_#F3CD8E]"
        : highlight.tone === "green"
          ? "bg-[#EEF9F3] shadow-[inset_0_0_0_2px_#9FD9B9]"
          : "bg-[#EEF7FE] shadow-[inset_0_0_0_2px_#9ED3F6]"
      : "";

  const weekN = counts.week ?? 0;
  const lateN = counts.late ?? 0;

  return (
    <DashboardLayout>
      <style>{WAFI_CSS}</style>
      <div ref={pageRef} dir="rtl" className="relative mx-auto max-w-[1240px] bg-[#F4F7FB] px-3 pb-16 pt-4 text-[#1B2B3A] sm:px-6">
        <section
          ref={heroRef}
          className="relative grid min-h-[250px] grid-cols-1 gap-5 overflow-hidden rounded-3xl p-6 lg:grid-cols-[minmax(0,1fr)_330px] lg:p-8"
          style={{ background: "linear-gradient(130deg,#E2F1FD 0%,#EEF5FF 45%,#ECEAFF 100%)" }}
        >
          <div>
            <div className="text-[13px] text-[#5B6B7A]">
              معك <b className="text-[#0B6FA8]">{PROMISE_BOT.name}</b>، يتابع ما وعدت به الجهات في أخبار سبق المنشورة
            </div>
            <h1 className="mb-1.5 mt-1 text-[clamp(28px,3.4vw,40px)] font-bold leading-tight">
              <span className="text-[#1E9BE6]">{weekN}</span> {weekN === 1 ? "وعد يحل" : "وعود تحل"} هذا الأسبوع
            </h1>
            <p className="m-0 max-w-[56ch] text-[#5B6B7A]">
              {lateN ? `و${pluralPromises(lateN)} ${lateN === 1 ? "فات موعده وينتظر" : "فات موعدها وتنتظر"} تحديث الحالة. ` : "لا وعود متأخرة. "}
              أقرأ كل خبر يُنشر وأسجّل ما فيه من وعود بتاريخها.
            </p>
            <div className="mt-5 flex w-max max-w-full flex-wrap rounded-2xl bg-white/75">
              {[
                [active, "قائم"],
                [lateN, "متأخر"],
                [weekN, "هذا الأسبوع"],
                [counts.done ?? 0, "تحقق أو أُلغي"],
                [pending.length, "بانتظار تأكيدك"],
              ].map(([n, l], i) => (
                <div key={String(l)} className={`px-4 py-2.5 ${i ? "border-s border-[#EEF2F6]" : ""}`}>
                  <b className="block text-[22px] leading-tight">{n}</b>
                  <span className="text-[13px] text-[#5B6B7A]">{l}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="h-[150px] lg:h-auto" aria-hidden="true" />
        </section>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
          <main className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(20,50,80,.05)]">
            <div className="flex flex-wrap items-center gap-2 px-4 pb-2 pt-4" role="group" aria-label="تصفية">
              {(
                [
                  ["all", "الكل"],
                  ["gov", "حكومي"],
                  ["private", "خاص"],
                  ["mine", "مسؤوليتي"],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => setFilter(k)}
                  className={`min-h-[36px] rounded-full border px-4 text-[13px] ${filter === k ? "border-[#1E9BE6] bg-[#1E9BE6] text-white" : "border-[#DCE6F0] bg-white hover:border-[#1E9BE6]"}`}
                >
                  {l}
                </button>
              ))}
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="ابحث بجهة أو مشروع"
                aria-label="بحث"
                className="min-h-[38px] min-w-0 flex-[1_1_180px] rounded-full border border-[#DCE6F0] bg-[#FAFCFE] px-4 text-sm outline-none focus:border-[#1E9BE6]"
              />
            </div>

            <div ref={listRef} className="relative px-2 pb-4 sm:pe-2 sm:ps-[92px]">
              <div
                className="absolute bottom-4 right-[44px] top-4 hidden w-0.5 sm:block"
                style={{ background: "repeating-linear-gradient(#DCE8F3 0 6px,transparent 6px 12px)" }}
              />
              {isLoading && <div className="p-10 text-center text-[#5B6B7A]">يحمّل {PROMISE_BOT.name} السجل…</div>}
              {isError && (
                <div className="p-10 text-center text-[#5B6B7A]">
                  تعذر تحميل السجل.{" "}
                  <button className="text-[#0B6FA8] underline" onClick={() => refetch()}>
                    أعد المحاولة
                  </button>
                </div>
              )}
              {data && !promises.length && (
                <div className="px-5 py-12 text-center text-[#5B6B7A]">
                  <h3 className="mb-1.5 text-xl font-semibold text-[#1B2B3A]">السجل فارغ</h3>
                  <p>لم يلتقط {PROMISE_BOT.name} أي وعد بعد. أول وعد بتاريخ في خبر منشور سيظهر هنا.</p>
                  {data.canScanArchive && !data.archiveScan?.running && (
                    <button
                      className="mt-3 rounded-full bg-[#1E9BE6] px-5 py-2.5 font-medium text-white disabled:opacity-60"
                      disabled={scan.isPending}
                      onClick={() => scan.mutate(365)}
                    >
                      امسح أرشيف آخر سنة
                    </button>
                  )}
                </div>
              )}
              {data && promises.length > 0 && !visible.length && <div className="p-10 text-center text-[#5B6B7A]">لا نتائج لهذا البحث.</div>}
              {PROMISE_GROUPS.map((g) => {
                const xs = visible.filter((p) => p.group === g);
                if (!xs.length) return null;
                return (
                  <div key={g}>
                    <div className="relative flex items-baseline gap-2.5 px-3 pb-1.5 pt-5">
                      <span
                        className="absolute -right-[54px] top-[26px] hidden h-3.5 w-3.5 rounded-full border-[3px] bg-white sm:block"
                        style={{ borderColor: g === "late" ? "#F3CD8E" : g === "week" ? "#1E9BE6" : "#C9DCEC" }}
                      />
                      <h2 className="m-0 text-[15px] font-semibold">{PROMISE_GROUP_LABELS[g]}</h2>
                      <small className="text-[13px] text-[#5B6B7A]">{xs.length}</small>
                    </div>
                    {xs.map((p, i) => (
                      <button
                        key={p.id}
                        id={`promise-${p.id}`}
                        onClick={() => setOpenId(p.id)}
                        className={`grid w-full grid-cols-1 gap-x-4 gap-y-1 rounded-2xl px-3.5 py-3 text-start transition-colors hover:bg-[#F7FBFE] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#9ED3F6] sm:grid-cols-[minmax(0,1fr)_auto] ${i ? "border-t border-[#EEF2F6]" : ""} ${rowTone(p.id)} ${newIds.has(p.id) ? "promise-row-new" : ""}`}
                      >
                        <div>
                          <div className="text-base font-semibold leading-snug">{p.what}</div>
                          <div className="mt-0.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[13px] text-[#5B6B7A]">
                            <span>{p.entity}</span>
                            {p.sector && <span>{p.sector}</span>}
                            <span className={`rounded-full px-2 text-xs font-medium ${STATUS_CLASS[p.displayStatus]}`}>{PROMISE_STATUS_LABELS[p.displayStatus]}</span>
                            {p.article && <span className="text-[#0B6FA8]">من خبر: {p.article.title}</span>}
                          </div>
                        </div>
                        <div className="self-center whitespace-nowrap sm:text-end">
                          <b className="block text-[15px]">{p.dueDate ? fmtDate(p.dueDate) : "—"}</b>
                          <DateTypeChip type={p.dateType} />{" "}
                          {p.group !== "done" && (
                            <span className={`text-[13px] font-semibold ${p.group === "late" ? "text-[#A8650C]" : "text-[#0B6FA8]"}`}>{countdownAr(p.dueDate, today)}</span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </main>

          <aside className="flex flex-col gap-5">
            {data?.canManage && (
              <section className="rounded-[20px] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,50,80,.05)]">
                <h2 className="m-0 text-[17px] font-semibold">بانتظار تأكيدك</h2>
                <p className="mb-3 mt-0.5 text-[13px] text-[#5B6B7A]">وعود لم يتأكد منها {PROMISE_BOT.name}. ضغطة واحدة تكفي.</p>
                {!pending.length && <p className="text-[13px] text-[#5B6B7A]">لا شيء ينتظرك.</p>}
                {pending.slice(0, 12).map((p, i) => (
                  <div key={p.id} className={`py-3 ${i ? "border-t border-[#EEF2F6]" : ""}`}>
                    <p className="m-0 text-sm">
                      <b>{p.what}</b>
                      <br />
                      <span className="text-xs text-[#5B6B7A]">
                        {p.entity} · {p.dueDate ? fmtDate(p.dueDate) : "بلا تاريخ"} · متأكد {p.confidence}%
                      </span>
                    </p>
                    {p.quote && <blockquote className="my-2 border-s-[3px] border-[#CFE3F2] ps-2.5 text-[13px] text-[#5B6B7A]">{p.quote}</blockquote>}
                    <div className="flex flex-wrap gap-2">
                      <button className="min-h-[40px] rounded-full bg-[#1E9BE6] px-4 text-sm font-medium text-white" onClick={() => review.mutate({ id: p.id, accept: true })}>
                        سجّله
                      </button>
                      <button className="min-h-[40px] rounded-full bg-[#F0F4F8] px-4 text-sm" onClick={() => review.mutate({ id: p.id, accept: false })}>
                        ليس وعدًا
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {data?.canManage && suggestions.length > 0 && (
              <section className="rounded-[20px] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,50,80,.05)]">
                <h2 className="m-0 text-[17px] font-semibold">أخبار جديدة عن وعود قائمة</h2>
                <p className="mb-3 mt-0.5 text-[13px] text-[#5B6B7A]">يقترح {PROMISE_BOT.name} ربطها وتحديث الحالة.</p>
                {suggestions.map((s, i) => {
                  const p = promises.find((x) => x.id === s.promiseId);
                  return (
                    <div key={s.id} className={`py-3 text-sm ${i ? "border-t border-[#EEF2F6]" : ""}`}>
                      <a href={articleHref(s.articleSlug)} target="_blank" rel="noreferrer" className="font-semibold text-[#0B6FA8]">
                        {s.articleTitle}
                      </a>
                      <div className="mt-1 text-[13px] text-[#5B6B7A]">
                        عن: {p ? p.what : "وعد قائم"} · <b>{OUTCOME_LABEL[s.outcome] ?? "مرتبط"}</b>
                        {s.newDueDate ? ` إلى ${fmtDate(s.newDueDate)}` : ""}
                      </div>
                      <div className="mt-2 flex gap-2">
                        <button
                          className="min-h-[38px] rounded-full bg-[#1E9BE6] px-4 text-[13px] font-medium text-white"
                          onClick={() => decide.mutate({ id: s.id, accept: true, promiseId: s.promiseId, outcome: s.outcome })}
                        >
                          {s.outcome === "fulfilled" ? "نعم، تحقق" : s.outcome === "postponed" ? "حدّث الموعد" : s.outcome === "cancelled" ? "نعم، أُلغي" : "اربط"}
                        </button>
                        <button
                          className="min-h-[38px] rounded-full bg-[#F0F4F8] px-4 text-[13px]"
                          onClick={() => decide.mutate({ id: s.id, accept: false, promiseId: s.promiseId, outcome: s.outcome })}
                        >
                          ليس هو
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            <section className="rounded-[20px] bg-white p-[18px] shadow-[0_1px_2px_rgba(20,50,80,.05)]">
              <div className="flex items-center gap-3">
                <img src={PROMISE_BOT.image} alt="" className="h-14 w-14 object-contain" />
                <div>
                  <h2 className="m-0 text-[17px] font-semibold">كيف يعمل {PROMISE_BOT.name}</h2>
                  <p className="m-0 text-[13px] text-[#5B6B7A]">يقرأ كل خبر بعد نشره بدقائق.</p>
                </div>
              </div>
              <ul className="mb-0 mt-3 list-none space-y-1.5 p-0 text-[13px] text-[#5B6B7A]">
                <li>الوعد الواضح يدخل السجل مباشرة، والمشكوك فيه ينتظر تأكيدك.</li>
                <li>يذكّر كاتب الخبر قبل الموعد بأسبوع، ويوم الموعد، وبعد فواته بثلاثة أيام، في مكتب سبق وصندوق الإشعارات.</li>
                <li>إذا نُشر خبر جديد عن المشروع نفسه يقترح ربطه وتحديث الحالة.</li>
              </ul>
              {data?.canScanArchive && promises.length > 0 && (
                <div className="mt-3 border-t border-[#EEF2F6] pt-3 text-[13px]">
                  {data.archiveScan?.running ? (
                    <span className="text-[#5B6B7A]">يقرأ الأرشيف: {data.archiveScan.scanned} خبرًا…</span>
                  ) : (
                    <button className="text-[#0B6FA8] underline-offset-2 hover:underline disabled:opacity-60" disabled={scan.isPending} onClick={() => scan.mutate(365)}>
                      امسح أرشيف آخر سنة
                    </button>
                  )}
                </div>
              )}
            </section>
          </aside>
        </div>

        <WafiBot place={place} mood={mood} accessory={acc} bubble={bubble} pulse={pulse} onClick={summary} />
      </div>

      {openId && (
        <PromiseDrawer
          id={openId}
          today={today}
          canManage={!!data?.canManage}
          saving={patch.isPending}
          onClose={() => {
            setOpenId(null);
            if (window.location.search.includes("id=")) window.history.replaceState(null, "", window.location.pathname);
          }}
          onPatch={(body) => patch.mutate({ id: openId, body })}
        />
      )}
    </DashboardLayout>
  );
}

function PromiseDrawer(props: {
  id: string;
  today: NonNullable<ReturnType<typeof toYmd>>;
  canManage: boolean;
  saving: boolean;
  onClose: () => void;
  onPatch: (body: Record<string, unknown>) => void;
}) {
  const { id, today, canManage, saving, onClose, onPatch } = props;
  const { data, isLoading } = useQuery<DetailPayload>({ queryKey: ["/api/promises", id] });
  const { data: owners } = useQuery<Array<{ id: string; name: string | null }>>({ queryKey: ["/api/promises/owners"], enabled: canManage });
  const [newDate, setNewDate] = useState("");
  const [postponing, setPostponing] = useState(false);
  const p = data?.promise;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const reminders = (() => {
    if (!p) return [];
    const sent = p.remindersSent || {};
    if (!p.dueDate) return [["كل 30 يومًا: «هل حُدد موعد؟»", Object.keys(sent).some((k) => k.startsWith("open30"))]] as const;
    return [
      ["قبل الموعد بأسبوع", !!sent[`week:${p.dueDate}`]],
      ["يوم الموعد", !!sent[`due:${p.dueDate}`]],
      ["بعد فواته بثلاثة أيام إن لم تُحدَّث الحالة", !!sent[`overdue:${p.dueDate}`]],
    ] as const;
  })();

  return (
    <>
      <div className="fixed inset-0 z-40 bg-[#1B2B3A]/20" onClick={onClose} />
      <aside
        dir="rtl"
        className="fixed bottom-0 left-0 top-0 z-50 w-full max-w-[480px] overflow-y-auto bg-white px-6 pb-10 pt-5 text-[#1B2B3A] shadow-[12px_0_40px_rgba(25,70,120,.12)]"
        aria-label="تفاصيل الوعد"
      >
        <button onClick={onClose} aria-label="إغلاق" className="float-left grid h-10 w-10 place-items-center rounded-full bg-[#F0F4F8]">
          <X className="h-4 w-4" />
        </button>
        {isLoading || !p ? (
          <div className="pt-16 text-center text-[#5B6B7A]">يحمّل…</div>
        ) : (
          <>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASS[p.displayStatus]}`}>{PROMISE_STATUS_LABELS[p.displayStatus]}</span>
            <h3 className="mb-1.5 mt-2.5 text-[22px] font-bold leading-snug">{p.what}</h3>
            <div className="text-sm text-[#5B6B7A]">
              {p.entity}
              {p.sector ? ` · ${p.sector}` : ""} · المسؤول: {p.ownerName ?? "غير محدد"}
            </div>

            <Section title="الموعد">
              <b className="text-xl">{fmtDate(p.dueDate)}</b> <DateTypeChip type={p.dateType} />{" "}
              {p.group !== "done" && <span className="text-[13px] font-semibold text-[#0B6FA8]">{countdownAr(p.dueDate, today)}</span>}
              {p.dateBasis && <div className="mt-1 text-[13px] text-[#5B6B7A]">حسبه {PROMISE_BOT.name} من: {p.dateBasis}</div>}
              {p.previousDueDate && <div className="text-[13px] text-[#5A4CC4]">تأجّل من {fmtDate(p.previousDueDate)}</div>}
            </Section>

            {p.quote && (
              <Section title="الجملة الأصلية من الخبر">
                <blockquote className="m-0 border-s-[3px] border-[#CFE3F2] ps-3">{p.quote}</blockquote>
                {p.article && (
                  <div className="mt-1.5 text-[13px]">
                    <a href={articleHref(p.article.slug)} target="_blank" rel="noreferrer" className="text-[#0B6FA8] underline-offset-2 hover:underline">
                      {p.article.title}
                    </a>
                    {p.article.publishedAt && <span className="text-[#5B6B7A]"> · نُشر {fmtDate(p.article.publishedAt.slice(0, 10))}</span>}
                  </div>
                )}
              </Section>
            )}

            <Section title="الحالة">
              <div className="flex flex-wrap gap-1.5">
                {(["open", "postponed", "fulfilled", "cancelled"] as const).map((s) => (
                  <button
                    key={s}
                    disabled={saving}
                    onClick={() => (s === "postponed" ? setPostponing(true) : onPatch({ status: s }))}
                    className={`min-h-[38px] rounded-full border px-3.5 text-sm ${p.status === s ? "border-[#1E9BE6] bg-[#1E9BE6] text-white" : "border-[#DCE6F0] bg-white"}`}
                  >
                    {PROMISE_STATUS_LABELS[s]}
                  </button>
                ))}
              </div>
              {postponing && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                  التاريخ الجديد:
                  <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className="rounded-xl border border-[#DCE6F0] px-2.5 py-1.5" />
                  <button
                    disabled={!newDate || saving}
                    onClick={() => {
                      onPatch({ status: "postponed", dueDate: newDate, dateType: "explicit" });
                      setPostponing(false);
                    }}
                    className="min-h-[36px] rounded-full bg-[#1E9BE6] px-4 text-white disabled:opacity-50"
                  >
                    احفظ
                  </button>
                </div>
              )}
              {p.displayStatus === "late" && <p className="mb-0 mt-2 text-[13px] text-[#A8650C]">فات موعده. اختر «تحقق» أو «تأجّل» بتاريخ جديد أو «أُلغي».</p>}
            </Section>

            <Section title="التذكيرات">
              <div className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 text-sm">
                {reminders.map(([label, done]) => (
                  <ReminderRow key={label} label={label} done={done} />
                ))}
              </div>
            </Section>

            <Section title="أخبار مرتبطة">
              {Array.isArray(data?.links) && data!.links.length ? (
                data!.links.map((l) => (
                  <div key={l.id} className="mb-1.5 rounded-2xl bg-[#F6FAFD] px-3 py-2.5 text-sm">
                    <a href={articleHref(l.articleSlug)} target="_blank" rel="noreferrer" className="text-[#0B6FA8]">
                      {l.articleTitle}
                    </a>{" "}
                    · <b>{OUTCOME_LABEL[l.outcome] ?? "مرتبط"}</b> {l.state === "suggested" ? "(مقترح)" : ""}
                  </div>
                ))
              ) : (
                <div className="rounded-2xl bg-[#F6FAFD] px-3 py-2.5 text-sm">لم يُنشر خبر جديد عن المشروع. سيقترح {PROMISE_BOT.name} الربط عند نشر خبر يشبهه.</div>
              )}
            </Section>

            {canManage && Array.isArray(owners) && (
              <Section title="المسؤول">
                <select
                  value={p.ownerId ?? ""}
                  onChange={(e) => onPatch({ ownerId: e.target.value || null })}
                  className="min-h-[40px] w-full rounded-xl border border-[#DCE6F0] bg-white px-3 text-sm"
                  aria-label="المسؤول"
                >
                  <option value="">غير محدد</option>
                  {owners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name ?? "بلا اسم"}
                    </option>
                  ))}
                </select>
              </Section>
            )}

            <Section>
              <button disabled className="min-h-[40px] cursor-default rounded-full bg-[#F5F7FA] px-4 text-sm text-[#8796A5]">
                أنشئ خبر متابعة <span className="ms-1.5 rounded-full bg-[#EBEFF3] px-2 text-xs">لاحقًا</span>
              </button>
            </Section>
          </>
        )}
      </aside>
    </>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="border-t border-[#EEF2F6] py-3.5 first-of-type:mt-3">
      {title && <h4 className="mb-2 mt-0 text-sm font-medium text-[#5B6B7A]">{title}</h4>}
      {children}
    </div>
  );
}

function ReminderRow({ label, done }: { label: string; done: boolean }) {
  return (
    <>
      <i className={`h-3 w-3 rounded-full border-2 ${done ? "border-[#1E9BE6] bg-[#1E9BE6]" : "border-[#BFD5E6]"}`} />
      <div>{label}</div>
      <span className="text-[13px] text-[#5B6B7A]">{done ? "أُرسل" : "مجدول"}</span>
    </>
  );
}
