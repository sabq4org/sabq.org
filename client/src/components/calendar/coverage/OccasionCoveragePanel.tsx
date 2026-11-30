/**
 * لوحة المناسبة في «تقويم سبق»: خطة التغطية (مهام بمسؤول وموعد وحالة)، وزوايا من الأرشيف
 * (للأيام العالمية)، وجدول التذكيرات قبل 7 و3 أيام ويوم.
 */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  addDays,
  daysBetween,
  formatDaysUntilAr,
  formatGregorianAr,
  formatHijriUmmAlQura,
  riyadhYmd,
  toYmd,
} from "@shared/occasionDates";
import {
  COVERAGE_REMINDER_OFFSETS,
  COVERAGE_TASK_STATUS_LABELS,
  COVERAGE_TASK_TYPES,
  COVERAGE_TASK_TYPE_ICONS,
  COVERAGE_TASK_TYPE_LABELS,
  type CoverageTaskStatus,
  type CoverageTaskType,
} from "@shared/coveragePlan";
import {
  ROLE_LABELS_AR,
  initialOf,
  invalidateCoverage,
  planQueryKey,
  type ArchiveItem,
  type AssignableUser,
  type CoverageAngle,
  type CoverageTaskView,
  type OccasionRef,
  type PlanDetail,
} from "./coverageApi";

const selectClass =
  "h-9 w-full rounded-full border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

const STATUS_STYLES: Record<CoverageTaskStatus, string> = {
  planned: "bg-slate-100 text-slate-600",
  in_progress: "bg-violet-50 text-violet-700",
  done: "bg-emerald-50 text-emerald-800",
  cancelled: "bg-slate-50 text-slate-400 line-through",
};

const TYPE_BG: Record<CoverageTaskType, string> = {
  report: "bg-sky-50",
  infographic: "bg-emerald-50",
  opinion: "bg-amber-50",
  social: "bg-sky-50",
  feature: "bg-slate-100",
  video: "bg-violet-50",
  other: "bg-slate-100",
};

function shortDate(iso: string): string {
  const ymd = toYmd(iso);
  return ymd ? formatGregorianAr(ymd, { weekday: true }).replace(/ \d{4}$/, "") : iso;
}

function leadLabel(due: string, occurrence: string): string {
  const d = toYmd(due);
  const o = toYmd(occurrence);
  if (!d || !o) return "";
  const n = daysBetween(d, o);
  if (n === 0) return "يوم المناسبة";
  if (n === 1) return "قبل يوم";
  if (n === 2) return "قبل يومين";
  if (n > 2) return `قبل ${n} أيام`;
  return "بعد المناسبة";
}

export function OccasionCoveragePanel({
  occasion,
  canAssign,
  canGenerate,
  currentUserId,
  onClose,
}: {
  occasion: OccasionRef & { title: string };
  canAssign: boolean;
  canGenerate: boolean;
  currentUserId: string | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [tab, setTab] = useState<"plan" | "angles" | "rem">("plan");
  const { data, isLoading, isError } = useQuery<PlanDetail>({ queryKey: planQueryKey(occasion) });
  const { data: assigneesData } = useQuery<{ users: AssignableUser[] }>({
    queryKey: ["/api/coverage/assignees"],
    enabled: canAssign,
    staleTime: 5 * 60 * 1000,
  });
  const assignees = Array.isArray(assigneesData?.users) ? assigneesData!.users : [];
  const tasks = Array.isArray(data?.tasks) ? data!.tasks : [];
  const readiness = data?.readiness;
  const occurrence = toYmd(occasion.date);
  const daysUntil = occurrence ? daysBetween(riyadhYmd(), occurrence) : 0;
  const isWorldDay = occasion.kind === "world_day";

  const onError = (e: unknown) =>
    toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });

  const updateTask = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      apiRequest(`/api/coverage/tasks/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: invalidateCoverage,
    onError,
  });
  const deleteTask = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/coverage/tasks/${id}`, { method: "DELETE" }),
    onSuccess: invalidateCoverage,
    onError,
  });
  const template = useMutation({
    mutationFn: () => apiRequest("/api/coverage/plan/template", { method: "POST", body: JSON.stringify(occasion) }),
    onSuccess: invalidateCoverage,
    onError,
  });
  const skip = useMutation({
    mutationFn: (skipped: boolean) =>
      apiRequest("/api/coverage/plan/skip", { method: "POST", body: JSON.stringify({ ...occasion, skipped }) }),
    onSuccess: invalidateCoverage,
    onError,
  });

  return (
    <section
      className="rounded-[22px] bg-white p-4 shadow-[0_1px_2px_rgba(27,43,58,.04),0_6px_18px_rgba(27,43,58,.06)] sm:p-5"
      aria-label={`خطة تغطية ${occasion.title}`}
      data-testid="occasion-coverage-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${isWorldDay ? "bg-sky-50 text-sky-800" : "bg-violet-50 text-violet-700"}`}>
            {isWorldDay ? "◍ يوم عالمي" : "مناسبة في التقويم"}
          </span>
          <h3 className="mt-1 text-xl font-bold leading-snug">{occasion.title}</h3>
          {occurrence && (
            <p className="text-sm text-muted-foreground">
              {formatGregorianAr(occurrence, { weekday: true })} · {formatHijriUmmAlQura(occurrence)} ·{" "}
              {daysUntil >= 0 ? formatDaysUntilAr(daysUntil) : "مضت"}
            </p>
          )}
        </div>
        <div className="flex items-start gap-3">
          {readiness && readiness.total > 0 && (
            <div className="text-center">
              <div className="text-3xl font-bold leading-none text-primary tabular-nums">
                {readiness.done}/{readiness.total}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">مهام منجزة</div>
            </div>
          )}
          <button type="button" onClick={onClose} className="no-min-touch-size rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5" role="tablist">
        {([
          ["plan", "خطة التغطية"],
          ...(isWorldDay ? [["angles", "زوايا من الأرشيف"] as const] : []),
          ["rem", "التذكيرات"],
        ] as Array<readonly [typeof tab, string]>).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`no-min-touch-size h-9 rounded-full border px-4 text-sm font-semibold transition-colors ${
              tab === key ? "border-primary bg-primary text-primary-foreground shadow-[0_4px_12px_rgba(30,155,230,.3)]" : "border-border bg-white text-muted-foreground"
            }`}
            data-testid={`coverage-tab-${key}`}
          >
            {label}
          </button>
        ))}
        {!isWorldDay && (
          <Link href={`/dashboard/calendar/events/${occasion.id}`}>
            <span className="inline-flex h-9 cursor-pointer items-center rounded-full px-3 text-sm font-medium text-sky-800 underline-offset-2 hover:underline">
              صفحة المناسبة ومسوداتها
            </span>
          </Link>
        )}
      </div>

      {isError && <p className="mt-4 text-sm text-destructive">تعذّر تحميل الخطة.</p>}
      {isLoading && <div className="mt-4 h-32 animate-pulse rounded-2xl bg-muted" />}

      {data && tab === "plan" && (
        <div className="mt-3">
          {data.plan?.skipped && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm">
              <span>عُلّمت «لا تغطية هذا العام»، فلا تنبيه عنها.</span>
              {canAssign && (
                <button type="button" className="no-min-touch-size text-sm font-semibold text-sky-800" onClick={() => skip.mutate(false)}>
                  إلغاء
                </button>
              )}
            </div>
          )}
          <div className="overflow-hidden rounded-[18px] border border-border/60">
            {tasks.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                لا مهام بعد.{canAssign ? " أضف مهمة أو ابدأ بالخطة الجاهزة." : ""}
              </div>
            ) : (
              tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  occurrence={occasion.date}
                  canAssign={canAssign}
                  canEditStatus={canAssign || t.assigneeId === currentUserId}
                  assignees={assignees}
                  onPatch={(patch) => updateTask.mutate({ id: t.id, patch })}
                  onDelete={() => deleteTask.mutate(t.id)}
                />
              ))
            )}
            {canAssign && (
              <AddTaskRow
                occasion={occasion}
                assignees={assignees}
                onTemplate={() => template.mutate()}
                templateBusy={template.isPending}
                onSkip={() => skip.mutate(true)}
                showSkip={!data.plan?.skipped && tasks.length === 0}
              />
            )}
          </div>
        </div>
      )}

      {data && tab === "angles" && isWorldDay && (
        <AnglesTab occasion={occasion} canAssign={canAssign} canGenerate={canGenerate} />
      )}

      {data && tab === "rem" && occurrence && <RemindersTab tasks={tasks} occurrence={occasion.date} />}
    </section>
  );
}

function TaskRow({
  task,
  occurrence,
  canAssign,
  canEditStatus,
  assignees,
  onPatch,
  onDelete,
}: {
  task: CoverageTaskView;
  occurrence: string;
  canAssign: boolean;
  canEditStatus: boolean;
  assignees: AssignableUser[];
  onPatch: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const type = task.taskType;
  return (
    <div className="grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 gap-y-2 border-t border-border/60 px-3 py-3 first:border-t-0 sm:px-4 lg:grid-cols-[32px_minmax(0,1fr)_170px_150px_120px_28px] lg:items-center" data-testid={`coverage-task-${task.id}`}>
      <span className={`flex h-8 w-8 items-center justify-center rounded-[10px] text-sm ${TYPE_BG[type] ?? "bg-slate-100"}`} aria-hidden>
        {COVERAGE_TASK_TYPE_ICONS[type] ?? "📌"}
      </span>
      <div className="min-w-0">
        <b className={`block text-sm font-semibold leading-snug ${task.status === "cancelled" ? "text-muted-foreground line-through" : ""}`}>{task.title}</b>
        <small className="text-xs text-muted-foreground">
          {COVERAGE_TASK_TYPE_LABELS[type] ?? type}
          {task.articleTitle ? ` · مرتبط بمادة «${task.articleTitle}»` : ""}
        </small>
      </div>
      <div className="col-start-2 lg:col-start-auto">
        {canAssign ? (
          <select
            className={selectClass}
            value={task.assigneeId ?? ""}
            onChange={(e) => onPatch({ assigneeId: e.target.value || null })}
            aria-label="المسؤول"
            data-testid="select-task-assignee"
          >
            <option value="">بلا مسؤول</option>
            {task.assigneeId && !assignees.some((a) => a.id === task.assigneeId) && (
              <option value={task.assigneeId}>{task.assigneeName ?? "زميل"}</option>
            )}
            {assignees.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="inline-flex items-center gap-2 text-sm">
            <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${task.assigneeId ? "bg-sky-50 text-sky-800" : "border border-dashed border-slate-300 text-slate-400"}`}>
              {initialOf(task.assigneeName)}
            </span>
            {task.assigneeName ?? <span className="text-amber-800">بلا مسؤول</span>}
          </span>
        )}
      </div>
      <div className="col-start-2 text-sm lg:col-start-auto">
        {canAssign ? (
          <input
            type="date"
            className={selectClass}
            value={String(task.dueDate).slice(0, 10)}
            onChange={(e) => e.target.value && onPatch({ dueDate: e.target.value })}
            aria-label="موعد التسليم"
          />
        ) : (
          <span>{shortDate(String(task.dueDate))}</span>
        )}
        <small className="block text-[11px] text-muted-foreground">{leadLabel(String(task.dueDate), occurrence)}</small>
      </div>
      <div className="col-start-2 lg:col-start-auto">
        {canEditStatus ? (
          <select
            className={`h-8 w-full rounded-full border-0 px-3 text-xs font-semibold ${STATUS_STYLES[task.status]}`}
            value={task.status}
            onChange={(e) => onPatch({ status: e.target.value })}
            aria-label="الحالة"
            data-testid="select-task-status"
          >
            {(["planned", "in_progress", "done", "cancelled"] as CoverageTaskStatus[]).map((s) => (
              <option key={s} value={s}>
                {COVERAGE_TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        ) : (
          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[task.status]}`}>{COVERAGE_TASK_STATUS_LABELS[task.status]}</span>
        )}
      </div>
      {canAssign ? (
        <button
          type="button"
          onClick={() => {
            if (window.confirm("حذف المهمة؟")) onDelete();
          }}
          className="no-min-touch-size col-start-2 justify-self-start rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-destructive lg:col-start-auto"
          aria-label="حذف المهمة"
        >
          <X className="h-4 w-4" />
        </button>
      ) : (
        <span className="hidden lg:block" />
      )}
    </div>
  );
}

function AddTaskRow({
  occasion,
  assignees,
  onTemplate,
  templateBusy,
  onSkip,
  showSkip,
}: {
  occasion: OccasionRef;
  assignees: AssignableUser[];
  onTemplate: () => void;
  templateBusy: boolean;
  onSkip: () => void;
  showSkip: boolean;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [taskType, setTaskType] = useState<CoverageTaskType>("report");
  const [assigneeId, setAssigneeId] = useState("");
  const create = useMutation({
    mutationFn: () =>
      apiRequest("/api/coverage/tasks", {
        method: "POST",
        body: JSON.stringify({ ...occasion, title, taskType, assigneeId: assigneeId || null }),
      }),
    onSuccess: () => {
      setTitle("");
      setAssigneeId("");
      invalidateCoverage();
    },
    onError: (e: unknown) => toast({ title: "تعذّر إضافة المهمة", description: e instanceof Error ? e.message : undefined, variant: "destructive" }),
  });

  return (
    <div className="space-y-3 border-t border-border/60 bg-slate-50/60 px-3 py-3 sm:px-4">
      <form
        className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_140px_170px_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) create.mutate();
        }}
      >
        <input
          className={selectClass}
          placeholder="مهمة جديدة، مثل: تقرير عن…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="عنوان المهمة"
          data-testid="input-new-task-title"
        />
        <select className={selectClass} value={taskType} onChange={(e) => setTaskType(e.target.value as CoverageTaskType)} aria-label="نوع المهمة" data-testid="select-new-task-type">
          {COVERAGE_TASK_TYPES.map((t) => (
            <option key={t} value={t}>
              {COVERAGE_TASK_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select className={selectClass} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} aria-label="المسؤول" data-testid="select-new-task-assignee">
          <option value="">بلا مسؤول</option>
          {assignees.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {ROLE_LABELS_AR[a.role] ? ` · ${ROLE_LABELS_AR[a.role]}` : ""}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!title.trim() || create.isPending}
          className="no-min-touch-size h-9 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          data-testid="button-add-task"
        >
          + مهمة
        </button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onTemplate}
            disabled={templateBusy}
            className="no-min-touch-size h-8 rounded-full bg-sky-50 px-3 text-xs font-semibold text-sky-800 disabled:opacity-50"
            data-testid="button-coverage-template"
          >
            خطة جاهزة: تقرير + إنفوجرافيك + سوشال
          </button>
          {showSkip && (
            <button type="button" onClick={onSkip} className="no-min-touch-size h-8 rounded-full border border-border bg-white px-3 text-xs font-semibold text-muted-foreground" data-testid="button-coverage-skip">
              لا تغطية هذا العام
            </button>
          )}
        </div>
        <span className="text-[11px] text-muted-foreground">موعد التسليم يُقترح تلقائيًا قبل المناسبة، ويمكن تغييره.</span>
      </div>
    </div>
  );
}

function AnglesTab({ occasion, canAssign, canGenerate }: { occasion: OccasionRef & { title: string }; canAssign: boolean; canGenerate: boolean }) {
  const { toast } = useToast();
  const [added, setAdded] = useState<Set<string>>(new Set());
  const key = ["/api/coverage/angles", { kind: occasion.kind, id: occasion.id, date: occasion.date }] as const;
  const { data, isLoading } = useQuery<{ archive: ArchiveItem[]; angles: CoverageAngle[] }>({ queryKey: key });
  const archive = Array.isArray(data?.archive) ? data!.archive : [];
  const angles = Array.isArray(data?.angles) ? data!.angles : [];
  const generate = useMutation({
    mutationFn: () => apiRequest("/api/coverage/angles/generate", { method: "POST", body: JSON.stringify(occasion) }),
    onSuccess: invalidateCoverage,
    onError: (e: unknown) => toast({ title: "تعذّر اقتراح الزوايا", description: e instanceof Error ? e.message : undefined, variant: "destructive" }),
  });
  const addToPlan = useMutation({
    mutationFn: (a: CoverageAngle) =>
      apiRequest("/api/coverage/tasks", {
        method: "POST",
        body: JSON.stringify({ ...occasion, title: a.title, taskType: a.taskType, notes: a.summary, angleId: a.id }),
      }),
    onSuccess: (_d, a) => {
      setAdded((s) => new Set(s).add(a.id));
      invalidateCoverage();
    },
    onError: (e: unknown) => toast({ title: "تعذّر الإضافة", description: e instanceof Error ? e.message : undefined, variant: "destructive" }),
  });
  const onlyNews = archive.length > 0 && archive.every((a) => a.articleType === "news");

  return (
    <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-[18px] border border-border/60 p-4">
        <h4 className="text-sm font-bold">ما نشرناه في هذه المناسبة سابقًا</h4>
        <p className="text-xs text-muted-foreground">من 3 أسابيع قبل موعدها إلى أسبوع بعده، في السنتين الماضيتين</p>
        {isLoading ? (
          <div className="mt-3 h-24 animate-pulse rounded-xl bg-muted" />
        ) : archive.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">لم نجد مواد سابقة بعنوان يذكر هذه المناسبة.</p>
        ) : (
          <ul className="mt-2">
            {archive.map((a) => (
              <li key={a.id} className="border-t border-border/60 py-2 text-sm leading-relaxed first:border-t-0">
                <a href={`/article/${encodeURIComponent(a.englishSlug || a.slug)}`} target="_blank" rel="noreferrer" className="hover:text-sky-800 hover:underline">
                  {a.title}
                </a>
                <small className="block text-[11.5px] text-muted-foreground">
                  {a.publishedAt ? formatGregorianAr(toYmd(a.publishedAt)!) : a.year} · {a.articleType === "news" ? "خبر" : a.articleType === "opinion" ? "رأي" : a.articleType === "infographic" ? "إنفوجرافيك" : a.articleType}
                </small>
              </li>
            ))}
          </ul>
        )}
        {onlyNews && (
          <div className="mt-3 rounded-2xl border border-white bg-gradient-to-l from-sky-50 to-indigo-50 px-4 py-3 text-sm">
            <b>ملاحظة:</b> كل ما نشرناه أخبار، لا تقرير معمّق ولا إنفوجرافيك ولا رأي.
          </div>
        )}
      </div>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold">زوايا لم نكتبها</h4>
          {canGenerate && (
            <button
              type="button"
              onClick={() => generate.mutate()}
              disabled={generate.isPending}
              className="no-min-touch-size h-8 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-60"
              data-testid="button-generate-angles"
            >
              {generate.isPending ? "يقترح…" : angles.length ? "اقترح زوايا أخرى" : "اقترح زوايا"}
            </button>
          )}
        </div>
        {angles.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {canGenerate ? "اضغط «اقترح زوايا»: يقرأ النموذج ما نشرناه ويقترح ما لم نكتبه." : "لا زوايا مقترحة بعد."}
          </p>
        ) : (
          angles.map((a) => {
            const isAdded = added.has(a.id) || a.status === "accepted";
            return (
              <div key={a.id} className={`mt-2 rounded-2xl border p-3 shadow-sm ${isAdded ? "border-emerald-200 bg-emerald-50/30" : "border-border/60 bg-white"}`} data-testid={`angle-${a.id}`}>
                <b className="block text-sm leading-snug">{a.title}</b>
                {a.summary && <p className="mt-1 text-xs text-muted-foreground">{a.summary}</p>}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800">{COVERAGE_TASK_TYPE_LABELS[a.taskType]}</span>
                  {canAssign && (
                    <button
                      type="button"
                      disabled={isAdded || addToPlan.isPending}
                      onClick={() => addToPlan.mutate(a)}
                      className="no-min-touch-size h-8 rounded-full bg-sky-50 px-3 text-xs font-semibold text-sky-800 disabled:opacity-70"
                    >
                      {isAdded ? "✓ في الخطة" : "أضف للخطة"}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
        <p className="mt-2 text-[11px] text-muted-foreground">تُولَّد عند الطلب فقط، وتُحفظ للمناسبة فلا تُدفع تكلفتها مرتين.</p>
      </div>
    </div>
  );
}

function RemindersTab({ tasks, occurrence }: { tasks: CoverageTaskView[]; occurrence: string }) {
  const occ = toYmd(occurrence)!;
  const today = riyadhYmd();
  const open = tasks.filter((t) => t.status !== "done" && t.status !== "cancelled");
  return (
    <div className="mt-3">
      <div className="overflow-hidden rounded-[18px] border border-border/60">
        {COVERAGE_REMINDER_OFFSETS.map((offset) => {
          const day = addDays(occ, -offset);
          const key = String(offset);
          const sentTo = tasks.filter((t) => t.remindersSent?.[key] && t.assigneeName).map((t) => t.assigneeName!);
          const pendingTo = [...new Set(open.filter((t) => t.assigneeName && !t.remindersSent?.[key]).map((t) => t.assigneeName!))];
          const past = daysBetween(today, day) < 0;
          const status = sentTo.length > 0 ? "أُرسل" : past ? "فات" : "مجدول 8:00";
          return (
            <div key={offset} className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-t border-border/60 px-4 py-3 first:border-t-0">
              <div className="font-bold">
                {formatGregorianAr(day).replace(/ \d{4}$/, "")}
                <small className="block text-[11px] font-medium text-muted-foreground">قبل {offset === 1 ? "يوم" : `${offset} أيام`}</small>
              </div>
              <div className="text-sm">
                {sentTo.length > 0
                  ? `وصل إلى: ${[...new Set(sentTo)].join("، ")}`
                  : pendingTo.length > 0
                    ? `لمن لم ينجز مهمته: ${pendingTo.join("، ")}`
                    : "لا أحد عليه مهمة مفتوحة."}
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${sentTo.length ? "bg-emerald-50 text-emerald-800" : past ? "bg-slate-100 text-slate-500" : "bg-sky-50 text-sky-800"}`}>{status}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        القناة: صندوق الإشعارات في لوحة التحكم، وتنبيه في «مكتب سبق». الساعة 8:00 صباحًا بتوقيت الرياض. وإذا بقيت المناسبة بلا خطة قبل 7 أيام يُنبَّه مدير المحتوى وحده.
      </p>
    </div>
  );
}
