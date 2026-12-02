/**
 * رادار سبق للأخبار v2 — لوحة مسؤول النظام. التصميم المعتمد (2026-12-02):
 * https://claude.ai/artifact/7FuvEFLV9dhFDVRAajDgpt
 * بطاقة واحدة لكل حدث، العنوان بلغته الأصلية + نبذة عربية، اتجاه التغطية للسعودي،
 * وقمع يبين ما حُذف قبل الذكاء الاصطناعي مع كلفة اليوم.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { formatDistanceToNowStrict } from "date-fns";
import { ar } from "date-fns/locale";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useToast } from "@/hooks/use-toast";

type Lane = "saudi" | "region" | "world" | "sport";
type Sentiment = "positive" | "neutral" | "negative";

interface StoryView {
  id: string;
  lane: Lane;
  status: string;
  sentiment: Sentiment | null;
  titleOriginal: string;
  linkOriginal: string;
  titleAr: string | null;
  summaryAr: string | null;
  reasonAr: string | null;
  importance: number | null;
  firstPublishedAt: string;
  draftArticleId: string | null;
  sources: { publisher: string; link: string; publishedAt: string | null }[];
}

interface SourceView {
  id: string;
  name: string;
  lane: string;
  isActive: boolean;
  lastSuccessAt: string | null;
  newestItemAt: string | null;
  lastItemCount: number | null;
  lastError: string | null;
  stale: boolean;
}

interface Overview {
  enabled: boolean;
  today: { fetched: number; fresh: number; stories: number; analyzed: number; costUsd: number };
  costCapUsd: number;
  models: { general: string; saudi: string };
  rules: { maxAgeHours: number; visibleHours: number };
  sources: SourceView[];
}

const TABS: { key: Lane; label: string }[] = [
  { key: "saudi", label: "السعودية في الإعلام الأجنبي" },
  { key: "region", label: "المنطقة والجيوسياسة" },
  { key: "world", label: "العالم" },
  { key: "sport", label: "الرياضة الكبرى" },
];

const SENT: Record<Sentiment, { label: string; cls: string; bar: string }> = {
  positive: { label: "إيجابي", cls: "bg-[#E5F6EF] text-[#12805C]", bar: "#3DBE8B" },
  neutral: { label: "محايد", cls: "bg-[#EEF2F6] text-[#56677A]", bar: "#B8C4D0" },
  negative: { label: "سلبي", cls: "bg-[#FDECEA] text-[#C0392B]", bar: "#E57368" },
};

const LANE_GROUP: Record<string, string> = {
  google_saudi: "بحث السعودية",
  world: "إعلام أجنبي كبير",
  region: "المنطقة",
  sport: "الرياضة",
};

const num = (n: number) => n.toLocaleString("en-US");
const ago = (iso: string | null) =>
  iso ? formatDistanceToNowStrict(new Date(iso), { locale: ar, addSuffix: true }) : "—";

export default function NewsRadar() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<Lane>("saudi");
  const [filter, setFilter] = useState<"all" | Sentiment>("all");
  const [openSources, setOpenSources] = useState<Set<string>>(new Set());

  const overviewQuery = useQuery<Overview | null>({ queryKey: ["/api/news-radar/overview"], refetchInterval: 60_000 });
  const storiesQuery = useQuery<{ stories: StoryView[] } | null>({
    queryKey: ["/api/news-radar/stories"],
    refetchInterval: 60_000,
  });
  const overview = overviewQuery.data ?? null;
  const stories = Array.isArray(storiesQuery.data?.stories) ? storiesQuery.data!.stories : [];

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/news-radar/overview"] });
    queryClient.invalidateQueries({ queryKey: ["/api/news-radar/stories"] });
  };
  const fail = (title: string) => (e: unknown) =>
    toast({ title, description: e instanceof Error ? e.message : String(e), variant: "destructive" });

  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      apiRequest("/api/news-radar/status", { method: "PATCH", body: JSON.stringify({ enabled }) }),
    onSuccess: refresh,
    onError: fail("تعذر تغيير حالة الرادار"),
  });
  const check = useMutation({
    mutationFn: () => apiRequest("/api/news-radar/sources/check", { method: "POST" }),
    onSuccess: () => {
      refresh();
      toast({ title: "اكتمل فحص المصادر", description: "جلب فقط، بلا ذكاء اصطناعي." });
    },
    onError: fail("تعذر فحص المصادر"),
  });
  const ignore = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/news-radar/stories/${id}/ignore`, { method: "POST" }),
    onSuccess: refresh,
    onError: fail("تعذر التجاهل"),
  });
  const draft = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ articleId: string }>(`/api/news-radar/stories/${id}/draft`, { method: "POST" }),
    onSuccess: (data) => setLocation(`/dashboard/articles/${data.articleId}/edit`),
    onError: fail("تعذر إنشاء المسودة"),
  });

  const counts = useMemo(() => {
    const byLane: Record<Lane, number> = { saudi: 0, region: 0, world: 0, sport: 0 };
    const sent: Record<Sentiment, number> = { positive: 0, neutral: 0, negative: 0 };
    for (const s of stories) {
      byLane[s.lane] = (byLane[s.lane] ?? 0) + 1;
      if (s.lane === "saudi" && s.sentiment) sent[s.sentiment]++;
    }
    return { byLane, sent };
  }, [stories]);

  const shown = stories
    .filter((s) => s.lane === tab && (tab !== "saudi" || filter === "all" || s.sentiment === filter))
    .sort((a, b) =>
      tab === "saudi"
        ? +new Date(b.firstPublishedAt) - +new Date(a.firstPublishedAt)
        : (b.importance ?? 0) - (a.importance ?? 0) || +new Date(b.firstPublishedAt) - +new Date(a.firstPublishedAt)
    );

  const today = overview?.today ?? { fetched: 0, fresh: 0, stories: 0, analyzed: 0, costUsd: 0 };
  const funnel = [
    { label: "مادة جديدة التُقطت اليوم", value: num(today.fetched), pct: 100 },
    { label: `حديثة (آخر ${overview?.rules.maxAgeHours ?? 24} ساعة بتاريخ نشر فعلي)`, value: num(today.fresh), pct: today.fetched ? (today.fresh / today.fetched) * 100 : 0 },
    { label: "قصة بعد حذف التكرار", value: num(today.stories), pct: today.fetched ? (today.stories / today.fetched) * 100 : 0 },
    { label: "حُللت بالذكاء الاصطناعي", value: num(today.analyzed), pct: today.fetched ? (today.analyzed / today.fetched) * 100 : 0 },
    { label: "تكلفة اليوم", value: `$${today.costUsd.toFixed(2)}`, pct: overview ? Math.min(100, (today.costUsd / overview.costCapUsd) * 100) : 0, cost: true },
  ];

  const sources = overview?.sources ?? [];
  const isWorking = (s: SourceView) => s.isActive && Boolean(s.lastSuccessAt) && !s.lastError && !s.stale;
  const working = sources.filter(isWorking).length;
  const neverChecked = sources.length > 0 && sources.every((s) => !s.lastSuccessAt && !s.lastError);
  const problems = sources.filter((s) => s.isActive && (s.lastError || s.stale));
  const groups = Object.entries(
    sources.reduce<Record<string, { ok: number; total: number }>>((acc, s) => {
      const g = (acc[s.lane] ??= { ok: 0, total: 0 });
      if (s.isActive) g.total++;
      if (isWorking(s)) g.ok++;
      return acc;
    }, {})
  );
  const lastFetch = sources.reduce<string | null>(
    (max, s) => (s.lastSuccessAt && (!max || s.lastSuccessAt > max) ? s.lastSuccessAt : max),
    null
  );
  const totalSaudi = counts.sent.positive + counts.sent.neutral + counts.sent.negative;

  return (
    <DashboardLayout>
      <div dir="rtl" className="mx-auto max-w-[1240px] pb-12 text-[#1B2B3A]" style={{ fontFamily: '"IBM Plex Sans Arabic", system-ui, sans-serif' }}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[13px] text-[#667789]">لوحة التحكم · مسؤول النظام</p>
            <h1 className="mt-1 text-[30px] font-bold leading-tight md:text-[36px]">رادار سبق</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2 text-sm text-[#667789]">
              <span className={`h-2.5 w-2.5 rounded-full ${overview?.enabled ? "bg-[#20B26B]" : "bg-[#B8C4D0]"}`} />
              {overview?.enabled ? `يعمل · آخر رصد ${ago(lastFetch)}` : "متوقف"} ·{" "}
              {neverChecked ? "المصادر لم تُفحص بعد" : `${working} من ${sources.filter((s) => s.isActive).length} مصدرًا يعمل`} · السوشيال معطّل
            </span>
            <button
              className="min-h-[40px] rounded-full bg-[#E6F4FD] px-4 text-sm font-semibold text-[#0B6FA8] disabled:opacity-50"
              onClick={() => check.mutate()}
              disabled={check.isPending}
              data-testid="button-news-radar-check"
            >
              {check.isPending ? "جارٍ الفحص…" : "افحص المصادر"}
            </button>
            <button
              className={`min-h-[40px] rounded-full px-4 text-sm font-semibold disabled:opacity-50 ${overview?.enabled ? "bg-[#FDECEA] text-[#C0392B]" : "bg-[#1E9BE6] text-white"}`}
              onClick={() => overview && toggle.mutate(!overview.enabled)}
              disabled={!overview || toggle.isPending}
              data-testid="button-news-radar-toggle"
            >
              {overview?.enabled ? "إيقاف الرادار" : "تشغيل الرادار"}
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-y-4 rounded-[20px] bg-white p-5 shadow-[0_1px_2px_#1b2b3a0d] md:grid-cols-5 md:gap-y-0">
          {funnel.map((f, i) => (
            <div key={f.label} className={`px-3 ${i > 0 ? "md:border-r md:border-[#EEF2F6]" : ""} ${f.cost ? "col-span-2 md:col-span-1" : ""}`}>
              <span className="text-[13px] text-[#667789]">{f.label}</span>
              <b className={`block text-[26px] font-bold leading-tight ${f.cost ? "text-[#1E9BE6]" : ""}`}>{f.value}</b>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E6F4FD]">
                <i className="block h-full rounded-full bg-[#1E9BE6]" style={{ width: `${Math.max(0, Math.min(100, f.pct))}%` }} />
              </div>
              {f.cost && overview && <span className="text-[12px] text-[#667789]">السقف ${overview.costCapUsd.toFixed(2)} يوميًا</span>}
            </div>
          ))}
        </div>

        <div role="tablist" className="mb-3 mt-6 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                setTab(t.key);
                setFilter("all");
              }}
              className={`min-h-[44px] rounded-full border px-4 text-[15px] font-medium ${tab === t.key ? "border-[#1E9BE6] bg-[#1E9BE6] text-white" : "border-[#DCE5EE] bg-white"}`}
            >
              {t.label} <small className="opacity-75">{counts.byLane[t.key]}</small>
            </button>
          ))}
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            {tab === "saudi" && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {(["all", "positive", "neutral", "negative"] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => setFilter(k)}
                    className={`min-h-[38px] rounded-full bg-white px-3.5 text-sm font-medium ${filter === k ? "text-[#0B6FA8] shadow-[inset_0_0_0_2px_#1E9BE6]" : "shadow-[inset_0_0_0_1px_#DCE5EE]"}`}
                  >
                    {k === "all" ? `الكل ${totalSaudi}` : `${SENT[k].label} ${counts.sent[k]}`}
                  </button>
                ))}
                {totalSaudi > 0 && (
                  <div className="flex h-2.5 min-w-[160px] flex-1 overflow-hidden rounded-full bg-[#EEF2F6]" title="ميزان التغطية">
                    {(["positive", "neutral", "negative"] as const).map((k) => (
                      <i key={k} className="block h-full" style={{ width: `${(counts.sent[k] / totalSaudi) * 100}%`, background: SENT[k].bar }} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {storiesQuery.isLoading ? (
              <div className="grid gap-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-40 animate-pulse rounded-[20px] bg-white" />
                ))}
              </div>
            ) : storiesQuery.isError ? (
              <div className="rounded-[20px] bg-white p-7 text-center text-[#C0392B]">تعذر تحميل القصص. حدّث الصفحة.</div>
            ) : shown.length === 0 ? (
              <div className="rounded-[20px] bg-white p-7 text-center text-[#667789]">
                {overview?.enabled ? "لا أخبار حديثة هنا الآن." : "الرادار متوقف. افحص المصادر ثم شغّله."}
              </div>
            ) : (
              <div className="grid gap-3">
                {shown.map((s) => {
                  const open = openSources.has(s.id);
                  const first = s.sources.slice(0, 3);
                  const rest = s.sources.length - first.length;
                  const pill = s.lane === "saudi" && s.sentiment ? SENT[s.sentiment] : null;
                  return (
                    <article key={s.id} className="rounded-[20px] bg-white p-5 shadow-[0_1px_2px_#1b2b3a0d]" data-testid={`news-radar-story-${s.id}`}>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#667789]">
                        <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${pill ? pill.cls : "bg-[#E6F4FD] text-[#0B6FA8]"}`}>
                          {pill ? pill.label : "حدث كبير"}
                        </span>
                        <span>{ago(s.firstPublishedAt)} · أول نشر</span>
                        <span>{s.sources.length} مصادر</span>
                        {s.status === "drafted" && <span className="text-[#12805C]">حُوّل لمسودة</span>}
                      </div>
                      <p dir="ltr" lang="en" className="mb-1.5 mt-2.5 text-left text-[18px] font-semibold leading-snug" style={{ fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif' }}>
                        {s.titleOriginal}
                      </p>
                      {s.titleAr && <p className="text-[16px] font-semibold">{s.titleAr}</p>}
                      {s.summaryAr && <p className="mt-1 text-[16px] leading-relaxed">{s.summaryAr}</p>}
                      {s.reasonAr && (
                        <p className="mt-2 text-sm text-[#667789]">
                          <b className="font-semibold text-[#1B2B3A]">{pill ? `لماذا ${pill.label}:` : "لماذا مهم:"}</b> {s.reasonAr}
                        </p>
                      )}
                      {open && (
                        <ul dir="ltr" className="mt-2.5 text-left text-sm">
                          {s.sources.map((src) => (
                            <li key={src.link} className="flex justify-between gap-3 border-t border-[#EEF2F6] py-1.5">
                              <a href={src.link} target="_blank" rel="noopener noreferrer" className="truncate text-[#0B6FA8]">
                                {src.publisher || src.link}
                              </a>
                              <span className="whitespace-nowrap text-[#667789]" dir="rtl">{ago(src.publishedAt)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-3.5 flex flex-col gap-2.5 border-t border-[#EEF2F6] pt-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                          {first.map((src) => (
                            <span key={src.link} dir="ltr" className="rounded-full bg-[#F4F7FB] px-2.5 py-0.5">
                              {src.publisher}
                            </span>
                          ))}
                          <button
                            className="px-1.5 py-1 text-[13px] font-semibold text-[#0B6FA8]"
                            onClick={() =>
                              setOpenSources((prev) => {
                                const next = new Set(prev);
                                if (next.has(s.id)) next.delete(s.id);
                                else next.add(s.id);
                                return next;
                              })
                            }
                          >
                            {open ? "إخفاء" : rest > 0 ? `+${rest} مصادر` : "الروابط"}
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <button
                            className="min-h-[40px] flex-1 rounded-full px-4 text-sm font-semibold text-[#667789] sm:flex-none"
                            onClick={() => ignore.mutate(s.id)}
                            disabled={ignore.isPending}
                          >
                            تجاهل
                          </button>
                          <a
                            href={s.linkOriginal}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex min-h-[40px] flex-1 items-center justify-center rounded-full bg-[#E6F4FD] px-4 text-sm font-semibold text-[#0B6FA8] sm:flex-none"
                          >
                            الخبر الأصلي
                          </a>
                          <button
                            className="min-h-[40px] flex-1 rounded-full bg-[#1E9BE6] px-4 text-sm font-semibold text-white disabled:opacity-50 sm:flex-none"
                            onClick={() =>
                              s.draftArticleId ? setLocation(`/dashboard/articles/${s.draftArticleId}/edit`) : draft.mutate(s.id)
                            }
                            disabled={draft.isPending}
                          >
                            {s.draftArticleId ? "افتح المسودة" : "حوّل لمسودة"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <aside className="rounded-[20px] bg-white px-5 py-2 shadow-[0_1px_2px_#1b2b3a0d] lg:sticky lg:top-4">
            <h3 className="mb-1 mt-3 text-[15px] font-semibold">المصادر</h3>
            {groups.map(([lane, g]) => (
              <div key={lane} className="flex justify-between gap-3 border-t border-[#EEF2F6] py-2.5 text-sm first-of-type:border-t-0">
                <span>{LANE_GROUP[lane] ?? lane}</span>
                <em className={`whitespace-nowrap not-italic ${g.ok === g.total ? "text-[#12805C]" : "text-[#C0392B]"}`}>
                  {g.ok} من {g.total} يعمل
                </em>
              </div>
            ))}
            {problems.map((s) => (
              <div key={s.id} className="flex justify-between gap-3 border-t border-[#EEF2F6] py-2.5 text-sm">
                <span dir="ltr">{s.name}</span>
                <em className="whitespace-nowrap not-italic text-[#C0392B]" title={s.lastError ?? undefined}>
                  {s.stale ? `متوقف منذ ${ago(s.newestItemAt).replace(/^منذ /, "")}` : "تعذر الجلب"}
                </em>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 border-t border-[#EEF2F6] py-2.5 text-sm">
              <span>حسابات X والسوشيال</span>
              <em className="not-italic text-[#667789]">معطّل</em>
            </div>
            <h3 className="mb-1 mt-3 text-[15px] font-semibold">قواعد الحداثة</h3>
            <Row label="أقصى عمر للمادة" value={`${overview?.rules.maxAgeHours ?? 24} ساعة`} />
            <Row label="مادة بلا تاريخ نشر" value="تُستبعد" />
            <Row label="تختفي القصة بعد" value={`${overview?.rules.visibleHours ?? 36} ساعة بلا جديد`} />
            <h3 className="mb-1 mt-3 text-[15px] font-semibold">الكلفة</h3>
            <Row label="سقف يومي" value={`$${(overview?.costCapUsd ?? 1).toFixed(2)}`} />
            <Row label="النموذج" value="GPT-6 Luna / Terra" />
          </aside>
        </div>
      </div>
    </DashboardLayout>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-t border-[#EEF2F6] py-2.5 text-sm first-of-type:border-t-0">
      <span>{label}</span>
      <em className="whitespace-nowrap not-italic text-[#667789]">{value}</em>
    </div>
  );
}
