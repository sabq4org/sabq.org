// قطع الصفحة الرئيسية لكاتب الرأي (النموذج المعتمد 2026-12-16، بعد 2026-11-23):
// ترويسة بالاسم وروابط نحيفة، تبويبات حبوب («مقالاتي» أولاً)، بطاقة الموعد الأسبوعي،
// شرائح فرز الحالات، وشريط مراحل المقالة الجارية داخل صفها.

import { PenLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { WriterInquiriesButton } from "@/components/WriterInquiriesButton";
import { WEEKDAYS_AR, type ScheduleBannerData } from "./WriterPriorityRail";

const RIYADH = "Asia/Riyadh";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join(" ");
}

function todayLabel(): string {
  return new Date().toLocaleDateString("ar", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: RIYADH,
    numberingSystem: "latn",
  });
}

function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("ar", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: RIYADH,
    numberingSystem: "latn",
  });
}

const LINK_PILL =
  "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-sm text-[#1B2B3A] shadow-[0_1px_3px_rgba(27,43,58,0.06)] transition-colors hover:bg-[#F4F7FB]";

export function WriterHomeHeader({
  greeting,
  name,
  profileImageUrl,
  createBlocked,
  startTitle,
  onStartWriting,
  onOpenGuide,
}: {
  greeting: string;
  name: string;
  profileImageUrl: string | null;
  createBlocked: boolean;
  startTitle?: string;
  onStartWriting: () => void;
  onOpenGuide: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4" dir="rtl" data-testid="writer-home-header">
      <div className="flex min-w-0 items-center gap-3.5">
        {profileImageUrl ? (
          <img src={profileImageUrl} alt="" className="h-[52px] w-[52px] shrink-0 rounded-full object-cover ring-[3px] ring-white" />
        ) : (
          <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-[#E6F4FD] text-lg font-bold text-[#0B6FA8] ring-[3px] ring-white">
            {initials(name)}
          </span>
        )}
        <div className="min-w-0">
          <p className="m-0 text-[13px] text-[#55667A]">
            {greeting}، {todayLabel()}
          </p>
          <h1 className="m-0 mt-0.5 truncate text-2xl font-bold text-[#1B2B3A] sm:text-[28px]">{name}</h1>
        </div>
      </div>
      <div className="-mx-1 flex max-w-full items-center gap-2 overflow-x-auto px-1 pb-0.5">
        <button type="button" className={LINK_PILL} onClick={onOpenGuide}>
          دليل الكاتب
        </button>
        <WriterInquiriesButton className="h-11 shrink-0 whitespace-nowrap rounded-full border-0 bg-white px-4 shadow-[0_1px_3px_rgba(27,43,58,0.06)]" />
        <button
          type="button"
          disabled={createBlocked}
          title={startTitle}
          onClick={onStartWriting}
          className={cn(
            "order-first inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-[#1E9BE6] px-5 sm:order-none text-[15px] font-bold text-white shadow-[0_6px_16px_rgba(30,155,230,0.3)] transition-colors hover:bg-[#1789CE]",
            createBlocked && "opacity-60",
          )}
          data-testid="button-writer-start-writing"
        >
          <PenLine className="h-[18px] w-[18px]" aria-hidden="true" />
          ابدأ الكتابة
        </button>
      </div>
    </header>
  );
}

// «مقالاتي» أولاً وهي الواجهة الافتراضية (النموذج المعتمد 2026-12-16)؛ تبويب «اليوم» أُلغي
// وتوزّع محتواه على العمود الجانبي.
const TABS = [
  { id: "articles", label: "مقالاتي" },
  { id: "ideas", label: "أفكاري" },
  { id: "performance", label: "أدائي" },
] as const;

export function WriterTabPills({
  value,
  onChange,
  articlesBadge,
}: {
  value: string;
  onChange: (v: string) => void;
  articlesBadge: number;
}) {
  return (
    <nav aria-label="أقسام مساحة الكاتب" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5" dir="rtl">
      {TABS.map((t) => {
        const active = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            aria-pressed={active}
            data-testid={`writer-tab-${t.id}`}
            className={cn(
              "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-5 text-[13px] transition-colors",
              active
                ? "bg-[#1E9BE6] font-semibold text-white shadow-[0_3px_8px_rgba(30,155,230,0.3)]"
                : "border border-[#EEF2F6] bg-white text-[#1B2B3A] hover:bg-[#F4F7FB]",
            )}
          >
            {t.label}
            {t.id === "articles" && articlesBadge > 0 ? (
              <span className={cn("min-w-5 rounded-full px-1.5 text-[11px] font-bold", active ? "bg-white/25" : "bg-[#FDECEC] text-[#BF3038]")}>
                {articlesBadge > 99 ? "+99" : articlesBadge}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

export function WriterWeeklySlotCard({
  banner,
  onRequestChange,
  compact = false,
}: {
  banner: ScheduleBannerData | null;
  onRequestChange: () => void;
  /** العمود الجانبي: «اطلب تغيير الموعد» رابط نصي تحت السطرين بدل زر */
  compact?: boolean;
}) {
  if (!banner) return null;
  const next = new Date(banner.nextPublishAt);
  const dayNum = next.toLocaleDateString("ar", { day: "numeric", timeZone: RIYADH, numberingSystem: "latn" });
  const dayName = next.toLocaleDateString("ar", { weekday: "long", timeZone: RIYADH });
  const time = next.toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit", timeZone: RIYADH, numberingSystem: "latn" });
  const deadline = new Date(banner.submitDeadline);
  const deadlineDay = deadline.toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long", timeZone: RIYADH, numberingSystem: "latn" });
  const deadlineTime = deadline.toLocaleTimeString("ar", { hour: "numeric", minute: "2-digit", timeZone: RIYADH, numberingSystem: "latn" });
  return (
    <section
      className={cn(
        "flex items-center rounded-[22px] border border-white bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE]",
        compact ? "gap-3.5 px-4 py-4" : "flex-wrap gap-4 px-5 py-4",
      )}
      dir="rtl"
      data-testid="writer-weekly-slot"
    >
      <div className="w-16 shrink-0 rounded-[16px] bg-white py-1.5 text-center shadow-[0_1px_3px_rgba(27,43,58,0.06)]">
        <p className="m-0 text-xs text-[#55667A]">{dayName}</p>
        <p className="m-0 text-[30px] font-bold leading-tight text-[#1E9BE6]">{dayNum}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[13px] text-[#55667A]">
          {compact ? "موعدك" : "موعدك الأسبوعي:"} كل {WEEKDAYS_AR[banner.weekday] ?? dayName} ·{" "}
          <span className="whitespace-nowrap">{time}</span>
        </p>
        {compact ? (
          <p className="m-0 mt-0.5 text-[14px] font-bold leading-6 text-[#1B2B3A]">
            سلّم قبل <span className="whitespace-nowrap">{deadlineDay}</span>
            <span className="block text-[13px] font-medium text-[#55667A]">الساعة {deadlineTime}</span>
          </p>
        ) : (
          <p className="m-0 mt-0.5 text-[15px] font-bold text-[#1B2B3A]">سلّم قبل {dateTime(banner.submitDeadline)}</p>
        )}
        {compact ? (
          <button
            type="button"
            onClick={onRequestChange}
            className="mt-0.5 inline-flex min-h-[32px] items-center text-[13px] font-semibold text-[#0B6FA8] hover:underline"
            data-testid="button-request-slot-change"
          >
            اطلب تغيير الموعد
          </button>
        ) : null}
        {banner.state === "late" ? (
          <span className="mt-1 inline-block rounded-full bg-[#FDECEC] px-2.5 py-0.5 text-xs font-semibold text-[#BF3038]">فات موعد التسليم</span>
        ) : banner.state === "reminder" ? (
          <span className="mt-1 inline-block rounded-full bg-[#FFF6E5] px-2.5 py-0.5 text-xs font-semibold text-[#946000]">اقترب موعد التسليم</span>
        ) : null}
      </div>
      {compact ? null : (
        <button
          type="button"
          onClick={onRequestChange}
          className="h-11 rounded-full bg-white px-4 text-[13px] font-semibold text-[#0B6FA8] hover:bg-[#F4F7FB]"
          data-testid="button-request-slot-change"
        >
          اطلب تغيير الموعد
        </button>
      )}
    </section>
  );
}

export type ArticleStatusFilter = "active" | "action" | "scheduled" | "published" | "drafts" | "declined" | "all";

type FilterableArticle = { status: string; reviewStatus?: string | null };

export function filterTrackedArticles<T extends FilterableArticle>(list: T[], f: ArticleStatusFilter): T[] {
  return list.filter((a) => {
    const closed = ["published", "archived", "rejected"].includes(a.status);
    switch (f) {
      case "active":
        return !closed && (a.status === "scheduled" || Boolean(a.reviewStatus) && a.reviewStatus !== "rejected");
      case "action":
        return !closed && a.reviewStatus === "needs_changes";
      case "scheduled":
        return a.status === "scheduled";
      case "published":
        return a.status === "published";
      case "drafts":
        return a.status === "draft" && !a.reviewStatus;
      case "declined":
        return a.reviewStatus === "rejected" || a.status === "rejected";
      default:
        return true;
    }
  });
}

export function ArticleStatusChips({
  value,
  onChange,
  counts,
}: {
  value: ArticleStatusFilter;
  onChange: (v: ArticleStatusFilter) => void;
  counts: { all: number; active: number; action: number; scheduled: number; completed: number; drafts: number; declined: number };
}) {
  const chips: Array<[ArticleStatusFilter, string, number]> = [
    ["all", "الكل", counts.all],
    ["active", "الجارية", counts.active],
    ["action", "تحتاج إجراءك", counts.action],
    ["scheduled", "مجدولة", counts.scheduled],
    ["published", "منشورة", counts.completed],
    ["drafts", "مسودات", counts.drafts],
    ["declined", "لم تُنشر", counts.declined],
  ];
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" dir="rtl" role="group" aria-label="فرز المقالات">
      {chips
        .filter(([id, , n]) => n > 0 || id === "all")
        .map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            data-testid={`article-filter-${id}`}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[13px] transition-colors",
              value === id
                ? "border-transparent bg-[#E6F4FD] font-semibold text-[#0B6FA8]"
                : id === "action"
                  ? "border-transparent bg-[#FFF6E5] font-semibold text-[#946000]"
                  : "border-[#DCE4EC] bg-transparent text-[#55667A] hover:bg-white",
            )}
          >
            {label} <span className="tabular-nums">{n}</span>
          </button>
        ))}
    </div>
  );
}

/** شريط مراحل المقالة داخل صفها في «مقالاتي»: أُرسلت ← تُراجع ← مجدولة ← منشورة. */
export function WriterPipelineSteps({ stage }: { stage: "pending_review" | "approved" | "scheduled" }) {
  // المرحلة الجارية: 1 تُراجع (أو اعتُمدت)، 2 مجدولة
  const current = stage === "scheduled" ? 2 : 1;
  const labels = ["أُرسلت", stage === "approved" ? "اعتُمدت" : current === 1 ? "تُراجع الآن" : "رُوجعت", "مجدولة", "منشورة"];
  return (
    <ol className="m-0 mt-3 grid list-none grid-cols-4 gap-1.5 p-0" aria-label="مراحل المقالة" data-testid="writer-pipeline-steps">
      {labels.map((label, i) => (
        <li
          key={label}
          aria-current={i === current ? "step" : undefined}
          className={cn("flex flex-col gap-1.5 text-xs", i === current ? "font-semibold text-[#0B6FA8]" : "text-[#617183]")}
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1 rounded-full",
              i < current && "bg-[#1E9BE6]",
              i === current && "bg-gradient-to-l from-[#1E9BE6] from-60% to-[#E3EAF1] to-60%",
              i > current && "bg-[#E3EAF1]",
            )}
          />
          {label}
        </li>
      ))}
    </ol>
  );
}
