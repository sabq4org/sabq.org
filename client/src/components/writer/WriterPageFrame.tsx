// إطار صفحات لوحة الكاتب (المرحلة 0 من خطة التطوير):
// عرض واحد حتى 1100 بكسل، ورأس موحّد بلا بطاقة (سطر «مساحة الكاتب» + عنوان + أداة واحدة).
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { cn } from "@/lib/utils";

type WriterPageFrameProps = {
  /** لم يعد يُرسم منذ تصور 2026-12-15؛ باقٍ حتى لا تنكسر الصفحات التي تمرره. */
  icon?: LucideIcon;
  /** السطر الصغير فوق العنوان؛ الافتراضي «مساحة الكاتب». */
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  titleTestId?: string;
  className?: string;
};

/**
 * رأس الصفحة (تصور لوحة الكاتب المعتمد 2026-12-15): سطر صغير رمادي «مساحة الكاتب»،
 * ثم عنوان كبير، ثم وصف سطر واحد اختياري، والأداة الواحدة على السطر نفسه يسارًا.
 * بلا مربع أيقونة (`icon` باقٍ في الواجهة للتوافق ولا يُرسم)، وعلى خلفية الصفحة نفسها
 * (DashboardLayout fullBleed).
 */
/** عرض وهوامش واحدة لكل صفحات مساحة الكاتب، الرئيسية والفرعية. */
export const WRITER_PAGE_CONTAINER = "mx-auto w-full max-w-[1240px] px-4 pb-16 pt-6 sm:px-8 sm:pt-8";

export function WriterPageFrame({
  eyebrow,
  title,
  description,
  actions,
  children,
  titleTestId,
  className,
}: WriterPageFrameProps) {
  return (
    <DashboardLayout fullBleed>
      <div className="min-h-full text-[#1B2B3A] dark:text-foreground" dir="rtl">
        <div className={cn(WRITER_PAGE_CONTAINER, "space-y-6", className)}>
          <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
            <div className="min-w-0">
              <p className="text-[13px] text-[#5B6B7B] dark:text-muted-foreground" data-testid="text-writer-frame-crumb">
                {eyebrow ?? "مساحة الكاتب"}
              </p>
              <h1 className="mt-0.5 text-[26px] font-bold leading-snug sm:text-[28px]" data-testid={titleTestId}>
                {title}
              </h1>
              {description ? (
                <p className="mt-1 max-w-[640px] text-[13px] leading-6 text-[#5B6B7B] dark:text-muted-foreground sm:text-sm">
                  {description}
                </p>
              ) : null}
            </div>
            {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
          </header>
          {children}
        </div>
      </div>
    </DashboardLayout>
  );
}

/** سطح أبيض ناعم الحواف بظل خفيف — الوحدة الأساسية لمحتوى صفحات الكاتب. */
export function WriterSurface({ className, children, id }: { className?: string; children: ReactNode; id?: string }) {
  return (
    <section
      id={id}
      className={cn(
        "rounded-[22px] bg-card shadow-[0_2px_14px_rgba(27,43,58,0.06)] dark:border dark:border-border",
        className,
      )}
    >
      {children}
    </section>
  );
}
