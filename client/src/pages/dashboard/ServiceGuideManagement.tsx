import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUpLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileCheck2,
  History,
  Link2,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type {
  GuideCommand,
  GuideOverview,
  GuideRecord,
  GuideWording,
} from "@shared/servicePages/guideAdmin";
import type { GuideEntry } from "@shared/servicePages/guideEntries";
import { cn } from "@/lib/utils";
import "@/styles/service-guide-admin.css";

type Tab = "sources" | "history" | "today";
type SourceFilter = "all" | "enabled" | "disabled" | "needs_review";
type SourceDraft = Partial<GuideRecord> & {
  categoryId?: string;
  eventKey?: string;
  expiresAt?: string | null;
};

const GROUP_LABELS: Record<GuideEntry["group"], string> = {
  salaries: "الرواتب",
  citizen: "حساب المواطن",
  security: "الضمان الاجتماعي",
  pensions: "التقاعد",
  education: "التعليم",
  housing: "السكن",
  government: "الخدمات الحكومية",
  bills: "الفواتير",
};

const HISTORY_LABELS: Record<
  GuideOverview["history"][number]["action"],
  string
> = {
  create: "أضاف مصدرًا",
  edit: "حدّث مصدرًا",
  check: "فحص مصدرًا",
  approve: "اعتمد تحديثًا",
  disable: "عطّل مصدرًا",
  pause: "أوقف النشر",
  resume: "استأنف النشر",
};

const ERROR_LABELS: Record<string, string> = {
  stale_review: "تغيّر المصدر منذ آخر مراجعة. أعد الفحص ثم حاول مرة أخرى.",
  invalid_source: "تعذّر التحقق من رابط المصدر.",
  check_required: "يجب اجتياز الفحص قبل الاعتماد.",
  invalid_wording: "الصياغة المقترحة لا تطابق نتيجة الفحص.",
  invalid_request: "الطلب غير مكتمل.",
  source_exists: "يوجد مصدر بهذا المعرّف مسبقًا.",
  source_unavailable: "المصدر غير متاح حاليًا.",
  category_unavailable: "التصنيف غير متاح.",
};

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ar-SA", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function toExpiryIso(value: string): string {
  return new Date(`${value}T23:59:59+03:00`).toISOString();
}

function formatRelative(value: string): string {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  if (minutes < 1) return "الآن";
  if (minutes < 60) return `قبل ${minutes} دقيقة`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  return formatDate(value).split("،")[0] ?? formatDate(value);
}

function statusLabel(source: GuideRecord): {
  label: string;
  tone: "ok" | "muted" | "warn";
} {
  if (!source.enabled) return { label: "معطّل", tone: "muted" };
  if (!source.check) return { label: "لم يُفحص", tone: "warn" };
  if (!source.check.passed) return { label: "يحتاج مراجعة", tone: "warn" };
  return { label: "مفعّل", tone: "ok" };
}

function StatusPill({ source }: { source: GuideRecord }) {
  const status = statusLabel(source);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        status.tone === "ok" &&
          "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
        status.tone === "warn" &&
          "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
        status.tone === "muted" &&
          "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
      )}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {status.label}
    </span>
  );
}

function Metric({
  label,
  value,
  helper,
  tone = "blue",
}: {
  label: string;
  value: number | string;
  helper: string;
  tone?: "blue" | "green" | "amber" | "violet";
}) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white px-4 py-4 shadow-[0_8px_24px_rgba(24,55,87,0.04)] dark:border-slate-800 dark:bg-slate-950">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
        <span
          className={cn(
            "mt-1 h-2 w-2 rounded-full",
            tone === "blue" && "bg-sky-500",
            tone === "green" && "bg-emerald-500",
            tone === "amber" && "bg-amber-500",
            tone === "violet" && "bg-violet-500",
          )}
        />
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight text-[#16304b] dark:text-slate-100">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
        {helper}
      </p>
    </div>
  );
}

function EmptyState({
  icon: Icon = BookOpen,
  title,
  description,
}: {
  icon?: typeof BookOpen;
  title: string;
  description: string;
}) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <h3 className="mt-4 text-base font-bold text-slate-800 dark:text-slate-200">
        {title}
      </h3>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500 dark:text-slate-400">
        {description}
      </p>
    </div>
  );
}

function errorText(error: unknown): string {
  const message =
    error instanceof Error ? error.message : "تعذّر تنفيذ العملية.";
  const code = Object.keys(ERROR_LABELS).find(key => message.includes(key));
  return code ? ERROR_LABELS[code] : "تعذرت العملية. راجع حالة المصدر وحاول مجددًا.";
}

export default function ServiceGuideManagement() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("sources");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SourceFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [dialog, setDialog] = useState<"create" | "edit" | "approve" | null>(
    null,
  );
  const [sourceDraft, setSourceDraft] = useState<SourceDraft>({
    kind: "guide",
    groupKey: "government",
  });
  const [wordingDraft, setWordingDraft] = useState<GuideWording[]>([]);
  const [approvalTarget, setApprovalTarget] = useState<{
    sourceId: string;
    revision: string;
  } | null>(null);

  const overviewQuery = useQuery<GuideOverview>({
    queryKey: ["/api/admin/service-guides"],
  });
  const overview = overviewQuery.data;
  const sources = Array.isArray(overview?.sources) ? overview.sources : [];
  const filteredSources = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("ar");
    return sources.filter((source) => {
      const matchesSearch =
        !needle ||
        `${source.title} ${source.label} ${source.slug}`
          .toLocaleLowerCase("ar")
          .includes(needle);
      const matchesFilter =
        filter === "all" ||
        (filter === "enabled" && source.enabled) ||
        (filter === "disabled" && !source.enabled) ||
        (filter === "needs_review" && (!source.check || !source.check.passed));
      return matchesSearch && matchesFilter;
    });
  }, [filter, search, sources]);
  const selected =
    filteredSources.find((source) => source.id === selectedId) ??
    filteredSources[0] ??
    null;

  const fixedCopy = sources.find(s => s.id === approvalTarget?.sourceId)?.url.startsWith("https://x.com/");
  const chooseSource = (id: string) => {
    setSelectedId(id);
    if (window.innerWidth < 1024) setReading(true);
  };
  const commandMutation = useMutation({
    mutationFn: async (command: GuideCommand) => {
      const result = await apiRequest<{ ok?: boolean; error?: string }>(
        "/api/admin/service-guides",
        {
          method: "POST",
          body: JSON.stringify(command),
        },
      );
      if (result?.error) throw new Error(result.error);
      return result;
    },
    onSuccess: async () => {
      setDialog(null);
      toast({
        title: "تم حفظ التغيير",
        description: "أُعيد تحميل حالة دليل سبق.",
      });
      await queryClient.invalidateQueries({
        queryKey: ["/api/admin/service-guides"],
      });
    },
    onError: (error) =>
      toast({
        title: "تعذّر حفظ التغيير",
        description: errorText(error),
        variant: "destructive",
      }),
  });

  const runCommand = (command: GuideCommand) => commandMutation.mutate(command);
  const openEdit = (source: GuideRecord) => {
    setSourceDraft(source);
    setDialog("edit");
  };
  const openApprove = (source: GuideRecord) => {
    setApprovalTarget({ sourceId: source.id, revision: source.revision });
    setWordingDraft(
      (source.check?.units ?? []).map((original) => ({
        original, text: source.wordings.find(w => w.original === original)?.text ?? "",
      })),
    );
    setDialog("approve");
  };

  const needsReview = (source: GuideRecord) => !source.check || !source.check.passed;
  const counts: Record<SourceFilter, number> = {
    all: sources.length,
    needs_review: sources.filter(needsReview).length,
    enabled: sources.filter((source) => source.enabled).length,
    disabled: sources.filter((source) => !source.enabled).length,
  };
  const lastCheck = sources.reduce<string | null>((latest, source) => {
    const at = source.check?.checkedAt;
    return at && (!latest || at > latest) ? at : latest;
  }, null);
  const grouped = (Object.keys(GROUP_LABELS) as GuideEntry["group"][])
    .map((key) => ({
      key,
      label: GROUP_LABELS[key],
      items: filteredSources.filter((source) => source.groupKey === key),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <DashboardLayout fullBleed>
      <main dir="rtl" className="sg-admin">
        <div className="sg-wrap">
          <header className="sg-head">
            <div>
              <span className="sg-eye">التحرير والنشر · دليل سبق للخدمات</span>
              <h1>إدارة دليل سبق</h1>
              <p>مراجعة المصادر، واعتماد الأدلة، ومتابعة ما نشره مُعين.</p>
            </div>
            <div className="sg-acts">
              <button
                type="button"
                className="sg-pill"
                onClick={() =>
                  overview &&
                  runCommand({
                    action: overview.paused ? "resume" : "pause",
                    controlId: overview.controlId,
                  })
                }
                disabled={commandMutation.isPending || !overview}
              >
                {overview?.paused ? <Play aria-hidden /> : <Pause aria-hidden />}
                {overview?.paused ? "استئناف النشر" : "إيقاف النشر"}
              </button>
              <button
                type="button"
                className="sg-pill primary"
                onClick={() => {
                  setSourceDraft({ kind: "guide", groupKey: "government", enabled: true });
                  setDialog("create");
                }}
              >
                <Plus aria-hidden /> إضافة مصدر
              </button>
            </div>
          </header>

          <section className="sg-hero" aria-label="حالة دليل سبق">
            <img className="sg-mascot" src="/desk-assets/mascots/jojo.webp" alt="" />
            <div className="sg-hero-main">
              <span className={cn("sg-live", overview?.paused && "is-paused")}>
                {!overview
                  ? "جارٍ تحميل الحالة…"
                  : overview.paused
                    ? "النشر موقوف حتى تستأنفه"
                    : `النشر يعمل${lastCheck ? ` · آخر فحص ${formatRelative(lastCheck)}` : ""}`}
              </span>
              <div className="sg-lead">
                <span className="sg-big">{overview ? counts.needs_review : "—"}</span>
                <b>مصادر تحتاج مراجعتك</b>
              </div>
              <div className="sg-facts">
                <span><strong>{counts.enabled}</strong> مفعّل</span>
                <span><strong>{counts.disabled}</strong> معطّل</span>
                <span><strong>{counts.all}</strong> مصدرًا</span>
                <span><strong>{sources.filter((source) => source.kind === "news").length}</strong> خبر مؤقت</span>
              </div>
            </div>
            <div className="sg-today">
              <div><span>فحوص اليوم</span><b>{overview?.today.checks ?? "—"}</b></div>
              <div><span>تحديثات اعتُمدت</span><b>{overview?.today.revisions ?? "—"}</b></div>
              <div><span>فحوص تعثّرت</span><b>{overview?.today.failures ?? "—"}</b></div>
            </div>
          </section>

          <div className="sg-tabs" role="tablist" aria-label="أقسام دليل سبق">
            {(
              [
                ["sources", "المصادر", Link2],
                ["history", "سجل النشر والتحديثات", History],
                ["today", "نشاط اليوم", Activity],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className="sg-chip"
                onClick={() => setTab(key)}
              >
                <Icon aria-hidden />
                {label}
              </button>
            ))}
          </div>

          {overviewQuery.isLoading ? (
            <div className="sg-board">
              <Card className="h-[520px] animate-pulse rounded-[22px] border-0 bg-white dark:bg-slate-950" />
              <Card className="h-[520px] animate-pulse rounded-[22px] border-0 bg-white dark:bg-slate-950" />
            </div>
          ) : overviewQuery.isError ? (
            <Card className="rounded-[22px] border-red-200 bg-white dark:border-red-900 dark:bg-slate-950">
              <EmptyState
                icon={AlertTriangle}
                title="تعذّر تحميل دليل سبق"
                description="تحقق من الاتصال ثم أعد المحاولة. لم تُجرَ أي تغييرات."
              />
              <div className="flex justify-center pb-10">
                <Button variant="outline" onClick={() => void overviewQuery.refetch()}>
                  <RefreshCw className="ms-2 h-4 w-4" aria-hidden /> إعادة المحاولة
                </Button>
              </div>
            </Card>
          ) : tab === "sources" ? (
            <div className={cn("sg-board", reading && selected && "is-reading")}>
              <section className="sg-list" aria-label="المصادر">
                <label className="sg-find">
                  <Search aria-hidden />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                    placeholder="ابحث باسم الخدمة أو الجهة"
                    aria-label="بحث في المصادر"
                  />
                </label>
                <div className="sg-filters" role="group" aria-label="تصفية حسب الحالة">
                  {(
                    [
                      ["all", "الكل"],
                      ["needs_review", "تحتاج مراجعة"],
                      ["enabled", "مفعّل"],
                      ["disabled", "معطّل"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={cn("sg-chip small", key === "needs_review" && "warn")}
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                    >
                      {label} <em>{counts[key]}</em>
                    </button>
                  ))}
                </div>
                {grouped.map((group) => (
                  <div key={group.key}>
                    <div className="sg-ghead">
                      <span>{group.label}</span>
                      <span>{group.items.length}</span>
                    </div>
                    {group.items.map((source) => (
                      <button
                        key={source.id}
                        type="button"
                        className="sg-row"
                        aria-current={selected?.id === source.id}
                        onClick={() => chooseSource(source.id)}
                      >
                        <span className="sg-row-head">
                          <span className="sg-row-title">{source.title}</span>
                          <StatusPill source={source} />
                        </span>
                        <span className="sg-row-meta">
                          <span>
                            {source.kind === "news" ? "خبر" : "دليل"} ·{" "}
                            <bdi dir="ltr">{hostOf(source.url)}</bdi>
                          </span>
                          <span>
                            {source.check ? `فُحص ${formatRelative(source.check.checkedAt)}` : "لم يُفحص"}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
                {filteredSources.length === 0 && (
                  <EmptyState
                    title="لا توجد مصادر مطابقة"
                    description="غيّر البحث أو مرشح الحالة، أو أضف مصدرًا جديدًا."
                  />
                )}
              </section>

              <article className="sg-sheet" aria-label="تفاصيل المصدر">
                {selected ? (
                  <SourceDetails
                    source={selected}
                    onBack={() => setReading(false)}
                    onEdit={() => openEdit(selected)}
                    onCheck={() =>
                      runCommand({
                        action: "check",
                        sourceId: selected.id,
                        revision: selected.revision,
                      })
                    }
                    onApprove={() => openApprove(selected)}
                    onDisable={() =>
                      runCommand({
                        action: "disable",
                        sourceId: selected.id,
                        revision: selected.revision,
                      })
                    }
                    pending={commandMutation.isPending}
                  />
                ) : (
                  <EmptyState
                    title="اختر مصدرًا"
                    description="ستظهر هنا تفاصيل المصدر ونتيجة فحصه وإجراءات المراجعة."
                  />
                )}
              </article>
            </div>
          ) : tab === "history" ? (
            <HistoryPanel
              history={overview?.history ?? []}
              publications={overview?.publications ?? []}
            />
          ) : (
            <TodayPanel overview={overview} />
          )}
        </div>
      </main>

      <Dialog
        open={dialog === "create"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader>
            <DialogTitle>إضافة مصدر</DialogTitle>
            <DialogDescription>
              أضف رابطًا رسميًا ثابتًا ليظهر في قائمة المراجعة.
            </DialogDescription>
          </DialogHeader>
          <SourceForm
            draft={sourceDraft}
            setDraft={setSourceDraft}
            categories={overview?.categories ?? []}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              إلغاء
            </Button>
            <Button
              disabled={
                commandMutation.isPending ||
                !sourceDraft.id ||
                !sourceDraft.slug ||
                !sourceDraft.title ||
                !sourceDraft.url ||
                (sourceDraft.kind === "news" &&
                  (!sourceDraft.eventKey ||
                    !sourceDraft.categoryId ||
                    !sourceDraft.expiresAt))
              }
              onClick={() =>
                runCommand({
                  action: "create",
                  id: String(sourceDraft.id ?? ""),
                  slug: String(sourceDraft.slug ?? ""),
                  groupKey: (sourceDraft.groupKey ??
                    "government") as GuideEntry["group"],
                  title: String(sourceDraft.title ?? ""),
                  label: String(sourceDraft.label || sourceDraft.title || ""),
                  url: String(sourceDraft.url ?? ""),
                  kind: (sourceDraft.kind ?? "guide") as "guide" | "news",
                  categoryId: sourceDraft.kind === "news" ? sourceDraft.categoryId : undefined,
                  eventKey:
                    sourceDraft.kind === "news"
                      ? sourceDraft.eventKey
                      : undefined,
                  expiresAt:
                    sourceDraft.kind === "news" && sourceDraft.expiresAt
                      ? toExpiryIso(sourceDraft.expiresAt)
                      : undefined,
                })
              }
            >
              {commandMutation.isPending ? (
                <Loader2 className="ms-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="ms-2 h-4 w-4" />
              )}{" "}
              إضافة المصدر
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog === "edit"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader>
            <DialogTitle>تعديل المصدر</DialogTitle>
            <DialogDescription>
              تغيير الرابط أو الاسم لا يغيّر معرّف المصدر.
            </DialogDescription>
          </DialogHeader>
          <SourceForm
            draft={sourceDraft}
            setDraft={setSourceDraft}
            categories={overview?.categories ?? []}
            edit
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              إلغاء
            </Button>
            <Button
              disabled={
                commandMutation.isPending ||
                !sourceDraft.id || !sourceDraft.revision ||
                !sourceDraft.label ||
                !sourceDraft.url
              }
              onClick={() =>
                sourceDraft.id && sourceDraft.revision &&
                runCommand({
                  action: "edit",
                  sourceId: sourceDraft.id,
                  revision: sourceDraft.revision,
                  label: String(sourceDraft.label ?? ""),
                  url: String(sourceDraft.url ?? ""),
                })
              }
            >
              {commandMutation.isPending ? (
                <Loader2 className="ms-2 h-4 w-4 animate-spin" />
              ) : (
                <Check className="ms-2 h-4 w-4" />
              )}{" "}
              حفظ التعديل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog === "approve"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <DialogContent
          dir="rtl"
          className="max-h-[85vh] max-w-2xl overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>اعتماد التحديث</DialogTitle>
            <DialogDescription>
              {fixedCopy
                ? "راجع الردود الرسمية ثم نص الإجابة وخطواتها. سيستخدم مُعين الصياغة المعروضة كما هي."
                : "راجع نتيجة الفحص. الصياغة البديلة اختيارية، ولا تغيّر أرقام أو وقائع الجمل الأصلية."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {wordingDraft.length === 0 ? (
              <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                لا توجد جمل مقترحة للاعتماد. أعد فحص المصدر أولًا.
              </p>
            ) : (
              wordingDraft.map((wording, index) => (
                <div key={`${wording.original}-${index}`} className="space-y-2">
                  <label className="text-sm font-semibold">
                    الجملة {index + 1}
                  </label>
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                    {wording.original}
                  </p>
                  {!fixedCopy && <Textarea
                    value={wording.text}
                    onChange={(event) =>
                      setWordingDraft((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, text: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="صياغة بشرية اختيارية"
                    className="min-h-20"
                  />}
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              إلغاء
            </Button>
            <Button
              disabled={
                commandMutation.isPending ||
                !approvalTarget ||
                selected?.id !== approvalTarget.sourceId || selected?.revision !== approvalTarget.revision || !selected?.check?.passed
              }
              onClick={() =>
                approvalTarget &&
                runCommand({
                  action: "approve",
                  sourceId: approvalTarget.sourceId,
                  revision: approvalTarget.revision,
                  wordings: wordingDraft.filter((item) => item.text.trim()),
                })
              }
            >
              {commandMutation.isPending ? (
                <Loader2 className="ms-2 h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="ms-2 h-4 w-4" />
              )}{" "}
              اعتماد التحديث
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

function joJoSays(source: GuideRecord): string {
  const check = source.check;
  if (!check) return "لم أفحص هذا المصدر بعد. اضغط «إعادة الفحص» لأقرأ الصفحة الرسمية قبل أي اعتماد.";
  if (!check.passed) {
    const reason = check.reason ? ERROR_LABELS[check.reason] ?? check.reason : "";
    return `لم يجتز المصدر الفحص${reason ? `: ${reason}` : "."} راجعه قبل أن أحدّث الدليل.`;
  }
  const n = check.units.length;
  if (source.enabled) return `الدليل المنشور مطابق للمصدر. قرأت ${n} جملة من الصفحة الرسمية.`;
  if (Date.now() - Date.parse(check.checkedAt) > 1800000)
    return "مرّ أكثر من نصف ساعة على آخر فحص. أعد الفحص ثم اعتمد الصياغة.";
  return `قرأت ${n} جملة من الصفحة الرسمية. راجع الصياغة واعتمدها ليظهر الدليل للقراء.`;
}

function SourceDetails({
  source,
  onBack,
  onEdit,
  onCheck,
  onApprove,
  onDisable,
  pending,
}: {
  source: GuideRecord;
  onBack: () => void;
  onEdit: () => void;
  onCheck: () => void;
  onApprove: () => void;
  onDisable: () => void;
  pending: boolean;
}) {
  const check = source.check;
  const canApprove =
    !source.enabled && !!check?.passed && Date.now() - Date.parse(check.checkedAt) <= 1800000;
  return (
    <div id="guide-review" className="sg-details">
      <button type="button" className="sg-back" onClick={onBack}>
        <ChevronRight aria-hidden /> المصادر
      </button>
      <StatusPill source={source} />
      <h2>{source.title}</h2>
      <div className="sg-meta">
        <span>{GROUP_LABELS[source.groupKey]}</span>
        <a href={source.url} target="_blank" rel="noreferrer">
          {source.label} · <bdi dir="ltr">{hostOf(source.url)}</bdi>
          <ExternalLink aria-hidden />
        </a>
      </div>

      <div className="sg-say">
        <img className="sg-mascot" src="/desk-assets/mascots/jojo.webp" alt="" />
        <div className="sg-say-body">
          <div className="sg-who">
            <b>مُعين</b>
            {check ? `فحصت المصدر ${formatRelative(check.checkedAt)}` : "بانتظار أول فحص"}
            {check?.passed ? (
              <CheckCircle2 className="sg-ok" aria-label="اجتاز الفحص" />
            ) : (
              <Clock3 className="sg-wait" aria-label="بانتظار الفحص" />
            )}
          </div>
          <p>{joJoSays(source)}</p>
          {check && check.units.length > 0 && (
            <ul className="sg-units" aria-label="النص المستخرج من المصدر">
              {check.units.map((unit, index) => (
                <li key={`${unit}-${index}`}>{unit}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <dl className="sg-kv">
        <div><dt>النوع</dt><dd>{source.kind === "news" ? "خبر مؤقت" : "دليل خدمة"}</dd></div>
        <div><dt>المعرّف</dt><dd><bdi dir="ltr">{source.slug}</bdi></dd></div>
        <div><dt>آخر فحص</dt><dd>{check ? formatDate(check.checkedAt) : "—"}</dd></div>
        {source.expiresAt && (
          <div><dt>ينتهي في</dt><dd>{formatDate(source.expiresAt)}</dd></div>
        )}
      </dl>
      {source.enabled && (
        <p className="sg-note">التعديل أو إعادة الفحص يوقفان هذا المصدر حتى تعتمده مجددًا.</p>
      )}
      <div className="sg-btns">
        {!source.enabled && (
          <button type="button" className="sg-pill primary wide" onClick={onApprove} disabled={pending || !canApprove}>
            <ShieldCheck aria-hidden /> اعتماد وتفعيل
          </button>
        )}
        <button type="button" className="sg-pill" onClick={onCheck} disabled={pending}>
          <RefreshCw aria-hidden /> إعادة الفحص
        </button>
        <button type="button" className="sg-pill" onClick={onEdit} disabled={pending}>
          <Pencil aria-hidden /> تعديل
        </button>
        {source.enabled && (
          <button type="button" className="sg-pill danger" onClick={onDisable} disabled={pending}>
            <X aria-hidden /> تعطيل المصدر
          </button>
        )}
      </div>
    </div>
  );
}


function SourceForm({
  draft,
  setDraft,
  categories,
  edit = false,
}: {
  draft: SourceDraft;
  setDraft: (draft: SourceDraft) => void;
  categories: GuideOverview["categories"];
  edit?: boolean;
}) {
  const update = (key: string, value: string) =>
    setDraft({ ...draft, [key]: value });
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {!edit && (
          <label className="space-y-2 text-sm font-semibold">
            المعرّف الإنجليزي
            <Input
              value={draft.id ?? ""}
              onChange={(event) => update("id", event.target.value)}
              placeholder="salary-inquiry"
              dir="ltr"
            />
          </label>
        )}
        {!edit && (
          <label className="space-y-2 text-sm font-semibold">
            المسار المختصر
            <Input
              value={draft.slug ?? ""}
              onChange={(event) => update("slug", event.target.value)}
              placeholder="salary-inquiry"
              dir="ltr"
            />
          </label>
        )}
      </div>
      <label className="block space-y-2 text-sm font-semibold">
        عنوان المصدر
        <Input
          disabled={edit}
          value={draft.title ?? ""}
          onChange={(event) => update("title", event.target.value)}
          placeholder="مثال: الاستعلام عن الراتب"
        />
      </label>
      <label className="block space-y-2 text-sm font-semibold">
        اسم العرض
        <Input
          value={draft.label ?? ""}
          onChange={(event) => update("label", event.target.value)}
          placeholder="اسم الخدمة في القائمة"
        />
      </label>
      <label className="block space-y-2 text-sm font-semibold">
        الرابط الرسمي
        <Input
          value={draft.url ?? ""}
          onChange={(event) => update("url", event.target.value)}
          placeholder="https://"
          dir="ltr"
        />
      </label>
      {!edit && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm font-semibold">
              نوع المصدر
              <Select
                value={draft.kind ?? "guide"}
                onValueChange={(value) => update("kind", value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="guide">دليل</SelectItem>
                  <SelectItem value="news">خبر</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-2 text-sm font-semibold">
              المجموعة
              <Select
                value={draft.groupKey ?? "government"}
                onValueChange={(value) => update("groupKey", value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(GROUP_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>
          {draft.kind === "news" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-semibold">
                مفتاح الحدث
                <Input
                  value={draft.eventKey ?? ""}
                  onChange={(event) => update("eventKey", event.target.value)}
                  placeholder="salary-update-2026"
                  dir="ltr"
                />
              </label>
              <label className="space-y-2 text-sm font-semibold">
                تاريخ الانتهاء
                <Input
                  type="date"
                  value={draft.expiresAt ?? ""}
                  onChange={(event) => update("expiresAt", event.target.value)}
                />
              </label>
            </div>
          )}
          {draft.kind === "news" && categories.length > 0 && (
            <label className="block space-y-2 text-sm font-semibold">
              تصنيف النشر
              <Select
                value={draft.categoryId ?? ""}
                onValueChange={(value) => update("categoryId", value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر التصنيف" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          )}
        </div>
      )}
    </div>
  );
}

function HistoryPanel({
  history,
  publications,
}: {
  history: GuideOverview["history"];
  publications: GuideOverview["publications"];
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]">
      <Card className="rounded-[22px] border-0 bg-white p-5 shadow-[0_2px_14px_rgba(27,43,58,0.05)] dark:bg-slate-950">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold">سجل النشاط</h2>
            <p className="mt-1 text-sm text-slate-500">
              أحدث عمليات الإدارة والاعتماد
            </p>
          </div>
          <History className="h-5 w-5 text-slate-400" aria-hidden />
        </div>
        {history.length === 0 ? (
          <EmptyState
            icon={History}
            title="لا يوجد نشاط بعد"
            description="ستظهر هنا عمليات إضافة المصادر وفحصها واعتمادها."
          />
        ) : (
          <div className="space-y-4">
            {history.map((item, index) => (
              <div key={`${item.createdAt}-${index}`} className="flex gap-3">
                <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-300">
                  <FileCheck2 className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">
                      {HISTORY_LABELS[item.action]}
                    </p>
                    <time className="text-xs text-slate-400">
                      {formatRelative(item.createdAt)}
                    </time>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    بواسطة {item.actorId}
                    {item.reason ? ` · ${item.reason}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card className="rounded-[22px] border-0 bg-white p-5 shadow-[0_2px_14px_rgba(27,43,58,0.05)] dark:bg-slate-950">
        <h2 className="text-lg font-extrabold">آخر المنشورات</h2>
        <p className="mt-1 text-sm text-slate-500">
          ما ظهر للقارئ بعد الاعتماد
        </p>
        <div className="mt-5 space-y-3">
          {publications.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">
              لا توجد منشورات اليوم.
            </p>
          ) : (
            publications.slice(0, 8).map((publication, index) => (
              <a
                key={`${publication.path}-${index}`}
                href={publication.path}
                target="_blank"
                rel="noreferrer"
                className="block rounded-xl border border-slate-100 p-3 transition-colors hover:bg-sky-50 dark:border-slate-800 dark:hover:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-sky-600">
                    {publication.kind === "news"
                      ? "خبر"
                      : publication.kind === "answer"
                        ? "دليل"
                        : "مراجعة"}
                  </span>
                  <ArrowUpLeft
                    className="h-3.5 w-3.5 text-slate-400"
                    aria-hidden
                  />
                </div>
                <p className="mt-1 line-clamp-2 text-sm font-semibold">
                  {publication.title}
                </p>
                <time className="mt-1 block text-xs text-slate-400">
                  {formatDate(publication.publishedAt)}
                </time>
              </a>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

function TodayPanel({ overview }: { overview: GuideOverview | undefined }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]">
      <Card className="rounded-[22px] border-0 bg-white p-5 shadow-[0_2px_14px_rgba(27,43,58,0.05)] dark:bg-slate-950">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold">نشاط اليوم</h2>
            <p className="mt-1 text-sm text-slate-500">
              ملخص تشغيلي سريع لمهمة المراجعة
            </p>
          </div>
          <Activity className="h-5 w-5 text-slate-400" aria-hidden />
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric
            label="الفحوص"
            value={overview?.today.checks ?? "—"}
            helper="اليوم"
          />
          <Metric
            label="الفشل"
            value={overview?.today.failures ?? "—"}
            helper="يحتاج متابعة"
            tone="amber"
          />
          <Metric
            label="المسودات"
            value={overview?.today.drafts ?? "—"}
            helper="بانتظار قرار"
            tone="violet"
          />
          <Metric
            label="الإصدارات"
            value={overview?.today.revisions ?? "—"}
            helper="تغييرات"
            tone="green"
          />
        </div>
      </Card>
      <Card className="rounded-[22px] border-0 bg-white p-5 shadow-[0_2px_14px_rgba(27,43,58,0.05)] dark:bg-slate-950">
        <h2 className="text-lg font-extrabold">ملاحظات التشغيل</h2>
        <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-500">
          <li className="flex gap-2">
            <CheckCircle2
              className="mt-1 h-4 w-4 shrink-0 text-emerald-500"
              aria-hidden
            />{" "}
            لا تُنشر الصياغة إلا بعد اجتياز الفحص.
          </li>
          <li className="flex gap-2">
            <ShieldCheck
              className="mt-1 h-4 w-4 shrink-0 text-sky-500"
              aria-hidden
            />{" "}
            كل قرار اعتماد مرتبط بإصدار المصدر.
          </li>
          <li className="flex gap-2">
            <AlertTriangle
              className="mt-1 h-4 w-4 shrink-0 text-amber-500"
              aria-hidden
            />{" "}
            عند اختلاف المرجع، أوقف المصدر واطلب مراجعة تحريرية.
          </li>
        </ul>
      </Card>
    </div>
  );
}
