import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowUp, LayoutGrid, List, Loader2, Search, SearchX, WifiOff, X } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ScrollToTopButton } from "@/components/ScrollToTopButton";
import { ArticleMedia } from "@/components/public/ArticleMedia";
import { DmsLeaderboardAd, DmsMpuAd, useAdTracking } from "@/components/DmsAdSlot";
import { apiRequest } from "@/lib/queryClient";
import { openSiteSearch } from "@/lib/searchEvents";
import type { ArticleWithDetails } from "@shared/schema";
import {
  NEWS_FEED_PAGE_SIZE,
  arabicAgo,
  arabicNewsCount,
  newsFeedAgo,
  newsFeedGroupKey,
  newsFeedGroupTitle,
  riyadhClock,
  type NewsFeedItem,
  type NewsFeedPage,
  type NewsFeedRange,
  type NewsFeedSummary,
} from "@shared/newsFeed";
import "@/styles/news-timeline.css";

const RANGES: { id: NewsFeedRange; label: string }[] = [
  { id: "today", label: "اليوم" },
  { id: "yesterday", label: "أمس" },
  { id: "week", label: "آخر 7 أيام" },
];

// ألوان نص هادئة لكل قسم (ألوان الأقسام في القاعدة مشبعة لا تصلح نصًا).
const CATEGORY_INK: Record<string, string> = {
  saudi: "#0B6FA8",
  world: "#5B4BC4",
  sports: "#13734E",
  business: "#946000",
  technology: "#0F7C86",
  stations: "#B03A72",
  regions: "#2F7FBF",
  life: "#BF3038",
  tourism: "#0E7FA6",
  culture: "#7A4FB3",
  community: "#A2541A",
  cars: "#0E6F9E",
};
const categoryInk = (slug?: string | null) => (slug && CATEGORY_INK[slug]) || "var(--ntl-link)";
const hrefFor = (item: NewsFeedItem) => `/article/${item.englishSlug || item.slug}`;
const asArticle = (item: NewsFeedItem) => item as unknown as ArticleWithDetails;
const formatReads = (v: number) =>
  v >= 1000 ? `${(v / 1000).toLocaleString("en-US", { maximumFractionDigits: v >= 10000 ? 0 : 1 })} ألف` : v.toLocaleString("en-US");

// لا صفحة بحث عربية مستقلة: نفتح نافذة البحث في الترويسة بالنص نفسه.
const openArchiveSearch = (q: string) => openSiteSearch(q);

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

function buildFeedUrl(range: NewsFeedRange, category: string, q: string, cursor?: string | null) {
  const p = new URLSearchParams({ range, limit: String(NEWS_FEED_PAGE_SIZE) });
  if (category !== "all") p.set("category", category);
  if (q) p.set("q", q);
  if (cursor) p.set("cursor", cursor);
  return `/api/news-feed?${p.toString()}`;
}

function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(q);
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && <mark>{q}</mark>}
        </span>
      ))}
    </>
  );
}

function TimelineRow({ item, now, lead, fresh, isNew, q }: { item: NewsFeedItem; now: Date; lead: boolean; fresh: boolean; isNew: boolean; q: string }) {
  const published = new Date(item.publishedAt);
  const ink = categoryInk(item.category?.slug);
  return (
    <Link
      href={hrefFor(item)}
      className={`ntl-row${lead ? " is-lead" : ""}${fresh ? " is-fresh" : ""}${isNew ? " is-new" : ""}`}
      data-testid={`news-row-${item.id}`}
    >
      <div className="ntl-time" aria-hidden="true">
        <span className="ntl-num">{riyadhClock(published)}</span>
        <small>{newsFeedAgo(published, now)}</small>
      </div>
      <div className="ntl-body">
        {item.category && (
          <span className="ntl-cat" style={{ color: ink }}>
            {item.category.nameAr}
            <span className="ntl-cat-ago"> · {newsFeedAgo(published, now)}</span>
          </span>
        )}
        <span className="ntl-title">
          <Highlight text={item.title} q={q} />
        </span>
        {item.excerpt && <span className="ntl-excerpt">{item.excerpt}</span>}
        {lead && <span className="ntl-meta">{formatReads(item.views)} قراءة</span>}
        <time className="sr-only" dateTime={item.publishedAt}>{riyadhClock(published)}</time>
      </div>
      <ArticleMedia article={asArticle(item)} className="ntl-thumb" variant={lead ? "grid" : "list"} priority={lead} />
    </Link>
  );
}

function GridCard({ item, now, isNew, q }: { item: NewsFeedItem; now: Date; isNew: boolean; q: string }) {
  const published = new Date(item.publishedAt);
  return (
    <Link href={hrefFor(item)} className={`ntl-card${isNew ? " is-new" : ""}`} data-testid={`news-card-${item.id}`}>
      <ArticleMedia article={asArticle(item)} className="ntl-card-media" variant="grid" />
      <div className="ntl-card-in">
        {item.category && (
          <span className="ntl-cat" style={{ color: categoryInk(item.category.slug) }}>
            {item.category.nameAr}
            <span className="ntl-cat-ago ntl-always"> · {riyadhClock(published)}</span>
          </span>
        )}
        <span className="ntl-title">
          <Highlight text={item.title} q={q} />
        </span>
        <span className="sr-only">{newsFeedAgo(published, now)}</span>
      </div>
    </Link>
  );
}

function Skeleton() {
  return (
    <div className="ntl-skel" aria-busy="true" aria-label="جاري تحميل الأخبار" data-testid="news-loading">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i}>
          <i className="s-time" />
          <div className="s-lines">
            <i style={{ width: 60, height: 10 }} />
            <i style={{ width: "92%" }} />
            <i style={{ width: "64%" }} />
          </div>
          <i className="s-thumb" />
        </div>
      ))}
    </div>
  );
}

export default function NewsPage() {
  useAdTracking("News");
  const queryClient = useQueryClient();
  const now = useNow();
  const [range, setRange] = useState<NewsFeedRange>("today");
  const [category, setCategory] = useState("all");
  const [view, setView] = useState<"list" | "grid">("list");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const feedTopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const { data: user } = useQuery<{ id: string; name?: string; email?: string; role?: string }>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  const { data: summaryRaw } = useQuery<NewsFeedSummary>({
    queryKey: ["/api/news-feed/summary", { range, q: q || undefined }],
    refetchInterval: 60_000,
  });
  const summary = summaryRaw && typeof summaryRaw === "object" ? summaryRaw : null;

  const { data: trendingRaw } = useQuery<{ keyword: string; count: number }[]>({
    queryKey: ["/api/trending-keywords"],
    staleTime: 5 * 60_000,
  });
  const trending = (Array.isArray(trendingRaw) ? trendingRaw : []).slice(0, 6);

  const feedKey = ["news-feed", range, category, q] as const;
  const feed = useInfiniteQuery({
    queryKey: feedKey,
    queryFn: ({ pageParam }) => apiRequest<NewsFeedPage>(buildFeedUrl(range, category, q, pageParam), { silent: true }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last && last.nextCursor) || undefined,
    staleTime: 30_000,
  });
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: NewsFeedItem[] = [];
    for (const page of feed.data?.pages ?? []) {
      for (const item of Array.isArray(page?.items) ? page.items : []) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push(item);
        }
      }
    }
    return out;
  }, [feed.data]);

  // الجديد يصل بلا قفز: نستطلع الصفحة الأولى كل دقيقة ونعرض شارة بعدد الجديد.
  const polling = range !== "yesterday" && !q && feed.isSuccess;
  const { data: pollRaw } = useQuery<NewsFeedPage>({
    queryKey: ["news-feed-poll", range, category],
    queryFn: () => apiRequest<NewsFeedPage>(buildFeedUrl(range, category, ""), { silent: true }),
    enabled: polling,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const newerCount = useMemo(() => {
    if (!polling || !pollRaw || !Array.isArray(pollRaw.items) || items.length === 0) return 0;
    const topTime = new Date(items[0].publishedAt).getTime();
    const known = new Set(items.map((i) => i.id));
    return pollRaw.items.filter((i) => !known.has(i.id) && new Date(i.publishedAt).getTime() >= topTime).length;
  }, [polling, pollRaw, items]);

  const showNewer = async () => {
    const known = new Set(items.map((i) => i.id));
    await queryClient.resetQueries({ queryKey: feedKey, exact: true });
    const fresh = queryClient.getQueryData<{ pages: NewsFeedPage[] }>(feedKey);
    const ids = new Set((fresh?.pages?.[0]?.items ?? []).filter((i) => !known.has(i.id)).map((i) => i.id));
    setNewIds(ids);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    feedTopRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  const chooseRange = (r: NewsFeedRange) => {
    setRange(r);
    setCategory("all");
    setNewIds(new Set());
  };
  const clearAll = () => {
    setSearch("");
    setQ("");
    setCategory("all");
  };

  const lastAgoMin = summary?.lastPublishedAt
    ? Math.max(1, Math.round((now.getTime() - new Date(summary.lastPublishedAt).getTime()) / 60000))
    : null;
  const categoriesForChips = summary?.categories ?? [];
  const chipCategories =
    category !== "all" && !categoriesForChips.some((c) => c.id === category)
      ? [...categoriesForChips, { id: category, nameAr: "القسم المختار", slug: "", color: null, count: 0 }]
      : categoriesForChips;
  const topToday = summary?.topToday ?? [];
  const topMax = topToday[0]?.views || 1;
  const rangeLabel = range === "today" ? "اليوم" : range === "yesterday" ? "أمس" : "في آخر 7 أيام";

  // تجميع الخط الزمني بحسب الوقت.
  const groups = useMemo(() => {
    const out: { key: string; items: NewsFeedItem[] }[] = [];
    for (const item of items) {
      const key = newsFeedGroupKey(new Date(item.publishedAt), now);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(item);
      else out.push({ key, items: [item] });
    }
    return out;
  }, [items, now]);

  let body: JSX.Element;
  if (feed.isLoading) {
    body = <Skeleton />;
  } else if (feed.isError && items.length === 0) {
    body = (
      <div className="ntl-state" data-testid="news-api-error" role="alert">
        <div className="ntl-state-ic is-err"><WifiOff aria-hidden="true" /></div>
        <h3>تعذّر تحميل الأخبار</h3>
        <p>يبدو أن الاتصال انقطع. حاول مجددًا بعد لحظات.</p>
        <div className="ntl-state-acts">
          <button type="button" className="ntl-btn" onClick={() => feed.refetch()} data-testid="button-retry-news">
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <div className="ntl-state" data-testid="news-empty">
        <div className="ntl-state-ic"><SearchX aria-hidden="true" /></div>
        <h3>{q ? `لا أخبار عن «${q}» ${rangeLabel}` : `لا أخبار ${rangeLabel} في هذا القسم`}</h3>
        <p>جرّب البحث في كل الأرشيف، أو وسّع الفترة، أو اختر قسمًا آخر.</p>
        <div className="ntl-state-acts">
          <button type="button" className="ntl-btn" onClick={() => openArchiveSearch(q)} data-testid="button-search-archive">
            ابحث في كل الأرشيف
          </button>
          <button type="button" className="ntl-btn is-ghost" onClick={clearAll} data-testid="button-clear-filters">
            مسح الفلاتر
          </button>
        </div>
      </div>
    );
  } else if (view === "grid") {
    body = (
      <div className="ntl-grid">
        {items.map((item) => (
          <GridCard key={item.id} item={item} now={now} isNew={newIds.has(item.id)} q={q} />
        ))}
      </div>
    );
  } else {
    let leadUsed = false;
    body = (
      <>
        {groups.map((g, gi) => {
          const { title, hint } = newsFeedGroupTitle(g.key, now);
          const isHour = g.key === "hour";
          return (
            <section key={g.key} aria-label={title}>
              <div className="ntl-grp-h">
                <h2>{title}</h2>
                {isHour && (
                  <span className="ntl-now">
                    <span className="ntl-dot" aria-hidden="true" />
                    الآن
                  </span>
                )}
                <span className="ntl-grp-n">
                  {arabicNewsCount(g.items.length)}
                  {hint ? ` · ${hint}` : ""}
                </span>
              </div>
              <div className="ntl-list">
                {g.items.map((item) => {
                  const lead = !leadUsed && !q && range !== "yesterday";
                  leadUsed = true;
                  return (
                    <TimelineRow key={item.id} item={item} now={now} lead={lead} fresh={isHour} isNew={newIds.has(item.id)} q={q} />
                  );
                })}
              </div>
              {gi === 0 && <DmsMpuAd topSlot className="ntl-mpu" />}
            </section>
          );
        })}
      </>
    );
  }

  const lastItem = items[items.length - 1];

  return (
    <div className="public-page news-listing-page ntl min-h-screen flex flex-col" dir="rtl">
      <Header user={user} />

      <main className="ntl-page public-container flex-1">
        <DmsLeaderboardAd />

        <nav className="ntl-crumb" aria-label="مسار الصفحة">
          <Link href="/">الرئيسية</Link>
        </nav>
        <div className="ntl-top">
          <div>
            <h1 data-testid="heading-news">الأخبار</h1>
            <div className="ntl-live" aria-live="polite">
              <span className="ntl-dot" aria-hidden="true" />
              <span>تُحدَّث تلقائيًا</span>
              {summary && (
                <>
                  <i aria-hidden="true" />
                  <span>{arabicNewsCount(summary.todayCount)} اليوم</span>
                </>
              )}
              {lastAgoMin !== null && lastAgoMin < 24 * 60 && (
                <>
                  <i aria-hidden="true" />
                  <span>آخر خبر قبل {arabicAgo(lastAgoMin)}</span>
                </>
              )}
            </div>
          </div>
          <label className="ntl-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث في الأخبار"
              aria-label="ابحث في الأخبار"
              autoComplete="off"
              data-testid="input-search-news"
            />
            {search && (
              <button type="button" className="ntl-x" onClick={() => setSearch("")} aria-label="مسح البحث">
                <X aria-hidden="true" />
              </button>
            )}
          </label>
        </div>

        <div className="ntl-bar">
          <div className="ntl-seg ntl-when" role="radiogroup" aria-label="الفترة">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={range === r.id}
                className={range === r.id ? "on" : ""}
                onClick={() => chooseRange(r.id)}
                data-testid={`button-range-${r.id}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="ntl-chips" role="group" aria-label="الأقسام">
            <button
              type="button"
              className={`ntl-chip${category === "all" ? " on" : ""}`}
              aria-pressed={category === "all"}
              onClick={() => setCategory("all")}
              data-testid="chip-category-all"
            >
              الكل {summary && <em className="ntl-num">{summary.total}</em>}
            </button>
            {chipCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`ntl-chip${category === c.id ? " on" : ""}`}
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
                data-testid={`chip-category-${c.slug || c.id}`}
              >
                {c.nameAr} <em className="ntl-num">{c.count}</em>
              </button>
            ))}
          </div>
          <div className="ntl-vw" role="group" aria-label="طريقة العرض">
            <button type="button" className={view === "list" ? "on" : ""} aria-pressed={view === "list"} onClick={() => setView("list")} aria-label="عرض قائمة" data-testid="button-view-list">
              <List aria-hidden="true" />
            </button>
            <button type="button" className={view === "grid" ? "on" : ""} aria-pressed={view === "grid"} onClick={() => setView("grid")} aria-label="عرض شبكة" data-testid="button-view-grid">
              <LayoutGrid aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="ntl-cols">
          <div className="ntl-main">
            <div ref={feedTopRef} className="ntl-anchor" />
            {newerCount > 0 && (
              <div className="ntl-pill">
                <button type="button" onClick={showNewer} data-testid="button-show-newer">
                  <ArrowUp aria-hidden="true" />
                  {newerCount === 1 ? "خبر جديد" : newerCount === 2 ? "خبران جديدان" : `${newerCount} ${newerCount <= 10 ? "أخبار جديدة" : "خبرًا جديدًا"}`}
                </button>
              </div>
            )}
            {body}
            {!feed.isLoading && (view === "grid" || items.length === 0) && <DmsMpuAd topSlot className="ntl-mpu" />}
            {items.length > 0 && (
              <div className="ntl-more">
                {feed.hasNextPage ? (
                  <>
                    <button
                      type="button"
                      className="ntl-btn is-ghost"
                      onClick={() => feed.fetchNextPage()}
                      disabled={feed.isFetchingNextPage}
                      data-testid="button-load-more"
                    >
                      {feed.isFetchingNextPage && <Loader2 className="ntl-spin" aria-hidden="true" />}
                      عرض 20 خبرًا أقدم
                    </button>
                    {feed.isFetchNextPageError && <small role="alert">تعذّر تحميل المزيد، حاول مجددًا.</small>}
                    <small>
                      عرضنا {items.length.toLocaleString("en-US")}
                      {summary ? ` من ${summary.total.toLocaleString("en-US")}` : ""}
                      {lastItem ? (
                        <>
                          {" "}· حتى الساعة <span className="ntl-num">{riyadhClock(new Date(lastItem.publishedAt))}</span>
                        </>
                      ) : null}
                    </small>
                  </>
                ) : (
                  <small>
                    هذه كل أخبار الفترة.{" "}
                    {range !== "week" ? (
                      <button type="button" className="ntl-link" onClick={() => chooseRange("week")}>
                        تصفّح آخر 7 أيام
                      </button>
                    ) : (
                      <button type="button" className="ntl-link" onClick={() => openArchiveSearch(q)}>
                        ابحث في الأرشيف
                      </button>
                    )}
                  </small>
                )}
              </div>
            )}
          </div>

          <aside className="ntl-aside" aria-label="الأكثر قراءة">
            {topToday.length > 0 && (
              <div className="ntl-box" data-testid="news-top-today">
                <h3>الأكثر قراءة اليوم</h3>
                <p className="ntl-box-s">حسب القراءات منذ منتصف الليل</p>
                <ol>
                  {topToday.map((item, i) => (
                    <li key={item.id} className="ntl-tr">
                      <b className="ntl-num" aria-hidden="true">{i + 1}</b>
                      <div>
                        <Link href={hrefFor(item)}>{item.title}</Link>
                        <div className="ntl-meter" aria-hidden="true">
                          <i style={{ width: `${Math.max(6, (item.views / topMax) * 100)}%` }} />
                        </div>
                        <small>
                          {formatReads(item.views)} قراءة{item.category ? ` · ${item.category.nameAr}` : ""}
                        </small>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {trending.length > 0 && (
              <div className="ntl-box">
                <h3>يتابعه القراء الآن</h3>
                <p className="ntl-box-s">أكثر الوسوم تكرارًا في أخبار آخر 24 ساعة</p>
                <div className="ntl-trend">
                  {trending.map((t) => (
                    <button key={t.keyword} type="button" onClick={() => setSearch(t.keyword)}>
                      #{t.keyword}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>

        <ScrollToTopButton />
      </main>

      <Footer />
    </div>
  );
}
