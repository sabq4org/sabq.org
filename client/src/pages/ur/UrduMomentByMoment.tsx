import { useEffect, useRef, useState, useMemo } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { parseISO, startOfDay, subDays, subHours, differenceInMinutes } from "date-fns";
import {
  Radio,
  Zap,
  Eye,
  MessageSquare,
  Loader2,
  Clock,
  RefreshCw,
  FolderOpen,
  TrendingUp,
  Activity,
  BarChart3,
  Timer,
  Home,
  ChevronLeft,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiUrl, queryClient } from "@/lib/queryClient";
import { UrduLayout } from "@/components/ur/UrduLayout";
import { UrduFooter } from "@/components/ur/UrduFooter";
import { useAnalyticsPageMetadata } from "@/hooks/use-analytics";
import { useCanonical } from "@/hooks/useCanonical";
import { formatUrduTimeAgo } from "@shared/urRelativeTime";
import { isPublicEnCategoryStatus } from "@shared/enCategoryStatus";

interface LiveUpdate {
  id: string;
  title: string;
  slug: string;
  englishSlug?: string | null;
  imageUrl: string | null;
  publishedAt: string;
  updatedAt: string;
  isBreaking: boolean;
  categoryId: string;
  categoryName: string;
  categoryColor?: string;
  viewsCount: number;
  commentsCount: number;
  summary: string;
}

interface LiveUpdatesResponse {
  items: LiveUpdate[];
  nextCursor: string | null;
}

interface BreakingNewsResponse {
  items: LiveUpdate[];
}

interface Category {
  id: string;
  name: string;
  slug: string;
  color?: string;
  status: string;
}

type TimeRange = "1h" | "3h" | "today" | "yesterday" | "7d";

function isNewUpdate(dateString: string): boolean {
  try {
    const date = parseISO(dateString);
    return differenceInMinutes(new Date(), date) <= 5;
  } catch {
    return false;
  }
}

export default function UrduMomentByMoment() {
  useCanonical("https://sabq.org/ur/moment-by-moment");
  useAnalyticsPageMetadata("لمحہ بہ لمحہ | سبق");

  const [filterMode, setFilterMode] = useState<"all" | "breaking">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [timeRange, setTimeRange] = useState<TimeRange>("7d");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const { data: categoriesRaw } = useQuery<Category[]>({
    queryKey: ["/api/ur/categories"],
    staleTime: 5 * 60 * 1000,
  });
  const categories = useMemo(
    () => (Array.isArray(categoriesRaw) ? categoriesRaw.filter((c) => isPublicEnCategoryStatus(c.status)) : []),
    [categoriesRaw],
  );

  const { data: breakingData } = useQuery<BreakingNewsResponse>({
    queryKey: ["/api/ur/live/breaking"],
    refetchInterval: autoRefresh ? 30_000 : false,
  });
  const breakingItems = Array.isArray(breakingData?.items) ? breakingData.items : [];

  const {
    data,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    isRefetching,
  } = useInfiniteQuery<LiveUpdatesResponse>({
    queryKey: ["/api/ur/live/updates", filterMode, selectedCategory],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ limit: "20" });
      if (filterMode === "breaking") params.set("filter", "breaking");
      if (selectedCategory !== "all") params.set("category", selectedCategory);
      if (pageParam) params.set("cursor", pageParam as string);
      const res = await fetch(apiUrl(`/api/ur/live/updates?${params.toString()}`), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch Urdu live updates");
      return res.json();
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    refetchInterval: autoRefresh ? 30_000 : false,
  });

  const allItems = useMemo(
    () => data?.pages.flatMap((page) => (Array.isArray(page.items) ? page.items : [])) ?? [],
    [data],
  );

  const filteredItems = useMemo(() => {
    const now = new Date();
    return allItems.filter((item) => {
      try {
        const published = parseISO(item.publishedAt);
        switch (timeRange) {
          case "1h":
            return published >= subHours(now, 1);
          case "3h":
            return published >= subHours(now, 3);
          case "today":
            return published >= startOfDay(now);
          case "yesterday":
            return published >= startOfDay(subDays(now, 1));
          case "7d":
          default:
            return published >= subDays(now, 7);
        }
      } catch {
        return true;
      }
    });
  }, [allItems, timeRange]);

  const statistics = useMemo(() => {
    const now = new Date();
    const todayStart = startOfDay(now);
    const todayUpdates = allItems.filter((item) => {
      try {
        return parseISO(item.publishedAt) >= todayStart;
      } catch {
        return false;
      }
    });
    const breakingCount = allItems.filter((item) => item.isBreaking).length;
    const categoryCounts = allItems.reduce((acc, item) => {
      acc[item.categoryName] = (acc[item.categoryName] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    const mostActiveCategory = Object.entries(categoryCounts).sort(([, a], [, b]) => b - a)[0];

    let avgFrequency = 0;
    if (todayUpdates.length > 1) {
      const sorted = [...todayUpdates].sort(
        (a, b) => parseISO(b.publishedAt).getTime() - parseISO(a.publishedAt).getTime(),
      );
      const totalMins = differenceInMinutes(
        parseISO(sorted[0].publishedAt),
        parseISO(sorted[sorted.length - 1].publishedAt),
      );
      avgFrequency = Math.round(totalMins / (todayUpdates.length - 1));
    }

    return {
      todayTotal: todayUpdates.length,
      breakingCount,
      mostActiveCategory: mostActiveCategory ? mostActiveCategory[0] : "کوئی نہیں",
      avgFrequency,
    };
  }, [allItems]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const handleManualRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/ur/live/updates"] });
    queryClient.invalidateQueries({ queryKey: ["/api/ur/live/breaking"] });
  };

  const statCards = [
    {
      id: "today-updates",
      label: "آج کی خبریں",
      value: statistics.todayTotal,
      unit: "تازہ اپڈیٹس",
      icon: Activity,
      iconBg: "bg-primary/15",
      iconColor: "text-primary",
    },
    {
      id: "breaking-count",
      label: "بریکنگ نیوز",
      value: statistics.breakingCount,
      unit: "فوری خبریں",
      icon: Zap,
      iconBg: "bg-destructive/15",
      iconColor: "text-destructive",
    },
    {
      id: "active-category",
      label: "سب سے فعال زمرہ",
      value: statistics.mostActiveCategory,
      unit: "زمرہ",
      icon: BarChart3,
      iconBg: "bg-purple-500/15",
      iconColor: "text-purple-600 dark:text-purple-400",
      isText: true,
    },
    {
      id: "avg-frequency",
      label: "اشاعت کی رفتار",
      value: statistics.avgFrequency > 0 ? statistics.avgFrequency : "—",
      unit: statistics.avgFrequency > 0 ? "منٹ" : "دستیاب نہیں",
      icon: Timer,
      iconBg: "bg-sky-500/15",
      iconColor: "text-sky-600 dark:text-sky-400",
    },
  ];

  return (
    <UrduLayout>
      <div className="min-h-screen bg-background">
        {/* Header Band */}
        <section className="border-b bg-gradient-to-b from-primary/5 via-background to-background">
          <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            {/* Breadcrumbs */}
            <nav aria-label="راستہ" className="flex items-center gap-2 text-xs text-muted-foreground">
              <Link href="/ur" className="inline-flex items-center gap-1 hover:text-primary transition-colors">
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ہوم</span>
              </Link>
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="text-foreground font-medium">لمحہ بہ لمحہ</span>
            </nav>

            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-destructive/10 text-destructive">
                    <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                    براہ راست کوریج
                  </span>
                </div>
                <h1 className="text-3xl md:text-4xl font-bold tracking-tight">لمحہ بہ لمحہ</h1>
                <p className="text-muted-foreground text-sm sm:text-base max-w-2xl">
                  تازہ ترین اور فوری خبروں کی لمحہ بہ لمحہ کوریج، نئے سے پرانے کی ترتیب میں
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={autoRefresh ? "default" : "outline"}
                  size="sm"
                  onClick={() => setAutoRefresh((prev) => !prev)}
                  className="gap-2"
                >
                  <Radio className="h-4 w-4" aria-hidden="true" />
                  {autoRefresh ? "خودکار تجدید: فعال" : "خودکار تجدید: بند"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleManualRefresh}
                  disabled={isRefetching}
                  className="gap-2"
                >
                  <RefreshCw className={`h-4 w-4 ${isRefetching ? "animate-spin" : ""}`} aria-hidden="true" />
                  تازہ کریں
                </Button>
              </div>
            </div>

            {/* Breaking ticker strip */}
            {breakingItems.length > 0 && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                <div className="flex items-center gap-2 text-destructive font-bold text-sm mb-2">
                  <Zap className="h-4 w-4" aria-hidden="true" />
                  <span>بریکنگ نیوز</span>
                </div>
                <div className="space-y-2">
                  {breakingItems.slice(0, 3).map((item) => (
                    <Link
                      key={item.id}
                      href={`/ur/article/${item.englishSlug || item.slug}`}
                      className="flex items-center justify-between gap-3 text-sm hover:text-primary transition-colors"
                    >
                      <span className="font-semibold line-clamp-1">{item.title}</span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {formatUrduTimeAgo(item.publishedAt)}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Stats */}
            {isLoading ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-28 rounded-xl" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {statCards.map((stat) => (
                  <div key={stat.id} className="bg-card rounded-xl p-4 sm:p-5 border">
                    <div className="flex items-center gap-3 mb-3">
                      <div className={`p-2.5 rounded-xl ${stat.iconBg}`}>
                        <stat.icon className={`h-5 w-5 ${stat.iconColor}`} aria-hidden="true" />
                      </div>
                      <span className="text-xs sm:text-sm text-muted-foreground font-medium">{stat.label}</span>
                    </div>
                    <div className={`${stat.isText ? "text-lg" : "text-2xl sm:text-3xl"} font-bold mb-1 line-clamp-1`}>
                      {stat.value}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <TrendingUp className="h-3 w-3" aria-hidden="true" />
                      <span>{stat.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Filters & Feed */}
        <section className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-card border rounded-xl p-4">
            <div className="flex items-center gap-2">
              <Button
                variant={filterMode === "all" ? "default" : "outline"}
                size="sm"
                onClick={() => setFilterMode("all")}
              >
                تمام خبریں
              </Button>
              <Button
                variant={filterMode === "breaking" ? "destructive" : "outline"}
                size="sm"
                onClick={() => setFilterMode("breaking")}
                className="gap-1.5"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                بریکنگ
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="w-44" aria-label="زمرہ منتخب کریں">
                  <FolderOpen className="h-4 w-4 ms-2 text-muted-foreground" aria-hidden="true" />
                  <SelectValue placeholder="تمام زمرے" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">تمام زمرے</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={timeRange} onValueChange={(v) => setTimeRange(v as TimeRange)}>
                <SelectTrigger className="w-40" aria-label="وقت کی حد">
                  <Clock className="h-4 w-4 ms-2 text-muted-foreground" aria-hidden="true" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1h">گزشتہ گھنٹہ</SelectItem>
                  <SelectItem value="3h">گزشتہ 3 گھنٹے</SelectItem>
                  <SelectItem value="today">آج</SelectItem>
                  <SelectItem value="yesterday">کل سے اب تک</SelectItem>
                  <SelectItem value="7d">گزشتہ 7 دن</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-32 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <Card className="p-12 text-center">
              <p className="text-muted-foreground mb-4">منتخب فلٹرز کے مطابق کوئی خبریں دستیاب نہیں ہیں۔</p>
              <Button
                variant="outline"
                onClick={() => {
                  setFilterMode("all");
                  setSelectedCategory("all");
                  setTimeRange("7d");
                }}
              >
                فلٹرز صاف کریں
              </Button>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredItems.map((item) => {
                const isNew = isNewUpdate(item.publishedAt);
                const categoryColor = item.categoryColor || "hsl(var(--primary))";
                return (
                  <Link
                    key={item.id}
                    href={`/ur/article/${item.englishSlug || item.slug}`}
                    className="block"
                    data-testid={`link-ur-live-${item.id}`}
                  >
                    <Card
                      className="hover-elevate active-elevate-2 border-s-4 transition-all overflow-hidden"
                      style={{ borderInlineStartColor: categoryColor }}
                    >
                      <CardContent className="p-4 sm:p-5">
                        <div className="flex flex-col sm:flex-row gap-4">
                          {item.imageUrl && (
                            <div className="relative sm:w-44 h-40 sm:h-28 rounded-lg overflow-hidden shrink-0 bg-muted">
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          )}
                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {item.isBreaking && (
                                <Badge variant="destructive" className="text-xs gap-1">
                                  <Zap className="h-3 w-3" aria-hidden="true" />
                                  بریکنگ
                                </Badge>
                              )}
                              {isNew && (
                                <Badge className="text-xs bg-emerald-500 text-white border-emerald-600">
                                  ابھی
                                </Badge>
                              )}
                              <Badge variant="secondary" className="text-xs">
                                {item.categoryName}
                              </Badge>
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {formatUrduTimeAgo(item.publishedAt)}
                              </span>
                            </div>

                            <h2
                              className={`text-base sm:text-lg font-bold leading-snug line-clamp-2 ${
                                item.isBreaking ? "text-destructive" : "text-foreground"
                              }`}
                            >
                              {item.title}
                            </h2>

                            {item.summary && (
                              <p className="text-sm text-muted-foreground line-clamp-2">{item.summary}</p>
                            )}

                            <div className="flex items-center gap-4 text-xs text-muted-foreground pt-1">
                              <span className="inline-flex items-center gap-1">
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                {item.viewsCount.toLocaleString("en-US")}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                                {item.commentsCount.toLocaleString("en-US")}
                              </span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}

              <div ref={loadMoreRef} className="py-4 text-center">
                {isFetchingNextPage && (
                  <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>مزید خبریں لوڈ ہو رہی ہیں…</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
      <UrduFooter />
    </UrduLayout>
  );
}
