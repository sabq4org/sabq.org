/** «مهامي في المناسبات»: مهام التغطية المسندة إليّ، وعلامة «أنجزت» تملأ حلقة الجاهزية في الرادار. */
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { daysBetween, formatGregorianAr, riyadhYmd, toYmd } from "@shared/occasionDates";
import { COVERAGE_TASK_TYPE_LABELS } from "@shared/coveragePlan";
import { invalidateCoverage, type MyTask, type OccasionRef } from "./coverageApi";

function dueText(due: string): string {
  const d = toYmd(due);
  if (!d) return "";
  const n = daysBetween(riyadhYmd(), d);
  const base = formatGregorianAr(d, { weekday: true }).replace(/ \d{4}$/, "");
  if (n < 0) return `تأخر · كان ${base}`;
  if (n === 0) return "تسليم اليوم";
  if (n === 1) return "تسليم غدًا";
  return `تسليم ${base}`;
}

export function MyCoverageTasks({ onOpen }: { onOpen: (ref: OccasionRef & { title: string }) => void }) {
  const { toast } = useToast();
  const { data } = useQuery<{ tasks: MyTask[] }>({ queryKey: ["/api/coverage/my-tasks"] });
  const tasks = Array.isArray(data?.tasks) ? data!.tasks : [];
  const toggle = useMutation({
    mutationFn: (t: MyTask) =>
      apiRequest(`/api/coverage/tasks/${t.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: t.status === "done" ? "in_progress" : "done" }),
      }),
    onSuccess: invalidateCoverage,
    onError: (e: unknown) => toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" }),
  });
  if (tasks.length === 0) return null;

  const open = tasks.filter((t) => t.status !== "done");
  const groups = new Map<string, MyTask[]>();
  for (const t of tasks) {
    const key = `${t.occasionKind}:${t.occasionId}:${t.occurrenceDate}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const nearest = open.map((t) => String(t.dueDate)).sort()[0];

  return (
    <section className="space-y-3" aria-label="مهامي في المناسبات" data-testid="my-coverage-tasks">
      <div className="rounded-[22px] border border-white bg-gradient-to-l from-sky-50 to-indigo-50 p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-xs text-muted-foreground">مهامي في المناسبات</div>
            <div className="text-3xl font-bold leading-none tabular-nums">{open.length}</div>
            <div className="text-xs text-muted-foreground">{open.length === 1 ? "مهمة مفتوحة" : "مهام مفتوحة"}</div>
          </div>
          {nearest && (
            <div className="rounded-xl bg-white/70 px-3 py-2 text-center text-xs">
              الأقرب
              <b className="block text-sm">{dueText(nearest).replace("تسليم ", "")}</b>
            </div>
          )}
        </div>
      </div>
      {[...groups.values()].map((list) => {
        const first = list[0];
        const occ = toYmd(first.occurrenceDate);
        return (
          <div key={`${first.occasionKind}-${first.occasionId}-${first.occurrenceDate}`} className="rounded-[20px] bg-white p-4 shadow-[0_1px_2px_rgba(27,43,58,.04),0_6px_18px_rgba(27,43,58,.06)]">
            <button
              type="button"
              onClick={() => onOpen({ kind: first.occasionKind, id: first.occasionId, date: first.occurrenceDate, title: first.occasionTitle })}
              className="no-min-touch-size block w-full text-right"
            >
              <span className="text-xs text-muted-foreground">{first.occasionKind === "world_day" ? "◍ " : ""}{occ ? formatGregorianAr(occ, { weekday: true }) : ""}</span>
              <b className="block text-[15px] leading-snug hover:text-sky-800">{first.occasionTitle}</b>
            </button>
            <ul className="mt-1">
              {list.map((t) => {
                const done = t.status === "done";
                return (
                  <li key={t.id} className="flex items-center gap-3 border-t border-border/60 py-2.5 first:border-t-0">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={done}
                      aria-label={done ? "منجزة" : "أنجزت"}
                      onClick={() => toggle.mutate(t)}
                      className={`no-min-touch-size flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-sm text-white ${done ? "border-emerald-700 bg-emerald-700" : "border-slate-300 bg-white"}`}
                      data-testid={`my-task-check-${t.id}`}
                    >
                      {done ? "✓" : ""}
                    </button>
                    <div className="min-w-0 flex-1">
                      <b className={`block text-sm leading-snug ${done ? "text-muted-foreground line-through" : ""}`}>{t.title}</b>
                      <small className="text-xs text-muted-foreground">
                        {COVERAGE_TASK_TYPE_LABELS[t.taskType] ?? ""} · {done ? "أُنجزت" : dueText(String(t.dueDate))}
                      </small>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
