import { useMemo, useState } from "react";
import { EDITORIAL_STATE_LABELS } from "@shared/editorialStates";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { format, formatDistanceToNow } from "date-fns";
import { ar } from "date-fns/locale";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useMediaLicenseGate } from "@/hooks/useMediaLicenseGate";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { SubmitRevisionButton } from "@/components/SubmitRevisionButton";
import { WriterInquiriesButton } from "@/components/WriterInquiriesButton";
import {
  WriterPriorityRail,
  editorialNotificationStyle,
  type ScheduleBannerData,
} from "./WriterPriorityRail";
import { WriterAnnouncementsBoard } from "./WriterAnnouncementsBoard";
import { WriterHomeHeader, WriterWeeklySlotCard, WriterTabPills, WriterPipelineSteps, ArticleStatusChips, filterTrackedArticles, type ArticleStatusFilter } from "./WriterHomeParts";
import {
  ContributorStatsRow,
  PerformanceChart,
  BestArticleCard,
  EngagementTable,
  FollowerCard,
  FeaturedCommentCard,
  PublishingActivityCard,
  MonthComparisonCard,
  ArticleStatusBreakdown,
} from "@/components/contributor-dashboard";
import {
  ArrowLeft,
  BellRing,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CheckCheck,
  Archive,
  CircleX,
  ClipboardList,
  Clock3,
  Edit3,
  Feather,
  FolderOpen,
  FileCheck2,
  Lightbulb,
  Mic,
  PenLine,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  Target,
  Users,
  WandSparkles,
  Quote,
} from "lucide-react";
import { OpinionAuthorSocialProposalDialog } from "./OpinionAuthorSocialProposalDialog";
import { WriterSlotChangeCard } from "./WriterSlotChange";
import { OpinionExtrasEditorPanel } from "@/components/opinion/OpinionExtrasEditorPanel";
import { articleAcceptsEditRequests } from "@shared/articleEditRequests";
import { EditRequestLabel, RequestEditButton, RequestEditDialog, ReviewEditRequestDialog, useArticleEditRequests, type EditRequestListItem } from "@/components/articles/ArticleEditRequests";

type ArticleRow = {
  id: string;
  title: string;
  status: string;
  reviewStatus?: string | null;
  reviewNotes?: string | null;
  scheduledAt?: string | null;
  reviewedAt?: string | null;
  updatedAt?: string | null;
  createdAt: string;
  views: number;
  likes: number;
  comments: number;
  bookmarks: number;
  publishedAt: string | null;
};

type Analytics = {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalBookmarks: number;
  publishedArticles: number;
  draftArticles: number;
  pendingArticles: number;
  needsChangesArticles?: number;
  rejectedArticles: number;
  dailyStats: Array<{ date: string; views: number; likes: number; comments: number }>;
  bestArticleThisWeek: { id: string; title: string; views: number } | null;
  comparison: { viewsThisMonth: number; viewsLastMonth: number; likesThisMonth: number; likesLastMonth: number };
  followers: { count: number; dailyGrowth: Array<{ date: string; count: number }> };
  topArticles: Array<{ id: string; title: string; views: number; likes: number; comments: number; bookmarks: number; publishedAt: string | null }>;
  featuredComment: { content: string; userName: string; articleTitle: string; articleId: string } | null;
  publishingActivity: { lastPublishedAt: string | null; daysSinceLastPublished: number | null; thisWeekCount: number; thisMonthCount: number };
  articles: ArticleRow[];
};

type Workspace = {
  desk: Array<{ id: string; title: string; status: string; reviewStatus: string | null; reviewNotes: string | null; updatedAt: string; nextAction: string }>;
  tracking: TrackingArticle[];
  readerPulse: { commentsCount: number; positiveShare: number; highlightedComment: { content: string; articleTitle: string } | null; message: string };
  followUp: { articleId: string; title: string; views: number; prompt: string } | null;
  calendar: Array<{ id: string; name: string; date: string; category: string }>;
  monthlyBrief: { publishedCount: number; views: number; message: string };
};

type TrackingArticle = {
  id: string;
  title: string;
  status: string;
  reviewStatus: string | null;
  reviewNotes: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  reviewedAt: string | null;
  updatedAt: string;
  createdAt: string;
  /** للمقال مقترح تغريدة معلّق أو مجدول أو منشور: لا مقترح آخر له. */
  socialPostLive?: boolean;
  /** أرسل الكاتب مقترح تغريدة وينتظر قرار المحرر. */
  socialPostPending?: boolean;
};

type WriterIdea = {
  id: string;
  title: string;
  angle: string;
  whyNow: string;
  audience: string;
  sourcePrompts: string[];
  kind: "specialty" | "follow_up" | "timely";
};

type CoachResult = {
  reflection?: string;
  questions?: string[];
  thesisOptions?: string[];
  outline?: string[];
  counterpoint?: string;
  sourcesToSeek?: string[];
  cautions?: string[];
};

type ReviewResult = {
  overallScore?: number;
  summary?: string;
  checks?: Array<{ key: string; label: string; score: number; note: string }>;
  headlineSuggestions?: string[];
  sourceFlags?: string[];
  sensitiveClaims?: string[];
  strengths?: string[];
};

type EditorialNotification = import("./WriterPriorityRail").EditorialNotification;

/** «مقالاتي» تعرض أول 6 مقالات، و«عرض أقدم» يضيف 10 كل مرة. */
const ARTICLES_PAGE = 6;

const EMPTY_COMPARISON = { viewsThisMonth: 0, viewsLastMonth: 0, likesThisMonth: 0, likesLastMonth: 0 };

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "صباح الإبداع";
  if (hour < 18) return "مساء الفكرة الجميلة";
  return "مساء الإبداع";
}

export default function WriterWorkspacePage() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const { createBlocked, createBlockedReason, openMediaLicenseForm } = useMediaLicenseGate();
  const [activeTab, setActiveTab] = useState("articles");
  const [articleFilter, setArticleFilter] = useState<ArticleStatusFilter>("all");
  const [visibleCount, setVisibleCount] = useState(ARTICLES_PAGE);
  const [ideaInput, setIdeaInput] = useState("");
  const [coachResult, setCoachResult] = useState<CoachResult | null>(null);
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null);
  const [reviewTitle, setReviewTitle] = useState("");
  const [socialProposalArticle, setSocialProposalArticle] = useState<TrackingArticle | null>(null);
  // «طلب تعديل» على المقال المنشور، بنفس نموذج المراسل وقرار المحرر (2026-10-31).
  const editRequests = useArticleEditRequests(true);
  const [requestEditArticleId, setRequestEditArticleId] = useState<string | null>(null);
  const [reviewRequestId, setReviewRequestId] = useState<string | null>(null);
  /** Ideas are AI-generated and slow — only fetch after explicit user action. */
  const [ideasRequested, setIdeasRequested] = useState(false);

  const scheduleQuery = useQuery<{
    banner?: ScheduleBannerData | null;
    activeArticle?: {
      id: string;
      title: string;
      stage: "scheduled" | "pending_review" | "approved";
      scheduledAt: string | null;
    } | null;
  }>({
    queryKey: ["/api/opinion-author/schedule"],
    staleTime: 30 * 1000,
  });
  const analyticsQuery = useQuery<Analytics>({
    queryKey: ["/api/opinion-author/analytics"],
    staleTime: 5 * 60 * 1000,
  });
  const workspaceQuery = useQuery<Workspace>({
    queryKey: ["/api/opinion-author/workspace"],
    staleTime: 20 * 1000,
    refetchInterval: activeTab === "articles" ? 30 * 1000 : false,
  });
  const ideasQuery = useQuery<{ ideas: WriterIdea[]; generatedBy: "ai" | "fallback" }>({
    queryKey: ["/api/opinion-author/ideas"],
    staleTime: 30 * 60 * 1000,
    enabled: ideasRequested,
  });
  const styleQuery = useQuery<Record<string, unknown>>({
    queryKey: ["/api/opinion-author/style-profile"],
    enabled: activeTab === "ideas",
    staleTime: 24 * 60 * 60 * 1000,
  });
  const notificationsQuery = useQuery<{ items: EditorialNotification[]; unread: number }>({
    queryKey: ["/api/opinion-author/notifications"],
    refetchInterval: 30 * 1000,
    staleTime: 15 * 1000,
  });

  const analytics = analyticsQuery.data;
  const workspace = workspaceQuery.data;
  const ideas = Array.isArray(ideasQuery.data?.ideas) ? ideasQuery.data.ideas : [];
  const trackedArticles: TrackingArticle[] = Array.isArray(workspace?.tracking)
    ? workspace.tracking
    : (analytics?.articles ?? []).map((article) => ({
        id: article.id,
        title: article.title,
        status: article.status,
        reviewStatus: article.reviewStatus ?? null,
        reviewNotes: article.reviewNotes ?? null,
        scheduledAt: article.scheduledAt ?? null,
        publishedAt: article.publishedAt,
        reviewedAt: article.reviewedAt ?? null,
        updatedAt: article.updatedAt || article.createdAt,
        createdAt: article.createdAt,
      }));
  // منشور/مؤرشف/مرفوض حالة نهائية: review_status القديم فيه لا يجعله «بانتظار» أو «يحتاج إجراءك».
  const isOpenInPipeline = (article: TrackingArticle) => !["published", "archived", "rejected"].includes(article.status);
  const needsChanges = trackedArticles.filter((article) => isOpenInPipeline(article) && article.reviewStatus === "needs_changes");
  const firstName = user?.firstName || "كاتبنا";

  const activePipelineArticle = useMemo(() => {
    if (scheduleQuery.data?.activeArticle) return scheduleQuery.data.activeArticle;
    const scheduled = trackedArticles.find((a) => a.status === "scheduled");
    if (scheduled) {
      return {
        id: scheduled.id,
        title: scheduled.title,
        stage: "scheduled" as const,
        scheduledAt: scheduled.scheduledAt,
      };
    }
    const pending = trackedArticles.find(
      (a) =>
        a.status === "draft" &&
        (a.reviewStatus === "pending_review" || a.reviewStatus === "approved"),
    );
    if (pending) {
      return {
        id: pending.id,
        title: pending.title,
        stage: (pending.reviewStatus === "approved" ? "approved" : "pending_review") as
          | "approved"
          | "pending_review",
        scheduledAt: pending.scheduledAt,
      };
    }
    return null;
  }, [scheduleQuery.data?.activeArticle, trackedArticles]);

  const pipelineBlockReason = activePipelineArticle
    ? activePipelineArticle.stage === "scheduled"
      ? `يوجد لديك مقال مجدول للنشر حالياً («${activePipelineArticle.title}»). يمكنك حفظ مسودة، لكن لا يمكن إرسالها حتى يُنشر المقال الحالي.`
      : `يوجد لديك مقال في انتظار مراجعة هيئة التحرير والجدولة («${activePipelineArticle.title}»). يمكنك حفظ مسودة، لكن لا يمكن إرسالها حتى يُنشر المقال الحالي.`
    : "";

  const startWriting = () => {
    if (createBlocked) {
      toast({
        title: "الترخيص المهني مطلوب",
        description: createBlockedReason,
        variant: "destructive",
      });
      openMediaLicenseForm();
      return;
    }
    navigate("/dashboard/articles/new");
  };

  const coachMutation = useMutation({
    mutationFn: () => apiRequest<CoachResult>("/api/opinion-author/idea-coach", { method: "POST", body: JSON.stringify({ idea: ideaInput }) }),
    onSuccess: (result) => setCoachResult(result),
    onError: (error: Error) => toast({ title: "تعذر تطوير الفكرة", description: error.message, variant: "destructive" }),
  });

  const reviewMutation = useMutation({
    mutationFn: (article: Pick<ArticleRow, "id" | "title">) => apiRequest<ReviewResult>("/api/opinion-author/article-review", {
      method: "POST",
      body: JSON.stringify({ articleId: article.id }),
    }),
    onSuccess: (result, article) => {
      setReviewTitle(article.title);
      setReviewResult(result);
    },
    onError: (error: Error) => toast({ title: "تعذرت القراءة الذكية", description: error.message, variant: "destructive" }),
  });

  const submitReviewMutation = useMutation({
    mutationFn: (articleId: string) => apiRequest(`/api/my/articles/${articleId}/submit-review`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/schedule"] });
      queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/analytics"] });
      queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/workspace"] });
      toast({
        title: "تم إرسال المقالة لهيئة التحرير",
        description: "وصلت مقالتك إلى هيئة التحرير، وهي الآن في انتظار المراجعة وتحديد موعد الجدولة",
      });
    },
    onError: (error: Error) => toast({ title: "لم يتم الإرسال", description: error.message, variant: "destructive" }),
  });

  const markNotificationReadMutation = useMutation({
    mutationFn: (notificationId: string) => apiRequest(`/api/opinion-author/notifications/${notificationId}/read`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/notifications"] }),
    onError: (error: Error) => toast({ title: "تعذر تحديث التنبيه", description: error.message, variant: "destructive" }),
  });

  const markAllNotificationsReadMutation = useMutation({
    mutationFn: () => apiRequest("/api/opinion-author/notifications/read-all", { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/opinion-author/notifications"] }),
    onError: (error: Error) => toast({ title: "تعذر تحديث التنبيهات", description: error.message, variant: "destructive" }),
  });

  const startFromIdea = (idea: WriterIdea) => {
    setIdeaInput(`${idea.title}\n\nالزاوية: ${idea.angle}`);
    setActiveTab("ideas");
  };

  const requestIdeas = () => {
    setIdeasRequested(true);
    void ideasQuery.refetch();
  };

  const unreadNotifications = (notificationsQuery.data?.items ?? []).filter((notification) => !notification.readAt);
  const unreadNotificationsCount = notificationsQuery.data?.unread ?? unreadNotifications.length;
  const openEditorialNotification = (notification: EditorialNotification) => {
    markNotificationReadMutation.mutate(notification.id);
    // دعوات الاستطلاع تفتح رابط المدعو الشخصي بدل تبويب المقالات.
    // deepLink يُخزَّن بعرف المنصة sabq://survey/<token>؛ الويب يحوّله لمساره.
    if (notification.type === "survey_invite") {
      const token = notification.deepLink?.split("/").filter(Boolean).pop();
      if (token) window.open(`/survey/${token}`, "_blank", "noopener");
      return;
    }
    // تذكير «مسودة لم تُرسل» يفتح المسودة في المحرر مباشرة.
    if (notification.type === "draft_reminder" && notification.articleId) {
      navigate(`/dashboard/articles/${notification.articleId}/edit`);
      return;
    }
    if (notification.type === "social_published" && notification.deepLink?.startsWith("https://")) {
      window.open(notification.deepLink, "_blank", "noopener");
      return;
    }
    setActiveTab("articles");
    // الفرز أو حد العرض قد يخفيان المقال المقصود — نعرض الكل قبل الانتقال إليه
    setArticleFilter("all");
    setVisibleCount(500);
    if (notification.articleId) {
      window.setTimeout(() => {
        document.getElementById(`writer-article-${notification.articleId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 120);
    }
  };

  const trackingCounts = useMemo(() => ({
    all: trackedArticles.length,
    active: filterTrackedArticles(trackedArticles, "active").length,
    drafts: filterTrackedArticles(trackedArticles, "drafts").length,
    pending: trackedArticles.filter((article) => isOpenInPipeline(article) && article.reviewStatus === "pending_review").length,
    action: needsChanges.length,
    scheduled: trackedArticles.filter((article) => article.status === "scheduled").length,
    declined: trackedArticles.filter((article) => article.reviewStatus === "rejected" || article.status === "rejected").length,
    completed: trackedArticles.filter((article) => article.status === "published").length,
  }), [trackedArticles, needsChanges]);
  // «الجارية» افتراضياً، و«الكل» إن لم تكن لدى الكاتب مقالة جارية
  const effectiveArticleFilter: ArticleStatusFilter =
    articleFilter === "active" && trackingCounts.active === 0 ? "all" : articleFilter;

  // التنبيه يظهر مرة واحدة داخل صف مقاله في «مقالاتي» (2026-12-16). ما لا صف له
  // (دعوة استطلاع، مقال خارج القائمة) يبقى في «خطوتك التالية».
  const trackedIds = useMemo(() => new Set(trackedArticles.map((article) => article.id)), [trackedArticles]);
  const updatesByArticle = useMemo(() => {
    const map = new Map<string, EditorialNotification[]>();
    for (const notification of unreadNotifications) {
      if (!notification.articleId || !trackedIds.has(notification.articleId)) continue;
      const list = map.get(notification.articleId) ?? [];
      list.push(notification);
      map.set(notification.articleId, list);
    }
    map.forEach((list) => list.sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime()));
    return map;
  }, [unreadNotifications, trackedIds]);
  const railNotifications = unreadNotifications.filter(
    (notification) => !notification.articleId || !trackedIds.has(notification.articleId),
  );
  const viewsByArticle = useMemo(
    () => new Map((analytics?.articles ?? []).map((article) => [article.id, article.views] as const)),
    [analytics?.articles],
  );
  // ترتيب «مقالاتي»: ما يطلب يدك أولاً، ثم ما في المسار، ثم ما عليه تحديث جديد، ثم البقية بترتيب الخادم.
  const orderedArticles = useMemo(() => {
    const rank = (article: TrackingArticle) => {
      if (isOpenInPipeline(article) && article.reviewStatus === "needs_changes") return 0;
      if (article.id === activePipelineArticle?.id) return 1;
      if (article.status === "draft" && !article.reviewStatus) return 2;
      if (isOpenInPipeline(article) && article.reviewStatus !== "rejected") return 3;
      if (updatesByArticle.has(article.id)) return 4;
      return 5;
    };
    return filterTrackedArticles(trackedArticles, effectiveArticleFilter)
      .map((article, index) => ({ article, index }))
      .sort((x, y) => rank(x.article) - rank(y.article) || x.index - y.index)
      .map(({ article }) => article);
  }, [trackedArticles, effectiveArticleFilter, activePipelineArticle?.id, updatesByArticle]);
  const visibleArticles = orderedArticles.slice(0, visibleCount);
  const hiddenArticles = orderedArticles.length - visibleArticles.length;

  const openArticleUpdate = (notification: EditorialNotification) => {
    markNotificationReadMutation.mutate(notification.id);
    if (notification.type === "draft_reminder" && notification.articleId) {
      navigate(`/dashboard/articles/${notification.articleId}/edit`);
      return;
    }
    if (notification.type === "social_published" && notification.deepLink?.startsWith("https://")) {
      window.open(notification.deepLink, "_blank", "noopener");
    }
  };

  const runIdeaCoach = () => {
    setActiveTab("ideas");
    coachMutation.mutate();
  };

  return (
    <DashboardLayout>
      <div className="relative min-h-full w-full text-right" dir="rtl" style={{ direction: "rtl" }}>
        <div className="w-full space-y-4 p-1 sm:space-y-5 sm:p-0" dir="rtl">
          <WriterHomeHeader
            greeting={greeting()}
            name={[user?.firstName, user?.lastName].filter(Boolean).join(" ") || firstName}
            profileImageUrl={user?.profileImageUrl ?? null}
            createBlocked={createBlocked}
            startTitle={createBlocked ? createBlockedReason : pipelineBlockReason || undefined}
            onStartWriting={startWriting}
            onOpenGuide={() => navigate("/dashboard/opinion-author/guide")}
          />
          <WriterSlotChangeCard />
          <WriterPriorityRail
            notifications={railNotifications}
            onOpenNotification={openEditorialNotification}
            onMarkAllRead={() => markAllNotificationsReadMutation.mutate()}
            markingAll={markAllNotificationsReadMutation.isPending}
            onStartWriting={startWriting}
            hideRoutineSchedule
          />

          {/* الجوال والشاشات المتوسطة: الموعد فوق «مقالاتي» كما في النموذج؛ الشاشة الواسعة: في العمود الجانبي */}
          <div className="xl:hidden">
            <WriterWeeklySlotCard
              compact
              banner={scheduleQuery.data?.banner ?? null}
              onRequestChange={() => navigate("/dashboard/opinion-author/tickets?new=schedule")}
            />
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]" data-testid="writer-home-grid">
          <Tabs value={activeTab} onValueChange={setActiveTab} dir="rtl" className="min-w-0">
            <WriterTabPills
              value={activeTab}
              onChange={setActiveTab}
              articlesBadge={unreadNotificationsCount}
            />

            <TabsContent value="articles" className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1">
                  <ArticleStatusChips
                    value={effectiveArticleFilter}
                    onChange={(value) => {
                      setArticleFilter(value);
                      setVisibleCount(ARTICLES_PAGE);
                    }}
                    counts={trackingCounts}
                  />
                </div>
                {unreadNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllNotificationsReadMutation.mutate()}
                    disabled={markAllNotificationsReadMutation.isPending}
                    className="inline-flex min-h-9 items-center gap-1 text-[13px] font-medium text-[#0B6FA8] hover:underline disabled:opacity-60"
                    data-testid="button-writer-mark-all-read"
                  >
                    <CheckCheck className="h-4 w-4" /> تحديد الكل كمقروء
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-2.5">
                {workspaceQuery.isLoading
                  ? [0, 1, 2].map((item) => <div key={item} className="h-24 animate-pulse rounded-[18px] bg-white/70" />)
                  : visibleArticles.map((article) => (
                      <WriterTrackingCard
                        key={article.id}
                        article={article}
                        pipelineStage={article.id === activePipelineArticle?.id ? activePipelineArticle.stage : null}
                        views={viewsByArticle.get(article.id)}
                        updates={updatesByArticle.get(article.id)}
                        onOpenUpdate={openArticleUpdate}
                        onEdit={() => navigate(`/dashboard/articles/${article.id}/edit`)}
                        onView={() => navigate(`/article/${article.id}`)}
                        onReview={() => reviewMutation.mutate(article)}
                        onSocialProposal={setSocialProposalArticle}
                        editRequests={editRequests.byArticle.get(article.id)}
                        onRequestEdit={() => setRequestEditArticleId(article.id)}
                        onOpenEditRequest={setReviewRequestId}
                        reviewPending={reviewMutation.isPending}
                        submitPending={submitReviewMutation.isPending}
                        onSubmit={(id) => submitReviewMutation.mutate(id)}
                      />
                    ))}
                {!workspaceQuery.isLoading && hiddenArticles > 0 && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((count) => count + 10)}
                    className="min-h-11 rounded-full text-[13px] font-semibold text-[#0B6FA8] hover:bg-white"
                    data-testid="button-writer-more-articles"
                  >
                    عرض {Math.min(hiddenArticles, 10)} {hiddenArticles === 1 ? "مقالة أقدم" : "مقالات أقدم"}
                  </button>
                )}
                {!workspaceQuery.isLoading && trackedArticles.length === 0 && (
                  <EmptyState icon={Feather} title="هنا تبدأ الحكاية" text="أنشئ مقالك الأول، وسنرافقك من الفكرة حتى النشر." />
                )}
                {!workspaceQuery.isLoading && trackedArticles.length > 0 && orderedArticles.length === 0 && (
                  <EmptyState icon={CheckCircle2} title="لا مقالات في هذا الفرز" text="اختر فرزاً آخر من الأعلى." />
                )}
              </div>
            </TabsContent>

            <TabsContent value="ideas" className="mt-3 space-y-3 sm:space-y-5">
              <div className="grid gap-3 sm:gap-5 2xl:grid-cols-3">
                <Card className="border-border shadow-none 2xl:col-span-2">
                  <CardHeader className="p-3 sm:p-6">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                      <span className="rounded-md bg-primary/10 p-1"><BrainCircuit className="h-4 w-4 text-primary" /></span>
                      استوديو الفكرة
                    </CardTitle>
                    <CardDescription className="hidden sm:block">فكّر بصوت مرتفع. المساعد يسأل ويرتب، وأنت صاحب الموقف والنص.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 p-3 pt-0 sm:space-y-4 sm:p-6 sm:pt-0">
                    <Textarea value={ideaInput} onChange={(event) => setIdeaInput(event.target.value)} className="min-h-24 sm:min-h-36" placeholder="اكتب الفكرة أو السؤال أو الموقف الذي تريد اختباره…" />
                    <Button size="sm" onClick={() => coachMutation.mutate()} disabled={ideaInput.trim().length < 12 || coachMutation.isPending} className="gap-2">
                      <WandSparkles className="h-4 w-4" /> ابنِ خريطة الفكرة
                    </Button>
                    {coachResult && <CoachResultView result={coachResult} onStartWriting={startWriting} writingDisabled={false} />}
                  </CardContent>
                </Card>
                <StyleProfileCard profile={styleQuery.data} loading={styleQuery.isLoading} />
              </div>
              <section className="space-y-2 rounded-xl border border-border bg-card p-3 sm:space-y-3 sm:rounded-2xl sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold sm:text-xl">بوصلة الأفكار</h2>
                    <p className="hidden text-sm text-muted-foreground sm:block">ثلاث فرص منتقاة لك عند الطلب، وليست قائمة أخبار عامة.</p>
                  </div>
                  {ideasRequested && (
                    <Button variant="ghost" size="sm" onClick={requestIdeas} disabled={ideasQuery.isFetching} className="gap-1.5 text-primary hover:bg-primary/10">
                      <RefreshCw className={`h-4 w-4 ${ideasQuery.isFetching ? "animate-spin" : ""}`} /> تحديث
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {!ideasRequested ? (
                    <div className="md:col-span-3">
                      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
                        <Lightbulb className="h-5 w-5 text-primary" />
                        <div>
                          <p className="text-sm font-medium">اقترح أفكارًا عند الحاجة</p>
                          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">التوليد بالذكاء الاصطناعي يستغرق وقتًا، لذلك لا يبدأ إلا بطلبك.</p>
                        </div>
                        <Button size="sm" className="gap-2" onClick={requestIdeas}>
                          <Sparkles className="h-4 w-4" /> اقترح 3 أفكار
                        </Button>
                      </div>
                    </div>
                  ) : ideasQuery.isLoading || ideasQuery.isFetching ? (
                    [0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl bg-muted sm:h-40" />)
                  ) : ideas.length > 0 ? (
                    ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} onStart={() => startFromIdea(idea)} />)
                  ) : (
                    <div className="md:col-span-3">
                      <EmptyState icon={Lightbulb} title="تعذر جلب الأفكار" text="جرّب مرة أخرى بعد قليل." />
                    </div>
                  )}
                </div>
              </section>
              <div className="grid gap-3 sm:gap-5 lg:grid-cols-2">
                <Card className="border-border shadow-none">
                  <CardHeader className="p-3 sm:p-6">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                      <span className="rounded-md bg-primary/10 p-1"><Target className="h-4 w-4 text-primary" /></span>
                      فرصة متابعة
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
                    {workspace?.followUp ? (
                      <div className="space-y-3">
                        <p className="font-medium">{workspace.followUp.title}</p>
                        <p className="text-sm leading-7 text-muted-foreground">{workspace.followUp.prompt}</p>
                        <Button variant="outline" size="sm" onClick={() => { setIdeaInput(workspace.followUp?.prompt || ""); setActiveTab("ideas"); }}>
                          طوّر المتابعة
                        </Button>
                      </div>
                    ) : (
                      <EmptyState icon={Target} title="ستظهر هنا فرصة المتابعة" text="بعد نشر مقالك الأول وبدء تفاعل القراء." />
                    )}
                  </CardContent>
                </Card>
                <Card className="border-border shadow-none">
                  <CardHeader className="p-3 sm:p-6">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                      <span className="rounded-md bg-muted p-1"><CalendarDays className="h-4 w-4 text-muted-foreground" /></span>
                      تقويم الإلهام
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1 p-3 pt-0 sm:space-y-2 sm:p-6 sm:pt-0">
                    {workspace?.calendar?.map((item) => (
                      <div key={item.id} className="flex items-center justify-between border-b border-border/60 py-2 last:border-0">
                        <span className="text-sm font-medium">{item.name}</span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground sm:text-xs">
                          {formatDistanceToNow(new Date(item.date), { addSuffix: true, locale: ar })}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="performance" className="mt-3 space-y-3 sm:space-y-5">
              <section className="grid grid-cols-[2fr_1fr_1fr] overflow-hidden rounded-[22px] bg-white shadow-[0_1px_3px_rgba(27,43,58,0.06)]" data-testid="writer-performance-kpis">
                <div className="px-4 py-4 sm:px-5">
                  <p className="m-0 text-[13px] text-[#55667A]">قراءات هذا الشهر</p>
                  <p className="m-0 text-[28px] font-bold tabular-nums text-[#1E9BE6] sm:text-[34px]">{(analytics?.comparison?.viewsThisMonth ?? workspace?.monthlyBrief?.views ?? 0).toLocaleString("en-US")}</p>
                </div>
                <div className="border-r border-[#EEF2F6] px-4 py-4 sm:px-5">
                  <p className="m-0 text-[13px] text-[#55667A]">منشورة</p>
                  <p className="m-0 text-[22px] font-bold tabular-nums text-[#1B2B3A]">{analytics?.publishedArticles ?? 0}</p>
                </div>
                <div className="border-r border-[#EEF2F6] px-4 py-4 sm:px-5">
                  <p className="m-0 text-[13px] text-[#55667A]">متابعون</p>
                  <p className="m-0 text-[22px] font-bold tabular-nums text-[#1B2B3A]">{(analytics?.followers?.count ?? 0).toLocaleString("en-US")}</p>
                </div>
              </section>
              <div className="grid gap-3 sm:gap-5 lg:grid-cols-2">
                <Card className="border-border shadow-none">
                  <CardHeader className="p-3 sm:p-6">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                      <span className="rounded-md bg-primary/10 p-1"><Users className="h-4 w-4 text-primary" /></span>
                      نبض قرائك
                    </CardTitle>
                    <CardDescription className="line-clamp-2 text-xs sm:text-sm">{workspace?.readerPulse?.message}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 p-3 pt-0 sm:space-y-4 sm:p-6 sm:pt-0">
                    <div className="grid grid-cols-2 gap-2 sm:gap-3">
                      <Metric value={workspace?.readerPulse?.commentsCount ?? 0} label="تعليق حديث" />
                      <Metric value={`${workspace?.readerPulse?.positiveShare ?? 0}%`} label="نبض إيجابي" />
                    </div>
                    {workspace?.readerPulse?.highlightedComment && (
                      <blockquote className="rounded-lg border-r-4 border-primary bg-muted/30 p-3 text-sm leading-6 sm:rounded-xl sm:p-4 sm:leading-7">
                        <p>«{workspace.readerPulse.highlightedComment.content}»</p>
                        <footer className="mt-2 text-xs text-muted-foreground">حول: {workspace.readerPulse.highlightedComment.articleTitle}</footer>
                      </blockquote>
                    )}
                  </CardContent>
                </Card>
              </div>
              <ContributorStatsRow totalViews={analytics?.totalViews ?? 0} totalLikes={analytics?.totalLikes ?? 0} totalComments={analytics?.totalComments ?? 0} totalBookmarks={analytics?.totalBookmarks ?? 0} comparison={analytics?.comparison} loading={analyticsQuery.isLoading} />
              <div className="grid gap-3 md:grid-cols-3 sm:gap-4">
                <ArticleStatusBreakdown published={analytics?.publishedArticles ?? 0} draft={analytics?.draftArticles ?? 0} pending={analytics?.pendingArticles ?? 0} needsChanges={analytics?.needsChangesArticles ?? 0} rejected={analytics?.rejectedArticles ?? 0} loading={analyticsQuery.isLoading} />
                <MonthComparisonCard comparison={analytics?.comparison ?? EMPTY_COMPARISON} loading={analyticsQuery.isLoading} />
                <BestArticleCard article={analytics?.bestArticleThisWeek ?? null} loading={analyticsQuery.isLoading} onNavigate={(id) => navigate(`/article/${id}`)} />
              </div>
              <PerformanceChart dailyStats={analytics?.dailyStats ?? []} loading={analyticsQuery.isLoading} />
              <div className="grid gap-3 lg:grid-cols-3 sm:gap-4">
                <div className="lg:col-span-2">
                  <EngagementTable articles={analytics?.topArticles ?? []} loading={analyticsQuery.isLoading} onNavigate={(id) => navigate(`/article/${id}`)} />
                </div>
                <FeaturedCommentCard comment={analytics?.featuredComment ?? null} loading={analyticsQuery.isLoading} onNavigate={(id) => navigate(`/article/${id}`)} />
              </div>
              <div className="grid gap-3 md:grid-cols-2 sm:gap-4">
                <FollowerCard count={analytics?.followers?.count ?? 0} dailyGrowth={analytics?.followers?.dailyGrowth ?? []} loading={analyticsQuery.isLoading} />
                <PublishingActivityCard lastPublishedAt={analytics?.publishingActivity?.lastPublishedAt ?? null} daysSinceLastPublished={analytics?.publishingActivity?.daysSinceLastPublished ?? null} thisWeekCount={analytics?.publishingActivity?.thisWeekCount ?? 0} thisMonthCount={analytics?.publishingActivity?.thisMonthCount ?? 0} loading={analyticsQuery.isLoading} />
              </div>
            </TabsContent>
          </Tabs>

          <aside className="flex min-w-0 flex-col gap-3" data-testid="writer-home-aside">
            <div className="hidden xl:block">
              <WriterWeeklySlotCard
                compact
                banner={scheduleQuery.data?.banner ?? null}
                onRequestChange={() => navigate("/dashboard/opinion-author/tickets?new=schedule")}
              />
            </div>
            <WriterAnnouncementsBoard compact />
            <section className="overflow-hidden rounded-[22px] bg-white shadow-[0_1px_3px_rgba(27,43,58,0.06)]" data-testid="writer-month-brief">
              <h2 className="m-0 px-4 pb-1 pt-3 text-[13px] font-medium text-[#55667A]">موجزك هذا الشهر</h2>
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-sm text-[#1B2B3A]">قراءات مقالاتك</span>
                <span className="text-2xl font-bold tabular-nums text-[#1E9BE6]">{(workspace?.monthlyBrief?.views ?? 0).toLocaleString("en-US")}</span>
              </div>
              <div className="flex items-center justify-between border-t border-[#EEF2F6] px-4 py-2.5">
                <span className="text-sm text-[#1B2B3A]">مقالات منشورة</span>
                <span className="text-[17px] font-bold tabular-nums">{workspace?.monthlyBrief?.publishedCount ?? 0}</span>
              </div>
            </section>
            <section className="rounded-[22px] bg-white px-4 pb-4 pt-3 shadow-[0_1px_3px_rgba(27,43,58,0.06)]" data-testid="writer-idea-seed">
              <label htmlFor="writer-idea-seed" className="block text-[13px] font-medium text-[#55667A]">ما الذي يشغلك اليوم؟</label>
              <Textarea
                id="writer-idea-seed"
                value={ideaInput}
                onChange={(event) => setIdeaInput(event.target.value)}
                placeholder="اكتب بذرة الفكرة…"
                className="mt-2 min-h-[64px] resize-none rounded-[14px] border-[#DCE4EC] bg-white text-[15px]"
              />
              <button
                type="button"
                onClick={runIdeaCoach}
                disabled={ideaInput.trim().length < 12 || coachMutation.isPending}
                className="mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#E6F4FD] text-sm font-semibold text-[#0B6FA8] hover:bg-[#D8EDFB] disabled:opacity-60"
              >
                {coachMutation.isPending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <WandSparkles className="h-4 w-4" />}
                تحدّث مع فكرتك
              </button>
            </section>
            <nav className="overflow-hidden rounded-[22px] bg-white shadow-[0_1px_3px_rgba(27,43,58,0.06)]" aria-label="روابط الكاتب">
              <button type="button" onClick={() => navigate("/dashboard/opinion-author/voice")} className="flex min-h-[52px] w-full items-center gap-2.5 px-4 text-sm text-[#1B2B3A] hover:bg-[#F7F9FB]">
                <span className="grid h-[30px] w-[30px] place-items-center rounded-[10px] bg-[#EEF1FE] text-[#5B5BD6]"><Mic className="h-4 w-4" /></span>
                صوتي
                <span className="mr-auto flex items-center gap-1 text-[13px] text-[#617183]">سجّل صوتك <ArrowLeft className="h-3.5 w-3.5" /></span>
              </button>
              <button type="button" onClick={() => navigate("/dashboard/opinion-author/files")} className="flex min-h-[52px] w-full items-center gap-2.5 border-t border-[#EEF2F6] px-4 text-sm text-[#1B2B3A] hover:bg-[#F7F9FB]">
                <span className="grid h-[30px] w-[30px] place-items-center rounded-[10px] bg-[#E8F6EF] text-[#13734E]"><FolderOpen className="h-4 w-4" /></span>
                ملفاتي
                <span className="mr-auto flex items-center gap-1 text-[13px] text-[#617183]">المحاضر والتعاميم <ArrowLeft className="h-3.5 w-3.5" /></span>
              </button>
            </nav>
          </aside>
          </div>
        </div>
      </div>

      <Dialog open={Boolean(reviewResult)} onOpenChange={(open) => !open && setReviewResult(null)}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto" dir="rtl">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><BrainCircuit className="h-4 w-4 text-primary sm:h-5 sm:w-5" /> قارئ سبق الأول</DialogTitle><DialogDescription>{reviewTitle} — الملاحظات اقتراحات اختيارية، وأنت صاحب النص النهائي.</DialogDescription></DialogHeader>
          {reviewResult && <ReviewResultView result={reviewResult} />}
        </DialogContent>
      </Dialog>

      <ReviewEditRequestDialog requestId={reviewRequestId} open={!!reviewRequestId} onOpenChange={(open) => !open && setReviewRequestId(null)} />
      <RequestEditDialog articleId={requestEditArticleId} open={!!requestEditArticleId} onOpenChange={(open) => !open && setRequestEditArticleId(null)} />
      {socialProposalArticle && (
        <OpinionAuthorSocialProposalDialog
          articleId={socialProposalArticle.id}
          articleTitle={socialProposalArticle.title}
          open={Boolean(socialProposalArticle)}
          onOpenChange={(open) => {
            if (!open) setSocialProposalArticle(null);
          }}
        />
      )}
    </DashboardLayout>
  );
}

function Metric({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 px-2.5 py-2 sm:rounded-xl sm:px-3">
      <p className="text-lg font-bold tabular-nums text-foreground sm:text-2xl">{value}</p>
      <p className="text-[11px] text-muted-foreground sm:text-xs">{label}</p>
    </div>
  );
}

function EmptyState({ icon: Icon, title, text }: { icon: typeof Feather; title: string; text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 text-center sm:p-6">
      <Icon className="mx-auto mb-2 h-5 w-5 text-muted-foreground" />
      <p className="text-sm font-medium sm:text-base">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{text}</p>
    </div>
  );
}

function trackingState(article: TrackingArticle) {
  if (article.status === "published") return { label: EDITORIAL_STATE_LABELS.published, description: "المقال متاح الآن للقراء.", icon: CheckCircle2, tone: "success" as const, dateLabel: "نُشر في", date: article.publishedAt };
  if (article.status === "scheduled") return { label: EDITORIAL_STATE_LABELS.scheduled, description: "اعتمدت هيئة التحرير المقال وحددت موعد جدولته للنشر.", icon: CalendarClock, tone: "info" as const, dateLabel: "موعد النشر المجدول", date: article.scheduledAt };
  if (article.status === "archived") return { label: EDITORIAL_STATE_LABELS.archived, description: "أُرشف المقال ولم يعد معروضاً للقراء.", icon: Archive, tone: "default" as const, dateLabel: "أُرشف في", date: article.updatedAt };
  if (article.reviewStatus === "rejected" || article.status === "rejected") return { label: EDITORIAL_STATE_LABELS.not_published, description: "أنهى فريق التحرير مراجعة المقال وقرر عدم نشره.", icon: CircleX, tone: "danger" as const, dateLabel: "صدر القرار في", date: article.reviewedAt || article.updatedAt };
  if (article.reviewStatus === "needs_changes") return { label: EDITORIAL_STATE_LABELS.needs_changes, description: "أعاد فريق التحرير المقال إليك لإجراء تعديلات محددة.", icon: Edit3, tone: "warning" as const, dateLabel: "وصلت الملاحظات في", date: article.reviewedAt || article.updatedAt };
  if (article.reviewStatus === "pending_review") return { label: EDITORIAL_STATE_LABELS.pending, description: "وصلت المقالة إلى هيئة التحرير، وهي الآن في انتظار المراجعة وتحديد موعد الجدولة.", icon: Clock3, tone: "default" as const, dateLabel: "تاريخ الإرسال", date: article.updatedAt };
  if (article.reviewStatus === "approved") return { label: EDITORIAL_STATE_LABELS.approved, description: "اعتمدت هيئة التحرير المقال وهو الآن بانتظار تحديد موعد النشر.", icon: FileCheck2, tone: "success" as const, dateLabel: "تم الاعتماد في", date: article.reviewedAt || article.updatedAt };
  return { label: "لم تُرسل", description: "المقال محفوظ لديك فقط، ولن تراه هيئة التحرير حتى تضغط «إرسال للمراجعة».", icon: Feather, tone: "warning" as const, dateLabel: "آخر تعديل", date: article.updatedAt };
}

const STATUS_CHIP = {
  default: "bg-[#E6F4FD] text-[#0B6FA8]",
  warning: "bg-[#FFF6E5] text-[#946000]",
  info: "bg-[#E8F6EF] text-[#13734E]",
  success: "bg-[#E8F6EF] text-[#13734E]",
  danger: "bg-[#FDECEC] text-[#BF3038]",
  muted: "bg-[#F1F3F6] text-[#55667A]",
} as const;

const ROW_PILL = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition-colors";
const ROW_PILL_BLUE = `${ROW_PILL} bg-[#E6F4FD] text-[#0B6FA8] hover:bg-[#D8EDFB]`;
const ROW_PILL_GREY = `${ROW_PILL} bg-[#F3F6F9] text-[#1B2B3A] hover:bg-[#E9EEF3]`;

/** صف مقال في «مقالاتي» (النموذج المعتمد 2026-12-16): العنوان والحالة والتاريخ، مراحل المقالة الجارية، وسطر «جديد» بآخر تنبيه. */
function WriterTrackingCard({
  article,
  pipelineStage,
  views,
  updates,
  onOpenUpdate,
  onEdit,
  onView,
  onReview,
  onSocialProposal,
  editRequests,
  onRequestEdit,
  onOpenEditRequest,
  reviewPending,
  submitPending,
  onSubmit,
}: {
  article: TrackingArticle;
  /** المقالة الجارية في المسار: تُعرض مراحلها داخل الصف */
  pipelineStage: "pending_review" | "approved" | "scheduled" | null;
  views?: number;
  /** تنبيهات غير مقروءة لهذا المقال، الأحدث أولاً */
  updates?: EditorialNotification[];
  onOpenUpdate: (notification: EditorialNotification) => void;
  onEdit: () => void;
  onView: () => void;
  onReview: () => void;
  onSocialProposal?: (article: TrackingArticle) => void;
  editRequests?: EditRequestListItem[];
  onRequestEdit?: () => void;
  onOpenEditRequest?: (id: string) => void;
  reviewPending: boolean;
  submitPending: boolean;
  onSubmit: (id: string) => void;
}) {
  const [extrasOpen, setExtrasOpen] = useState(false);
  const state = trackingState(article);
  const isInvalid = state.tone === "danger";
  const needsChanges = article.reviewStatus === "needs_changes";
  const isPlainDraft = article.status === "draft" && !article.reviewStatus;
  const chipTone = article.status === "archived" ? "muted" : state.tone;

  const isActuallyPublished =
    article.status === "published" &&
    Boolean(article.publishedAt) &&
    new Date(article.publishedAt!).getTime() <= Date.now();
  const elapsedMs = isActuallyPublished
    ? Date.now() - new Date(article.publishedAt!).getTime()
    : Infinity;
  // نفس مهلة الخادم SOCIAL_POST_OPINION_WINDOW_MS (72 ساعة).
  const isWithinSocialWindow =
    isActuallyPublished && elapsedMs >= 0 && elapsedMs <= 72 * 60 * 60 * 1000;

  const latest = updates?.[0];
  const latestStyle = latest ? editorialNotificationStyle(latest.type, latest.articleStatus) : null;
  const latestQuiet = latest ? ["archived", "rejected", "deleted"].includes(latest.type) || article.status === "archived" : false;
  const dateText = state.date
    ? format(new Date(state.date), article.status === "scheduled" ? "d MMMM، h:mm a" : "d MMMM yyyy", { locale: ar })
    : null;

  return (
    <article
      id={`writer-article-${article.id}`}
      className="relative rounded-[18px] bg-white px-4 py-3.5 shadow-[0_1px_3px_rgba(27,43,58,0.06),0_6px_18px_rgba(27,43,58,0.04)] sm:px-[18px] sm:py-4"
      data-testid={`writer-article-row-${article.id}`}
    >
      {latest ? (
        <span aria-hidden="true" className="absolute -right-[5px] top-6 h-2.5 w-2.5 rounded-full bg-[#1E9BE6] ring-[3px] ring-[#F4F7FB]" />
      ) : null}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-base font-semibold leading-relaxed text-[#1B2B3A]">{article.title || "بلا عنوان"}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#55667A]">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_CHIP[chipTone]}`}>{state.label}</span>
            {dateText ? <span title={state.dateLabel}>{dateText}</span> : null}
            {article.status === "published" && typeof views === "number" ? (
              <span className="tabular-nums">{views.toLocaleString("en-US")} قراءة</span>
            ) : null}
            {onOpenEditRequest && <EditRequestLabel items={editRequests} onOpen={onOpenEditRequest} />}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          {(isPlainDraft || needsChanges) && (
            <button type="button" onClick={onEdit} className={ROW_PILL_GREY}>
              <Edit3 className="h-4 w-4" /> تعديل
            </button>
          )}
          {isPlainDraft && (
            <button type="button" onClick={onReview} disabled={reviewPending} className={`${ROW_PILL_GREY} disabled:opacity-60`}>
              <BrainCircuit className="h-4 w-4" /> قارئ سبق الأول
            </button>
          )}
          {(isPlainDraft || needsChanges) && (
            <SubmitRevisionButton article={article} isPending={submitPending} onSubmit={onSubmit} />
          )}
          {(article.status === "published" || article.status === "scheduled") && (
            <button
              type="button"
              onClick={() => setExtrasOpen(true)}
              className={ROW_PILL_GREY}
              data-testid={`button-opinion-extras-${article.id}`}
            >
              <Quote className="h-4 w-4" /> الجملة والتصويت
            </button>
          )}
          {article.status === "published" && (
            <>
              {isWithinSocialWindow && !article.socialPostLive && onSocialProposal && (
                <button
                  type="button"
                  onClick={() => onSocialProposal(article)}
                  className={ROW_PILL_BLUE}
                  data-testid={`button-writer-social-proposal-${article.id}`}
                >
                  <Share2 className="h-4 w-4" /> مقترح تغريدة
                </button>
              )}
              {article.socialPostPending && (
                <span
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#F1F5F9] px-3 text-[13px] font-medium text-[#5B6B7B]"
                  data-testid={`status-writer-social-pending-${article.id}`}
                >
                  <Share2 className="h-4 w-4" /> تغريدتك قيد المراجعة
                </span>
              )}
              {onRequestEdit && articleAcceptsEditRequests(article) && !editRequests?.some((item) => item.status === "pending") && (
                <RequestEditButton onClick={onRequestEdit} />
              )}
              <button type="button" onClick={onView} className={ROW_PILL_GREY}>
                عرض
              </button>
            </>
          )}
        </div>
      </div>
      {pipelineStage ? <WriterPipelineSteps stage={pipelineStage} /> : null}
      {isPlainDraft && !latest ? (
        <p className="m-0 mt-3 rounded-xl bg-[#FFF6E5] px-3 py-2 text-[13px] text-[#7A4B00]">
          محفوظة عندك فقط، ولن تراها هيئة التحرير حتى ترسلها للمراجعة
        </p>
      ) : null}
      {latest && latestStyle ? (
        <button
          type="button"
          onClick={() => onOpenUpdate(latest)}
          className={`mt-3 flex min-h-10 w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-[13px] ${latestQuiet ? "bg-[#F5F7FA] text-[#55667A]" : "bg-[#E6F4FD] text-[#0B6FA8]"}`}
          data-testid={`writer-article-update-${article.id}`}
        >
          <b className="shrink-0 font-semibold">جديد:</b>
          <span className="min-w-0 flex-1">
            <span className="block truncate">
              {latestStyle.label} {formatDistanceToNow(new Date(latest.createdAt), { addSuffix: true, locale: ar })}
              {latest.reviewerNote && !isInvalid && !needsChanges ? ` · ${latest.reviewerNote}` : ""}
            </span>
            {/* المتن يحمل تفاصيل لا تظهر في غيره (مثل موعد نشر التغريدة المجدولة)، فيُعرض قبل «تم الاطلاع». */}
            {latest.body?.trim() && latest.body.trim() !== latest.reviewerNote?.trim() ? (
              <span className="mt-0.5 block line-clamp-2 text-xs opacity-90" data-testid={`writer-article-update-body-${article.id}`}>
                {latest.body.trim()}
              </span>
            ) : null}
          </span>
          {updates && updates.length > 1 ? <span className="shrink-0 text-xs">+{updates.length - 1}</span> : null}
          <span className="shrink-0 font-semibold">تم الاطلاع</span>
        </button>
      ) : null}
      {needsChanges && article.reviewNotes && <div className="mt-3"><EditorialChecklist notes={article.reviewNotes} /></div>}
      {isInvalid && (
        <div className="mt-3 rounded-xl bg-[#FDF3F3] px-3 py-2.5">
          <p className="m-0 text-xs font-semibold text-[#BF3038]">سبب عدم النشر</p>
          <p className="m-0 mt-1 text-[13px] leading-6 text-[#8F2A30]">
            {article.reviewNotes?.trim() || "لم يسجل فريق التحرير سببًا لهذا القرار. يرجى التواصل عبر الاستفسارات."}
          </p>
        </div>
      )}
      <Dialog open={extrasOpen} onOpenChange={setExtrasOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-[24px] p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>جملة المقال والتصويت</DialogTitle>
            <DialogDescription>{article.title}</DialogDescription>
          </DialogHeader>
          {extrasOpen ? <OpinionExtrasEditorPanel articleId={article.id} className="border-0" /> : null}
        </DialogContent>
      </Dialog>
    </article>
  );
}

function IdeaCard({ idea, onStart }: { idea: WriterIdea; onStart: () => void }) {
  const labels = { specialty: "قريب من صوتك", follow_up: "فرصة متابعة", timely: "توقيت مناسب" };
  return (
    <Card className="border-border bg-card shadow-none transition-colors hover:border-primary/30">
      <CardHeader className="space-y-2 p-3 sm:p-6">
        <Badge variant="outline" className="w-fit border-primary/25 bg-primary/5 text-primary">{labels[idea.kind]}</Badge>
        <CardTitle className="text-base leading-6 sm:text-lg sm:leading-7">{idea.title}</CardTitle>
        <CardDescription className="line-clamp-2 text-xs leading-5 sm:text-sm sm:leading-6">{idea.angle}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 p-3 pt-0 sm:space-y-3 sm:p-6 sm:pt-0">
        <div className="rounded-lg bg-muted/40 p-2.5 text-xs sm:p-3 sm:text-sm">
          <span className="font-medium">لماذا الآن؟ </span>{idea.whyNow}
        </div>
        <p className="text-[11px] text-muted-foreground sm:text-xs">الجمهور المتوقع: {idea.audience}</p>
        <Button variant="outline" size="sm" className="w-full gap-2" onClick={onStart}>
          طوّر هذه الفكرة <ArrowLeft className="h-4 w-4" />
        </Button>
      </CardContent>
    </Card>
  );
}

function CoachResultView({
  result,
  compact = false,
  onStartWriting,
  writingDisabled = false,
}: {
  result: CoachResult;
  compact?: boolean;
  onStartWriting?: () => void;
  writingDisabled?: boolean;
}) {
  return <div className="mt-4 space-y-4 rounded-2xl border border-primary/20 bg-primary/[0.035] p-4"><div className="flex items-center gap-2 font-semibold text-primary dark:text-primary"><Sparkles className="h-4 w-4" /> خريطة الفكرة</div>{result.reflection && <p className="text-sm leading-7">{result.reflection}</p>}<div className={`grid gap-4 ${compact ? "md:grid-cols-2" : ""}`}>{result.questions?.length ? <ResultList title="أسئلة تستحق الإجابة" items={result.questions} /> : null}{result.thesisOptions?.length ? <ResultList title="مواقف محتملة" items={result.thesisOptions} /> : null}{!compact && result.outline?.length ? <ResultList title="بناء مقترح" items={result.outline} /> : null}{!compact && result.sourcesToSeek?.length ? <ResultList title="ما الذي يحتاج تحققًا؟" items={result.sourcesToSeek} /> : null}</div>{result.counterpoint && <div className="rounded-lg border-r-4 border-primary bg-background p-3 text-sm"><span className="font-medium">الرأي المقابل: </span>{result.counterpoint}</div>}<Button size="sm" className="gap-2" disabled={writingDisabled} onClick={() => (onStartWriting ? onStartWriting() : window.location.assign("/dashboard/articles/new"))}><PenLine className="h-4 w-4" /> ابدأ مسودة بصوتك</Button></div>;
}

function ResultList({ title, items }: { title: string; items: string[] }) {
  return <div><h4 className="mb-2 text-sm font-semibold">{title}</h4><ul className="space-y-2">{items.map((item, index) => <li key={`${item}-${index}`} className="flex gap-2 text-sm leading-6 text-muted-foreground"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{item}</li>)}</ul></div>;
}

function EditorialChecklist({ notes }: { notes: string }) {
  const items = notes.split(/\n|[•؛]/).map((item) => item.trim()).filter(Boolean);
  return <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 dark:border-border dark:bg-warning/10"><p className="mb-2 text-xs font-semibold text-warning dark:text-warning">خطة ملاحظات التحرير</p><ul className="space-y-1.5">{items.map((item, index) => <li key={`${item}-${index}`} className="flex items-start gap-2 text-xs leading-5 text-warning dark:text-warning"><span className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border border-warning bg-background" />{item}</li>)}</ul></div>;
}

function StyleProfileCard({ profile, loading }: { profile?: Record<string, unknown>; loading: boolean }) {
  const traits = Array.isArray(profile?.traits) ? profile.traits.filter((item): item is string => typeof item === "string") : [];
  const guidance = Array.isArray(profile?.guidance) ? profile.guidance.filter((item): item is string => typeof item === "string") : [];
  return (
    <Card className="border-border shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="rounded-md bg-primary/10 p-1 dark:bg-primary/15 sm:rounded-lg sm:p-1.5">
            <Feather className="h-4 w-4 text-primary dark:text-primary sm:h-5 sm:w-5" />
          </span>
          بصمتك الكتابية
        </CardTitle>
        <CardDescription>ذاكرة تحترم صوتك ولا تستنسخه.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="h-32 animate-pulse rounded-xl bg-primary/10 dark:bg-primary/10" />
        ) : profile?.ready === false ? (
          <p className="text-sm text-muted-foreground">{String(profile.message || "تُبنى بعد نشر أول مقال.")}</p>
        ) : (
          <>
            <p className="text-sm leading-7">{String(profile?.signature || "صوتك يتضح أكثر مع كل مقال.")}</p>
            <div className="flex flex-wrap gap-2">
              {traits.map((trait) => (
                <Badge key={trait} variant="outline" className="border-border bg-background/70 dark:border-border">{trait}</Badge>
              ))}
            </div>
            <ResultList title="إشارات تحافظ على صوتك" items={guidance} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ReviewResultView({ result }: { result: ReviewResult }) {
  const score = Math.max(0, Math.min(100, result.overallScore ?? 0));
  return <div className="space-y-5"><div className="rounded-2xl border bg-muted/25 p-4"><div className="mb-2 flex items-center justify-between"><span className="font-semibold">جاهزية القراءة</span><span className="text-2xl font-bold text-primary">{score}%</span></div><Progress value={score} /><p className="mt-3 text-sm leading-7 text-muted-foreground">{result.summary}</p></div><div className="grid gap-3 md:grid-cols-2">{result.checks?.map((check) => <div key={check.key} className="rounded-xl border p-3"><div className="mb-2 flex items-center justify-between"><span className="text-sm font-medium">{check.label}</span><span className="text-sm font-bold">{check.score}%</span></div><Progress value={check.score} className="h-1.5" /><p className="mt-2 text-xs leading-5 text-muted-foreground">{check.note}</p></div>)}</div>{result.strengths?.length ? <ResultList title="نقاط القوة" items={result.strengths} /> : null}{result.headlineSuggestions?.length ? <ResultList title="عناوين تستحق التجربة" items={result.headlineSuggestions} /> : null}{result.sourceFlags?.length ? <ResultList title="مواضع تحتاج مصدرًا" items={result.sourceFlags} /> : null}{result.sensitiveClaims?.length ? <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 dark:bg-warning/10"><ResultList title="ادعاءات حساسة تحتاج مراجعة بشرية" items={result.sensitiveClaims} /></div> : null}</div>;
}
