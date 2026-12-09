import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Plus,
  Search,
  Eye,
  Edit,
  FileText,
  User,
  Trash2,
  Loader2,
  Share2,
  BarChart3,
  Clock,
  Info,
  X,
  AlertCircle,
} from "lucide-react";
import { formatDate, formatNumber, formatTime } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import { PublisherPageHeader, PublisherStatusStrip } from "@/components/publisher/PublisherPageHeader";
import { cn } from "@/lib/utils";
import {
  PlacementChips,
  UsualBar,
  type ArticlePlacements,
  type VsUsual,
} from "@/components/publisher/ArticleInsights";

interface Article {
  id: string;
  title: string;
  status: string;
  englishSlug: string | null;
  imageUrl?: string | null;
  publisherStatus: string | null;
  publisherReviewNotes: string | null;
  publisherSubmittedAt: string | null;
  publisherApprovedAt: string | null;
  views: number | null;
  createdAt: string;
  publishedAt: string | null;
  categoryName: string | null;
  authorName: string | null;
  authorId?: string | null;
  vsUsual?: VsUsual | null;
  placements?: ArticlePlacements | null;
  /** للخبر تغريدة منشورة أو مجدولة: يختفي زر «نشر اجتماعي». */
  socialPostLive?: boolean;
}

function deriveState(article: Article): "published" | "pending" | "needs_changes" | "rejected" | "draft" {
  if (article.status === "published") return "published";
  if (article.status === "archived" || article.publisherStatus === "rejected") return "rejected";
  if (article.publisherStatus === "needs_changes") return "needs_changes";
  if (article.publisherStatus === "pending") return "pending";
  return "draft";
}

function resolveArticleTimestamp(article: Article, state: ReturnType<typeof deriveState>) {
  if (state === "published") {
    return { label: "نُشر", value: article.publishedAt || article.createdAt };
  }
  if (state === "pending") {
    return { label: "أُرسل", value: article.publisherSubmittedAt || article.createdAt };
  }
  return { label: "أُنشئ", value: article.createdAt };
}

function formatTimestamp(value: string | null) {
  if (!value) return null;
  const date = formatDate(value);
  const time = formatTime(value);
  if (date === "—") return null;
  return time && time !== "—" ? `${date} · ${time}` : date;
}

export default function PublisherArticles() {
  usePublisherAccess();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [deletingArticle, setDeletingArticle] = useState<Article | null>(null);
  const limit = 10;

  const { data: overview } = useQuery<{
    publisher: { autoPublish: boolean; agencyName?: string | null };
    stats?: {
      totalArticles?: number;
      publishedArticles: number;
      publishedThisMonth: number;
      draftArticles: number;
      needsChanges: number;
      pendingReview: number;
    };
  }>({
    queryKey: ["/api/publisher/portal/overview"],
    refetchOnMount: "always",
  });
  const autoPublish = overview?.publisher?.autoPublish === true;
  const { user } = useAuth();
  const agencyName = overview?.publisher?.agencyName ?? null;
  const stats = overview?.stats ?? null;
  const { data: socialSettings } = useQuery<{ mode: "off" | "approval" | "direct" }>({
    queryKey: ["/api/publisher/portal/social/settings"],
    staleTime: 5 * 60_000,
  });
  const socialEnabled = Boolean(socialSettings && socialSettings.mode !== "off");
  // مهلة طلب التغريدة: 72 ساعة من نشر الخبر (نفس قاعدة الخادم). null = انتهت.
  const socialHoursRemaining = (publishedAt: string | null) => {
    if (!publishedAt) return null;
    const left = 72 * 3600_000 - (Date.now() - new Date(publishedAt).getTime());
    return left > 0 ? Math.max(1, Math.ceil(left / 3600_000)) : null;
  };

  const articlesQueryKey = [
    "/api/publisher/portal/articles",
    {
      status: statusFilter !== "all" ? statusFilter : undefined,
      searchQuery,
      page,
      limit,
    },
  ] as const;

  const { data, isLoading, error } = useQuery<{ articles: Article[]; total: number }>({
    queryKey: articlesQueryKey,
  });

  const deleteMutation = useMutation({
    mutationFn: async (articleId: string) =>
      apiRequest(`/api/publisher/portal/articles/${articleId}`, { method: "DELETE" }),
    onSuccess: async (res: { message?: string }) => {
      toast({
        title: "تم الحذف",
        description: res?.message || "تم حذف المادة بنجاح",
      });
      setDeletingArticle(null);
      await queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/articles"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/overview"] });
    },
    onError: (err: Error) => {
      toast({
        variant: "destructive",
        title: "تعذر الحذف",
        description: err.message || "فشل حذف المادة",
      });
    },
  });

  useEffect(() => {
    if (error) {
      toast({
        variant: "destructive",
        title: "خطأ",
        description: "حدث خطأ أثناء تحميل المقالات",
      });
    }
  }, [error, toast]);

  const getStatusBadge = (state: ReturnType<typeof deriveState>) => {
    const variants: Record<string, { label: string; className: string; dotClass: string }> = {
      draft: {
        label: "مسودة",
        className: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
        dotClass: "bg-muted-foreground/60",
      },
      pending: {
        label: "عند المحرر",
        className:
          "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-950/40 dark:text-amber-300",
        dotClass: "bg-amber-500",
      },
      needs_changes: {
        label: "تحتاج تعديلات",
        className:
          "bg-orange-50 text-orange-800 ring-1 ring-inset ring-orange-600/20 dark:bg-orange-950/40 dark:text-orange-300",
        dotClass: "bg-orange-500",
      },
      published: {
        label: "منشور",
        className:
          "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-950/40 dark:text-emerald-300",
        dotClass: "bg-emerald-500",
      },
      rejected: {
        label: "مرفوض",
        className:
          "bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20 dark:bg-red-950/40 dark:text-red-300",
        dotClass: "bg-red-500",
      },
    };
    const config = variants[state];
    return (
      <Badge
        variant="outline"
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-0 px-2.5 py-0.5 text-xs font-semibold",
          config.className,
        )}
        data-testid={`badge-status-${state}`}
      >
        <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", config.dotClass)} />
        {config.label}
      </Badge>
    );
  };

  const totalPages = data ? Math.ceil(data.total / limit) : 0;
  const articles = Array.isArray(data?.articles) ? data!.articles : [];

  const filters: Array<{ value: string; label: string; count?: number }> = [
    { value: "all", label: "الكل", count: stats?.totalArticles },
    { value: "published", label: "منشور", count: stats?.publishedArticles },
    { value: "draft", label: "مسودة / عند المحرر", count: stats ? stats.draftArticles : undefined },
    { value: "archived", label: "مرفوض" },
  ];

  return (
    <PublisherLayout>
      <div className="w-full space-y-6" dir="rtl">
        <PublisherPageHeader
          icon={FileText}
          eyebrow="أخباري"
          title={agencyName ? `أخبار ${agencyName} في سبق` : "أخباري"}
          description="كل ما أرسلتموه، وأين وصل، وكيف قُرئ."
          actions={
            <Link href="/dashboard/articles/new">
              <Button className="rounded-xl shadow-sm" data-testid="button-create-article">
                <Plus className="ml-2 h-4 w-4" />
                خبر جديد
              </Button>
            </Link>
          }
        />

        {stats ? (
          <PublisherStatusStrip
            testId="articles-status-strip"
            items={[
              { label: "منشور", value: formatNumber(stats.publishedArticles) },
              { label: "هذا الشهر", value: formatNumber(stats.publishedThisMonth) },
              { label: "تحتاج تعديلاتك", value: formatNumber(stats.needsChanges) },
              { label: "عند المحرر", value: formatNumber(stats.pendingReview) },
            ]}
          />
        ) : null}

        <Card className="overflow-hidden border-border/60 shadow-sm" data-testid="card-articles-table">
          <div
            className="flex flex-col gap-3 border-b border-border/60 px-4 py-3 md:flex-row md:items-center md:justify-between"
            data-testid="card-filters"
          >
            <div className="flex flex-wrap gap-0.5 rounded-xl bg-muted/70 p-1" role="group" aria-label="الحالة">
              {filters.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={statusFilter === f.value}
                  onClick={() => {
                    setStatusFilter(f.value);
                    setPage(1);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors",
                    statusFilter === f.value
                      ? "bg-card font-semibold text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  data-testid={`filter-${f.value}`}
                >
                  {f.label}
                  {typeof f.count === "number" ? (
                    <span className="text-[11px] tabular-nums text-muted-foreground">{formatNumber(f.count)}</span>
                  ) : null}
                </button>
              ))}
            </div>
            <div className="relative w-full md:max-w-xs">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="ابحث في العناوين"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className={cn("rounded-xl pr-10", searchQuery ? "pl-9" : "")}
                data-testid="input-search"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setPage(1);
                  }}
                  aria-label="مسح البحث"
                  title="مسح البحث"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {isLoading ? (
            <div className="divide-y divide-border/60">
              <div className="hidden h-10 items-center justify-between bg-muted/40 px-4 md:flex">
                <Skeleton className="h-3.5 w-16" />
                <div className="flex items-center gap-12">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3.5 w-14" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
              </div>
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-4 px-4 py-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4 max-w-md" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                  <Skeleton className="hidden h-8 w-36 md:block" />
                  <Skeleton className="hidden h-6 w-20 rounded-full md:block" />
                  <Skeleton className="hidden h-8 w-20 md:block" />
                </div>
              ))}
            </div>
          ) : articles.length === 0 ? (
            <div className="py-14 text-center" data-testid="text-no-articles">
              <FileText className="mx-auto mb-3 h-10 w-10 text-muted-foreground/70" />
              <p className="font-medium">لا توجد أخبار هنا</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {statusFilter === "all" && !searchQuery ? "ابدؤوا بإرسال أول خبر" : "جرّبوا حالة أخرى أو كلمة بحث مختلفة"}
              </p>
            </div>
          ) : (
            <>
              <Table className="block md:table">
                <TableHeader className="hidden bg-muted/40 md:table-header-group">
                  <TableRow className="border-b border-border/60 hover:bg-transparent">
                    <TableHead scope="col" className="h-10 px-4 text-right text-xs font-semibold text-muted-foreground">
                      الخبر
                    </TableHead>
                    <TableHead scope="col" className="h-10 w-[195px] px-4 text-right text-xs font-semibold text-muted-foreground">
                      القراءات والأداء
                    </TableHead>
                    <TableHead scope="col" className="h-10 w-[140px] px-4 text-right text-xs font-semibold text-muted-foreground">
                      الحالة
                    </TableHead>
                    <TableHead scope="col" className="h-10 w-[1%] whitespace-nowrap px-4 text-left text-xs font-semibold text-muted-foreground">
                      الإجراءات
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="block divide-y divide-border/60 md:table-row-group md:divide-y-0">
                  {articles.map((article) => {
                    const state = deriveState(article);
                    const canPortalEdit = state === "draft" || state === "needs_changes" || state === "pending";
                    const canMainEdit = state === "published" && autoPublish;
                    const canEdit = canPortalEdit || canMainEdit;
                    const canDelete =
                      state === "draft" ||
                      state === "needs_changes" ||
                      state === "pending" ||
                      (state === "published" && autoPublish);
                    // مواد الحساب نفسه تُحرر في المحرر الكامل (وفيه «إرسال للمراجعة»
                    // للوكالة «بموافقة»)؛ مادة زميل في الوكالة تبقى في محرر البوابة
                    // لأن المحرر الكامل لا يسمح بتعديل مادة كاتب آخر.
                    const ownArticle = Boolean(user?.id && article.authorId === user.id);
                    const editHref = canMainEdit || (canPortalEdit && ownArticle)
                      ? `/dashboard/articles/${article.id}/edit`
                      : `/dashboard/publisher/article/${article.id}/edit`;
                    const viewHref = article.englishSlug ? `/article/${article.englishSlug}` : `/article/${article.id}`;
                    const timestamp = resolveArticleTimestamp(article, state);
                    const formattedTimestamp = formatTimestamp(timestamp.value);
                    const socialHoursLeft =
                      state === "published" && socialEnabled && !article.socialPostLive
                        ? socialHoursRemaining(article.publishedAt)
                        : null;
                    const hasActions = socialHoursLeft !== null || state === "published" || canEdit || canDelete;

                    return (
                      <TableRow
                        key={article.id}
                        className="block space-y-3 border-border/60 px-4 py-4 transition-colors hover:bg-muted/30 md:table-row md:space-y-0 md:p-0"
                        data-testid={`row-article-${article.id}`}
                      >
                        <TableCell className="block p-0 md:table-cell md:px-4 md:py-3.5 md:align-middle">
                          <div className="flex items-start gap-3">
                            <div className="relative mt-0.5 hidden h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-muted/40 sm:flex sm:items-center sm:justify-center">
                              {article.imageUrl ? (
                                <img
                                  src={article.imageUrl}
                                  alt=""
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <FileText className="h-4 w-4 text-muted-foreground/45" aria-hidden />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              {state === "published" ? (
                                <button
                                  type="button"
                                  className="text-start font-semibold leading-relaxed text-foreground transition-colors hover:text-primary hover:underline"
                                  title="عرض تقرير أداء الخبر"
                                  onClick={() => navigate(`/dashboard/publisher/articles/${article.id}/report`)}
                                  data-testid={`link-report-${article.id}`}
                                >
                                  {article.title}
                                </button>
                              ) : (
                                <p className="font-semibold leading-relaxed text-foreground">{article.title}</p>
                              )}
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                                {article.categoryName ? (
                                  <span className="rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary">
                                    {article.categoryName}
                                  </span>
                                ) : null}
                                {formattedTimestamp ? (
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                                    <Clock className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                                    <span>
                                      {timestamp.label} {formattedTimestamp}
                                    </span>
                                  </span>
                                ) : null}
                                {article.authorName ? (
                                  <span className="inline-flex items-center gap-1">
                                    <User className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                                    {article.authorName}
                                  </span>
                                ) : null}
                                {state === "published" ? <PlacementChips value={article.placements} /> : null}
                              </div>
                              {(state === "needs_changes" || state === "rejected") && article.publisherReviewNotes && (
                                <div
                                  className={cn(
                                    "mt-2 flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs",
                                    state === "rejected"
                                      ? "border-red-200/70 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
                                      : "border-orange-200/70 bg-orange-50 text-orange-800 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-200",
                                  )}
                                >
                                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                  <p className="line-clamp-2">{article.publisherReviewNotes}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="block p-0 md:table-cell md:w-[195px] md:px-4 md:py-3.5 md:align-middle">
                          <div className="flex items-center justify-between gap-3 md:block">
                            <span className="shrink-0 text-xs font-medium text-muted-foreground md:hidden">القراءات والأداء</span>
                            {state === "published" ? (
                              <div className="min-w-0 max-w-[180px] flex-1 md:max-w-none md:flex-none">
                                <UsualBar views={article.views} value={article.vsUsual} />
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/75">
                                <span aria-hidden>—</span>
                                <span>{state === "rejected" ? "لم يُنشر" : "بعد النشر"}</span>
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="block p-0 md:table-cell md:w-[140px] md:px-4 md:py-3.5 md:align-middle">
                          <div className="flex items-center justify-between gap-3 md:block">
                            <span className="text-xs font-medium text-muted-foreground md:hidden">الحالة</span>
                            {getStatusBadge(state)}
                          </div>
                        </TableCell>

                        <TableCell className="block p-0 pt-1 md:table-cell md:w-[1%] md:whitespace-nowrap md:px-4 md:py-3.5 md:pt-3.5 md:align-middle">
                          <div className="flex flex-wrap items-center gap-1 md:flex-nowrap md:justify-end">
                            {socialHoursLeft !== null ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1.5 rounded-lg border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary"
                                data-testid={`button-social-${article.id}`}
                                title="نشر اجتماعي على X"
                                onClick={() => navigate(`/dashboard/publisher/articles/${article.id}/social`)}
                              >
                                <Share2 className="h-3.5 w-3.5" />
                                نشر اجتماعي
                                <span className="text-[11px] tabular-nums opacity-75">باقي {socialHoursLeft} س</span>
                              </Button>
                            ) : null}
                            {state === "published" ? (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 rounded-lg"
                                  title="تقرير الأداء"
                                  aria-label="تقرير الأداء"
                                  onClick={() => navigate(`/dashboard/publisher/articles/${article.id}/report`)}
                                >
                                  <BarChart3 className="h-4 w-4 text-muted-foreground" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 rounded-lg"
                                  asChild
                                  data-testid={`button-view-${article.id}`}
                                  title="عرض الخبر في سبق"
                                  aria-label="عرض الخبر في سبق"
                                >
                                  <a href={viewHref} target="_blank" rel="noreferrer">
                                    <Eye className="h-4 w-4" />
                                  </a>
                                </Button>
                              </>
                            ) : null}
                            {canEdit ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg"
                                data-testid={`button-edit-${article.id}`}
                                title="تعديل"
                                aria-label="تعديل"
                                onClick={() => navigate(editHref)}
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                            ) : null}
                            {canDelete ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg hover:bg-destructive/10"
                                data-testid={`button-delete-${article.id}`}
                                title="حذف"
                                aria-label="حذف"
                                onClick={() => setDeletingArticle(article)}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            ) : null}
                            {!hasActions ? (
                              <span className="hidden px-2 text-xs text-muted-foreground/50 md:inline" aria-label="لا توجد إجراءات">
                                —
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border/60 px-4 py-3">
                  <p className="text-sm text-muted-foreground" data-testid="text-pagination-info">
                    صفحة {page} من {totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      data-testid="button-prev-page"
                    >
                      السابق
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      data-testid="button-next-page"
                    >
                      التالي
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden />
              الخط الداكن على شريط القراءات هو المعتاد في قسم الخبر داخل سبق. يمكن طلب تغريدة للخبر خلال 72 ساعة من نشره.
            </span>
            {typeof data?.total === "number" ? (
              <span className="tabular-nums">إجمالي النتائج: {formatNumber(data.total)}</span>
            ) : null}
          </div>
        </Card>

        <AlertDialog
          open={!!deletingArticle}
          onOpenChange={(open) => {
            if (!open && !deleteMutation.isPending) setDeletingArticle(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>تأكيد الحذف</AlertDialogTitle>
              <AlertDialogDescription className="text-right space-y-2">
                <span className="block">
                  {deletingArticle?.status === "published"
                    ? "ستُأرشف المادة وتُزال من الموقع. لا يمكن التراجع بسهولة."
                    : "سيتم حذف هذه المسودة من قائمة موادكم."}
                </span>
                {deletingArticle ? (
                  <span className="block font-medium text-foreground">
                    «{deletingArticle.title}»
                  </span>
                ) : null}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="gap-2">
              <AlertDialogCancel disabled={deleteMutation.isPending}>إلغاء</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deleteMutation.isPending || !deletingArticle}
                onClick={(e) => {
                  e.preventDefault();
                  if (deletingArticle) deleteMutation.mutate(deletingArticle.id);
                }}
                data-testid="button-confirm-delete"
              >
                {deleteMutation.isPending ? (
                  <>
                    <Loader2 className="ml-2 h-4 w-4 animate-spin" />
                    جاري الحذف...
                  </>
                ) : (
                  <>
                    <Trash2 className="ml-2 h-4 w-4" />
                    حذف
                  </>
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </PublisherLayout>
  );
}
