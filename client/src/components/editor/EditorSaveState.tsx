/**
 * شارة حالة الحفظ وسبب تعطيل أزرار الذكاء في محرر الأخبار.
 * المنطق في @/lib/editorSaveState؛ هنا العرض فقط.
 */
import { cn } from "@/lib/utils";
import { aiGateHint, formatSaveTime, type EditorSaveView } from "@/lib/editorSaveState";

const SAVE_TONE: Record<Exclude<EditorSaveView, "hidden">, string> = {
  dirty: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
  saving: "bg-muted text-muted-foreground",
  saved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200",
  failed: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-200",
};

export function EditorSavePill({
  view,
  lastSavedAt,
  onRetry,
  className,
  testId,
}: {
  view: EditorSaveView;
  lastSavedAt: Date | null;
  onRetry?: () => void;
  className?: string;
  testId?: string;
}) {
  if (view === "hidden") return null;
  const label =
    view === "dirty"
      ? "تغييرات غير محفوظة"
      : view === "saving"
        ? "جارٍ الحفظ"
        : view === "failed"
          ? "تعذّر الحفظ"
          : lastSavedAt
            ? `حُفظت ${formatSaveTime(lastSavedAt)}`
            : "محفوظ";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold",
        SAVE_TONE[view],
        className,
      )}
      role="status"
      aria-live="polite"
      data-testid={testId}
      data-state={view}
    >
      <span
        aria-hidden
        className={cn("h-2 w-2 rounded-full bg-current", view === "saving" && "animate-pulse motion-reduce:animate-none")}
      />
      {label}
      {view === "failed" && onRetry ? (
        <>
          <span aria-hidden>·</span>
          <button
            type="button"
            onClick={onRetry}
            className="no-min-touch-size underline underline-offset-2"
            data-testid={testId ? `${testId}-retry` : undefined}
          >
            أعد المحاولة
          </button>
        </>
      ) : null}
    </span>
  );
}

/** سطر صغير تحت زر الذكاء: شريط تقدّم و«باقي N حرفًا» أو «جاهز». */
export function AiGateHintLine({ length, min, testId }: { length: number; min: number; testId?: string }) {
  const hint = aiGateHint(length, min);
  return (
    <div className="flex flex-col gap-0.5" data-testid={testId} data-ok={hint.ok ? "1" : "0"}>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <i className="block h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${hint.percent}%` }} />
      </div>
      <span
        className={cn(
          "text-center text-[11px] leading-4 tabular-nums",
          hint.ok ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300",
        )}
      >
        {hint.label}
      </span>
    </div>
  );
}
