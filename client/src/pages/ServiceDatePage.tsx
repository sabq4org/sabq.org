import { useCallback, useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  HeartHandshake,
  Home,
  Landmark,
  MapPin,
  Newspaper,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { Link, useLocation, useParams, useSearch } from "wouter";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { useCanonical } from "@/hooks/useCanonical";
import { apiUrl } from "@/lib/queryClient";
import "@/styles/article-detail.css";
import { regionSuffix, servicePageUsesRegion } from "@shared/servicePages/catalog";
import { dayUnitWord } from "@shared/mawaeed/dates";
import { compactServiceOccurrenceTitle, stripDisplayedSourceSentence } from "@shared/mawaeed/display";
import { normalizeRegion, type RegionId } from "@shared/mawaeed/model";
import type { ServicePageModel } from "@shared/servicePages/present";
import {
  RELATED_FETCH_LIMIT,
  relatedArticlesFromKeyword,
  relatedArticleMeta,
  relatedArticlesFromSearch,
  type RelatedArticleLink,
} from "@shared/servicePages/related";

/** المفتاح نفسه الذي تكتبه صفحة /mawaeed، حتى تتبع صفحة المدارس اختيار القارئ. */
const REGION_PREF_ID = "mawaeed-region";

/** منطقة صفحة المدارس: من الرابط أولاً ثم من آخر اختيار محفوظ. الرياض افتراضية. */
function readRegion(id: string | undefined, search: string): RegionId {
  if (!id || !servicePageUsesRegion(id)) return "riyadh";
  const fromUrl = new URLSearchParams(search).get("region");
  try {
    if (fromUrl) {
      const region = normalizeRegion(fromUrl);
      window.localStorage.setItem(REGION_PREF_ID, region);
      return region;
    }
    return normalizeRegion(window.localStorage.getItem(REGION_PREF_ID));
  } catch {
    return normalizeRegion(fromUrl);
  }
}

function riyadhStartMs(iso: string): number {
  const bits = iso.split("-").map(Number);
  if (bits.length !== 3 || bits.some((n) => !Number.isFinite(n))) return NaN;
  return Date.UTC(bits[0], bits[1] - 1, bits[2], -3, 0, 0, 0);
}

function daysText(n: number): string {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومين";
  return `${n} ${dayUnitWord(n)}`;
}

function hoursText(n: number): string {
  if (n <= 0) return "";
  if (n === 1) return "وساعة";
  if (n === 2) return "وساعتين";
  if (n <= 10) return `و${n} ساعات`;
  return `و${n} ساعة`;
}

/** يُستدعى فقط والوقت المتبقي موجب، فالدقائق الأخيرة قبل منتصف الليل ليست «اليوم». */
function phrase(days: number, hours: number): string {
  if (days <= 0 && hours <= 0) return "بعد أقل من ساعة";
  if (days <= 0) return `بعد ${hoursText(hours).replace(/^و/, "")}`;
  if (hours <= 0) return `بعد ${daysText(days)}`;
  return `بعد ${daysText(days)} ${hoursText(hours)}`;
}

function remaining(iso: string, nowMs: number): { days: number; hours: number; minutes: number } | null {
  const ms = riyadhStartMs(iso) - nowMs;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const minutes = Math.floor(ms / 60000);
  return {
    days: Math.floor(minutes / 1440),
    hours: Math.floor(minutes / 60) % 24,
    minutes: minutes % 60,
  };
}

function riyadhDay(nowMs: number): string {
  return new Date(nowMs + 3 * 3_600_000).toISOString().slice(0, 10);
}

function useLiveCountdown(startsOn: string | undefined, todayLabel: string, initial: string, onDayChange?: () => void) {
  const [text, setText] = useState(initial);
  const [parts, setParts] = useState<{ days: number; hours: number; minutes: number } | null>(() =>
    startsOn ? remaining(startsOn, Date.now()) : null,
  );
  useEffect(() => {
    setText(initial);
    if (!startsOn) setParts(null);
    let loadedDay = riyadhDay(Date.now());
    // المراقبة تعمل حتى بلا عدّاد (الموعد الجاري)، حتى يتحول إلى «انتهت» بعد آخر يوم.
    const tick = () => {
      const now = Date.now();
      // بعد منتصف ليل الرياض يتغيّر الموعد القادم أو حالته: نعيد الجلب مرة لكل يوم جديد
      // (لا مرة واحدة فقط: تبويب مفتوح أياماً كان يتوقف عن التحديث بعد أول منتصف ليل).
      const today = riyadhDay(now);
      if (today !== loadedDay) {
        loadedDay = today;
        onDayChange?.();
      }
      if (!startsOn) return;
      const left = remaining(startsOn, now);
      setParts(left);
      setText(left ? phrase(left.days, left.hours) : todayLabel);
    };
    tick();
    const id = window.setInterval(tick, 30000);
    return () => window.clearInterval(id);
  }, [startsOn, todayLabel, initial, onDayChange]);
  return { text, parts };
}

function statusBadgeClass(certainty: "confirmed" | "expected" | undefined, isPast?: boolean): string {
  if (isPast) return "service-status-badge is-past";
  if (certainty === "expected") return "service-status-badge is-expected";
  return "service-status-badge is-confirmed";
}

export default function ServiceDatePage() {
  const { id } = useParams<{ id: string }>();
  const { data: user } = useQuery<{ id: string; name?: string; email?: string; role?: string }>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });
  const search = useSearch();
  const region = useMemo(() => readRegion(id, search), [id, search]);
  const pageUrl = `/api/service-pages/${encodeURIComponent(id || "")}${region === "riyadh" ? "" : `?region=${region}`}`;
  const pageQuery = useQuery<ServicePageModel | null>({
    queryKey: ["/api/service-pages", id, { region: region === "riyadh" ? undefined : region }],
    enabled: Boolean(id),
    // 404 = لا صفحة بهذا العنوان (null). أي فشل آخر خطأ مؤقت يُعاد طلبه ويُعرض بزر «أعد المحاولة» لا كـ«غير موجودة».
    queryFn: async () => {
      const res = await fetch(apiUrl(pageUrl), { credentials: "include" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`تعذر تحميل الموعد (${res.status})`);
      return (await res.json()) as ServicePageModel;
    },
    retry: 2,
    // عند تبديل المنطقة تبقى الصفحة السابقة معروضة حتى تصل الجديدة بدل أن يُفرَّغ المحتوى.
    placeholderData: keepPreviousData,
  });
  const model = pageQuery.data ?? undefined;
  const { refetch } = pageQuery;
  const refetchPage = useCallback(() => {
    void refetch();
  }, [refetch]);
  useCanonical(model?.canonical ?? null);
  useEffect(() => {
    if (model?.title) document.title = model.title;
  }, [model?.title]);

  const relatedQuery = useQuery({
    queryKey: ["service-page-related", model?.id, model?.relatedSource, model?.relatedQuery],
    enabled: Boolean(model?.relatedQuery),
    retry: false,
    queryFn: async () => {
      if (!model?.relatedQuery) return null;
      const endpoint = model.relatedSource === "keyword"
        ? `/api/keyword/${encodeURIComponent(model.relatedQuery)}`
        : `/api/search?q=${encodeURIComponent(model.relatedQuery)}&limit=${RELATED_FETCH_LIMIT}`;
      const res = await fetch(apiUrl(endpoint), { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
  });
  const related = useMemo<RelatedArticleLink[]>(() => {
    if (!model || !relatedQuery.data) return [];
    return model.relatedSource === "keyword"
      ? relatedArticlesFromKeyword(relatedQuery.data)
      : relatedArticlesFromSearch(relatedQuery.data);
  }, [model, relatedQuery.data]);

  return (
    <div className="article-detail public-page min-h-screen bg-background relative z-10" dir="rtl">
      <Header user={user || undefined} />
      <main className="article-detail-main container mx-auto px-4 sm:px-6 lg:px-8 py-8 max-w-7xl">
        {pageQuery.isLoading ? (
          <div className="service-date-loading-shell" role="status" aria-live="polite" aria-label="جارٍ تحميل الموعد">
            <span className="service-loading-skeleton service-loading-breadcrumb" />
            <span className="service-loading-skeleton service-loading-title" />
            <span className="service-loading-skeleton service-loading-meta" />
            <span className="service-loading-skeleton service-loading-panel" />
          </div>
        ) : pageQuery.isError && !model ? (
          <article className="article-detail-content">
            <h1 className="article-detail-title">تعذر تحميل الموعد</h1>
            <p className="article-detail-subtitle">الخدمة لم تستجب الآن. الصفحة موجودة، فأعد المحاولة بعد لحظات.</p>
            <p>
              <button type="button" className="service-retry" onClick={() => void refetch()} disabled={pageQuery.isFetching}>
                {pageQuery.isFetching ? "جارٍ إعادة المحاولة…" : "أعد المحاولة"}
              </button>
              {" "}<a href="/mawaeed">أو العودة إلى مواعيدك</a>
            </p>
          </article>
        ) : !model ? (
          <article className="article-detail-content">
            <h1 className="article-detail-title">الصفحة غير موجودة</h1>
            <p className="article-detail-subtitle">لا توجد صفحة خدمة بهذا العنوان.</p>
            <p><a href="/mawaeed">العودة إلى مواعيدك</a></p>
          </article>
        ) : (
          <ServiceDateBody model={model} related={related} onDayChange={refetchPage} />
        )}
      </main>
      <Footer />
    </div>
  );
}

function ServiceDateBody({
  model,
  related,
  onDayChange,
}: {
  model: ServicePageModel;
  related: RelatedArticleLink[];
  onDayChange: () => void;
}) {
  // الموعد الجاري لا عدّاد له: نصه «جارية حتى …» من الخادم.
  const live = useLiveCountdown(
    model.next && !model.next.isOngoing ? model.next.startsOn : undefined,
    model.next?.todayLabel || "اليوم",
    model.next?.countdownText || "",
    onDayChange,
  );
  const jsonLd = JSON.stringify(model.jsonLd).replace(/</g, "\\u003c");
  const laterRows = model.rows.filter((row) => !row.isNext);
  const nextTitle = model.next ? compactServiceOccurrenceTitle(model.next.title, model.next.startsOn, model.tone) : "";
  const nextHeading = model.tone === "school"
    ? (model.next?.isOngoing ? "الإجازة الجارية" : "الإجازة القادمة")
    : (model.next?.isOngoing ? "الصرف الجاري" : "الصرف القادم");
  const activeRegionLabel = model.tone === "school"
    ? model.regions.find((item) => item.id === model.region)?.label ?? null
    : null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <nav aria-label="مسار التنقل" className="article-breadcrumbs">
        <Link href="/">الرئيسية</Link>
        <ChevronRight aria-hidden="true" />
        <a href="/mawaeed">مواعيدك</a>
      </nav>
      <div className="article-detail-layout service-date-page" data-tone={model.tone}>
        <article className="article-detail-content min-w-0">
          <header className="article-detail-header">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="article-detail-title !mt-0 min-w-0">{model.h1}</h1>
            </div>
            <div className="article-detail-byline">
              <p className="article-detail-metadata">
                آخر تحديث: <time dateTime={model.dateModified}>{model.dateModifiedLabel}</time>
              </p>
            </div>
          </header>

          {model.next ? (
            <section className="service-next-panel" aria-label="بطاقة الموعد القادم">
              <span className="service-next-mark" aria-hidden="true"><ToneIcon tone={model.tone} /></span>
              <div className="service-next-header">
                <div className="service-next-kicker">
                  <span className="service-tone-chip"><ToneIcon tone={model.tone} /></span>
                  {model.tone === "school" ? (
                    <div className="service-next-heading-stack">
                      <span className="service-next-eyebrow">{nextHeading}</span>
                      {nextTitle ? <span className="service-next-title">{nextTitle}</span> : null}
                    </div>
                  ) : (
                    <span>{`${nextHeading}${nextTitle ? ` · ${nextTitle}` : ""}`}</span>
                  )}
                </div>
                <div className="service-next-badges">
                  {activeRegionLabel ? (
                    <span className="service-region-pill" data-testid="service-active-region">
                      <MapPin aria-hidden="true" />
                      <span>تعليم {activeRegionLabel}</span>
                    </span>
                  ) : null}
                  <span
                    className={statusBadgeClass(model.next.certainty)}
                    data-certainty={model.next.certainty}
                    aria-label={`حالة الموعد: ${model.next.certaintyLabel}`}
                    title={model.next.certainty === "expected" ? "موعد متوقع حتى يصدر الإعلان الرسمي" : "موعد مؤكد في السجل المنشور"}
                  >
                    {model.next.certaintyLabel}
                  </span>
                </div>
              </div>
              <div className="service-date-grid">
                <div className="service-date-cell">
                  <p className="service-date-label">التاريخ الميلادي</p>
                  <p className="service-date-value">
                    <time dateTime={model.next.startsOn}>{model.next.gregorianLabel}</time>
                  </p>
                </div>
                <div className="service-date-cell">
                  <p className="service-date-label">التاريخ الهجري (أم القرى)</p>
                  <p className="service-date-value">{model.next.hijriLabel}</p>
                </div>
              </div>
              {live.parts ? (
                <div className="service-countdown-bar" aria-hidden="true">
                  <p className="service-countdown-label">
                    <i className="service-live-dot" />
                    {model.tone === "school"
                      ? "الوقت المتبقي على الإجازة (بتوقيت الرياض)"
                      : "الوقت المتبقي على الصرف (بتوقيت الرياض)"}
                  </p>
                  <div className="service-countdown-grid">
                    <div className="service-countdown-cell">
                      <b className="service-countdown-num">{live.parts.days}</b>
                      <span className="service-countdown-unit">يوم</span>
                    </div>
                    <div className="service-countdown-cell">
                      <b className="service-countdown-num">{live.parts.hours}</b>
                      <span className="service-countdown-unit">ساعة</span>
                    </div>
                    <div className="service-countdown-cell">
                      <b className="service-countdown-num">{live.parts.minutes}</b>
                      <span className="service-countdown-unit">دقيقة</span>
                    </div>
                  </div>
                </div>
              ) : model.next.countdownText ? (
                <div className="service-countdown-bar service-countdown-status">
                  <p className="service-countdown-label">
                    <i className="service-live-dot" />
                    <span>{live.text || model.next.countdownText}</span>
                  </p>
                </div>
              ) : null}
              <div className="service-actions-bar">
                {model.calendarHref && (
                  <Button asChild className="service-cta">
                    <a href={apiUrl(model.calendarHref)}>
                      <CalendarPlus className="ml-2 h-4 w-4" aria-hidden="true" />
                      أضف المواعيد القادمة إلى التقويم
                    </a>
                  </Button>
                )}
                <ShareButton title={model.title} url={`${model.canonical}${regionSuffix(model.region)}`} />
              </div>
            </section>
          ) : (
            <div className="article-detail-toolbar-row">
              <ShareButton title={model.title} url={`${model.canonical}${regionSuffix(model.region)}`} />
            </div>
          )}

          <Answer model={model} />

          {model.tone === "school" ? (
            <RegionPicker current={model.region} regions={model.regions} notice={model.regionNotice} />
          ) : null}

          {laterRows.length > 0 && <section>
            <h2 className="public-section-title">بقية المواعيد</h2>
            <p className="public-meta mt-1">
              {model.tone === "school"
                ? "المواعيد من السجل المنشور. ما مضى يظهر «انتهت»، وما لم تعلنه الجهة بعد يبقى «متوقعًا»."
                : "المواعيد من السجل المنشور. ما مضى يظهر «صُرفت»، وما لم تعلنه الجهة بعد يبقى «متوقعًا»."}
            </p>
            <ol className="service-timeline">
              {laterRows.map((row) => {
                  const rowCertainty = row.certaintyLabel === "متوقع" ? "expected" : "confirmed";
                  const rowTitle = compactServiceOccurrenceTitle(row.title, row.startsOn, model.tone);
                  const showRowTitle = rowTitle && !(model.tone === "pension" && rowTitle === nextTitle);
                  return (
                    <li
                      key={`${row.startsOn}-${row.title}`}
                      className={`service-timeline-row${row.isPast ? " is-past" : ""}`}
                    >
                      <div className="service-timeline-main">
                        <div className="service-timeline-head">
                          {showRowTitle ? <h3 className="service-timeline-title">{rowTitle}</h3> : null}
                        </div>
                        <p className="service-timeline-dates">
                          <time dateTime={row.startsOn}>{row.gregorianLabel}</time>
                          <span aria-hidden="true">·</span>
                          <span className="service-timeline-hijri">{row.hijriLabel}</span>
                        </p>
                      </div>
                      <div className="service-timeline-meta">
                        {!row.isPast && row.countdownText ? (
                          <span className="service-timeline-countdown">{row.countdownText}</span>
                        ) : null}
                        <span className={statusBadgeClass(rowCertainty, row.isPast)}>
                          {row.isPast ? row.pastLabel || (model.tone === "school" ? "انتهت" : "صُرفت") : row.certaintyLabel}
                        </span>
                      </div>
                    </li>
                  );
              })}
            </ol>
          </section>}

          <section>
            <h2 className="public-section-title">كيف يُحدَّد الموعد</h2>
            <div className="service-explanation-box">
              {model.explanation.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </section>

          {model.faq.length > 0 && (
            <section>
              <h2 className="public-section-title">أسئلة شائعة</h2>
              <div className="service-faq-list">
                {model.faq.map((item) => (
                  <details key={item.question} className="service-faq-item">
                    <summary className="service-faq-summary">{item.question}</summary>
                    <div className="service-faq-answer">
                      <p>{stripDisplayedSourceSentence(item.answer)}</p>
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}
        </article>

        <aside className="article-detail-sidebar min-w-0">
          {related.length > 0 && (
            <section className="article-sidebar-module">
              <div className="article-sidebar-heading">
                <h2>
                  <span className="article-sidebar-heading-icon" aria-hidden="true">
                    <Newspaper />
                  </span>
                  من أخبار سبق
                </h2>
              </div>
              <ul className="service-sidebar-list">
                {related.map((item) => {
                  const meta = relatedArticleMeta(item, new Date());
                  return (
                    <li key={item.href} className={meta.archived ? "is-archived" : undefined}>
                      <Link href={item.href} className="service-sidebar-link">
                        <span className="service-sidebar-text">
                          <span>{item.title}</span>
                          {meta.dateLabel ? (
                            <span className="service-sidebar-meta">
                              <time dateTime={item.publishedAt ?? undefined}>{meta.dateLabel}</time>
                              {meta.archived ? <span className="service-archive-tag">من الأرشيف</span> : null}
                            </span>
                          ) : null}
                        </span>
                        <ChevronLeft aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <nav className="article-sidebar-module" aria-label="صفحات ذات صلة">
            <div className="article-sidebar-heading">
              <h2>
                <span className="article-sidebar-heading-icon" aria-hidden="true">
                  <Clock />
                </span>
                صفحات ذات صلة
              </h2>
            </div>
            <ul className="service-sidebar-list">
              {model.links.map((item) => (
                <li key={item.href}>
                  {item.href === "/mawaeed" || item.href.startsWith("/mawaeed/") ? (
                    <a href={item.href} className="service-sidebar-link">
                      <span>{item.label}</span>
                      <ChevronLeft aria-hidden="true" />
                    </a>
                  ) : (
                    <Link href={item.href} className="service-sidebar-link">
                      <span>{item.label}</span>
                      <ChevronLeft aria-hidden="true" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </div>
    </>
  );
}

const QUICK_REGION_IDS: ReadonlySet<RegionId> = new Set([
  "riyadh",
  "makkah",
  "jeddah",
  "sharqia",
  "madinah",
  "qassim",
]);

/** شريط المنطقة التعليمية في صفحة المدارس: يغيّر ?region= ويحفظ الاختيار كما تفعل /mawaeed. */
function RegionPicker({
  current,
  regions,
  notice,
}: {
  current: RegionId;
  regions: { id: RegionId; label: string }[];
  notice: string | null;
}) {
  const [location, navigate] = useLocation();
  const selectRegion = useCallback(
    (value: string) => {
      const region = normalizeRegion(value);
      try {
        window.localStorage.setItem(REGION_PREF_ID, region);
      } catch {
        /* التخزين قد يكون محجوباً؛ الاستعلام يكفي */
      }
      navigate(`${location}?region=${region}`, { replace: true });
    },
    [location, navigate],
  );
  const quickRegions = useMemo(() => {
    const picked = regions.filter((item) => QUICK_REGION_IDS.has(item.id) || item.id === current);
    return picked.length > 0 ? picked : regions.slice(0, 6);
  }, [regions, current]);

  return (
    <div className="service-region">
      <div className="service-region-top">
        <label className="service-region-label" htmlFor="service-region-select">
          إدارة التعليم
          <span>الإجازات الرسمية موحّدة، والإضافية حسب المنطقة</span>
        </label>
        <select
          id="service-region-select"
          className="service-region-select"
          value={current}
          onChange={(event) => selectRegion(event.currentTarget.value)}
        >
          {regions.map((region) => <option key={region.id} value={region.id}>{region.label}</option>)}
        </select>
      </div>
      {quickRegions.length > 1 ? (
        <div className="service-region-segs" role="group" aria-label="اختيار سريع لإدارة التعليم">
          {quickRegions.map((region) => (
            <button
              key={region.id}
              type="button"
              className="service-region-seg"
              aria-pressed={region.id === current}
              onClick={() => selectRegion(region.id)}
            >
              {region.label}
            </button>
          ))}
        </div>
      ) : null}
      {notice ? <p className="service-region-notice">{notice}</p> : null}
    </div>
  );
}

function ToneIcon({ tone, className }: { tone: ServicePageModel["tone"]; className?: string }) {
  switch (tone) {
    case "school":
      return <GraduationCap aria-hidden="true" className={className} />;
    case "salary":
      return <Landmark aria-hidden="true" className={className} />;
    case "pension":
      return <ShieldCheck aria-hidden="true" className={className} />;
    case "social":
      return <HeartHandshake aria-hidden="true" className={className} />;
    case "citizen":
      return <Home aria-hidden="true" className={className} />;
    default:
      return <Calendar aria-hidden="true" className={className} />;
  }
}

function Answer({ model }: { model: ServicePageModel }) {
  if (!model.next) {
    return <p className="service-answer-lead" id="answer">{model.leadPrefix}</p>;
  }
  const next = model.next;
  const hint = next.expectedHint?.replace(/^متوقع:\s*/, "");
  const source = next.sourceUrl && next.sourceTitle ? (
    <p>المصدر: <a href={next.sourceUrl} target="_blank" rel="noreferrer">{next.sourceTitle}</a></p>
  ) : null;
  if (!hint && !model.shiftRule && !source) return null;
  return <div className="service-rule-notes" id="answer">
    {hint ? <p>{hint}</p> : null}
    {model.shiftRule ? <p>{model.shiftRule}</p> : null}
    {source}
  </div>;
}

/** يشارك رابط المنطقة المعروضة، حتى لو جاءت من الاختيار المحفوظ لا من الرابط. */
function ShareButton({ title, url }: { title: string; url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => {
        if (navigator.share) {
          navigator.share({ title, url }).catch(() => {});
          return;
        }
        navigator.clipboard?.writeText(url).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2500);
        }).catch(() => {});
      }}
    >
      {copied ? (
        <Check className="ml-2 h-4 w-4" aria-hidden="true" />
      ) : (
        <Share2 className="ml-2 h-4 w-4" aria-hidden="true" />
      )}
      {copied ? "تم نسخ الرابط" : "شارك الموعد"}
    </Button>
  );
}
