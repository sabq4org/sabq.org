import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Header } from "@/components/Header";
import { NavigationBar } from "@/components/NavigationBar";
import { Footer } from "@/components/Footer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { OptimizedImage } from "@/components/OptimizedImage";
import { DmsLeaderboardAd, DmsMpuAd, useAdTracking } from "@/components/DmsAdSlot";
import { cleanOpinionAuthorBio, getOpinionAuthorName, type OpinionCardArticle } from "@/components/public/OpinionCard";
import { apiUrl } from "@/lib/queryClient";
import { getObjectPosition } from "@/lib/imageUtils";
import { formatArticleTimestamp } from "@/lib/formatTime";
import { ChevronLeft, ChevronRight, Loader2, RefreshCw, Search, X } from "lucide-react";

// صفحة الرأي (/opinion): أحدث المقالات افتراضيًا مع «عرض المزيد» للأقدم،
// وشريط تقويم علوي يتيح التصفية بأي يوم وتحميل دفعات أيام أقدم.
// القواعد في shared/opinionFront.ts، والبيانات من GET /api/opinion-front و /api/opinion-front/days.

const FEED_PAGE_SIZE = 12;
const OLDER_DAYS_BATCH = 14;

type FrontArticle = OpinionCardArticle & { readMinutes?: number; imageFocalPoint?: unknown };
type FrontDay = { key: string; count: number; isToday: boolean; isFuture: boolean };
type FrontWriter = {
  id: string;
  name: string;
  profileImageUrl: string | null;
  bio: string | null;
  gender: string | null;
  articleCount: number;
};
type FrontPayload = {
  today: string;
  days: FrontDay[];
  latestDay: string | null;
  articlesByDay: Record<string, FrontArticle[]>;
  hot: FrontArticle[];
  spotlight: { writer: FrontWriter; article: FrontArticle | null } | null;
  roster: { total: number; writers: FrontWriter[] };
};
type DaysWindowPayload = {
  days: FrontDay[];
  articlesByDay: Record<string, FrontArticle[]>;
  hasMore: boolean;
};

const LOCALE = "ar-u-ca-gregory-nu-latn";
const dayDate = (key: string) => new Date(`${key}T12:00:00Z`);
const weekdayName = (key: string) => dayDate(key).toLocaleDateString(LOCALE, { weekday: "long", timeZone: "UTC" });
const monthName = (key: string) => dayDate(key).toLocaleDateString(LOCALE, { month: "long", timeZone: "UTC" });
const dayNumber = (key: string) => String(Number(key.slice(8, 10)));
const authorHref = (name: string) => (name && name !== "كاتب رأي" ? `/author/${encodeURIComponent(name)}` : null);

/** صيغة العدد العربية: 1 مقال، مقالان، 3–10 مقالات، 11+ مقالًا. */
function countLabel(n: number) {
  if (n === 0) return "لا مقالات";
  if (n === 1) return "مقال واحد";
  if (n === 2) return "مقالان";
  if (n <= 10) return `${n} مقالات`;
  return `${n} مقالًا`;
}

function readLabel(n: number) {
  if (n === 1) return "دقيقة قراءة";
  if (n === 2) return "دقيقتان قراءة";
  if (n <= 10) return `${n} دقائق قراءة`;
  return `${n} دقيقة قراءة`;
}

function timeLabel(iso?: string | null, showDate = false) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });
  if (!showDate) return time;
  const date = d.toLocaleDateString(LOCALE, { day: "numeric", month: "long" });
  return `${date} · ${time}`;
}

function WriterAvatar({ name, src, size = "h-11 w-11" }: { name: string; src?: string | null; size?: string }) {
  return (
    <Avatar className={`${size} shrink-0`}>
      <AvatarImage src={src || undefined} alt="" className="object-cover" />
      <AvatarFallback className="bg-primary/10 text-primary font-bold">{name.replace(/^(أ\.د\.|د\.)\s*/, "").charAt(0)}</AvatarFallback>
    </Avatar>
  );
}

function OpinionRow({ article, priority, showDate }: { article: FrontArticle; priority?: boolean; showDate?: boolean }) {
  const name = getOpinionAuthorName(article);
  const role = cleanOpinionAuthorBio(article.author?.bio, name);
  const href = `/opinion/${article.englishSlug || article.slug}`;
  const writerHref = authorHref(name);
  const image = article.imageUrl || article.thumbnailUrl;
  const summary = article.excerpt || article.aiSummary || "";
  return (
    <article
      className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_240px] gap-x-6 gap-y-3 px-4 py-5 sm:px-7 sm:py-6 border-t border-border/60 first:border-t-0"
      data-testid={`opinion-row-${article.id}`}
    >
      <div className="flex items-center gap-3 sm:col-start-1">
        {writerHref ? (
          <Link href={writerHref} aria-hidden="true" tabIndex={-1} className="shrink-0">
            <WriterAvatar name={name} src={article.author?.profileImageUrl} />
          </Link>
        ) : (
          <WriterAvatar name={name} src={article.author?.profileImageUrl} />
        )}
        <div className="flex-1 min-w-0">
          {writerHref ? (
            <Link href={writerHref} className="no-min-touch-size block text-[15px] leading-6 font-semibold truncate text-foreground hover:text-primary" data-testid={`link-opinion-writer-${article.id}`}>
              {name}
            </Link>
          ) : (
            <div className="text-[15px] font-semibold truncate">{name}</div>
          )}
          <div className="text-[13px] leading-5 text-muted-foreground truncate">{role}</div>
        </div>
        <time className="text-[13px] text-muted-foreground shrink-0" dateTime={article.publishedAt || undefined}>
          {timeLabel(article.publishedAt, showDate)}
        </time>
      </div>
      {image && (
        <Link
          href={href}
          className="block overflow-hidden rounded-2xl aspect-video sm:aspect-[3/2] sm:col-start-2 sm:row-start-1 sm:row-span-4 sm:self-center"
          tabIndex={-1}
          aria-hidden="true"
        >
          <OptimizedImage
            src={image}
            alt=""
            className="h-full w-full object-cover"
            wrapperClassName="h-full w-full"
            objectPosition={getObjectPosition(article, "center top")}
            width={480}
            quality={85}
            sizes="(max-width: 639px) calc(100vw - 2rem), 240px"
            priority={priority}
            fetchPriority={priority ? "high" : "auto"}
          />
        </Link>
      )}
      <h3 className="m-0 text-[19px] sm:text-2xl font-bold leading-relaxed sm:col-start-1">
        <Link href={href} className="text-foreground hover:text-primary">
          {article.title}
        </Link>
      </h3>
      {summary && (
        <p className="m-0 text-sm sm:text-base leading-8 text-muted-foreground line-clamp-3 sm:col-start-1">{summary}</p>
      )}
      <div className="flex items-center gap-4 text-[13px] text-muted-foreground sm:col-start-1">
        {article.readMinutes ? <span className="inline-flex items-center min-h-[44px]">{readLabel(article.readMinutes)}</span> : null}
        <Link href={href} className="inline-flex items-center min-h-[44px] font-semibold text-primary">
          اقرأ المقال
        </Link>
        {writerHref && (
          <Link href={writerHref} className="hidden sm:inline-flex items-center min-h-[44px] text-primary">
            مقالات الكاتب
          </Link>
        )}
      </div>
    </article>
  );
}

function RowsSkeleton() {
  return (
    <div className="rounded-[22px] bg-card shadow-sm overflow-hidden">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-48 m-5 rounded-2xl animate-pulse bg-muted/60" />
      ))}
    </div>
  );
}

export default function OpinionPage() {
  // يطابق <title> المحقون على الحافة (/api/edge/seo-meta) بعد تشغيل جافاسكربت.
  useEffect(() => {
    document.title = "الرأي — سبق";
  }, []);
  useAdTracking("رأي");

  const { data: user } = useQuery<{ id: string; name?: string; email?: string; role?: string }>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  const { data: front, isLoading, isError, refetch } = useQuery<FrontPayload>({
    queryKey: ["/api/opinion-front"],
    staleTime: 60 * 1000,
    // التناوب كل ساعة ومقالات اليوم الجديدة تصل دون إعادة تحميل الصفحة.
    refetchInterval: 5 * 60 * 1000,
  });

  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [extraDays, setExtraDays] = useState<FrontDay[]>([]);
  const [extraArticlesByDay, setExtraArticlesByDay] = useState<Record<string, FrontArticle[]>>({});
  const [hasMoreDays, setHasMoreDays] = useState(true);
  const [loadingMoreDays, setLoadingMoreDays] = useState(false);

  const [extraPastShown, setExtraPastShown] = useState(0);
  const [archiveArticles, setArchiveArticles] = useState<FrontArticle[]>([]);
  const [archiveNextPage, setArchiveNextPage] = useState<number | null>(null);
  const [hasMoreArchive, setHasMoreArchive] = useState(true);
  const [loadingMoreFeed, setLoadingMoreFeed] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [searchPage, setSearchPage] = useState(1);
  const [showAllWriters, setShowAllWriters] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setSearchPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const { data: searchData, isLoading: searchLoading } = useQuery<{
    articles: FrontArticle[];
    pagination?: { page: number; totalPages: number; total: number };
  }>({
    queryKey: [`/api/opinion?page=${searchPage}&limit=20&search=${encodeURIComponent(search)}`],
    enabled: search.length >= 2,
  });
  const searchResults = Array.isArray(searchData?.articles) ? searchData!.articles : [];
  const searchTotalPages = searchData?.pagination?.totalPages ?? 1;

  const today = front?.today ?? null;
  const frontDays = useMemo(() => (Array.isArray(front?.days) ? front!.days : []), [front?.days]);
  const days = useMemo(() => {
    const seen = new Set<string>();
    const merged: FrontDay[] = [];
    for (const d of [...frontDays, ...extraDays]) {
      if (seen.has(d.key)) continue;
      seen.add(d.key);
      merged.push(d);
    }
    return merged;
  }, [frontDays, extraDays]);

  const allArticlesByDay = useMemo(
    () => ({ ...(front?.articlesByDay ?? {}), ...extraArticlesByDay }),
    [front?.articlesByDay, extraArticlesByDay],
  );

  const todayArticles = useMemo(
    () => (today ? allArticlesByDay[today] || [] : []),
    [today, allArticlesByDay],
  );

  const allPastArticles = useMemo(() => {
    const seen = new Set<string>(todayArticles.map((a) => a.id));
    const list: FrontArticle[] = [];
    for (const d of days) {
      if (d.key === today) continue;
      const dayItems = [...(allArticlesByDay[d.key] || [])].sort((a, b) =>
        (b.publishedAt || "").localeCompare(a.publishedAt || ""),
      );
      for (const a of dayItems) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        list.push(a);
      }
    }
    for (const a of archiveArticles) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      list.push(a);
    }
    return list;
  }, [todayArticles, days, today, allArticlesByDay, archiveArticles]);

  const initialPastCount = todayArticles.length > 0 ? Math.max(FEED_PAGE_SIZE - todayArticles.length, 6) : FEED_PAGE_SIZE;
  const pastTargetCount = initialPastCount + extraPastShown;
  const visiblePastArticles = allPastArticles.slice(0, pastTargetCount);
  const hasMoreFeed = allPastArticles.length > visiblePastArticles.length || hasMoreArchive;

  const selectedDayArticles = selectedDay ? allArticlesByDay[selectedDay] || [] : [];
  const hot = Array.isArray(front?.hot) ? front!.hot : [];
  const writers = Array.isArray(front?.roster?.writers) ? front!.roster.writers : [];
  const visibleWriters = showAllWriters ? writers : writers.slice(0, 10);

  const selectedHeading = useMemo(() => {
    if (!selectedDay) return "أحدث المقالات";
    if (selectedDay === today) return "مقالات اليوم";
    return `مقالات ${weekdayName(selectedDay)} ${dayNumber(selectedDay)} ${monthName(selectedDay)}`;
  }, [selectedDay, today]);

  // الشريط: «الكل» ثم اليوم في أقصى اليمين والأيام السابقة إلى اليسار (تمرير باللمس أو بالأسهم).
  // في RTL يبدأ scrollLeft من 0 ويصبح سالبًا كلما اتجهنا للأيام الأقدم.
  const stripRef = useRef<HTMLElement | null>(null);
  const [stripEdges, setStripEdges] = useState({ newer: false, older: false });
  const updateStripEdges = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const offset = Math.abs(el.scrollLeft);
    const max = el.scrollWidth - el.clientWidth;
    setStripEdges({ newer: offset > 2, older: max - offset > 2 });
  }, []);
  useEffect(() => {
    updateStripEdges();
    window.addEventListener("resize", updateStripEdges);
    return () => window.removeEventListener("resize", updateStripEdges);
  }, [updateStripEdges, days.length, search, hasMoreDays]);

  const loadOlderDays = useCallback(async () => {
    const oldestKey = days[days.length - 1]?.key;
    if (!oldestKey || loadingMoreDays || !hasMoreDays) return;
    setLoadingMoreDays(true);
    try {
      const res = await fetch(
        apiUrl(`/api/opinion-front/days?before=${encodeURIComponent(oldestKey)}&count=${OLDER_DAYS_BATCH}`),
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as DaysWindowPayload;
      if (Array.isArray(payload.days) && payload.days.length > 0) {
        setExtraDays((prev) => {
          const seen = new Set(prev.map((d) => d.key));
          const added = payload.days.filter((d) => !seen.has(d.key));
          return [...prev, ...added];
        });
      }
      if (payload.articlesByDay) {
        setExtraArticlesByDay((prev) => ({ ...prev, ...payload.articlesByDay }));
      }
      setHasMoreDays(Boolean(payload.hasMore));
      window.requestAnimationFrame(() => {
        const el = stripRef.current;
        if (!el) return;
        const step = Math.max(el.clientWidth * 0.75, 220);
        el.scrollBy({ left: -step, behavior: "smooth" });
      });
    } catch {
      // نبقي الزر متاحًا للمحاولة مجددًا دون تعطيل الصفحة.
    } finally {
      setLoadingMoreDays(false);
    }
  }, [days, loadingMoreDays, hasMoreDays]);

  const scrollStrip = (dir: "newer" | "older") => {
    const el = stripRef.current;
    if (!el) return;
    if (dir === "older" && !stripEdges.older && hasMoreDays) {
      void loadOlderDays();
      return;
    }
    const step = Math.max(el.clientWidth * 0.8, 200);
    el.scrollBy({ left: dir === "older" ? -step : step, behavior: "smooth" });
  };

  const handleLoadMoreFeed = useCallback(async () => {
    const nextTarget = pastTargetCount + FEED_PAGE_SIZE;
    setExtraPastShown((prev) => prev + FEED_PAGE_SIZE);
    setLoadMoreError(false);

    if (allPastArticles.length >= nextTarget || !hasMoreArchive || loadingMoreFeed) {
      return;
    }

    setLoadingMoreFeed(true);
    try {
      const existingIds = new Set<string>([
        ...todayArticles.map((a) => a.id),
        ...allPastArticles.map((a) => a.id),
      ]);
      const collected: FrontArticle[] = [];
      let page =
        archiveNextPage ??
        Math.max(1, Math.floor((todayArticles.length + allPastArticles.length) / FEED_PAGE_SIZE) + 1);
      let more = true;

      for (let attempt = 0; attempt < 4 && collected.length < FEED_PAGE_SIZE && more; attempt++) {
        const res = await fetch(apiUrl(`/api/opinion?page=${page}&limit=${FEED_PAGE_SIZE}`));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as {
          articles?: FrontArticle[];
          pagination?: { page: number; totalPages: number };
        };
        const batch = Array.isArray(json.articles) ? json.articles : [];
        for (const a of batch) {
          if (existingIds.has(a.id)) continue;
          existingIds.add(a.id);
          collected.push(a);
        }
        const totalPages = json.pagination?.totalPages ?? page;
        more = batch.length > 0 && page < totalPages;
        page += 1;
      }

      if (collected.length > 0) {
        setArchiveArticles((prev) => [...prev, ...collected]);
      }
      setArchiveNextPage(page);
      setHasMoreArchive(more);
    } catch {
      setLoadMoreError(true);
    } finally {
      setLoadingMoreFeed(false);
    }
  }, [pastTargetCount, allPastArticles, hasMoreArchive, loadingMoreFeed, todayArticles, archiveNextPage]);

  const spotlight = front?.spotlight ?? null;
  const spotlightFemale = spotlight?.writer.gender === "female";

  return (
    <div className="public-page min-h-screen overflow-x-clip bg-background flex flex-col" dir="rtl">
      <Header user={user} />
      <NavigationBar />

      {/* DMS: الليدربورد مباشرة تحت القائمة الرئيسية (طلب DMS 2026-09-29) */}
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 pt-4 max-w-6xl empty:hidden">
        <DmsLeaderboardAd />
      </div>

      <main className="flex-1 container mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 pb-16 flex flex-col gap-7 sm:gap-8">
        <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5" data-testid="section-hero">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted-foreground">
              {today ? `${weekdayName(today)} ${dayNumber(today)} ${monthName(today)} ${today.slice(0, 4)}` : "صفحة الرأي"}
            </span>
            <h1 className="m-0 text-[32px] sm:text-[44px] font-bold" data-testid="text-page-title">
              الرأي
            </h1>
            <p className="m-0 text-[15px] sm:text-[17px] text-muted-foreground" data-testid="text-page-tagline">
              مقالات اليوم أولًا، وكل كاتب يظهر في يومه.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative flex items-center gap-2 bg-card border border-border rounded-full h-[46px] px-4 flex-1 lg:w-80 lg:flex-none">
              <Search className="h-[18px] w-[18px] text-muted-foreground shrink-0" aria-hidden="true" />
              <label htmlFor="opinion-search" className="sr-only">
                ابحث في مقالات الرأي
              </label>
              <input
                id="opinion-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="ابحث بعنوان أو اسم كاتب"
                className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[15px]"
                data-testid="input-opinion-search"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="no-min-touch-size text-muted-foreground hover:text-foreground"
                  aria-label="مسح البحث"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <a
              href="#opinion-writers"
              className="h-[46px] hidden sm:inline-flex items-center px-5 rounded-full bg-primary/10 text-primary font-semibold text-[15px] shrink-0"
            >
              دليل الكتّاب
            </a>
          </div>
        </section>

        {search.length >= 2 ? (
          <section className="flex flex-col gap-3" data-testid="opinion-search-results">
            <h2 className="m-0 text-xl sm:text-2xl font-bold">نتائج «{search}»</h2>
            {searchLoading ? (
              <RowsSkeleton />
            ) : searchResults.length ? (
              <div className="rounded-[22px] bg-card shadow-sm overflow-hidden">
                {searchResults.map((a) => (
                  <OpinionRow key={a.id} article={a} showDate />
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground">لا توجد مقالات تطابق البحث.</p>
            )}
            {searchTotalPages > 1 && (
              <nav aria-label="صفحات نتائج البحث" className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={searchPage <= 1}
                  onClick={() => setSearchPage((p) => Math.max(1, p - 1))}
                  className="h-11 px-5 rounded-full border border-border bg-card font-semibold disabled:opacity-40"
                  data-testid="button-opinion-search-prev"
                >
                  السابق
                </button>
                <span className="text-sm text-muted-foreground">
                  {searchPage} من {searchTotalPages}
                </span>
                <button
                  type="button"
                  disabled={searchPage >= searchTotalPages}
                  onClick={() => setSearchPage((p) => Math.min(searchTotalPages, p + 1))}
                  className="h-11 px-5 rounded-full border border-border bg-card font-semibold disabled:opacity-40"
                  data-testid="button-opinion-search-next"
                >
                  التالي
                </button>
              </nav>
            )}
          </section>
        ) : (
          <>
            <div className="relative" data-testid="opinion-week-strip-wrap">
              <section
                ref={stripRef}
                onScroll={updateStripEdges}
                aria-label="أيام المقالات، الأحدث أولًا"
                className="flex gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar scroll-smooth -mx-4 px-4 sm:mx-0 sm:px-0 pb-1"
                data-testid="opinion-week-strip"
              >
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  aria-pressed={selectedDay === null}
                  className={`flex flex-col items-center justify-center gap-0.5 shrink-0 w-[82px] sm:w-[112px] min-h-[78px] sm:min-h-[86px] rounded-[20px] border transition-colors ${
                    selectedDay === null
                      ? "bg-primary border-primary text-primary-foreground shadow-[0_6px_18px_rgba(30,155,230,0.28)]"
                      : "bg-card border-border text-foreground hover:border-primary/50"
                  }`}
                  data-testid="button-opinion-day-all"
                >
                  <span className="text-xs sm:text-sm font-semibold">الكل</span>
                  <span className="text-[17px] sm:text-[19px] font-bold">الأحدث</span>
                  <span className="text-[11px] sm:text-xs opacity-85">كل الأيام</span>
                </button>
                {days.map((d) => {
                  const on = d.key === selectedDay;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      disabled={d.isFuture}
                      onClick={() => setSelectedDay((prev) => (prev === d.key ? null : d.key))}
                      aria-pressed={on}
                      className={`flex flex-col items-center justify-center gap-0.5 shrink-0 w-[86px] sm:w-[118px] min-h-[78px] sm:min-h-[86px] rounded-[20px] border transition-colors ${
                        on
                          ? "bg-primary border-primary text-primary-foreground shadow-[0_6px_18px_rgba(30,155,230,0.28)]"
                          : d.isFuture || d.count === 0
                            ? "bg-muted/40 border-border/50 text-muted-foreground/70"
                            : "bg-card border-border text-foreground hover:border-primary/50"
                      }`}
                      data-testid={`button-opinion-day-${d.key}`}
                    >
                      <span className="text-xs sm:text-sm font-semibold">
                        {d.isToday ? "اليوم" : weekdayName(d.key)}
                      </span>
                      <span className="inline-flex items-baseline gap-1">
                        <span className="text-[19px] sm:text-[22px] font-bold">{dayNumber(d.key)}</span>
                        <span className="text-[11px] sm:text-xs font-medium opacity-80">{monthName(d.key)}</span>
                      </span>
                      <span className="text-[11px] sm:text-xs opacity-85">
                        {d.isFuture ? "قريبًا" : countLabel(d.count)}
                      </span>
                    </button>
                  );
                })}
                {hasMoreDays && days.length > 0 && (
                  <button
                    type="button"
                    disabled={loadingMoreDays}
                    onClick={() => void loadOlderDays()}
                    className="flex flex-col items-center justify-center gap-1 shrink-0 w-[86px] sm:w-[112px] min-h-[78px] sm:min-h-[86px] rounded-[20px] border border-dashed border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 transition-colors disabled:opacity-60"
                    data-testid="button-opinion-load-older-days"
                  >
                    {loadingMoreDays ? (
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    )}
                    <span className="text-xs sm:text-[13px] font-semibold">أيام أقدم</span>
                  </button>
                )}
              </section>
              {stripEdges.newer && (
                <button
                  type="button"
                  onClick={() => scrollStrip("newer")}
                  aria-label="أيام أحدث"
                  className="hidden sm:flex absolute top-1/2 -translate-y-1/2 -right-4 h-9 w-9 items-center justify-center rounded-full bg-card border border-border shadow-sm text-primary hover:border-primary/50"
                  data-testid="button-opinion-days-newer"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
              {(stripEdges.older || hasMoreDays) && days.length > 0 && (
                <button
                  type="button"
                  disabled={loadingMoreDays}
                  onClick={() => scrollStrip("older")}
                  aria-label="أيام سابقة"
                  className="hidden sm:flex absolute top-1/2 -translate-y-1/2 -left-4 h-9 w-9 items-center justify-center rounded-full bg-card border border-border shadow-sm text-primary hover:border-primary/50 disabled:opacity-60"
                  data-testid="button-opinion-days-older"
                >
                  {loadingMoreDays ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-7 lg:gap-8 items-start">
              <section className="flex flex-col gap-6 min-w-0" data-testid="opinion-day-list">
                {isLoading ? (
                  <RowsSkeleton />
                ) : isError ? (
                  <div className="rounded-[22px] bg-card shadow-sm p-8 text-center flex flex-col items-center gap-3">
                    <p className="m-0 text-muted-foreground">تعذر تحميل مقالات الرأي.</p>
                    <button type="button" onClick={() => refetch()} className="rounded-full bg-primary text-primary-foreground px-5 h-11 font-semibold">
                      إعادة المحاولة
                    </button>
                  </div>
                ) : selectedDay !== null ? (
                  <div className="flex flex-col gap-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex items-center gap-3 flex-wrap">
                        <h2 className="m-0 text-[21px] sm:text-2xl font-bold">{selectedHeading}</h2>
                        <button
                          type="button"
                          onClick={() => setSelectedDay(null)}
                          className="text-xs sm:text-[13px] font-semibold text-primary hover:underline"
                          data-testid="button-opinion-clear-day"
                        >
                          عرض كل الأيام
                        </button>
                      </div>
                      <span className="flex items-center gap-1.5 text-xs sm:text-[13px] text-muted-foreground">
                        <RefreshCw className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {selectedDay === today ? "الترتيب يتناوب كل ساعة، فيأخذ كل مقال دوره في الأعلى" : "بترتيب وقت النشر"}
                      </span>
                    </div>
                    {selectedDayArticles.length ? (
                      <div className="rounded-[22px] bg-card shadow-[0_1px_2px_rgba(27,43,58,0.04),0_8px_24px_rgba(27,43,58,0.04)] overflow-hidden">
                        {selectedDayArticles.map((a, i) => (
                          <OpinionRow key={a.id} article={a} priority={i === 0} />
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-[22px] bg-card shadow-sm p-8 text-center text-muted-foreground">لا توجد مقالات في هذا اليوم.</div>
                    )}
                  </div>
                ) : (
                  <>
                    {todayArticles.length > 0 && (
                      <div className="flex flex-col gap-3.5" data-testid="opinion-today-section">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                          <h2 className="m-0 text-[21px] sm:text-2xl font-bold">مقالات اليوم</h2>
                          {todayArticles.length >= 2 && (
                            <span className="flex items-center gap-1.5 text-xs sm:text-[13px] text-muted-foreground">
                              <RefreshCw className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                              الترتيب يتناوب كل ساعة، فيأخذ كل مقال دوره في الأعلى
                            </span>
                          )}
                        </div>
                        <div className="rounded-[22px] bg-card shadow-[0_1px_2px_rgba(27,43,58,0.04),0_8px_24px_rgba(27,43,58,0.04)] overflow-hidden">
                          {todayArticles.map((a, i) => (
                            <OpinionRow key={a.id} article={a} priority={i === 0} />
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col gap-3.5" data-testid="opinion-archive-feed">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="m-0 text-[21px] sm:text-2xl font-bold">
                          {todayArticles.length > 0 ? "مقالات سابقة" : "أحدث المقالات"}
                        </h2>
                        <span className="text-xs sm:text-[13px] text-muted-foreground">الأحدث فالأقدم</span>
                      </div>
                      {visiblePastArticles.length ? (
                        <div className="rounded-[22px] bg-card shadow-[0_1px_2px_rgba(27,43,58,0.04),0_8px_24px_rgba(27,43,58,0.04)] overflow-hidden">
                          {visiblePastArticles.map((a, i) => (
                            <OpinionRow key={a.id} article={a} priority={todayArticles.length === 0 && i === 0} showDate />
                          ))}
                        </div>
                      ) : todayArticles.length === 0 ? (
                        <div className="rounded-[22px] bg-card shadow-sm p-8 text-center text-muted-foreground">لا توجد مقالات منشورة بعد.</div>
                      ) : null}

                      {loadMoreError && (
                        <p className="m-0 text-center text-sm text-destructive">تعذر تحميل المزيد من المقالات. حاول مجددًا.</p>
                      )}

                      {hasMoreFeed && (visiblePastArticles.length > 0 || todayArticles.length > 0) && (
                        <div className="flex justify-center pt-1">
                          <button
                            type="button"
                            disabled={loadingMoreFeed}
                            onClick={() => void handleLoadMoreFeed()}
                            className="inline-flex items-center justify-center gap-2 h-11 px-7 rounded-full border border-border bg-card text-foreground font-semibold text-sm hover:border-primary/50 hover:text-primary transition-colors disabled:opacity-60"
                            data-testid="button-opinion-load-more"
                          >
                            {loadingMoreFeed ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span>جاري التحميل...</span>
                              </>
                            ) : (
                              <span>عرض المزيد من المقالات</span>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </section>

              <aside className="flex flex-col gap-6">
                {hot.length > 0 && (
                  <section className="rounded-[22px] bg-card shadow-sm p-5 sm:p-6" data-testid="opinion-hot">
                    <h2 className="m-0 text-lg sm:text-[19px] font-bold">يقرؤونه الآن</h2>
                    <p className="mt-1.5 mb-3 text-xs sm:text-[13px] leading-relaxed text-muted-foreground">
                      حسب سرعة القراءة لمقالات آخر 3 أيام، لا مجموع المشاهدات. مقال واحد لكل كاتب.
                    </p>
                    <ol className="list-none m-0 p-0">
                      {hot.map((a, i) => (
                        <li key={a.id} className="flex gap-3 py-3 border-t border-border/60">
                          <span className="text-lg sm:text-xl font-bold text-primary w-5 shrink-0">{i + 1}</span>
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <Link href={`/opinion/${a.englishSlug || a.slug}`} className="text-[15px] font-semibold leading-relaxed text-foreground hover:text-primary">
                              {a.title}
                            </Link>
                            <span className="text-xs sm:text-[13px] text-muted-foreground">
                              {authorHref(getOpinionAuthorName(a)) ? (
                                <Link href={authorHref(getOpinionAuthorName(a))!} className="no-min-touch-size text-muted-foreground hover:text-primary">
                                  {getOpinionAuthorName(a)}
                                </Link>
                              ) : (
                                getOpinionAuthorName(a)
                              )}
                              {a.publishedAt ? ` · ${formatArticleTimestamp(new Date(a.publishedAt))}` : ""}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}

                <DmsMpuAd topSlot />

                {spotlight && (
                  <section
                    className="rounded-[22px] p-5 sm:p-6 bg-gradient-to-br from-[#EAF6FF] to-[#F1EEFF] dark:from-primary/10 dark:to-primary/5 flex flex-col gap-3"
                    data-testid="opinion-spotlight"
                  >
                    <span className="text-xs sm:text-[13px] font-semibold text-primary">تعرّف على {spotlightFemale ? "كاتبة" : "كاتب"}</span>
                    <div className="flex items-center gap-3">
                      <WriterAvatar name={spotlight.writer.name} src={spotlight.writer.profileImageUrl} size="h-[52px] w-[52px]" />
                      <div className="flex flex-col min-w-0">
                        {authorHref(spotlight.writer.name) ? (
                          <Link href={authorHref(spotlight.writer.name)!} className="text-[17px] font-bold text-foreground hover:text-primary">
                            {spotlight.writer.name}
                          </Link>
                        ) : (
                          <span className="text-[17px] font-bold">{spotlight.writer.name}</span>
                        )}
                        <span className="text-xs sm:text-[13px] text-muted-foreground">
                          {cleanOpinionAuthorBio(spotlight.writer.bio, spotlight.writer.name)}
                        </span>
                      </div>
                    </div>
                    {spotlight.article && (
                      <Link href={`/opinion/${spotlight.article.englishSlug || spotlight.article.slug}`} className="text-[15px] font-semibold leading-relaxed text-foreground hover:text-primary">
                        {spotlightFemale ? "آخر مقالاتها" : "آخر مقالاته"}: {spotlight.article.title}
                      </Link>
                    )}
                    <span className="text-xs text-muted-foreground">يتبدّل يوميًا بين الكتّاب الأقل ظهورًا هذا الشهر.</span>
                  </section>
                )}

                {writers.length > 0 && (
                  <section id="opinion-writers" className="rounded-[22px] bg-card shadow-sm p-5 sm:p-6 flex flex-col gap-3.5 scroll-mt-24" data-testid="opinion-writers">
                    <div className="flex items-center justify-between">
                      <h2 className="m-0 text-lg sm:text-[19px] font-bold">كتّاب سبق</h2>
                      {writers.length > 10 && (
                        <button
                          type="button"
                          onClick={() => setShowAllWriters((v) => !v)}
                          className="text-sm font-semibold text-primary min-h-[44px]"
                          data-testid="button-opinion-writers-all"
                        >
                          {showAllWriters ? "أقل" : `الكل (${front?.roster.total ?? writers.length})`}
                        </button>
                      )}
                    </div>
                    <p className="m-0 text-xs sm:text-[13px] text-muted-foreground">مرتبون أبجديًا، لا حسب المشاهدات.</p>
                    <div className="grid grid-cols-5 gap-2.5">
                      {visibleWriters.map((w) => {
                        const href = authorHref(w.name);
                        const short = w.name.replace(/^(أ\.د\.|د\.)\s*/, "").split(" ").slice(0, 2).join(" ");
                        const body = (
                          <>
                            <WriterAvatar name={w.name} src={w.profileImageUrl} size="h-[46px] w-[46px]" />
                            <span className="text-[11px] text-center leading-snug line-clamp-2">{short}</span>
                          </>
                        );
                        return href ? (
                          <Link key={w.id} href={href} className="flex flex-col items-center gap-1.5 text-foreground hover:text-primary" title={w.name}>
                            {body}
                          </Link>
                        ) : (
                          <div key={w.id} className="flex flex-col items-center gap-1.5">
                            {body}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </aside>
            </div>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
