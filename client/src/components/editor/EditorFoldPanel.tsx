/**
 * لوحة مطوية افتراضيًا في المحرر الجديد: رأس واحد يفتحها ويغلقها، والمحتوى كما هو.
 * تُستخدم للأدوات التي طلب المالك طيّها (الاستطلاع، زر واتساب).
 */
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function EditorFoldPanel(props: {
  /** false = يعرض المحتوى كما هو بلا طي (المحرر السابق). */
  enabled?: boolean;
  title: string;
  hint?: string;
  badge?: string | null;
  icon?: ReactNode;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  const { enabled = true, title, hint, badge, icon, className, testId, children } = props;
  const [open, setOpen] = useState(false);
  if (!enabled) return <>{children}</>;
  return (
    <div className={cn("rounded-[0.875rem] border border-border/85 bg-card", className)} data-testid={testId}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-[0.875rem] px-[1.125rem] py-3 text-right hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 items-center gap-2">
          {icon}
          <span className="min-w-0">
            <span className="block text-[0.95rem] font-bold">{title}</span>
            {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {badge && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{badge}</span>
          )}
          <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", open && "rotate-180")} />
        </span>
      </button>
      <div hidden={!open} className="px-3 pb-3 [&>*]:border-0 [&>*]:shadow-none">{children}</div>
    </div>
  );
}
