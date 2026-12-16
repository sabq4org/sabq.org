// تبويب «أدائي» في لوحة الكاتب (إعادة ترتيب 2026-12-16): شريط أرقام واحد، ثم
// «أبرز مقالاتك» و«نبض قرائك» في مجموعتين بيضاوين بالمقاس نفسه، ثم سطر نشاط النشر.
// حُذفت البطاقات المكررة (مقارنة الشهر، أفضل مقال، التعليق المميز، المتابعون،
// توزيع المقالات) والرسم اليومي الذي كان يعرض مجموعًا تراكميًا مسطحًا.
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Eye, MessageCircle, ThumbsUp } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

type TopArticle = { id: string; title: string; views: number; likes: number; comments: number };

export type WriterPerformanceAnalytics = {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  comparison?: { viewsThisMonth: number; viewsLastMonth: number } | null;
  followers?: { count: number } | null;
  topArticles?: TopArticle[] | null;
  publishingActivity?: { daysSinceLastPublished: number | null; thisWeekCount: number; thisMonthCount: number } | null;
};

type ReaderPulse = {
  commentsCount: number;
  positiveShare: number;
  highlightedComment: { content: string; articleTitle: string } | null;
  message: string;
};

const GROUP = "overflow-hidden rounded-[22px] bg-white shadow-[0_1px_3px_rgba(27,43,58,0.06)] dark:bg-card";
const fmt = (n: number) => Math.round(n || 0).toLocaleString("en-US");

function lastPublishedLabel(days: number | null | undefined): string {
  if (days === null || days === undefined) return "لم تنشر بعد";
  if (days <= 0) return "آخر نشر اليوم";
  if (days === 1) return "آخر نشر أمس";
  return `آخر نشر قبل ${days} أيام`;
}

export function WriterPerformanceView({
  analytics,
  readerPulse,
  loading,
  onOpenArticle,
}: {
  analytics: WriterPerformanceAnalytics | null;
  readerPulse: ReaderPulse | null;
  loading: boolean;
  onOpenArticle: (id: string) => void;
}) {
  if (loading && !analytics) {
    return (
      <div className="space-y-4" data-testid="writer-performance-loading">
        <Skeleton className="h-24 rounded-[22px]" />
        <Skeleton className="h-64 rounded-[22px]" />
      </div>
    );
  }

  const thisMonth = analytics?.comparison?.viewsThisMonth ?? 0;
  const lastMonth = analytics?.comparison?.viewsLastMonth ?? 0;
  const change = lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : null;
  // الخادم يرتب topArticles بالتفاعل (قراءات + إعجابات + تعليقات) ويعيد أول عشرة؛
  // نعرض أبرز خمس منها مرتبة بالقراءات حتى يتطابق الشريط مع الترتيب.
  const top = [...(analytics?.topArticles ?? [])]
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 5);
  const maxViews = Math.max(1, ...top.map((a) => a.views || 0));
  const activity = analytics?.publishingActivity;

  const kpis: Array<{ label: string; value: string; note?: ReactNode }> = [
    {
      label: "مجموع القراءات",
      value: fmt(analytics?.totalViews ?? 0),
      note:
        change === null ? null : (
          <span className={change >= 0 ? "text-[#13734E]" : "text-[#BF3038]"}>
            {change >= 0 ? <ArrowUpRight className="inline h-3.5 w-3.5" /> : <ArrowDownRight className="inline h-3.5 w-3.5" />}
            {" "}
            {Math.abs(change)}% عن الشهر الماضي
          </span>
        ),
    },
    { label: "الإعجابات", value: fmt(analytics?.totalLikes ?? 0) },
    { label: "التعليقات", value: fmt(analytics?.totalComments ?? 0) },
    { label: "المتابعون", value: fmt(analytics?.followers?.count ?? 0) },
  ];

  return (
    <div className="space-y-4" data-testid="writer-performance">
      <section className={`${GROUP} grid grid-cols-2 sm:grid-cols-4`} data-testid="writer-performance-kpis">
        {kpis.map((kpi, i) => (
          <div
            key={kpi.label}
            className={`px-4 py-4 sm:px-5 ${i % 2 === 1 ? "border-r border-[#EEF2F6]" : ""} ${i >= 2 ? "border-t border-[#EEF2F6] sm:border-t-0" : ""} ${i === 2 ? "sm:border-r" : ""}`}
          >
            <p className="m-0 text-[13px] text-[#55667A]">{kpi.label}</p>
            <p className={`m-0 mt-0.5 font-bold tabular-nums ${i === 0 ? "text-[28px] text-[#1E9BE6]" : "text-[24px] text-[#1B2B3A] dark:text-foreground"}`}>
              {kpi.value}
            </p>
            {kpi.note ? <p className="m-0 mt-0.5 text-xs">{kpi.note}</p> : null}
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className={GROUP} data-testid="writer-performance-top">
          <h2 className="m-0 px-5 pb-2 pt-4 text-[15px] font-bold">أبرز مقالاتك</h2>
          {top.length === 0 ? (
            <p className="m-0 px-5 pb-5 text-sm text-[#55667A]">تظهر هنا مقالاتك بعد نشرها.</p>
          ) : (
            <ol className="m-0 list-none p-0">
              {top.map((article, i) => (
                <li key={article.id} className="border-t border-[#EEF2F6] first:border-t-0">
                  <button
                    type="button"
                    onClick={() => onOpenArticle(article.id)}
                    className="flex w-full items-center gap-3 px-5 py-3 text-right hover:bg-[#F7FAFC]"
                  >
                    <span className="w-5 shrink-0 text-center text-[13px] font-semibold tabular-nums text-[#8A99A8]">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-[#1B2B3A] dark:text-foreground">{article.title}</span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[#EEF2F6]">
                        <span className="block h-full rounded-full bg-[#1E9BE6]" style={{ width: `${Math.max(4, (article.views / maxViews) * 100)}%` }} />
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3 text-[13px] tabular-nums text-[#55667A]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1B2B3A] dark:text-foreground"><Eye className="h-3.5 w-3.5" />{fmt(article.views)}</span>
                      <span className="hidden items-center gap-1 sm:inline-flex"><ThumbsUp className="h-3.5 w-3.5" />{fmt(article.likes)}</span>
                      <span className="hidden items-center gap-1 sm:inline-flex"><MessageCircle className="h-3.5 w-3.5" />{fmt(article.comments)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className={GROUP} data-testid="writer-performance-pulse">
          <h2 className="m-0 px-5 pb-1 pt-4 text-[15px] font-bold">نبض قرائك</h2>
          <p className="m-0 px-5 text-[13px] leading-6 text-[#55667A]">{readerPulse?.message}</p>
          <div className="mx-5 mt-3 grid grid-cols-2 overflow-hidden rounded-2xl bg-[#F5F8FB] dark:bg-muted/30">
            <div className="px-4 py-3">
              <p className="m-0 text-[22px] font-bold tabular-nums">{fmt(readerPulse?.commentsCount ?? 0)}</p>
              <p className="m-0 text-xs text-[#55667A]">تعليق حديث</p>
            </div>
            <div className="border-r border-[#E6ECF2] px-4 py-3">
              <p className="m-0 text-[22px] font-bold tabular-nums">{readerPulse?.positiveShare ?? 0}%</p>
              <p className="m-0 text-xs text-[#55667A]">نبض إيجابي</p>
            </div>
          </div>
          {readerPulse?.highlightedComment ? (
            <blockquote className="m-5 mt-3 border-r-2 border-[#1E9BE6] pr-3 text-sm leading-7">
              «{readerPulse.highlightedComment.content}»
              <footer className="mt-1 text-xs text-[#55667A]">حول: {readerPulse.highlightedComment.articleTitle}</footer>
            </blockquote>
          ) : (
            <div className="h-5" />
          )}
        </section>
      </div>

      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[13px] text-[#55667A]" data-testid="writer-performance-activity">
        <span>{lastPublishedLabel(activity?.daysSinceLastPublished)}</span>
        <span>هذا الأسبوع: <b className="tabular-nums text-[#1B2B3A] dark:text-foreground">{activity?.thisWeekCount ?? 0}</b></span>
        <span>هذا الشهر: <b className="tabular-nums text-[#1B2B3A] dark:text-foreground">{activity?.thisMonthCount ?? 0}</b></span>
      </p>
    </div>
  );
}
