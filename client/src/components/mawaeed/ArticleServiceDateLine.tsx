/**
 * سطر «موعد الصرف» داخل الخبر: خبر عن حساب المواطن أو الرواتب أو الضمان أو التقاعد أو إجازات المدارس
 * يحمل موعد الخدمة القادم وكم بقي عليه، ورابطًا إلى صفحتها في /services.
 * يقرأ /api/mawaeed بمفتاح سطر الرئيسية وصفحة مواعيدك نفسه، فلا طلب جديد إن سبق تحميله.
 * قبل وصول البيانات (أو عند فشلها) يبقى الرابط بنصه فقط.
 */
import { useMemo } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CalendarClock, ChevronLeft } from "lucide-react";
import { apiUrl } from "@/lib/queryClient";
import { mawaeedApiPath, readRegion } from "@/lib/mawaeedRegion";
import type { MawaeedView } from "@shared/mawaeed/present";
import { articleGuides } from "@shared/servicePages/articleGuides";
import type { ArticleServiceLink } from "@shared/servicePages/articleLink";

export default function ArticleServiceDateLine({ link }: { link: ArticleServiceLink }) {
  const region = useMemo(() => readRegion(""), []);
  const { data } = useQuery<MawaeedView>({
    queryKey: ["/api/mawaeed", { region }],
    enabled: Boolean(link.seriesSlug),
    queryFn: async () => {
      const res = await fetch(apiUrl(mawaeedApiPath(region)), { credentials: "include" });
      if (!res.ok) throw new Error(`تعذر تحميل المواعيد (${res.status})`);
      return (await res.json()) as MawaeedView;
    },
    staleTime: 10 * 60_000,
  });
  const series = Array.isArray(data?.series) ? data.series : [];
  const block = link.seriesSlug ? series.find((item) => item.slug === link.seriesSlug) : undefined;
  const next = block?.next && !block.next.isPast ? block.next : null;

  const Icon = link.guideOnly ? BookOpen : CalendarClock;
  return (
    <div>
      <Link href={block?.href || link.path} className="article-service-date" data-testid="link-article-service-date">
        <Icon className="article-service-date-icon" aria-hidden="true" strokeWidth={2.2} />
        <span className="article-service-date-text">
          <span className="article-service-date-label">{link.label}</span>
          {next && (
            <span className="article-service-date-when">
              <time dateTime={next.startsOn}>{next.gregorianLabel}</time>
              <span className="article-service-date-count">{next.countdownText}</span>
              {next.certainty === "expected" && (
                <span className="article-service-date-expected">{next.certaintyLabel}</span>
              )}
            </span>
          )}
        </span>
        <ChevronLeft className="article-service-date-arrow" aria-hidden="true" strokeWidth={2.2} />
      </Link>
      {!link.guideOnly && <nav aria-label="إجراءات الخدمة" className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary">
        {link.topicHub && !link.guideOnly && (
          <Link
            href={link.topicHub.href}
            className="inline-flex min-h-11 items-center rounded-md bg-primary/10 px-4 py-2 font-semibold underline-offset-4 hover:underline"
            data-testid="link-article-service-question"
          >
            {link.topicHub.title}
          </Link>
        )}
        {articleGuides(link.id).map((item) => (
          <Link key={item.href} href={item.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
            {item.title}
          </Link>
        ))}
      </nav>}
    </div>
  );
}
