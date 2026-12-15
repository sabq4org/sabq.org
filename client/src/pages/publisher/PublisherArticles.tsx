import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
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
import { BarChart3, Eye, Info, Loader2, PenLine, Plus, Share2, Trash2 } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { apiRequest } from "@/lib/queryClient";
import type { ArticlePlacements, VsUsual } from "@/components/publisher/ArticleInsights";
import { Chip, Num, PageTop, PortalHero, PortalPage, SearchBox } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { Thumb, ratioText, shortDateTime } from "@/components/publishers-portal/agencyUi";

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
  isFeatured?: boolean | null;
  vsUsual?: VsUsual | null;
  placements?: ArticlePlacements | null;
  /** للخبر تغريدة منشورة أو مجدولة: يختفي زر «نشر اجتماعي». */
  socialPostLive?: boolean;
}

type State = "published" | "pending" | "needs_changes" | "rejected" | "draft";

function deriveState(article: Article): State {
  if (article.status === "published") return "published";
  if (article.status === "archived" || article.publisherStatus === "rejected") return "rejected";
  if (article.publisherStatus === "needs_changes") return "needs_changes";
  if (article.publisherStatus === "pending") return "pending";
  return "draft";
}

const STATE_TAG: Record<State, [string, string]> = {
  published: ["منشور", "t-g"],
  needs_changes: ["تحتاج تعديلاتك", "t-a"],
  pending: ["عند المحرر", "t-b"],
  rejected: ["مرفوض", "t-r"],
  draft: ["مسودة", "t-n"],
};

function stamp(article: Article, state: State) {
  if (state === "published") return shortDateTime(article.publishedAt || article.createdAt);
  if (state === "pending") return `أُرسل ${shortDateTime(article.publisherSubmittedAt || article.createdAt)}`;
  return `أُنشئ ${shortDateTime(article.createdAt)}`;
}

/** قراءات الخبر مع خط المعتاد في قسمه: الخط الداكن = 1×. */
function ReadsBar({ views, value }: { views: number | null; value?: VsUsual | null }) {
  const ratio = value?.ratio ?? null;
  return (
    <div style={{ width: 128 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <b className="pp-num" style={{ fontSize: 16 }}>{formatNumber(views ?? 0)}</b>
        <small className="pp-num" style={{ fontSize: 12, color: ratio !== null && ratio >= 2 ? "var(--pp-g)" : "var(--pp-ink3)" }}>
          {ratio !== null ? ratioText(ratio) : "مبكر"}
        </small>
      </div>
      <div className="pp-bar" style={{ marginTop: 6 }} title={value ? `المعتاد في القسم: ${formatNumber(value.median)} قراءة` : "مبكر للحكم"}>
        <i style={{ width: `${ratio !== null ? Math.max(3, Math.min(100, ratio * 25)) : 3}%` }} />
        <span style={{ position: "absolute", top: -2, bottom: -2, right: "25%", width: 2, background: "#1B2B3A", opacity: 0.35 }} />
      </div>
    </div>
  );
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
  }>({ queryKey: ["/api/publisher/portal/overview"], refetchOnMount: "always" });
  const autoPublish = overview?.publisher?.autoPublish === true;
  const { user } = useAuth();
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

  const { data, isLoading, error } = useQuery<{ articles: Article[]; total: number }>({
    queryKey: [
      "/api/publisher/portal/articles",
      { status: statusFilter !== "all" ? statusFilter : undefined, searchQuery, page, limit },
    ],
  });

  const deleteMutation = useMutation({
    mutationFn: async (articleId: string) => apiRequest(`/api/publisher/portal/articles/${articleId}`, { method: "DELETE" }),
    onSuccess: async (res: { message?: string }) => {
      toast({ title: "تم الحذف", description: res?.message || "تم حذف المادة بنجاح" });
      setDeletingArticle(null);
      await queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/articles"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/overview"] });
    },
    onError: (err: Error) => {
      toast({ variant: "destructive", title: "تعذر الحذف", description: err.message || "فشل حذف المادة" });
    },
  });

  useEffect(() => {
    if (error) toast({ variant: "destructive", title: "خطأ", description: "حدث خطأ أثناء تحميل المقالات" });
  }, [error, toast]);

  const totalPages = data ? Math.ceil(data.total / limit) : 0;
  const articles = Array.isArray(data?.articles) ? data!.articles : [];

  const filters: Array<{ value: string; label: string; count?: number }> = [
    { value: "all", label: "الكل", count: stats?.totalArticles },
    { value: "published", label: "منشور", count: stats?.publishedArticles },
    { value: "needs_changes", label: "تحتاج تعديلاتك", count: stats?.needsChanges },
    { value: "pending", label: "عند المحرر", count: stats?.pendingReview },
    { value: "rejected", label: "مرفوض" },
  ];

  const rows = articles.map((article) => {
    const state = deriveState(article);
    const canPortalEdit = state === "draft" || state === "needs_changes" || state === "pending";
    const canMainEdit = state === "published" && autoPublish;
    const canEdit = canPortalEdit || canMainEdit;
    const canDelete = canPortalEdit || (state === "published" && autoPublish);
    // مواد الحساب نفسه تُحرر في المحرر الكامل (وفيه «إرسال للمراجعة» للوكالة
    // «بموافقة»)؛ مادة زميل في الوكالة تبقى في محرر البوابة لأن المحرر الكامل
    // لا يسمح بتعديل مادة كاتب آخر.
    const ownArticle = Boolean(user?.id && article.authorId === user.id);
    const editHref =
      canMainEdit || (canPortalEdit && ownArticle)
        ? `/dashboard/articles/${article.id}/edit`
        : `/dashboard/publisher/article/${article.id}/edit`;
    const viewHref = article.englishSlug ? `/article/${article.englishSlug}` : `/article/${article.id}`;
    const socialHoursLeft =
      state === "published" && socialEnabled && !article.socialPostLive ? socialHoursRemaining(article.publishedAt) : null;
    return { article, state, canEdit, canDelete, editHref, viewHref, socialHoursLeft };
  });

  // أقوى خبر ما زالت مهلة تغريدته مفتوحة
  const tweetPick = rows
    .filter((r) => r.socialHoursLeft !== null)
    .sort((a, b) => (b.article.vsUsual?.ratio ?? 0) - (a.article.vsUsual?.ratio ?? 0))[0];
  const firstReturned = rows.find((r) => r.state === "needs_changes");

  const tips: PortalTip[] = [];
  if (firstReturned) {
    tips.push({
      say: <>هذا الخبر عاد من المحرر{firstReturned.article.publisherReviewNotes ? " بملاحظة تحته" : ""}. عدّلوه ثم أعيدوا الإرسال.</>,
      target: `nw-${firstReturned.article.id}`,
      action: { label: "عدّل", run: () => navigate(firstReturned.editHref) },
    });
  }
  if (tweetPick) {
    const r = tweetPick.article.vsUsual?.ratio;
    tips.push({
      say: (
        <>
          {r && r >= 1.5 ? <>هذا الخبر قرأه {ratioText(r)} المعتاد. </> : null}
          اطلبوا له تغريدة على حساب سبق قبل أن تنتهي المهلة، باقٍ {formatNumber(tweetPick.socialHoursLeft ?? 0)} ساعة.
        </>
      ),
      target: `nw-${tweetPick.article.id}`,
      action: { label: "اطلب تغريدة", run: () => navigate(`/dashboard/publisher/articles/${tweetPick.article.id}/social`) },
    });
  }
  if (!tips.length) {
    tips.push({ say: <>الخط الداكن على شريط القراءات هو المعتاد لخبر في القسم نفسه داخل سبق. ما تجاوزه قُرئ أكثر من المعتاد.</>, home: true });
  }

  return (
    <PublisherLayout>
      <PortalPage bot="sanad" tips={tips} pageKey={`agency-articles-${statusFilter}`}>
        <PageTop
          crumb="أخبار الوكالة في سبق"
          title="أخباري"
          sub="كل ما أرسلتموه، وأين وصل، وكيف قُرئ."
          actions={
            <Link href="/dashboard/articles/new" className="pp-btn p" data-testid="button-create-article">
              <Plus size={18} />
              خبر جديد
            </Link>
          }
        />

        <PortalHero
          compact
          testId="articles-status-strip"
          eyebrow="هذا الشهر"
          big={
            <>
              <Num>{formatNumber(stats?.publishedThisMonth ?? 0)}</Num> منشورة
            </>
          }
          unit={
            <>
              · <Num>{formatNumber(stats?.needsChanges ?? 0)}</Num> تحتاج تعديلاتك · <Num>{formatNumber(stats?.pendingReview ?? 0)}</Num> عند المحرر
            </>
          }
          say={
            tweetPick ? (
              <>
                «{tweetPick.article.title.length > 40 ? `${tweetPick.article.title.slice(0, 40)}…` : tweetPick.article.title}» ما زال أمامه{" "}
                <b className="pp-num">{formatNumber(tweetPick.socialHoursLeft ?? 0)}</b> ساعة لطلب تغريدة على حساب سبق.
              </>
            ) : (
              <>إجمالي المنشور <b className="pp-num">{formatNumber(stats?.publishedArticles ?? 0)}</b> خبرًا.</>
            )
          }
        />

        <div className="pp-tools" data-testid="card-filters">
          <div className="pp-chips" role="group" aria-label="الحالة">
            {filters.map((f) => (
              <Chip
                key={f.value}
                on={statusFilter === f.value}
                count={typeof f.count === "number" ? f.count : undefined}
                onClick={() => {
                  setStatusFilter(f.value);
                  setPage(1);
                }}
                testId={`filter-${f.value}`}
              >
                {f.label}
              </Chip>
            ))}
          </div>
          <SearchBox
            value={searchQuery}
            onChange={(v) => {
              setSearchQuery(v);
              setPage(1);
            }}
            placeholder="ابحث في العناوين"
            testId="input-search"
          />
        </div>

        <div className="pp-grp" data-testid="card-articles-table">
          {isLoading ? (
            <div className="pp-empty">جارٍ التحميل…</div>
          ) : rows.length === 0 ? (
            <div className="pp-empty" data-testid="text-no-articles">
              {statusFilter === "all" && !searchQuery ? "لا أخبار بعد. ابدؤوا بإرسال أول خبر." : "لا أخبار في هذه الحالة أو بهذه الكلمة."}
            </div>
          ) : (
            rows.map(({ article, state, canEdit, canDelete, editHref, viewHref, socialHoursLeft }) => (
              <div key={article.id} className="pp-row" data-pp-target={`nw-${article.id}`} data-testid={`row-article-${article.id}`}>
                <Thumb src={article.imageUrl} />
                <div className="pp-tx">
                  {state === "published" ? (
                    <button
                      type="button"
                      onClick={() => navigate(`/dashboard/publisher/articles/${article.id}/report`)}
                      style={{ border: 0, background: "none", padding: 0, textAlign: "start", font: "inherit", color: "inherit", cursor: "pointer" }}
                      title="عرض تقرير أداء الخبر"
                      data-testid={`link-report-${article.id}`}
                    >
                      <b>{article.title}</b>
                    </button>
                  ) : (
                    <b>{article.title}</b>
                  )}
                  <div className="pp-meta">
                    {article.categoryName ? <span className="pp-tag t-b">{article.categoryName}</span> : null}
                    <span className="pp-num">{stamp(article, state)}</span>
                    {article.authorName ? <span>{article.authorName}</span> : null}
                    {state === "published" && article.placements?.featured ? <span className="pp-tag t-v">مميز في الرئيسية</span> : null}
                    {state === "published" && article.placements?.breaking ? <span className="pp-tag t-r">عاجل</span> : null}
                    {state === "published" && article.placements?.x ? <span className="pp-tag t-n">منشور على X</span> : null}
                  </div>
                  {(state === "needs_changes" || state === "rejected") && article.publisherReviewNotes ? (
                    <div className="pp-meta" style={{ color: state === "rejected" ? "var(--pp-r)" : "var(--pp-a)" }}>
                      ملاحظة المحرر: {article.publisherReviewNotes}
                    </div>
                  ) : null}
                </div>
                <div className="pp-end">
                  {state === "published" ? (
                    <ReadsBar views={article.views} value={article.vsUsual} />
                  ) : (
                    <span style={{ width: 128, color: "var(--pp-ink3)", fontSize: 13 }}>{state === "rejected" ? "لم يُنشر" : "بعد النشر"}</span>
                  )}
                  <span className={`pp-tag ${STATE_TAG[state][1]}`} style={{ minWidth: 92, justifyContent: "center" }} data-testid={`badge-status-${state}`}>
                    {STATE_TAG[state][0]}
                  </span>
                  {socialHoursLeft !== null ? (
                    <button
                      type="button"
                      className="pp-btn sm sb"
                      onClick={() => navigate(`/dashboard/publisher/articles/${article.id}/social`)}
                      title={`باقٍ ${socialHoursLeft} ساعة لطلب التغريدة`}
                      data-testid={`button-social-${article.id}`}
                    >
                      <Share2 size={16} />
                      تغريدة
                    </button>
                  ) : null}
                  {state === "published" ? (
                    <>
                      <button
                        type="button"
                        className="pp-btn sm s"
                        title="تقرير الأداء"
                        aria-label="تقرير الأداء"
                        onClick={() => navigate(`/dashboard/publisher/articles/${article.id}/report`)}
                      >
                        <BarChart3 size={16} />
                      </button>
                      <a className="pp-btn sm s" href={viewHref} target="_blank" rel="noreferrer" title="عرض الخبر في سبق" aria-label="عرض الخبر في سبق" data-testid={`button-view-${article.id}`}>
                        <Eye size={16} />
                      </a>
                    </>
                  ) : null}
                  {canEdit ? (
                    <button
                      type="button"
                      className={`pp-btn sm ${state === "needs_changes" ? "p" : "s"}`}
                      onClick={() => navigate(editHref)}
                      title="تعديل"
                      aria-label="تعديل"
                      data-testid={`button-edit-${article.id}`}
                    >
                      <PenLine size={16} />
                      {state === "needs_changes" ? "عدّل" : null}
                    </button>
                  ) : null}
                  {canDelete ? (
                    <button
                      type="button"
                      className="pp-btn sm t"
                      style={{ color: "var(--pp-r)" }}
                      onClick={() => setDeletingArticle(article)}
                      title="حذف"
                      aria-label="حذف"
                      data-testid={`button-delete-${article.id}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : null}
                </div>
              </div>
            ))
          )}

          {totalPages > 1 ? (
            <div className="pp-row" style={{ justifyContent: "space-between" }}>
              <small style={{ color: "var(--pp-ink3)" }} data-testid="text-pagination-info">
                صفحة <Num>{page}</Num> من <Num>{totalPages}</Num>
              </small>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="pp-btn sm s" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} data-testid="button-prev-page">
                  السابق
                </button>
                <button type="button" className="pp-btn sm s" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} data-testid="button-next-page">
                  التالي
                </button>
              </div>
            </div>
          ) : null}

          <div className="pp-foot">
            <Info size={15} style={{ flex: "none", marginTop: 2 }} />
            <span>
              الخط الداكن على الشريط هو المعتاد لخبر في القسم نفسه داخل سبق. يمكن طلب تغريدة للخبر خلال 72 ساعة من نشره.
              {typeof data?.total === "number" ? <> إجمالي النتائج: <Num>{formatNumber(data.total)}</Num>.</> : null}
            </span>
          </div>
        </div>
      </PortalPage>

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
              {deletingArticle ? <span className="block font-medium text-foreground">«{deletingArticle.title}»</span> : null}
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
    </PublisherLayout>
  );
}
