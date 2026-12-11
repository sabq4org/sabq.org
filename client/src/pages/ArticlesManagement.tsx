import { useState, useEffect, useRef, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useAuth, hasAnyPermission } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest, apiUrl } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Edit, Trash2, Send, Star, Bell, Plus, Archive, Trash, GripVertical, Sparkles, Newspaper, Clock, FilePenLine, Brain, MessageCircle, Mail, ChevronLeft, ChevronRight, Camera, BarChart3, Images, Building2, Languages, Loader2, Smartphone, Share2, BookOpen, HeartPulse, Zap, UserRound, ImageOff, AlertTriangle, Eye, EyeOff, Bot, Video, Undo2, CornerUpLeft, MoreHorizontal } from "lucide-react";
import { BOT_DRAFT_READY_STATUS } from "@shared/botDrafts";
import { buildCloudflareUrl, normalizeImageSrc } from "@/lib/cdnImage";
import { SocialPublishDialog } from "@/components/social/SocialPublishDialog";
import { ViewsCount } from "@/components/ViewsCount";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useIsTouchTablet } from "@/hooks/use-touch-tablet";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import DutyRail from "@/components/dashboard/content-duty/DutyRail";
import { DashboardPageShell } from "@/components/dashboard/DashboardPageShell";
import { BreakingSwitch } from "@/components/admin/BreakingSwitch";
import { RowActions } from "@/components/admin/RowActions";
import { TranslateArticleDialog } from "@/components/admin/TranslateArticleDialog";
import { EditorialDraftReviewCue } from "@/components/admin/EditorialDraftReviewCue";
import { isAwaitingContributorRevision, isResubmittedAfterRevision } from "@/lib/articleRevision";
import { fmtSocialDateTime } from "@/components/social/socialFormat";
import { cn } from "@/lib/utils";
import { DraftLockBadge, DraftLockButton, DraftLockFilterChip, useDraftLockSummary } from "@/components/articles/DraftLockControls";
import { HeldFilterChip, PublishHoldBadge, usePendingHoldCount, usePublishHoldMap } from "@/components/articles/PublishHoldBadge";
import { ChiefReferralBoard, useChiefBoard } from "@/components/articles/ChiefReferralBoard";
import { ArchiveReasonLine, useArchiverMap } from "@/components/articles/ArchiveReasonLine";
import { TitleCheckBadge, useTitleCheckFlags } from "@/components/articles/TitleCheckBadge";
import { draftLockBlocksUser } from "@shared/draftLock";
import { EditRequestLabel, EditRequestsFilter, RequestEditButton, RequestEditDialog, ReviewEditRequestDialog, useArticleEditRequests } from "@/components/articles/ArticleEditRequests";
import { articleAcceptsEditRequests, isEditRequestOwner } from "@shared/articleEditRequests";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { displayTimeZone } from "@/lib/displayTimeZone";

type Article = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  status: string;
  reviewStatus?: string | null;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  articleType: string;
  newsType: string;
  isFeatured: boolean;
  isReading?: boolean;
  views: number;
  publishedAt: string | null;
  scheduledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  writerWeeklySlot?: {
    weekday: number;
    publishTime: string;
    nextSlot: string;
  } | null;
  isAiGeneratedThumbnail?: boolean;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  hideFromHomepage?: boolean | null;
  videoUrl?: string | null;
  isVideoTemplate?: boolean | null;
  /** من أدخل المادة فعلًا (submitterId ثم authorId) — بخلاف الإسناد الظاهر */
  enteredBy?: { id: string; firstName: string | null; lastName: string | null; email: string | null } | null;
  signals?: { notifiedAt: string | null; socialPublishedAt: string | null } | null;
  source?: string;
  sourceMetadata?: {
    type?: 'email' | 'whatsapp' | 'manual' | 'mobile' | 'bot';
    from?: string;
    senderName?: string;
    senderId?: string;
    bot?: string;
    publisherUserId?: string;
    platform?: 'ios' | 'android' | string;
    firstName?: string;
    lastName?: string;
  } | null;
  category?: {
    id: string;
    nameAr: string;
    nameEn: string;
    color?: string | null;
  } | null;
  author?: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
    profileImageUrl: string | null;
  } | null;
  publisher?: {
    id: string;
    companyName: string | null;
  } | null;
  authorId?: string | null;
  draftLockedBy?: string | null;
  draftLockedByName?: string | null;
  draftLockedAt?: string | null;
  draftLockNote?: string | null;
};

type Category = {
  id: string;
  nameAr: string;
  nameEn: string;
};

type ArticlesPage = {
  articles: Article[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

// جوال = عرض أقل من md، أو هاتف بالوضع الأفقي (شاشة لمس قصيرة الارتفاع
// يتجاوز عرضها 768 فتُعامَل خطأً كديسكتوب لو اعتمدنا على العرض وحده)
function isMobileViewport() {
  if (typeof window === "undefined") return false;
  if (window.innerWidth < 768) return true;
  return window.matchMedia("(pointer: coarse)").matches && window.innerHeight < 500;
}

function SortableRow({
  article,
  children,
  isSaving,
  disableSorting,
  highlightResubmitted,
  alert,
}: {
  article: Article;
  children: React.ReactNode;
  isSaving?: boolean;
  disableSorting?: boolean;
  highlightResubmitted?: false | "resubmitted" | "awaiting";
  /** خط أحمر على طرف الصف: عاجل، أو فات موعده */
  alert?: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: article.id, disabled: disableSorting });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 999 : 'auto',
    position: isDragging ? 'relative' as const : undefined,
  };

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={cn(
        "border-b border-border/70 border-r-[3px] border-r-transparent bg-card transition-colors hover:bg-muted/50",
        alert && "border-r-red-500 dark:border-r-red-500",
        isDragging ? "bg-primary/15 shadow-lg" : "",
        isSaving ? "opacity-70" : "",
        highlightResubmitted === "resubmitted" ? "bg-amber-50/90 dark:bg-amber-950/30 border-r-4 border-r-amber-500" : "",
        highlightResubmitted === "awaiting" ? "bg-orange-50/90 dark:bg-orange-950/30 border-r-4 border-r-orange-500" : ""
      )}
      data-testid={`row-article-${article.id}`}
    >
      <td 
        className={cn("hidden md:table-cell w-9 py-3 px-1 text-center", !disableSorting && "cursor-grab active:cursor-grabbing touch-none select-none")}
        {...attributes} 
        {...listeners}
      >
        {!disableSorting && <GripVertical
          className={`h-4 w-4 mx-auto ${isDragging ? 'text-primary' : 'text-muted-foreground'} ${isSaving ? 'animate-pulse' : ''}`} 
          data-testid={`drag-handle-${article.id}`} 
        />}
      </td>
      {children}
    </tr>
  );
}

const TYPE_CHIP: Record<string, { label: string; tone: string; icon?: typeof Camera }> = {
  news: {
    label: "خبر",
    tone: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/45 dark:text-sky-200",
  },
  opinion: {
    label: "رأي",
    tone: "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/45 dark:text-violet-200",
  },
  analysis: {
    label: "تحليل",
    tone: "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/45 dark:text-indigo-200",
  },
  column: {
    label: "عمود",
    tone: "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800 dark:border-fuchsia-800 dark:bg-fuchsia-950/45 dark:text-fuchsia-200",
  },
  weekly_photos: {
    label: "صور",
    tone: "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/45 dark:text-orange-200",
    icon: Camera,
  },
  infographic: {
    label: "إنفوجرافيك",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/45 dark:text-emerald-200",
    icon: BarChart3,
  },
};

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"] as const;

function parseArticleDate(value: string | Date | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function riyadhParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: displayTimeZone(),
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const monthIndex = Number(get("month")) - 1;
  const suffix = /^a/i.test(get("dayPeriod")) ? "ص" : "م";
  const day = String(Number(get("day")));
  return {
    dayKey: `${get("year")}-${get("month").padStart(2, "0")}-${get("day").padStart(2, "0")}`,
    year: get("year"),
    day,
    monthName: AR_MONTHS[monthIndex] ?? get("month"),
    clock: `${get("hour")}:${get("minute")} ${suffix}`,
  };
}

function shiftDayKey(key: string, days: number) {
  const [year, month, day] = key.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function riyadhWireLabel(date: Date, now = new Date()) {
  const current = riyadhParts(date);
  const today = riyadhParts(now);
  const full = `${current.day} ${current.monthName} ${current.year}، ${current.clock}`;
  const iso = date.toISOString();
  if (current.dayKey === today.dayKey) return { label: current.clock, full, iso };
  if (current.dayKey === shiftDayKey(today.dayKey, -1)) return { label: `أمس ${current.clock}`, full, iso };
  if (current.year === today.year) return { label: `${current.day} ${current.monthName}، ${current.clock}`, full, iso };
  return { label: full, full, iso };
}

function wireMoment(article: Article, desktop: boolean) {
  const id = desktop ? "desktop" : "mobile";
  if (article.status === "scheduled") {
    const when = parseArticleDate(article.scheduledAt);
    if (!when) return {
      label: "غير محدد",
      full: "هذه المادة مجدولة بلا موعد نشر صالح",
      iso: undefined,
      prefix: "موعد النشر",
      testId: `scheduled-label-${id === "desktop" ? "desktop-" : ""}${article.id}`,
    };
    return {
      ...riyadhWireLabel(when),
      prefix: "موعد النشر",
      testId: `scheduled-label-${id === "desktop" ? "desktop-" : ""}${article.id}`,
    };
  }
  if (article.status === BOT_DRAFT_READY_STATUS) {
    const saved = parseArticleDate(article.updatedAt) ?? parseArticleDate(article.createdAt);
    if (!saved) return null;
    return {
      ...riyadhWireLabel(saved),
      prefix: "جاهزة",
      testId: `ready-date-${id === "desktop" ? "desktop-" : ""}${article.id}`,
    };
  }
  if (article.status === "draft") {
    const weeklyAt = article.articleType === "opinion"
      ? article.scheduledAt || article.writerWeeklySlot?.nextSlot || null
      : null;
    const weekly = parseArticleDate(weeklyAt);
    if (weekly) {
      const when = riyadhWireLabel(weekly);
      const parts = riyadhParts(weekly);
      const compactLabel = `${parts.day} ${parts.monthName}، ${parts.clock}`;
      return {
        label: desktop && parts.year === riyadhParts(new Date()).year ? compactLabel : when.full,
        full: when.full,
        iso: when.iso,
        prefix: "موعد الكاتب",
        testId: `weekly-slot-${id === "desktop" ? "desktop-" : ""}${article.id}`,
      };
    }
    if (article.articleType === "opinion") {
      return {
        label: "غير محدد",
        full: "لم يُحدد موعد نشر لهذا الكاتب",
        iso: undefined,
        prefix: "موعد الكاتب",
        testId: `weekly-slot-${id === "desktop" ? "desktop-" : ""}${article.id}`,
      };
    }
    const created = parseArticleDate(article.createdAt);
    if (!created) return null;
    return {
      ...riyadhWireLabel(created),
      prefix: "حُفظت",
      testId: `draft-date-${id === "desktop" ? "desktop-" : ""}${article.id}`,
    };
  }
  if (article.status === "published") {
    const published = parseArticleDate(article.publishedAt);
    if (!published) return null;
    return {
      ...riyadhWireLabel(published),
      prefix: "نُشر",
      testId: `published-date-${id === "desktop" ? "desktop-" : ""}${article.id}`,
    };
  }
  return null;
}

function personName(article: Article) {
  const meta = article.sourceMetadata;
  if (meta?.firstName || meta?.lastName) return `${meta.firstName || ""} ${meta.lastName || ""}`.trim();
  if (meta?.senderName) return meta.senderName;
  if (article.author?.firstName && article.author?.lastName) return `${article.author.firstName} ${article.author.lastName}`;
  return article.author?.firstName || article.author?.email || "المحرر";
}

function userName(user: { firstName?: string | null; lastName?: string | null; email?: string | null } | null | undefined) {
  if (!user) return null;
  const name = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
  return name || user.email || null;
}

/** الحساب الافتراضي للإسناد الظاهر — لا يفيد تكراره في كل صف */
const DEFAULT_BYLINE = "صحيفة سبق";

/**
 * من أضاف المادة إلى النظام: البريد الذكي، واتساب، بوت، تطبيق المراسل، وكالة،
 * أو اسم الموظف. لمقالات الرأي يبقى الكاتب أولًا ومن أدخلها ثانيًا.
 */
function wireAttribution(article: Article) {
  const meta = article.sourceMetadata as (Article["sourceMetadata"] & { bot?: string }) | null | undefined;
  const staff = userName(article.enteredBy);
  const agencyName = article.publisher?.companyName || null;

  if (article.source === "email" || article.source === "url") {
    const name = meta?.senderName || meta?.from || null;
    return {
      prefix: "البريد الذكي",
      name,
      channel: "بريد",
      title: `البريد الذكي${name ? `: ${name}` : ""}`,
      testId: "badge-source-email",
      incoming: true,
      Icon: Mail,
      enteredBy: null as string | null,
      badgeTone: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200",
      iconTone: "text-sky-600 dark:text-sky-400",
      botName: null as string | null,
      personalPublisher: null as string | null,
      agencyName,
      sourceGroup: "email" as const,
    };
  }
  if (article.source === "whatsapp") {
    const name = meta?.senderName || meta?.from || null;
    return {
      prefix: "واتساب",
      name,
      channel: "واتساب",
      title: `واتساب${name ? `: ${name}` : ""}`,
      testId: "badge-source-whatsapp",
      incoming: true,
      Icon: MessageCircle,
      enteredBy: null as string | null,
      badgeTone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200",
      iconTone: "text-emerald-600 dark:text-emerald-400",
      botName: null as string | null,
      personalPublisher: null as string | null,
      agencyName,
      sourceGroup: "whatsapp" as const,
    };
  }
  if (article.source === "bot") {
    const bot = meta?.publisherUserId ? "نشر سبق" : meta?.bot || "نشر سبق";
    // The personal publisher identity is authoritative in sourceMetadata. Do not
    // infer it from the institutional byline or fall back to the user's email.
    const personalPublisher = meta?.publisherUserId && article.enteredBy?.id === meta.publisherUserId
      ? `${article.enteredBy.firstName ?? ""} ${article.enteredBy.lastName ?? ""}`.trim() || null
      : null;
    const botName = `«${bot}»`;
    return {
      prefix: "بوت",
      name: `${botName}${personalPublisher ? ` · ${personalPublisher}` : ""}`,
      channel: "بوت",
      title: `أضافه البوت ${botName}${personalPublisher ? ` · ${personalPublisher}` : ""}`,
      testId: "badge-source-bot",
      incoming: true,
      Icon: Bot,
      enteredBy: null as string | null,
      badgeTone: "border-indigo-500/30 bg-indigo-500/10 text-indigo-900 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200",
      iconTone: "text-indigo-600 dark:text-indigo-400",
      botName,
      personalPublisher,
      agencyName,
      sourceGroup: "bot" as const,
    };
  }
  if (article.source === "ai") {
    return {
      prefix: "مولّد آليًا",
      name: staff,
      channel: "آلي",
      title: `مولّد بالذكاء الاصطناعي${staff ? ` · ${staff}` : ""}`,
      testId: "badge-source-ai",
      incoming: true,
      Icon: Sparkles,
      enteredBy: null as string | null,
      badgeTone: "border-purple-500/30 bg-purple-500/10 text-purple-800 dark:border-purple-500/35 dark:bg-purple-500/15 dark:text-purple-200",
      iconTone: "text-purple-600 dark:text-purple-400",
      botName: null as string | null,
      personalPublisher: null as string | null,
      agencyName,
      sourceGroup: "ai" as const,
    };
  }
  if (article.source === "ios-app" || article.source === "android-app") {
    const name = personName(article);
    const android = article.source === "android-app";
    return {
      prefix: "المراسل",
      name,
      channel: android ? "أندرويد" : "iOS",
      title: `${android ? "تطبيق Android" : "تطبيق iOS"}: ${name}`,
      testId: android ? "badge-source-android" : "badge-source-ios",
      incoming: true,
      Icon: Smartphone,
      enteredBy: null as string | null,
      badgeTone: "border-blue-500/30 bg-blue-500/10 text-blue-800 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-200",
      iconTone: "text-blue-600 dark:text-blue-400",
      botName: null as string | null,
      personalPublisher: null as string | null,
      agencyName,
      sourceGroup: "mobile" as const,
    };
  }
  if (article.publisher?.companyName) {
    const name = article.publisher.companyName;
    return {
      prefix: "الوكالة",
      name,
      channel: "وكالة",
      title: `وكالة: ${name}`,
      testId: "badge-source-publisher",
      incoming: true,
      Icon: Building2,
      enteredBy: null as string | null,
      badgeTone: "border-teal-500/30 bg-teal-500/10 text-teal-800 dark:border-teal-500/35 dark:bg-teal-500/15 dark:text-teal-200",
      iconTone: "text-teal-600 dark:text-teal-400",
      botName: null as string | null,
      personalPublisher: null as string | null,
      agencyName: null as string | null,
      sourceGroup: "publisher" as const,
    };
  }
  const byline = personName(article);
  if (article.articleType === "opinion") {
    return {
      prefix: "الكاتب",
      name: byline,
      channel: null as string | null,
      title: `الكاتب: ${byline}${staff && staff !== byline ? ` · أدخله ${staff}` : ""}`,
      testId: "badge-source-manual",
      incoming: false,
      Icon: FilePenLine,
      enteredBy: staff && staff !== byline ? staff : null,
      badgeTone: "border-violet-500/25 bg-violet-500/10 text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200",
      iconTone: "text-violet-600 dark:text-violet-400",
      botName: null as string | null,
      personalPublisher: null as string | null,
      agencyName: null as string | null,
      sourceGroup: "manual" as const,
    };
  }
  const name = staff || byline;
  return {
    prefix: "أضافه",
    name,
    channel: null as string | null,
    title: `أضافه: ${name}${byline && byline !== name ? ` · باسم ${byline}` : ""}`,
    testId: "badge-source-manual",
    incoming: false,
    Icon: UserRound,
    // الإسناد الظاهر إن اختلف عن الموظف ولم يكن الحساب الافتراضي
    enteredBy: null as string | null,
    byline: byline && byline !== name && byline !== DEFAULT_BYLINE ? byline : null,
    badgeTone: "border-border/80 bg-muted/50 text-foreground/85",
    iconTone: "text-muted-foreground",
    botName: null as string | null,
    personalPublisher: null as string | null,
    agencyName: null as string | null,
    sourceGroup: "manual" as const,
  };
}

function SourceAttributionBadge({
  who,
  compact = false,
}: {
  who: ReturnType<typeof wireAttribution>;
  compact?: boolean;
}) {
  const WhoIcon = who.Icon ?? UserRound;
  return (
    <>
      <span
        data-testid={who.testId}
        title={who.title}
        className={cn(
          "inline-flex min-w-0 max-w-full items-center gap-1 rounded-[5px] border px-1.5 font-medium transition-colors",
          compact ? "text-[11px] leading-5" : "min-h-6 px-2 py-0.5 text-xs leading-5",
          who.badgeTone,
        )}
      >
        <WhoIcon className={cn("h-3 w-3 shrink-0", who.iconTone)} aria-hidden="true" />
        <span className="shrink-0 opacity-85">{who.prefix}</span>
        {who.botName ? (
          <>
            <span className="shrink-0 font-bold">{who.botName}</span>
            {who.personalPublisher ? (
              <span className="inline-flex min-w-0 items-center gap-1 rounded-[4px] border border-teal-500/35 bg-teal-500/15 px-1.5 text-[10.5px] font-bold leading-4 text-teal-900 dark:text-teal-200">
                <Building2 className="h-2.5 w-2.5 shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <span className="truncate">{" · "}{who.personalPublisher}</span>
              </span>
            ) : null}
          </>
        ) : who.name ? (
          <span className="truncate font-semibold">{who.name}</span>
        ) : null}
        {who.channel === "iOS" || who.channel === "أندرويد" ? (
          <span className="shrink-0 font-semibold opacity-90">· {who.channel}</span>
        ) : null}
      </span>
      {who.agencyName ? (
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-teal-500/30 bg-teal-500/10 px-1.5 font-semibold text-teal-800 dark:border-teal-500/35 dark:bg-teal-500/15 dark:text-teal-200",
            compact ? "text-[11px] leading-5" : "min-h-6 px-2 py-0.5 text-xs leading-5",
          )}
          title={`الناشر: ${who.agencyName}`}
        >
          <Building2 className="h-3 w-3 shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />
          <span className="truncate">الناشر: {who.agencyName}</span>
        </span>
      ) : null}
    </>
  );
}

/** ملصقات حالة المادة في سطر البيانات */
function articleFlags(article: Article) {
  const flags: { key: string; label: string; tone: string; Icon: typeof Star; title?: string }[] = [];
  const album = (article as { albumImages?: unknown[] }).albumImages?.length
    || (article as { mediaAssetsCount?: number }).mediaAssetsCount
    || 0;
  const aiImage = Boolean(article.isAiGeneratedThumbnail || (article as { isAiGeneratedImage?: boolean }).isAiGeneratedImage);
  const noImage = !article.thumbnailUrl && !article.imageUrl && article.articleType === "news" && article.status !== "archived";
  if (article.isFeatured) flags.push({ key: "featured", label: "مميّز", tone: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300", Icon: Star });
  if (article.isReading) flags.push({ key: "reading", label: "قراءة", tone: "bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300", Icon: BookOpen });
  if (album) flags.push({ key: "album", label: `ألبوم ${album} صور`, tone: "bg-muted text-foreground/75", Icon: Images, title: "يحتوي على ألبوم صور" });
  if (article.videoUrl || article.isVideoTemplate) flags.push({ key: "video", label: "فيديو", tone: "bg-muted text-foreground/75", Icon: Video });
  if (noImage) flags.push({ key: "no-image", label: "بلا صورة", tone: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300", Icon: AlertTriangle });
  if (aiImage) flags.push({ key: "ai-image", label: "صورة مولّدة", tone: "bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300", Icon: Brain, title: "صورة مولّدة بالذكاء الاصطناعي" });
  if (article.hideFromHomepage) flags.push({ key: "hidden", label: "مخفي من الرئيسية", tone: "bg-muted text-foreground/75", Icon: EyeOff });
  return flags;
}

function ArticleFlags({ article, omit = [] }: { article: Article; omit?: string[] }) {
  // بطاقة الجوال تعرض «مميّز» و«قراءة» في شارات مستقلة، فتُستثنى هنا منعًا للتكرار
  const flags = articleFlags(article).filter((flag) => !omit.includes(flag.key));
  if (!flags.length) return null;
  return (
    <>
      {flags.map((flag) => (
        <span
          key={flag.key}
          title={flag.title ?? flag.label}
          className={cn("inline-flex shrink-0 items-center gap-1 rounded-[5px] px-1.5 text-[11px] font-medium leading-5", flag.tone)}
          data-testid={`flag-${flag.key}-${article.id}`}
        >
          <flag.Icon className={cn("h-3 w-3", flag.key === "featured" && "fill-current")} aria-hidden="true" />
          {flag.label}
        </span>
      ))}
    </>
  );
}

function ArticleWireRow({
  article,
  desktop,
  onTitleClick,
  editorView = true,
}: {
  article: Article;
  desktop: boolean;
  onTitleClick?: () => void;
  /** ملصق «مخفي من الرئيسية» قرار تحريري يظهر للمحررين فقط. */
  editorView?: boolean;
}) {
  const moment = wireMoment(article, desktop);
  const who = wireAttribution(article);
  const type = TYPE_CHIP[article.articleType] ?? {
    label: "مادة",
    tone: "border-border bg-muted/50 text-foreground/80",
  };
  const categoryName = article.category?.nameAr;
  const categoryColor = article.category?.color && /^#([0-9a-fA-F]{6})$/.test(article.category.color)
    ? article.category.color
    : null;
  const aiImage = Boolean(article.isAiGeneratedThumbnail || (article as { isAiGeneratedImage?: boolean }).isAiGeneratedImage);
  const momentTone = article.status === "scheduled"
    ? "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/45 dark:text-sky-200"
    : article.status === BOT_DRAFT_READY_STATUS
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/45 dark:text-emerald-200"
    : article.status === "draft" && article.articleType === "opinion"
      ? "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/45 dark:text-violet-200"
      : article.status === "draft"
        ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/45 dark:text-amber-200"
        : "border-border/80 bg-muted/45 text-foreground/85";
  const momentClass = cn(
    "inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-md border px-2 py-0.5 leading-5",
    article.status === "scheduled" ? "px-2.5 py-1 text-[13px] font-bold" : "text-xs",
    momentTone,
  );
  const momentContent = moment && (
    <>
      <Clock className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
      <span className="shrink-0 font-semibold">{moment.prefix}</span>
      <span className="tabular-nums font-medium">{moment.label}</span>
    </>
  );
  const categoryChip = categoryName ? (
    <span className="inline-flex min-h-6 shrink-0 items-center gap-1.5 rounded-md border border-border/80 bg-muted/40 px-2 py-0.5 text-xs font-medium leading-5 text-foreground/85">
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: categoryColor ?? "currentColor" }}
        aria-hidden="true"
      />
      {categoryName}
    </span>
  ) : null;

  return (
    <div className="min-w-0">
      <div className="flex items-start gap-1.5 sm:gap-2">
        <span className={cn("mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold leading-5", type.tone)}>
          {type.icon ? <type.icon className="h-3 w-3" aria-hidden="true" /> : null}
          {type.label}
        </span>
        {article.status === BOT_DRAFT_READY_STATUS ? (
          <span className="mt-0.5 shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold leading-5 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200" data-testid={`badge-ready-mobile-${article.id}`}>
            جاهز للنشر
          </span>
        ) : null}
        <h3
          title={article.title}
          onClick={onTitleClick}
          className={cn(
            "min-w-0 flex-1 text-[14px] sm:text-[15px] font-bold leading-snug text-foreground",
            desktop ? "truncate" : "line-clamp-3",
            onTitleClick && "cursor-pointer hover:text-primary transition-colors",
          )}
        >
          {article.title}
        </h3>
        {desktop && aiImage ? (
          <span title="صورة مولّدة بالذكاء الاصطناعي" data-testid={`badge-ai-image-${article.id}`}>
            <Brain className="mt-0.5 h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />
          </span>
        ) : null}
        <EditorialDraftReviewCue
          article={article}
          layout="inline"
          testId={`badge-review-${desktop ? "desktop" : "mobile"}-${article.id}`}
        />
      </div>
      <div className={cn("mt-2 flex min-w-0 items-center gap-1.5", desktop ? "flex-nowrap" : "flex-wrap")}>
        {moment?.iso ? (
          <time
            dateTime={moment.iso}
            title={moment.full}
            data-testid={moment.testId}
            className={momentClass}
          >
            {momentContent}
          </time>
        ) : moment ? (
          <span title={moment.full} data-testid={moment.testId} className={momentClass}>
            {momentContent}
          </span>
        ) : null}
        <SourceAttributionBadge who={who} />
        {categoryChip}
        {!desktop ? <ArticleFlags article={article} omit={editorView ? ["featured", "reading"] : ["featured", "reading", "hidden"]} /> : null}
      </div>
    </div>
  );
}

// ── صف القائمة على الديسكتوب: عمود وقت بارز، صورة مصغرة، سطر بيانات هادئ ──

const AR_WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] as const;
const HOUR_MS = 60 * 60 * 1000;
const STALE_DRAFT_MS = 24 * HOUR_MS;

function weekdayOfKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** مدة قصيرة بالعربية: «5 د»، «2س 15د»، «يومين» */
function shortSpan(ms: number) {
  const minutes = Math.max(0, Math.round(Math.abs(ms) / 60_000));
  if (minutes < 1) return "لحظات";
  if (minutes < 60) return `${minutes} د`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest ? `${hours}س ${rest}د` : `${hours} س`;
  }
  const days = Math.round(hours / 24);
  return days === 1 ? "يوم" : days === 2 ? "يومين" : `${days} أيام`;
}

/** تسمية الوقت داخل العمود: الساعة وحدها لليوم، واليوم والساعة لما سواه */
function deskClock(date: Date, now: Date) {
  const current = riyadhParts(date);
  const today = riyadhParts(now);
  if (current.dayKey === today.dayKey) return current.clock;
  if (current.dayKey === shiftDayKey(today.dayKey, -1)) return `أمس ${current.clock}`;
  if (current.dayKey === shiftDayKey(today.dayKey, 1)) return `غدًا ${current.clock}`;
  const diffDays = Math.abs(date.getTime() - now.getTime()) / (24 * HOUR_MS);
  if (diffDays < 6.5) return `${AR_WEEKDAYS[weekdayOfKey(current.dayKey)]} ${current.clock}`;
  return current.year === today.year
    ? `${current.day} ${current.monthName}، ${current.clock}`
    : `${current.day} ${current.monthName} ${current.year}`;
}

type DeskTone = "neutral" | "sky" | "violet" | "amber" | "red";
type DeskMoment = {
  kicker: string;
  clock: string;
  sub: string | null;
  tone: DeskTone;
  subTone?: DeskTone;
  iso?: string;
  full: string;
  testId: string;
  /** فات الموعد — يُعلَّم الصف بخط أحمر */
  overdue?: boolean;
};

function deskMoment(article: Article, now: Date): DeskMoment | null {
  const id = article.id;
  if (article.status === "scheduled") {
    const when = parseArticleDate(article.scheduledAt);
    const testId = `scheduled-label-desktop-${id}`;
    if (!when) return { kicker: "موعد النشر", clock: "غير محدد", sub: "بلا موعد صالح", tone: "amber", full: "هذه المادة مجدولة بلا موعد نشر صالح", testId };
    const diff = when.getTime() - now.getTime();
    const base = { clock: deskClock(when, now), iso: when.toISOString(), full: riyadhWireLabel(when, now).full, testId };
    return diff <= 0
      ? { ...base, kicker: "فات الموعد", sub: `منذ ${shortSpan(diff)}`, tone: "red", subTone: "red", overdue: true }
      : { ...base, kicker: "موعد النشر", sub: `بعد ${shortSpan(diff)}`, tone: "sky" };
  }
  if (article.status === "draft" && article.articleType === "opinion") {
    const slot = parseArticleDate(article.scheduledAt || article.writerWeeklySlot?.nextSlot || null);
    const testId = `weekly-slot-desktop-${id}`;
    if (!slot) return { kicker: "موعد الكاتب", clock: "غير محدد", sub: "حدّده من لوحة الكتّاب", tone: "amber", full: "لم يُحدد موعد نشر لهذا الكاتب", testId };
    const diff = slot.getTime() - now.getTime();
    const base = { clock: deskClock(slot, now), iso: slot.toISOString(), full: riyadhWireLabel(slot, now).full, testId };
    return diff <= 0
      ? { ...base, kicker: "فات موعد الكاتب", sub: `منذ ${shortSpan(diff)}`, tone: "red", subTone: "red", overdue: true }
      : { ...base, kicker: "موعد الكاتب", sub: `بعد ${shortSpan(diff)}`, tone: "violet" };
  }
  if (article.status === BOT_DRAFT_READY_STATUS) {
    const saved = parseArticleDate(article.updatedAt) ?? parseArticleDate(article.createdAt);
    if (!saved) return null;
    return {
      kicker: "جاهزة",
      clock: deskClock(saved, now),
      sub: "بانتظار النشر",
      tone: "neutral",
      iso: saved.toISOString(),
      full: riyadhWireLabel(saved, now).full,
      testId: `ready-date-desktop-${id}`,
    };
  }
  if (article.status === "draft") {
    const saved = parseArticleDate(article.updatedAt) ?? parseArticleDate(article.createdAt);
    if (!saved) return null;
    const age = now.getTime() - saved.getTime();
    return {
      kicker: "حُفظت",
      clock: deskClock(saved, now),
      sub: age > STALE_DRAFT_MS ? `راكدة ${shortSpan(age)}` : `قبل ${shortSpan(age)}`,
      subTone: age > STALE_DRAFT_MS ? "amber" : undefined,
      tone: "neutral",
      iso: saved.toISOString(),
      full: riyadhWireLabel(saved, now).full,
      testId: `draft-date-desktop-${id}`,
    };
  }
  if (article.status === "published") {
    const published = parseArticleDate(article.publishedAt);
    if (!published) return null;
    const age = now.getTime() - published.getTime();
    return {
      kicker: "نُشر",
      clock: deskClock(published, now),
      sub: age < 24 * HOUR_MS ? `قبل ${shortSpan(age)}` : null,
      tone: "neutral",
      iso: published.toISOString(),
      full: riyadhWireLabel(published, now).full,
      testId: `published-date-desktop-${id}`,
    };
  }
  if (article.status === "archived") {
    const archived = parseArticleDate(article.updatedAt);
    if (!archived) return null;
    return { kicker: "أُرشفت", clock: deskClock(archived, now), sub: null, tone: "neutral", iso: archived.toISOString(), full: riyadhWireLabel(archived, now).full, testId: `archived-date-desktop-${id}` };
  }
  return null;
}

const DESK_TONE: Record<DeskTone, string> = {
  neutral: "text-foreground",
  sky: "text-sky-700 dark:text-sky-300",
  violet: "text-violet-700 dark:text-violet-300",
  amber: "text-amber-700 dark:text-amber-300",
  red: "text-red-600 dark:text-red-400",
};

function DeskTimeCell({ moment }: { moment: DeskMoment | null }) {
  if (!moment) return <span className="text-xs text-muted-foreground">—</span>;
  const tone = DESK_TONE[moment.tone];
  // موعد النشر/فات الموعد (المجدولة): مربع وقت بارز بخط كبير — الجدولة تُراجَع بالأوقات
  const isSchedule = moment.kicker === "موعد النشر" || moment.kicker === "فات الموعد";
  const boxClass = isSchedule
    ? moment.overdue
      ? "rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 dark:border-red-800 dark:bg-red-950/40"
      : "rounded-lg border border-sky-200 bg-sky-50 px-2 py-1.5 dark:border-sky-800 dark:bg-sky-950/45"
    : "";
  const body = (
    <>
      <span className={cn("flex items-center gap-1 text-[11px] font-medium leading-4", moment.tone === "neutral" ? "text-muted-foreground" : tone)}>
        <Clock className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
        {moment.kicker}
      </span>
      <span className={cn("block font-bold leading-5 tabular-nums", isSchedule ? "text-[17px] font-extrabold leading-6" : "text-[13.5px]", tone)}>{moment.clock}</span>
      {moment.sub ? (
        <span className={cn("block text-[11px] leading-4 tabular-nums", moment.subTone ? DESK_TONE[moment.subTone] : "text-muted-foreground")}>{moment.sub}</span>
      ) : null}
    </>
  );
  return moment.iso ? (
    <time dateTime={moment.iso} title={moment.full} data-testid={moment.testId} className={cn("block", boxClass)}>{body}</time>
  ) : (
    <span title={moment.full} data-testid={moment.testId} className={cn("block", boxClass)}>{body}</span>
  );
}

function DeskThumb({ article }: { article: Article }) {
  const src = article.thumbnailUrl || article.imageUrl;
  if (!src) {
    return (
      <div className="grid h-[44px] w-16 place-items-center rounded-lg border border-dashed border-border bg-muted/30 text-muted-foreground" title="بلا صورة">
        <ImageOff className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={buildCloudflareUrl(normalizeImageSrc(src), { width: 128, height: 84, quality: 70 })}
      alt=""
      loading="lazy"
      decoding="async"
      className="h-[44px] w-16 rounded-lg border border-border/50 bg-muted object-cover shadow-2xs"
      data-testid={`thumb-article-${article.id}`}
    />
  );
}

function ArticleDeskMain({
  article,
  onTitleClick,
  editorView = true,
}: {
  article: Article;
  onTitleClick?: () => void;
  editorView?: boolean;
}) {
  const who = wireAttribution(article);
  const type = article.articleType && article.articleType !== "news" ? TYPE_CHIP[article.articleType] : null;
  const isBreaking = article.newsType === "breaking";
  const categoryName = article.category?.nameAr;
  const categoryColor = article.category?.color && /^#([0-9a-fA-F]{6})$/.test(article.category.color)
    ? article.category.color
    : null;

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-start gap-1.5 [&>span]:mt-0.5">
        {isBreaking ? (
          <span className="shrink-0 rounded-[5px] bg-red-50 px-1.5 text-[11px] font-bold leading-5 text-red-700 dark:bg-red-950/50 dark:text-red-300">عاجل</span>
        ) : null}
        {type ? (
          <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-[5px] border px-1.5 text-[11px] font-bold leading-5", type.tone)}>
            {type.icon ? <type.icon className="h-3 w-3" aria-hidden="true" /> : null}
            {type.label}
          </span>
        ) : null}
        {article.status === BOT_DRAFT_READY_STATUS ? (
          <span className="shrink-0 rounded-[5px] bg-emerald-50 px-1.5 text-[11px] font-bold leading-5 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200" data-testid={`badge-ready-${article.id}`}>
            جاهز للنشر
          </span>
        ) : null}
        <h3
          title={article.title}
          onClick={onTitleClick}
          className={cn(
            "min-w-0 flex-1 line-clamp-2 text-[14.5px] font-semibold leading-6 text-foreground",
            onTitleClick && "cursor-pointer hover:text-primary transition-colors",
          )}
        >
          {article.title}
        </h3>
        <EditorialDraftReviewCue article={article} layout="inline" testId={`badge-review-desktop-${article.id}`} />
      </div>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
        {categoryName ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] border border-border/80 bg-muted/45 px-1.5 text-[11px] font-medium leading-5 text-foreground/85">
            <span className="h-[7px] w-[7px] rounded-full" style={{ backgroundColor: categoryColor ?? "currentColor" }} aria-hidden="true" />
            {categoryName}
          </span>
        ) : null}
        <SourceAttributionBadge who={who} compact />
        {who.enteredBy ? (
          <span className="inline-flex min-w-0 shrink items-center gap-1 rounded-[5px] bg-muted/40 px-1.5 text-[11px] leading-5" data-testid={`entered-by-${article.id}`}>
            <span className="shrink-0">· أدخله</span>
            <span className="truncate font-medium text-foreground/80">{who.enteredBy}</span>
          </span>
        ) : null}
        {"byline" in who && who.byline ? (
          <span className="inline-flex min-w-0 shrink items-center gap-1 rounded-[5px] bg-muted/40 px-1.5 text-[11px] leading-5" data-testid={`byline-${article.id}`}>
            <span className="shrink-0">· باسم</span>
            <span className="truncate font-medium text-foreground/80">{who.byline}</span>
          </span>
        ) : null}
        <ArticleFlags article={article} omit={editorView ? [] : ["hidden"]} />
      </div>
    </div>
  );
}

/** تلميح حالة الإجراء من signals — نفس صيغة RowActions («أُرسل إشعار · الوقت»). */
function signalDoneLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString("ar-SA-u-nu-latn", { timeZone: displayTimeZone(), day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
}

function DeskViewsCell({ article, now }: { article: Article; now: Date }) {
  if (article.status !== "published") return null;
  const views = Number(article.views) || 0;
  const published = parseArticleDate(article.publishedAt);
  const hours = published ? (now.getTime() - published.getTime()) / HOUR_MS : 0;
  const perHour = hours >= 1 && hours <= 48 && views > 0 ? Math.round(views / hours) : null;
  return (
    <div className="text-center tabular-nums" data-testid={`views-article-${article.id}`}>
      <span className="block text-sm font-semibold">{views.toLocaleString("en-US")}</span>
      {perHour !== null ? (
        <span className="block text-[11px] text-muted-foreground" title="متوسط القراءات في الساعة منذ النشر">{perHour.toLocaleString("en-US")} بالساعة</span>
      ) : null}
    </div>
  );
}

type DeskListItem =
  | { kind: "group"; key: string; label: string; tone?: DeskTone }
  | { kind: "article"; article: Article };

function deskDayLabel(key: string, todayKey: string) {
  const [year, month, day] = key.split("-").map(Number);
  const [todayYear] = todayKey.split("-").map(Number);
  const date = `${AR_WEEKDAYS[weekdayOfKey(key)]} ${day} ${AR_MONTHS[month - 1] ?? month}${year !== todayYear ? ` ${year}` : ""}`;
  if (key === todayKey) return `اليوم · ${date}`;
  if (key === shiftDayKey(todayKey, -1)) return `أمس · ${date}`;
  if (key === shiftDayKey(todayKey, 1)) return `غدًا · ${date}`;
  return date;
}

/** يقسم الصفحة الحالية إلى مجموعات: باليوم للمنشور والمجدول، وبالنوع للمسودات. */
function buildDeskList(articles: Article[], status: string, now: Date): DeskListItem[] {
  const todayKey = riyadhParts(now).dayKey;
  if (status === BOT_DRAFT_READY_STATUS) {
    if (!articles.length) return [];
    return [
      { kind: "group", key: "ready", label: "جاهزة للنشر · بانتظار محرر الوردية" },
      ...articles.map((article) => ({ kind: "article" as const, article })),
    ];
  }
  if (status === "draft") {
    const opinion = articles.filter((a) => a.articleType === "opinion");
    const news = articles.filter((a) => a.articleType !== "opinion");
    const slotOf = (a: Article) => parseArticleDate(a.scheduledAt || a.writerWeeklySlot?.nextSlot || null)?.getTime() ?? Number.POSITIVE_INFINITY;
    const sortedOpinion = [...opinion].sort((a, b) => slotOf(a) - slotOf(b));
    const items: DeskListItem[] = [];
    if (sortedOpinion.length) {
      items.push({ kind: "group", key: "opinion", label: "مقالات الرأي · حسب موعد الكاتب" });
      sortedOpinion.forEach((article) => items.push({ kind: "article", article }));
    }
    if (news.length) {
      if (sortedOpinion.length) items.push({ kind: "group", key: "news", label: "مسودات الأخبار · الأحدث أولًا" });
      news.forEach((article) => items.push({ kind: "article", article }));
    }
    return items;
  }
  if (status !== "published" && status !== "scheduled") {
    return articles.map((article) => ({ kind: "article", article }));
  }
  const items: DeskListItem[] = [];
  let lastKey: string | null = null;
  for (const article of articles) {
    let key: string;
    let label: string;
    let tone: DeskTone | undefined;
    const when = parseArticleDate(status === "published" ? article.publishedAt : article.scheduledAt);
    if (status === "scheduled" && (!when || when.getTime() <= now.getTime())) {
      key = "overdue";
      label = when ? "فات موعد نشرها" : "بلا موعد صالح";
      tone = "red";
    } else if (when) {
      key = riyadhParts(when).dayKey;
      label = deskDayLabel(key, todayKey);
    } else {
      key = "undated";
      label = "بلا تاريخ";
    }
    if (key !== lastKey) {
      items.push({ kind: "group", key: `${key}-${items.length}`, label, tone });
      lastKey = key;
    }
    items.push({ kind: "article", article });
  }
  return items;
}

/** ساعة تتقدّم كل دقيقة لتحديث «قبل/بعد» دون إعادة الجلب */
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export default function ArticlesManagement() {
  const { user, isLoading: isUserLoading } = useAuth({ redirectToLogin: true });
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  // Permission check: require articles.view or any create/edit permission
  const canViewArticles = user && hasAnyPermission(user, "articles.view", "articles.create", "articles.edit", "articles.edit_any", "articles.edit_own");
  const canCreateArticle = user && hasAnyPermission(user, "articles.create");
  const canEditAny = user && hasAnyPermission(user, "articles.edit", "articles.edit_any");
  // فك قفل مسودة زميل لمسؤول النظام وحده (صلاحية «*»)، مثل الخادم
  const isSystemAdmin = !!user?.permissions?.includes("*");
  const canEditOwn = user && hasAnyPermission(user, "articles.edit_own");
  const canDeleteArticle = user && hasAnyPermission(user, "articles.delete");
  const canPublishArticle = user && hasAnyPermission(user, "articles.publish");
  const canFeatureArticle = user && hasAnyPermission(user, "articles.feature");
  const canArchiveArticle = user && hasAnyPermission(user, "articles.archive");
  const canSocialPublish = user && hasAnyPermission(user, "social_publish.view", "social_publish.create");
  // أدوات غرفة التحرير (الإشعار، الترجمة، إعادة المادة لصاحبها، فلاتر المصدر)
  // للمحررين فقط. المراسل يرى أخباره و«طلب تعديل» على المنشور منها.
  const isNewsroomEditor = !!canPublishArticle || !!canEditAny;

  // Helper function to check if user can edit a specific article
  // Reporters cannot edit articles after publication
  const isReporter = user?.role === "reporter";
  const canEditArticle = (article: Article) => {
    // Reporters cannot edit published articles
    if (isReporter && article.status === "published") return false;
    if (canEditAny) return true;
    // Check both author object and authorId field (for publisher articles where reporter is different)
    if (canEditOwn && (article.author?.id === user?.id || article.authorId === user?.id)) return true;
    return false;
  };

  // «طلب تعديل»: ليبل على صف الخبر للمحرر ولصاحب الطلب، وزر الطلب لصاحب الخبر.
  const editRequests = useArticleEditRequests(!!canViewArticles);
  const [reviewRequestId, setReviewRequestId] = useState<string | null>(null);
  const [requestEditArticleId, setRequestEditArticleId] = useState<string | null>(null);
  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get("editRequest");
    if (fromLink) setReviewRequestId(fromLink);
  }, []);
  const renderEditRequestRow = (article: Article) => {
    const items = editRequests.byArticle.get(article.id);
    const canRequest = !!user?.id && !canEditAny && articleAcceptsEditRequests(article)
      && [article.authorId, article.author?.id, article.enteredBy?.id].some((id) => isEditRequestOwner({ authorId: id }, user.id));
    if (!items?.length && !canRequest) return null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <EditRequestLabel items={items} onOpen={setReviewRequestId} />
        {canRequest && !items?.some((i) => i.status === "pending") && (
          <RequestEditButton onClick={() => setRequestEditArticleId(article.id)} />
        )}
      </div>
    );
  };

  // Redirect to dashboard if user doesn't have permission
  const hasRedirected = useRef(false);
  useEffect(() => {
    if (!isUserLoading && user && !canViewArticles && !hasRedirected.current) {
      hasRedirected.current = true;
      toast({
        title: "غير مصرح",
        description: "ليس لديك صلاحية عرض المقالات",
        variant: "destructive",
      });
      setLocation("/dashboard");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUserLoading, canViewArticles]);

  // State for dialogs and filters
  const [deletingArticle, setDeletingArticle] = useState<Article | null>(null);
  const [quickPublishing, setQuickPublishing] = useState<Article | null>(null);
  const [revisionArticle, setRevisionArticle] = useState<Article | null>(null);
  const [socialPublishArticle, setSocialPublishArticle] = useState<Article | null>(null);
  const [notifyArticle, setNotifyArticle] = useState<Article | null>(null);
  const [isSendingNotification, setIsSendingNotification] = useState(false);
  const [revisionNotes, setRevisionNotes] = useState("");
  const [revisionNotesError, setRevisionNotesError] = useState<string | null>(null);
  // Reason captured in the archive dialog. Required by the backend
  // (`PATCH /api/admin/articles/:id` with status='archived'), and used as
  // the editorial-notification body for the author/reporter.
  const [archiveReason, setArchiveReason] = useState("");
  const [archiveReasonError, setArchiveReasonError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  // Commit filters and page together: never fetch a new filter on the old page.
  const [listParams, setListParams] = useState({
    search: "",
    status: "published" as "published" | "scheduled" | "draft" | "archived" | typeof BOT_DRAFT_READY_STATUS,
    type: "all",
    category: "all",
    page: 1,
  });
  const { status: activeStatus, type: typeFilter, category: categoryFilter, page: currentPage } = listParams;
  const changeFilters = (filters: Partial<Omit<typeof listParams, "page">>) => {
    setListParams(previous => ({ ...previous, search: searchTerm, ...filters, page: 1 }));
  };
  useEffect(() => {
    if (searchTerm === listParams.search) return;
    const timer = window.setTimeout(() => {
      setListParams(previous => ({ ...previous, search: searchTerm, page: 1 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm, listParams.search]);
  
  // State for bulk selection
  const [selectedArticles, setSelectedArticles] = useState<Set<string>>(new Set());
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);
  const [bulkDeleteReason, setBulkDeleteReason] = useState("");
  const [bulkDeleteReasonError, setBulkDeleteReasonError] = useState<string | null>(null);
  const [showBulkArchiveDialog, setShowBulkArchiveDialog] = useState(false);
  const [bulkArchiveReason, setBulkArchiveReason] = useState("");
  const [bulkArchiveReasonError, setBulkArchiveReasonError] = useState<string | null>(null);

  // State for AI classification
  const [classificationResult, setClassificationResult] = useState<any>(null);
  const [showClassificationDialog, setShowClassificationDialog] = useState(false);

  // State for mobile detection
  const [isMobile, setIsMobile] = useState(isMobileViewport);
  // الآيباد: الإجراءات تنزل سطرًا تحت العنوان بدل عمودها حتى يتسع الجدول بلا تمرير أفقي.
  const isTouchTablet = useIsTouchTablet();

  // Mobile detection effect
  useEffect(() => {
    const handleResize = () => setIsMobile(isMobileViewport());
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Fetch metrics
  const { data: metrics, isLoading: metricsLoading, error: metricsError } = useQuery({
    queryKey: ["/api/admin/articles/metrics", user?.id],
    queryFn: async () => {
      const response = await fetch(apiUrl("/api/admin/articles/metrics"), { credentials: "include" });
      if (!response.ok) {
        console.error("Metrics fetch failed:", response.status, response.statusText);
        throw new Error("Failed to fetch metrics");
      }
      const data = await response.json();
      return data;
    },
    enabled: !!canViewArticles,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

  // Selection belongs only to the visible account/filter/page.
  useEffect(() => {
    setSelectedArticles(new Set());
  }, [user?.id, searchTerm, activeStatus, typeFilter, categoryFilter, currentPage]);

  // Fetch articles with filters and pagination
  const [draftLockedOnly, setDraftLockedOnly] = useState(false);
  const draftLockSummary = useDraftLockSummary(!!canViewArticles);
  const { data: titleCheckFlags } = useTitleCheckFlags(!!user && hasAnyPermission(user, "articles.view"));
  // «موقوفة عندي» (12-07): المسودات المحجوزة لكلمة محظورة، لصاحب الاعتماد.
  const [heldOnly, setHeldOnly] = useState(false);
  const canApproveHeld = !!user && hasAnyPermission(user, "articles.approve_held");
  // تبويب «لرئيس التحرير» (12-10): يراه المعتمِد ومن يحرر أي خبر (مدراء المحتوى).
  const canSeeChiefBoard = !!user && (canApproveHeld || hasAnyPermission(user, "articles.edit_any"));
  const [chiefView, setChiefView] = useState(false);
  const chiefBoard = useChiefBoard(canSeeChiefBoard);
  const pendingHoldCount = usePendingHoldCount(!!canViewArticles && canApproveHeld);
  useEffect(() => {
    if (activeStatus !== "draft") {
      setDraftLockedOnly(false);
      setHeldOnly(false);
    }
  }, [activeStatus]);
  const draftChip = draftLockedOnly ? "locked" : heldOnly ? "held" : "all";
  const articlesQueryKey = ["/api/admin/articles", user?.id, listParams.search, activeStatus, typeFilter, categoryFilter, currentPage, draftChip];
  const { data: articlesData, isLoading: articlesLoading, isFetching: articlesFetching, isPlaceholderData, isError: articlesError, refetch: refetchArticles } = useQuery<ArticlesPage>({
    queryKey: articlesQueryKey,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (listParams.search) params.append("search", listParams.search);
      if (activeStatus) params.append("status", activeStatus);
      if (typeFilter && typeFilter !== "all") params.append("articleType", typeFilter);
      if (categoryFilter && categoryFilter !== "all") params.append("categoryId", categoryFilter);
      params.append("page", currentPage.toString());
      params.append("limit", "30");
      if (draftLockedOnly) params.append("draftLocked", "true");
      else if (heldOnly) params.append("held", "true");
      
      const url = `/api/admin/articles?${params.toString()}`;
      const response = await fetch(apiUrl(url), { credentials: "include", signal });
      if (!response.ok) {
        // Preserve the HTTP status for the shared retry policy (4xx must fail fast).
        throw new Error(`${response.status}: ${response.statusText}`);
      }
      return response.json();
    },
    enabled: !!canViewArticles,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: activeStatus === "published" || activeStatus === "scheduled" ? 60_000 : false,
    // Keep the table in place during transitions, but never carry another account's rows.
    placeholderData: (previousData, previousQuery) =>
      user?.id && previousQuery?.queryKey[1] === user.id ? previousData : undefined,
  });

  const [sourceFilter, setSourceFilter] = useState<
    "all" | "bot" | "publisher" | "email" | "whatsapp" | "mobile" | "ai" | "manual"
  >("all");

  const rawArticles = useMemo(
    () => (canViewArticles && Array.isArray(articlesData?.articles) ? articlesData.articles : []),
    [canViewArticles, articlesData?.articles],
  );
  const publishHolds = usePublishHoldMap(rawArticles);
  // «نشر» من القائمة: مسودة خبر عربية لمن يملك النشر. المحجوزة لرئيس التحرير
  // يراها بزر النشر صاحب الاعتماد فقط؛ غيره يرى الشارة.
  const canQuickPublishDraft = (article: Article) =>
    !!canPublishArticle &&
    article.status === "draft" &&
    article.articleType !== "opinion" &&
    !draftLockBlocksUser(article, user?.id) &&
    (publishHolds[article.id]?.status !== "pending" || canApproveHeld);
  const missingForPublish = (article: Article): string[] => {
    const missing: string[] = [];
    if (!article.title?.trim()) missing.push("العنوان");
    if (!article.category?.id) missing.push("التصنيف");
    if (article.articleType === "news" && !article.imageUrl && !article.thumbnailUrl) missing.push("الصورة البارزة");
    return missing;
  };
  const archivers = useArchiverMap(rawArticles);

  const sourceCounts = useMemo(() => {
    const counts = {
      all: rawArticles.length,
      bot: 0,
      publisher: 0,
      email: 0,
      whatsapp: 0,
      mobile: 0,
      ai: 0,
      manual: 0,
    };
    for (const a of rawArticles) {
      const who = wireAttribution(a);
      if (who.sourceGroup === "bot") counts.bot++;
      if (who.sourceGroup === "publisher" || Boolean(a.publisher?.companyName) || Boolean(who.personalPublisher)) {
        counts.publisher++;
      }
      if (who.sourceGroup === "email") counts.email++;
      if (who.sourceGroup === "whatsapp") counts.whatsapp++;
      if (who.sourceGroup === "mobile") counts.mobile++;
      if (who.sourceGroup === "ai") counts.ai++;
      if (who.sourceGroup === "manual") counts.manual++;
    }
    return counts;
  }, [rawArticles]);

  const articles = useMemo(() => {
    if (sourceFilter === "all") return rawArticles;
    return rawArticles.filter((a) => {
      const who = wireAttribution(a);
      if (sourceFilter === "publisher") {
        return (
          who.sourceGroup === "publisher" ||
          Boolean(a.publisher?.companyName) ||
          Boolean(who.personalPublisher)
        );
      }
      return who.sourceGroup === sourceFilter;
    });
  }, [rawArticles, sourceFilter]);

  const articlesBusy = articlesFetching || isPlaceholderData || searchTerm !== listParams.search;
  const now = useMinuteClock();
  const deskList = useMemo(() => buildDeskList(articles, activeStatus, now), [articles, activeStatus, now]);

  // نفس أزرار الصف في الموضعين: عمود «الإجراءات» على الديسكتوب، وسطر تحت العنوان على الآيباد.
  const renderRowActions = (article: Article, wireAlign: "start" | "end") => draftLockBlocksUser(article, user?.id) ? (
    // «قفل المسودات»: لا أزرار على مسودة زميل مقفلة (الخادم يرفض على أي حال)
    <div className={cn("flex flex-wrap items-center gap-2", wireAlign === "end" ? "justify-end" : "justify-start")} data-testid={`draft-locked-actions-${article.id}`}>
      <span className="text-xs leading-5 text-amber-900 dark:text-amber-100">لا تعديل ولا نشر ولا حذف حتى يُفك القفل</span>
      <DraftLockButton article={article} userId={user?.id} canLock={false} isSystemAdmin={isSystemAdmin} />
    </div>
  ) : (
    <div className={cn("flex flex-wrap items-center gap-2", wireAlign === "end" ? "justify-end" : "justify-start")}>
    {article.status === "draft" && canEditArticle(article) && (
      <DraftLockButton article={article} userId={user?.id} canLock isSystemAdmin={isSystemAdmin} />
    )}
    <RowActions
      variant="wire"
      wireAlign={wireAlign}
      articleId={article.id}
      articleTitle={article.title}
      status={article.status}
      onEdit={() => handleEdit(article)}
      isFeatured={article.isFeatured}
      isBreaking={article.newsType === "breaking"}
      notifiedAt={article.signals?.notifiedAt ?? null}
      socialPublishedAt={article.signals?.socialPublishedAt ?? null}
      onDelete={() => setDeletingArticle(article)}
      onRequestRevision={
        canEditAny && activeStatus !== "archived"
          ? () => setRevisionArticle(article)
          : undefined
      }
      onSocialPublish={() => setSocialPublishArticle(article)}
      onPublishDraft={canQuickPublishDraft(article) ? () => setQuickPublishing(article) : undefined}
      canEdit={canEditArticle(article)}
      canDelete={!!(canDeleteArticle || canArchiveArticle)}
      canFeature={!!canFeatureArticle}
      canPublish={!!canPublishArticle}
      canSendNotification={!!canPublishArticle}
      canTranslate={!!canPublishArticle}
      canSocialPublish={!!canSocialPublish}
    />
    </div>
  );
  const displayedPage = articlesData?.page ?? currentPage;
  const totalPages = articlesData?.totalPages || 1;

  // A scheduled row may publish, or move to another page, during a refresh.
  // Bulk actions must never retain IDs that are no longer in the visible result.
  useEffect(() => {
    if (articlesFetching || isPlaceholderData || articlesError) return;
    const visible = new Set(articles.map(article => article.id));
    setSelectedArticles(previous => {
      const next = new Set(Array.from(previous).filter(id => visible.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [articles, articlesFetching, isPlaceholderData, articlesError]);
  useEffect(() => {
    if (selectedArticles.size > 0) return;
    setShowBulkArchiveDialog(false);
    setShowBulkDeleteDialog(false);
  }, [selectedArticles]);

  // Fetch categories for filter
  const { data: categoriesRaw } = useQuery<Category[]>({
    queryKey: ["/api/categories"],
    enabled: !!user,
  });
  const categories = Array.isArray(categoriesRaw) ? categoriesRaw : [];

  // Publish mutation
  const publishMutation = useMutation({
    mutationFn: async (id: string) => {
      return await apiRequest(`/api/admin/articles/${id}/publish`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles/metrics"] });
      toast({
        title: "تم النشر",
        description: "تم نشر المقال بنجاح",
      });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشل نشر المقال",
        variant: "destructive",
      });
    },
  });

  const revertReadyMutation = useMutation({
    mutationFn: async (id: string) => {
      return await apiRequest(`/api/admin/articles/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "draft" }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles/metrics"] });
      toast({
        title: "أُعيدت مسودة",
        description: "عادت المادة إلى المسودات ويمكن للبوت تعديلها من جديد",
      });
    },
    onError: (error: any) => {
      toast({
        title: "تعذر الإرجاع",
        description: error.message || "لم تُرجع المادة إلى المسودة",
        variant: "destructive",
      });
    },
  });

  // Feature mutation
  const featureMutation = useMutation({
    mutationFn: async ({ id, featured }: { id: string; featured: boolean }) => {
      return await apiRequest(`/api/admin/articles/${id}/feature`, {
        method: "POST",
        body: JSON.stringify({ featured }),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      toast({
        title: "تم التحديث",
        description: "تم تحديث حالة التمييز بنجاح",
      });
    },
  });

  // Archive mutation (formerly "delete"). Goes through PATCH so the
  // backend's editorial-notification trigger fires: the author/reporter
  // receives a push with the archive reason instead of seeing their
  // article silently vanish. The dedicated DELETE endpoint still exists
  // for hard-deletes but is intentionally not wired up to this dialog.
  const requestRevisionMutation = useMutation({
    mutationFn: async ({ id, reviewNotes: notes }: { id: string; reviewNotes: string }) => {
      return await apiRequest(`/api/admin/articles/${id}/request-revision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewNotes: notes }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      setRevisionArticle(null);
      setRevisionNotes("");
      setRevisionNotesError(null);
      toast({
        title: "تم إرسال طلب التعديل",
        description: "عاد المحتوى لمسودات الكاتب/المراسل مع الملاحظات",
      });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشل إرسال طلب التعديل",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ id, reviewNotes }: { id: string; reviewNotes: string }) => {
      return await apiRequest(`/api/admin/articles/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "archived", reviewNotes }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      setDeletingArticle(null);
      setArchiveReason("");
      setArchiveReasonError(null);
      toast({
        title: "تم الأرشفة",
        description: "تم إبلاغ الكاتب/المراسل بعدم النشر مع ذكر السبب",
      });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشلت عملية الأرشفة",
        variant: "destructive",
      });
    },
  });

  // AI Classification mutation
  const classifyMutation = useMutation({
    mutationFn: async (articleId: string) => {
      return await apiRequest(`/api/articles/${articleId}/auto-categorize`, {
        method: "POST",
      });
    },
    onSuccess: (data: any) => {
      setClassificationResult(data);
      setShowClassificationDialog(true);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ في التصنيف",
        description: error.message || "فشل تصنيف المقال تلقائياً",
        variant: "destructive",
      });
    },
  });

  // Resend notifications mutation
  const resendNotificationsMutation = useMutation({
    mutationFn: async (id: string) => {
      return await apiRequest(`/api/admin/articles/${id}/resend-notification`, {
        method: "POST",
      });
    },
    onSuccess: (data: any) => {
      toast({
        title: "✅ تم إرسال الإشعارات",
        description: data.message || "تم إرسال الإشعارات بنجاح",
      });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشل إرسال الإشعارات",
        variant: "destructive",
      });
    },
  });

  // Toggle breaking news mutation
  const toggleBreakingMutation = useMutation({
    mutationFn: async ({ id, currentState }: { id: string; currentState: boolean }) => {
      return await apiRequest(`/api/admin/articles/${id}/toggle-breaking`, {
        method: "POST",
      });
    },
    onMutate: async ({ id, currentState }) => {
      // Store the exact query key being modified
      const queryKey = articlesQueryKey;
      
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: ["/api/admin/articles"] });
      
      // Snapshot the previous value with its query key
      const previousArticles = queryClient.getQueryData<ArticlesPage>(queryKey);
      
      // Optimistically update to the new value (and clear breaking on all other articles when enabling)
      const nextNewsType = currentState ? "regular" : "breaking";
      queryClient.setQueryData(queryKey, (old: ArticlesPage | undefined) => {
        if (!old) return old;
        return {
          ...old,
          articles: old.articles.map((article) => {
            if (article.id === id) {
              return { ...article, newsType: nextNewsType };
            }
            if (nextNewsType === "breaking" && article.newsType === "breaking") {
              return { ...article, newsType: "regular" };
            }
            return article;
          }),
        };
      });
      
      return { previousArticles, queryKey };
    },
    onSuccess: (data: any, { currentState }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      const isNowBreaking = !currentState;
      toast({
        title: isNowBreaking ? "تم التمييز كخبر عاجل" : "تم إلغاء التمييز كخبر عاجل",
        description: isNowBreaking 
          ? "تم تمييز المقال كخبر عاجل وإلغاء العاجل تلقائياً عن الخبر السابق"
          : "تم إلغاء تمييز المقال كخبر عاجل بنجاح",
      });
    },
    onError: (error: any, variables, context) => {
      // Rollback on error using the original query key
      if (context?.previousArticles && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previousArticles);
      }
      toast({
        title: "خطأ",
        description: error.message || "فشل تحديث حالة الخبر العاجل",
        variant: "destructive",
      });
    },
  });

  // Bulk archive mutation — sends `reviewNotes` so every reporter/opinion
  // author in the batch sees the same archive reason in the iOS push.
  const bulkArchiveMutation = useMutation({
    mutationFn: async ({ articleIds, reviewNotes }: { articleIds: string[]; reviewNotes?: string }) => {
      return await apiRequest("/api/admin/articles/bulk-archive", {
        method: "POST",
        body: JSON.stringify(reviewNotes ? { articleIds, reviewNotes } : { articleIds }),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles/metrics"] });
      setSelectedArticles(new Set());
      setShowBulkArchiveDialog(false);
      setBulkArchiveReason("");
      setBulkArchiveReasonError(null);
      toast({
        title: "تم الأرشفة",
        description: "تم أرشفة المقالات المحددة بنجاح",
      });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشلت عملية الأرشفة",
        variant: "destructive",
      });
    },
  });

  // Bulk permanent delete mutation. Mirrors the bulk-archive shape:
  // the reason is required by the dashboard (5+ chars) so that every
  // affected reporter/author gets a push + email with a meaningful
  // "why your content is gone" message.
  const bulkPermanentDeleteMutation = useMutation({
    mutationFn: async (args: { articleIds: string[]; deletionReason: string }) => {
      return await apiRequest("/api/admin/articles/bulk-delete-permanent", {
        method: "POST",
        body: JSON.stringify(args),
        headers: { "Content-Type": "application/json" },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles/metrics"] });
      setSelectedArticles(new Set());
      setShowBulkDeleteDialog(false);
      setBulkDeleteReason("");
      setBulkDeleteReasonError(null);
      toast({
        title: "تم الحذف النهائي",
        description: "تم حذف المقالات المحددة نهائياً، وأُرسل للكتّاب/المراسلين إشعار + إيميل بالسبب.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشلت عملية الحذف",
        variant: "destructive",
      });
    },
  });

  // Update articles order mutation with optimistic updates
  const updateOrderMutation = useMutation({
    mutationFn: async (data: {
      articleOrders: Array<{ id: string; displayOrder: number }>;
      newOrderedArticles: Article[];
      queryKey: (string | number | undefined)[];
    }) => {
      return await apiRequest("/api/admin/articles/update-order", {
        method: "POST",
        body: JSON.stringify({ articleOrders: data.articleOrders }),
        headers: { "Content-Type": "application/json" },
      });
    },
    onMutate: async (data) => {
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: ["/api/admin/articles"] });

      // Store the previous state for rollback
      const previousData = queryClient.getQueryData<ArticlesPage>(data.queryKey);

      // Optimistically update the cache, preserving the paginated response shape
      if (previousData) {
        queryClient.setQueryData(data.queryKey, { ...previousData, articles: [...data.newOrderedArticles] });
      }

      return { previousData, queryKey: data.queryKey };
    },
    onSuccess: () => {
      // Invalidate homepage and related caches for instant update
      queryClient.invalidateQueries({ queryKey: ["/api/homepage-lite"] });
      queryClient.invalidateQueries({ queryKey: ["/api/live/breaking"] });
      queryClient.invalidateQueries({ queryKey: ["/api/blocks"] });
      
      toast({
        title: "تم التحديث",
        description: "تم تحديث ترتيب المقالات بنجاح",
      });
    },
    onError: (error: any, _variables, context) => {
      // Rollback to the previous state with fresh copies
      if (context?.previousData && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, { ...context.previousData, articles: [...context.previousData.articles] });
      }
      toast({
        title: "خطأ في حفظ الترتيب",
        description: error.message || "فشل تحديث الترتيب. تم استعادة الترتيب السابق.",
        variant: "destructive",
      });
    },
    onSettled: () => {
      // Refetch to ensure consistency with server
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
    },
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
  });

  // نافذة «ترجمة» (إنجليزي أو أوردو) لبطاقات الجوال
  const [translateTarget, setTranslateTarget] = useState<{ id: string; title: string } | null>(null);

  const resurfaceMutation = useMutation({
    mutationFn: async (articleId: string) => {
      return await apiRequest(`/api/articles/${articleId}/resurface`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
      toast({
        title: "تم الإنعاش",
        description: "عاد الخبر إلى صدارة الموجز وبدأ دورة جديدة",
      });
    },
    onError: (error: any) => {
      toast({
        title: "خطأ",
        description: error.message || "فشل إنعاش الخبر",
        variant: "destructive",
      });
    },
  });

  const handleSendNotification = async (article: Article) => {
    setIsSendingNotification(true);
    try {
      const data = await apiRequest<{ message?: string }>(`/api/admin/push/quick-send`, {
        method: "POST",
        body: JSON.stringify({ articleId: article.id }),
        headers: { "Content-Type": "application/json" },
      });

      toast({
        title: "بدأ الإرسال",
        description: data?.message || "جارٍ إرسال الإشعار للمستخدمين في الخلفية",
      });
      setNotifyArticle(null);
    } catch (error: any) {
      toast({
        title: "خطأ",
        description: error.message || "فشل إرسال الإشعار",
        variant: "destructive",
      });
    } finally {
      setIsSendingNotification(false);
    }
  };

  // Selection handlers
  const toggleArticleSelection = (articleId: string) => {
    if (articlesBusy) return;
    setSelectedArticles(prev => {
      const newSet = new Set(prev);
      if (newSet.has(articleId)) {
        newSet.delete(articleId);
      } else {
        newSet.add(articleId);
      }
      return newSet;
    });
  };

  const toggleSelectAll = () => {
    if (articlesBusy) return;
    if (selectedArticles.size === articles.length) {
      setSelectedArticles(new Set());
    } else {
      setSelectedArticles(new Set(articles.map(a => a.id)));
    }
  };

  const handleBulkArchive = () => {
    if (articlesBusy || selectedArticles.size === 0) return;
    setBulkArchiveReason("");
    setBulkArchiveReasonError(null);
    setShowBulkArchiveDialog(true);
  };

  const handleBulkPermanentDelete = () => {
    if (articlesBusy || selectedArticles.size === 0) return;
    setShowBulkDeleteDialog(true);
  };

  const handleEdit = (article: Article) => {
    if (articlesBusy) return;
    setLocation(`/dashboard/articles/${article.id}`);
  };

  // Drag end handler
  const handleDragEnd = (event: DragEndEvent) => {
    if (articlesBusy || updateOrderMutation.isPending || activeStatus === "scheduled") return;
    const { active, over } = event;

    if (!over || active.id === over.id) {
      return;
    }

    const oldIndex = articles.findIndex((article) => article.id === active.id);
    const newIndex = articles.findIndex((article) => article.id === over.id);

    if (oldIndex === -1 || newIndex === -1) {
      return;
    }

    // Create a new array with the reordered items
    const newArticles = arrayMove([...articles], oldIndex, newIndex);

    // Every manual rank must exceed every publication second on this page;
    // otherwise a just-published row could snap back above its drag target.
    const publicationSeconds = newArticles.map(article => {
      const time = article.publishedAt ? new Date(article.publishedAt).getTime() : 0;
      return Number.isFinite(time) ? Math.floor(time / 1000) : 0;
    });
    const baseOrder = Math.max(Math.floor(Date.now() / 1000), ...publicationSeconds) + newArticles.length;
    const articleOrders = newArticles.map((article, index) => ({
      id: article.id,
      displayOrder: baseOrder - index,
    }));

    // Build the current query key at call time to avoid stale closures
    const currentQueryKey = articlesQueryKey;

    updateOrderMutation.mutate({
      articleOrders,
      newOrderedArticles: newArticles,
      queryKey: currentQueryKey,
    });
  };

  const getStatusBadge = (status: string) => {
    const badges = {
      draft: <Badge variant="secondary" data-testid="badge-draft">مسودة</Badge>,
      [BOT_DRAFT_READY_STATUS]: <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200" data-testid="badge-ready">جاهز للنشر</Badge>,
      scheduled: <Badge variant="outline" className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 border-green-300 dark:border-green-700 gap-1" data-testid="badge-scheduled"><Clock className="h-3 w-3" /> مجدول</Badge>,
      published: <Badge variant="default" data-testid="badge-published">منشور</Badge>,
      archived: <Badge variant="secondary" className="bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-200 border-yellow-300 dark:border-yellow-700 gap-1" data-testid="badge-archived"><Archive className="h-3 w-3" /> مؤرشف</Badge>,
    };
    return badges[status as keyof typeof badges] || <Badge>{status}</Badge>;
  };


  const articlesTotal = articlesData?.total ?? 0;

  return (
    <DashboardLayout>
      {/* overflow-clip لا overflow-hidden: الأخير يمنع شريط المناوبة من الثبات أعلى الصفحة عند التمرير. */}
      <DashboardPageShell className="overflow-clip" maxWidthClassName="max-w-[1600px]" contentClassName="overflow-x-clip px-4 pb-10 sm:px-6 space-y-4">
        {/* Header */}
        <DashboardPageHeader
          icon={Newspaper}
          title="إدارة الأخبار والمقالات"
          description="غرفة تحرير المحتوى — بحث سريع، فرز بالحالة، وإجراءات ظاهرة لكل خبر"
          titleTestId="heading-title"
          className="p-4 sm:p-4"
          actions={canCreateArticle ? (
            <Button
              onClick={() => setLocation("/dashboard/articles/new")}
              className="gap-2 w-full sm:w-auto"
              data-testid="button-create-article"
            >
              <Plus className="h-4 w-4" />
              مقال جديد
            </Button>
          ) : undefined}
        />

        <DutyRail />

        <div className="flex flex-wrap items-start gap-2">
          <EditRequestsFilter pending={editRequests.reviewer ? editRequests.pending : []} onOpen={setReviewRequestId} />
          <DraftLockFilterChip
            total={draftLockSummary.data?.total ?? 0}
            active={draftLockedOnly}
            onToggle={() => {
              const next = !draftLockedOnly;
              setDraftLockedOnly(next);
              if (next) setHeldOnly(false);
              // القفل للمسودات فقط: الشريحة تفتح تبويب «مسودة»
              setListParams((previous) => ({ ...previous, ...(next ? { status: "draft" as const } : {}), page: 1 }));
            }}
          />
          <HeldFilterChip
            total={pendingHoldCount}
            active={heldOnly}
            onToggle={() => {
              const next = !heldOnly;
              setHeldOnly(next);
              if (next) setDraftLockedOnly(false);
              setListParams((previous) => ({ ...previous, ...(next ? { status: "draft" as const } : {}), page: 1 }));
            }}
          />
        </div>

        {/* Status KPIs — compact selectable chips */}
        {metricsLoading ? (
          <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-9 w-28 rounded-full" />
            ))}
          </div>
        ) : metrics ? (
          <div className="-mx-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-1 pb-0.5 no-scrollbar sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" role="tablist" aria-label="تصفية حسب الحالة">
            {([
              {
                key: "published" as const,
                label: "منشورة",
                value: metrics.published,
                Icon: Newspaper,
                idle: "border-border/80 bg-card/90 hover:border-emerald-500/40 hover:bg-emerald-500/[0.04] text-foreground",
                active: "border-emerald-500/50 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/20 shadow-xs",
                iconIdle: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                iconActive: "bg-emerald-500 text-white dark:bg-emerald-500 dark:text-white shadow-xs",
                valueClass: "text-emerald-600 dark:text-emerald-400",
                testId: "card-stat-published",
              },
              {
                key: "scheduled" as const,
                label: "مجدولة",
                value: metrics.scheduled,
                Icon: Clock,
                idle: "border-border/80 bg-card/90 hover:border-sky-500/40 hover:bg-sky-500/[0.04] text-foreground",
                active: "border-sky-500/50 bg-sky-500/10 text-sky-950 dark:text-sky-100 ring-2 ring-sky-500/20 shadow-xs",
                iconIdle: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
                iconActive: "bg-sky-500 text-white dark:bg-sky-500 dark:text-white shadow-xs",
                valueClass: "text-sky-600 dark:text-sky-400",
                testId: "card-stat-scheduled",
              },
              {
                key: "draft" as const,
                label: "مسودة",
                value: metrics.draft,
                Icon: FilePenLine,
                idle: "border-border/80 bg-card/90 hover:border-amber-500/40 hover:bg-amber-500/[0.04] text-foreground",
                active: "border-amber-500/50 bg-amber-500/10 text-amber-950 dark:text-amber-100 ring-2 ring-amber-500/20 shadow-xs",
                iconIdle: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
                iconActive: "bg-amber-500 text-white dark:bg-amber-500 dark:text-white shadow-xs",
                valueClass: "text-amber-600 dark:text-amber-400",
                testId: "card-stat-draft",
              },
              {
                key: BOT_DRAFT_READY_STATUS,
                label: "جاهز للنشر",
                value: metrics.readyToPublish ?? 0,
                Icon: Send,
                idle: "border-border/80 bg-card/90 hover:border-emerald-500/40 hover:bg-emerald-500/[0.04] text-foreground",
                active: "border-emerald-500/50 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/20 shadow-xs",
                iconIdle: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                iconActive: "bg-emerald-500 text-white dark:bg-emerald-500 dark:text-white shadow-xs",
                valueClass: "text-emerald-700 dark:text-emerald-300",
                testId: "card-stat-ready",
              },
              {
                key: "archived" as const,
                label: "مؤرشفة",
                value: metrics.archived,
                Icon: Archive,
                idle: "border-border/80 bg-card/90 hover:border-rose-500/40 hover:bg-rose-500/[0.04] text-foreground",
                active: "border-rose-500/50 bg-rose-500/10 text-rose-950 dark:text-rose-100 ring-2 ring-rose-500/20 shadow-xs",
                iconIdle: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
                iconActive: "bg-rose-500 text-white dark:bg-rose-500 dark:text-white shadow-xs",
                valueClass: "text-rose-600 dark:text-rose-400",
                testId: "card-stat-archived",
              },
            ]).map((card) => {
              const isActive = !chiefView && activeStatus === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => { setChiefView(false); changeFilters({ status: card.key }); }}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-start transition-all duration-200 cursor-pointer select-none",
                    isActive ? card.active : card.idle,
                  )}
                  data-testid={card.testId}
                >
                  <span className={cn("rounded-full p-1 transition-colors", isActive ? card.iconActive : card.iconIdle)}>
                    <card.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="whitespace-nowrap text-[13px] font-semibold text-muted-foreground">{card.label}</span>
                  <span
                    className={cn(
                      "text-[13px] font-bold tabular-nums leading-none transition-colors",
                      isActive ? card.valueClass : "text-foreground"
                    )}
                  >
                    {card.value.toLocaleString("en-US")}
                  </span>
                </button>
              );
            })}
            {canSeeChiefBoard && (
              <button
                type="button"
                role="tab"
                aria-selected={chiefView}
                onClick={() => setChiefView(true)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-start transition-all duration-200 cursor-pointer select-none",
                  chiefView
                    ? "border-[#CFC6F6] bg-[#F1EEFD] text-[#1B2B3A] ring-2 ring-[#6D5BD0]/15 shadow-xs"
                    : "border-border/80 bg-card/90 hover:border-[#CFC6F6] hover:bg-[#F1EEFD]/60 text-foreground",
                )}
                data-testid="card-stat-chief"
              >
                <span className={cn("rounded-full p-1 transition-colors", chiefView ? "bg-[#6D5BD0] text-white shadow-xs" : "bg-[#F1EEFD] text-[#6D5BD0]")}>
                  <CornerUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="whitespace-nowrap text-[13px] font-semibold text-muted-foreground">لرئيس التحرير</span>
                <span
                  className={cn(
                    "text-[13px] font-bold tabular-nums leading-none transition-colors",
                    chiefView || chiefBoard.pendingCount > 0 ? "text-[#6D5BD0]" : "text-foreground",
                  )}
                >
                  {chiefBoard.pendingCount.toLocaleString("en-US")}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-lg bg-destructive/10 p-4 text-destructive">
            خطأ في تحميل الإحصائيات: {metricsError?.message || "غير معروف"}
          </div>
        )}

        {chiefView && canSeeChiefBoard ? (
          <ChiefReferralBoard board={chiefBoard.board} isLoading={chiefBoard.isLoading} error={chiefBoard.error} />
        ) : null}

        {/* Search + filters + Quick Source Filter Pills */}
        <div className={cn("rounded-xl border border-border/80 bg-card p-3 shadow-xs sm:p-3.5 space-y-3", chiefView && canSeeChiefBoard && "hidden")}>
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <Input
              placeholder="البحث عن مقال بالاسم أو المقتطف..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              data-testid="input-search-articles"
              className="h-10 flex-1 text-sm"
            />
            {isNewsroomEditor && (
            <div className="grid grid-cols-3 gap-2 lg:flex lg:shrink-0">
              <Select value={typeFilter} onValueChange={type => changeFilters({ type })}>
                <SelectTrigger data-testid="select-type-filter" className="h-10 lg:w-[140px]">
                  <SelectValue placeholder="النوع" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">كل الأنواع</SelectItem>
                  <SelectItem value="news">خبر</SelectItem>
                  <SelectItem value="opinion">رأي</SelectItem>
                  <SelectItem value="analysis">تحليل</SelectItem>
                  <SelectItem value="column">عمود</SelectItem>
                </SelectContent>
              </Select>

              <Select value={categoryFilter} onValueChange={category => changeFilters({ category })}>
                <SelectTrigger data-testid="select-category-filter" className="h-10 lg:w-[150px]">
                  <SelectValue placeholder="التصنيف" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">كل التصنيفات</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.nameAr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                variant="outline"
                className="h-10"
                onClick={() => {
                  setSearchTerm("");
                  setSourceFilter("all");
                  changeFilters({ search: "", type: "all", category: "all" });
                }}
                data-testid="button-clear-filters"
              >
                مسح
              </Button>
            </div>
            )}
          </div>

          {/* Quick Source Filter Bar */}
          {isNewsroomEditor && (
          <div className={cn("flex items-center gap-1.5 pb-0.5 pt-2 border-t border-border/50", isTouchTablet ? "flex-wrap" : "overflow-x-auto no-scrollbar")} data-testid="source-filter-bar">
            <span className="shrink-0 text-[11px] font-semibold text-muted-foreground ml-1">
              المصدر:
            </span>
            {([
              {
                key: "all" as const,
                label: "الكل",
                count: sourceCounts.all,
                Icon: Newspaper,
                activeClass: "border-primary/40 bg-primary/10 text-primary font-bold",
                idleClass: "border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              },
              {
                key: "bot" as const,
                label: "بوت «نشر سبق»",
                count: sourceCounts.bot,
                Icon: Bot,
                activeClass: "border-indigo-500/45 bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 font-bold",
                idleClass: "border-indigo-500/20 bg-indigo-500/5 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10",
              },
              {
                key: "publisher" as const,
                label: "الناشرون والوكالات",
                count: sourceCounts.publisher,
                Icon: Building2,
                activeClass: "border-teal-500/45 bg-teal-500/15 text-teal-800 dark:text-teal-200 font-bold",
                idleClass: "border-teal-500/20 bg-teal-500/5 text-teal-700 dark:text-teal-300 hover:bg-teal-500/10",
              },
              {
                key: "email" as const,
                label: "البريد الذكي",
                count: sourceCounts.email,
                Icon: Mail,
                activeClass: "border-sky-500/45 bg-sky-500/15 text-sky-800 dark:text-sky-200 font-bold",
                idleClass: "border-sky-500/20 bg-sky-500/5 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10",
              },
              {
                key: "whatsapp" as const,
                label: "واتساب",
                count: sourceCounts.whatsapp,
                Icon: MessageCircle,
                activeClass: "border-emerald-500/45 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-bold",
                idleClass: "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10",
              },
              {
                key: "mobile" as const,
                label: "تطبيق المراسل",
                count: sourceCounts.mobile,
                Icon: Smartphone,
                activeClass: "border-blue-500/45 bg-blue-500/15 text-blue-800 dark:text-blue-200 font-bold",
                idleClass: "border-blue-500/20 bg-blue-500/5 text-blue-700 dark:text-blue-300 hover:bg-blue-500/10",
              },
              {
                key: "ai" as const,
                label: "الذكاء الاصطناعي",
                count: sourceCounts.ai,
                Icon: Sparkles,
                activeClass: "border-purple-500/45 bg-purple-500/15 text-purple-800 dark:text-purple-200 font-bold",
                idleClass: "border-purple-500/20 bg-purple-500/5 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10",
              },
              {
                key: "manual" as const,
                label: "التحرير والكتّاب",
                count: sourceCounts.manual,
                Icon: UserRound,
                activeClass: "border-violet-500/40 bg-violet-500/15 text-violet-800 dark:text-violet-200 font-bold",
                idleClass: "border-border/70 bg-muted/30 text-foreground/80 hover:bg-muted/60",
              },
            ]).map((src) => {
              const isSelected = sourceFilter === src.key;
              return (
                <button
                  key={src.key}
                  type="button"
                  onClick={() => setSourceFilter(src.key)}
                  data-testid={`filter-source-${src.key}`}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-all cursor-pointer select-none",
                    isSelected ? src.activeClass : src.idleClass,
                  )}
                >
                  <src.Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{src.label}</span>
                  <span className="rounded-full bg-background/80 px-1.5 py-0 text-[10px] font-bold tabular-nums">
                    {src.count}
                  </span>
                </button>
              );
            })}
          </div>
          )}
        </div>

        {/* Articles List Section */}
        <div className={cn("space-y-3", chiefView && canSeeChiefBoard && "hidden")}>
          <div className="flex flex-wrap items-end justify-between gap-2 px-0.5">
            <div>
              <h2 className="text-lg font-bold tracking-tight sm:text-xl">قائمة المقالات</h2>
              <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                {articlesLoading
                  ? "جاري التحميل…"
                  : `${articlesTotal.toLocaleString("en-US")} نتيجة · الصفحة ${displayedPage.toLocaleString("en-US")}`}
              </p>
            </div>
          </div>

          {articlesBusy && !articlesLoading && (
            <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="articles-updating">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              جارٍ تحديث النتائج…
            </div>
          )}
          {articlesError && (
            <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
              تعذّر تحديث قائمة المقالات. حاول مرة أخرى.
              <Button variant="outline" size="sm" disabled={articlesBusy} onClick={() => void refetchArticles()}>
                إعادة المحاولة
              </Button>
            </div>
          )}

          {/* Bulk Actions Toolbar — الجوال يكتفي بالشريط السفلي الثابت */}
          {selectedArticles.size > 0 && !isMobile && (
            <div className="rounded-2xl border border-sky-200/55 bg-gradient-to-br from-sky-50/40 via-card to-card p-3 shadow-sm dark:border-sky-900/35 dark:from-sky-950/15 md:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 md:gap-4">
                <div className="text-sm text-muted-foreground tabular-nums">
                  تم تحديد {selectedArticles.size.toLocaleString("en-US")} مقال
                </div>
                <div className="flex items-center gap-2">
                  {activeStatus !== "archived" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleBulkArchive}
                      disabled={articlesBusy || bulkArchiveMutation.isPending}
                      data-testid="button-bulk-archive"
                      className="gap-2"
                    >
                      <Archive className="h-4 w-4" />
                      أرشفة المحدد
                    </Button>
                  )}
                  {activeStatus === "archived" && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={handleBulkPermanentDelete}
                      disabled={articlesBusy || bulkPermanentDeleteMutation.isPending}
                      data-testid="button-bulk-delete-permanent"
                      className="gap-2"
                    >
                      <Trash className="h-4 w-4" />
                      حذف نهائي
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedArticles(new Set())}
                    data-testid="button-clear-selection"
                  >
                    إلغاء التحديد
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Articles Table - Desktop View */}
          {!isMobile && (
          <div className="overflow-x-auto rounded-xl border border-border/80 bg-card shadow-sm"
            data-testid="articles-desktop-results" aria-busy={articlesBusy}
            {...(articlesBusy ? { inert: "" } : {})}>
            {articlesLoading ? (
              <div className="p-8 text-center text-muted-foreground">
                جاري التحميل...
              </div>
            ) : articles.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">
                {articlesError ? "تعذّر تحميل المقالات" : "لا توجد مقالات"}
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <table className={cn("w-full table-fixed", !isTouchTablet && "min-w-[1080px]")}>
                  <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="w-8 px-1 py-2.5 text-center" data-testid="header-drag"></th>
                      <th className="w-10 px-2 py-2.5 text-center">
                        <Checkbox
                          checked={articles.length > 0 && selectedArticles.size === articles.length}
                          onCheckedChange={toggleSelectAll}
                          data-testid="checkbox-select-all"
                        />
                      </th>
                      <th className={cn("px-2 py-2.5 text-right text-xs font-semibold", isTouchTablet ? "w-[100px]" : "w-[132px]")}>الوقت</th>
                      <th className={cn("px-1 py-2.5", isTouchTablet ? "w-[72px]" : "w-[84px]")}><span className="sr-only">الصورة</span></th>
                      <th className="px-3 py-2.5 text-right text-xs font-semibold">المادة</th>
                      {!isTouchTablet && (
                        <th className="w-[84px] px-2 py-2.5 text-center text-xs font-semibold">{activeStatus === "published" ? "القراءات" : ""}</th>
                      )}
                      {!isTouchTablet && (
                        <th className={cn("px-3 py-2.5 text-left text-xs font-semibold", activeStatus === "published" ? "w-[372px]" : "w-[212px]")}>الإجراءات</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    <SortableContext
                      items={articles.map((a) => a.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      {deskList.map((item) => {
                        if (item.kind === "group") {
                          return (
                            <tr key={`group-${item.key}`} className="border-b border-border/70 bg-muted/30" data-testid={`group-${item.key}`}>
                              <td colSpan={isTouchTablet ? 5 : 7} className={cn(activeStatus === "scheduled" ? "px-4 py-2.5 text-sm font-bold" : "px-4 py-2 text-xs font-semibold", item.tone ? DESK_TONE[item.tone] : "text-foreground")}>
                                {item.label}
                              </td>
                            </tr>
                          );
                        }
                        const article = item.article;
                        const moment = deskMoment(article, now);
                        return (
                        <SortableRow
                          key={article.id}
                          article={article}
                          isSaving={updateOrderMutation.isPending}
                          disableSorting={activeStatus !== "published"}
                          alert={article.newsType === "breaking" || !!moment?.overdue}
                          highlightResubmitted={
                            isResubmittedAfterRevision(article)
                              ? "resubmitted"
                              : isAwaitingContributorRevision(article)
                                ? "awaiting"
                                : false
                          }
                        >
                          <td className="px-2 py-2.5 text-center align-middle">
                            <Checkbox
                              checked={selectedArticles.has(article.id)}
                              onCheckedChange={() => toggleArticleSelection(article.id)}
                              data-testid={`checkbox-article-${article.id}`}
                            />
                          </td>
                          <td className="px-2 py-2.5 align-middle">
                            <DeskTimeCell moment={moment} />
                          </td>
                          <td className="px-1 py-2.5 align-middle">
                            <DeskThumb article={article} />
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="space-y-1.5">
                              {isTouchTablet && article.status === "published" ? (
                                <div className="flex items-start gap-3">
                                  <div className="min-w-0 flex-1">
                                    <ArticleDeskMain
                                      article={article}
                                      onTitleClick={canEditArticle(article) ? () => handleEdit(article) : undefined}
                                      editorView={isNewsroomEditor}
                                    />
                                  </div>
                                  <div className="flex shrink-0 items-start gap-1.5 pt-0.5 text-muted-foreground" title="القراءات">
                                    <Eye className="mt-0.5 h-4 w-4" aria-hidden="true" />
                                    <DeskViewsCell article={article} now={now} />
                                  </div>
                                </div>
                              ) : (
                                <ArticleDeskMain
                                  article={article}
                                  onTitleClick={canEditArticle(article) ? () => handleEdit(article) : undefined}
                                  editorView={isNewsroomEditor}
                                />
                              )}
                              {isTouchTablet && (
                                <div className="pt-0.5" data-testid={`row-actions-tablet-${article.id}`}>
                                  {renderRowActions(article, "start")}
                                </div>
                              )}
                              <EditorialDraftReviewCue
                                article={article}
                                layout="banner"
                                testId={`banner-review-desktop-${article.id}`}
                              />
                              {renderEditRequestRow(article)}
                              <DraftLockBadge article={article} userId={user?.id} testId={`draft-lock-badge-desktop-${article.id}`} />
                              <PublishHoldBadge hold={publishHolds[article.id]} testId={`publish-hold-badge-desktop-${article.id}`} />
                              {article.status === "published" && <TitleCheckBadge articleId={article.id} flags={titleCheckFlags} testId={`badge-title-check-desktop-${article.id}`} />}
                              {article.status === "draft" && (
                                <EditorialDraftReviewCue
                                  article={article}
                                  layout="meta"
                                  testId={`meta-review-desktop-${article.id}`}
                                />
                              )}
                              {article.status === "archived" && (
                                <ArchiveReasonLine
                                  reason={(article as any).reviewNotes}
                                  archiver={archivers[article.id]}
                                  className="flex items-start gap-1 text-sm text-red-600 dark:text-red-400"
                                  testId={`archive-reason-desktop-${article.id}`}
                                />
                              )}
                            </div>
                          </td>
                          {!isTouchTablet && (
                            <td className="px-2 py-2.5 align-middle">
                              <DeskViewsCell article={article} now={now} />
                            </td>
                          )}
                          {!isTouchTablet && (
                            <td className="px-2 py-2.5 align-middle">
                              {renderRowActions(article, "end")}
                            </td>
                          )}
                        </SortableRow>
                        );
                      })}
                    </SortableContext>
                  </tbody>
                </table>
              </DndContext>
            )}
          </div>
          )}

          {/* Articles Cards - Mobile View (عمود واحد رأسيًا، وعمودان على الجوال الأفقي) */}
          {isMobile && (
          <div className="grid grid-cols-1 items-start gap-2.5 min-[820px]:grid-cols-2"
            data-testid="articles-mobile-results" aria-busy={articlesBusy}
            {...(articlesBusy ? { inert: "" } : {})}>
            {articlesLoading ? (
              <div className="col-span-full p-8 text-center text-muted-foreground text-sm">
                جاري التحميل...
              </div>
            ) : articles.length === 0 ? (
              <div className="col-span-full p-8 text-center text-muted-foreground text-sm">
                {articlesError ? "تعذّر تحميل المقالات" : "لا توجد مقالات"}
              </div>
            ) : (
              deskList.map((item) => {
                if (item.kind === "group") {
                  return (
                    <div
                      key={`mgroup-${item.key}`}
                      className={cn(
                        "col-span-full mt-1 flex items-center gap-2 rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-[13px] font-bold first:mt-0",
                        item.tone ? DESK_TONE[item.tone] : "text-foreground",
                        activeStatus === "scheduled" && "py-2.5 text-sm",
                      )}
                      data-testid={`group-mobile-${item.key}`}
                    >
                      <Clock className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
                      {item.label}
                    </div>
                  );
                }
                const article = item.article;
                return (
                <div
                  key={article.id}
                  className={`space-y-1.5 rounded-xl border border-r-[3px] p-2.5 shadow-sm transition-colors ${
                    isResubmittedAfterRevision(article)
                      ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30"
                      : isAwaitingContributorRevision(article)
                        ? "border-orange-300 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30"
                        : article.newsType === "breaking"
                          ? "border-border border-r-red-300 bg-card dark:border-r-red-800"
                          : article.status === "scheduled"
                            ? "border-border border-r-sky-300 bg-card dark:border-r-sky-700"
                            : article.status === "draft"
                              ? "border-border border-r-amber-300 bg-card dark:border-r-amber-700"
                              : article.status === "archived"
                                ? "border-border border-r-rose-200 bg-card dark:border-r-rose-800"
                                : "border-border border-r-emerald-300 bg-card dark:border-r-emerald-700"
                  }`}
                  data-testid={`card-article-${article.id}`}
                >
                  {/* Header: Checkbox + Title/Source/Date + Thumbnail */}
                  <div className="flex items-start gap-2.5">
                    {/* هدف اللمس 44px يوفره الغلاف؛ بدونه قاعدة الـWCAG العامة
                        تضخّم المربع نفسه إلى 44px فيبدو كصورة مكسورة */}
                    <div
                      className="-m-2.5 shrink-0 cursor-pointer p-2.5"
                      onClick={(e) => {
                        // نقرات الفأرة/اللمس تصل للغلاف فقط (المربع pointer-events-none)،
                        // أما click المصطنع من كيبورد المربع فيتكفل به onCheckedChange
                        if (e.target === e.currentTarget) toggleArticleSelection(article.id);
                      }}
                    >
                      <Checkbox
                        className="no-min-touch-size pointer-events-none mt-1"
                        checked={selectedArticles.has(article.id)}
                        onCheckedChange={() => toggleArticleSelection(article.id)}
                        data-testid={`checkbox-article-mobile-${article.id}`}
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <ArticleWireRow
                        article={article}
                        desktop={false}
                        onTitleClick={canEditArticle(article) ? () => handleEdit(article) : undefined}
                        editorView={isNewsroomEditor}
                      />
                      <EditorialDraftReviewCue
                        article={article}
                        layout="banner"
                        testId={`banner-review-mobile-${article.id}`}
                      />
                      {renderEditRequestRow(article)}
                      <DraftLockBadge article={article} userId={user?.id} testId={`draft-lock-badge-mobile-${article.id}`} />
                      <PublishHoldBadge hold={publishHolds[article.id]} testId={`publish-hold-badge-mobile-${article.id}`} />
                      {article.status === "published" && <TitleCheckBadge articleId={article.id} flags={titleCheckFlags} testId={`badge-title-check-mobile-${article.id}`} />}

                      {article.status === "archived" && (
                        <ArchiveReasonLine
                          reason={(article as any).reviewNotes}
                          archiver={archivers[article.id]}
                          className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-md p-2 flex items-start gap-1 mt-1"
                          testId={`archive-reason-${article.id}`}
                        />
                      )}
                    </div>
                    {(article.thumbnailUrl || article.imageUrl) ? (
                      <img
                        src={article.thumbnailUrl || article.imageUrl || ""}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-14 w-16 shrink-0 rounded-lg border border-border/60 bg-muted object-cover shadow-2xs"
                      />
                    ) : null}
                  </div>
                  
                  {/* Stats Row */}
                  <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {article.newsType === "breaking" && (
                        <Badge variant="destructive" className="text-[11px] px-2 py-0.5">
                          <Bell className="h-3 w-3 ml-1" />
                          عاجل
                        </Badge>
                      )}
                      {article.isFeatured && (
                        <Badge variant="secondary" className="text-[11px] px-2 py-0.5">
                          <Star className="h-3 w-3 ml-1 fill-current" />
                          مميز
                        </Badge>
                      )}
                      {article.isReading && (
                        <Badge variant="outline" className="text-[11px] px-2 py-0.5 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10">
                          <BookOpen className="h-3 w-3 ml-1" />
                          قراءة
                        </Badge>
                      )}
                      {(article.isAiGeneratedThumbnail || (article as any).isAiGeneratedImage) && (
                        <Badge className="text-[11px] px-2 py-0.5 bg-violet-500/90 hover:bg-violet-600 text-white border-0">
                          <Brain className="h-3 w-3 ml-1" />
                          صورة AI
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <ViewsCount
                        views={article.views}
                        iconClassName="h-3.5 w-3.5"
                        className="text-xs font-medium tabular-nums text-muted-foreground"
                      />
                      {article.status === "published" && (() => {
                        // «N بالساعة» للمنشور فقط (1–48 ساعة) — نفس حساب DeskViewsCell
                        const viewsCount = Number(article.views) || 0;
                        const publishedDate = parseArticleDate(article.publishedAt);
                        const hoursSince = publishedDate ? (now.getTime() - publishedDate.getTime()) / HOUR_MS : 0;
                        const perHour = hoursSince >= 1 && hoursSince <= 48 && viewsCount > 0 ? Math.round(viewsCount / hoursSince) : null;
                        return perHour !== null ? (
                          <span className="text-[11px] tabular-nums text-muted-foreground" title="متوسط القراءات في الساعة منذ النشر">{perHour.toLocaleString("en-US")} بالساعة</span>
                        ) : null;
                      })()}
                    </div>
                  </div>
                  
                  {/* «قفل المسودات»: مسودة زميل مقفلة = بلا أزرار، مع فك القفل لمسؤول النظام */}
                  {draftLockBlocksUser(article, user?.id) ? (
                    <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2" data-testid={`draft-locked-actions-mobile-${article.id}`}>
                      <span className="text-xs text-amber-900 dark:text-amber-100">لا تعديل ولا نشر ولا حذف حتى يُفك القفل</span>
                      <DraftLockButton article={article} userId={user?.id} canLock={false} isSystemAdmin={isSystemAdmin} />
                    </div>
                  ) : (
                  <div className="space-y-1.5 border-t border-border/60 pt-2">
                    {article.status === "draft" && canEditArticle(article) && (
                      <DraftLockButton article={article} userId={user?.id} canLock isSystemAdmin={isSystemAdmin} />
                    )}
                    {/* صف أزرار واحد فقط: «تعديل» + «عاجل» + «المزيد» — بقية الإجراءات داخل قائمة «المزيد»
                        بنفس شروط ظهورها وصلاحياتها وتلميحات حالتها كما كانت في الشبكة وصف الأيقونات */}
                    <div className="flex items-center gap-1.5">
                      {canEditArticle(article) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEdit(article)}
                          className="h-9 flex-1 font-medium text-xs sm:text-sm"
                          data-testid={`button-edit-mobile-${article.id}`}
                        >
                          <Edit className="ml-1.5 h-3.5 w-3.5" />
                          تعديل
                        </Button>
                      )}

                      {canPublishArticle && (
                        <Button
                          size="sm"
                          variant={article.newsType === "breaking" ? "destructive" : "outline"}
                          onClick={() => toggleBreakingMutation.mutate({
                            id: article.id,
                            currentState: article.newsType === "breaking"
                          })}
                          disabled={toggleBreakingMutation.isPending}
                          className="h-9 flex-1 font-medium text-xs sm:text-sm"
                          data-testid={`button-breaking-mobile-${article.id}`}
                        >
                          <Zap className="ml-1.5 h-3.5 w-3.5" />
                          {article.newsType === "breaking" ? "إلغاء العاجل" : "عاجل"}
                        </Button>
                      )}

                      {(
                        (canPublishArticle && (article.status === BOT_DRAFT_READY_STATUS || canQuickPublishDraft(article))) ||
                        (canEditArticle(article) && article.status === BOT_DRAFT_READY_STATUS) ||
                        (canSocialPublish && article.status === "published") ||
                        (canPublishArticle && article.status === "published") ||
                        canFeatureArticle ||
                        (canEditAny && activeStatus !== "archived" && article.status !== "archived") ||
                        (canArchiveArticle && article.status !== "archived") ||
                        canDeleteArticle
                      ) && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-9 shrink-0 font-medium text-xs sm:text-sm"
                              data-testid={`button-more-mobile-${article.id}`}
                            >
                              <MoreHorizontal className="ml-1.5 h-4 w-4" />
                              المزيد
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-52">
                            {canPublishArticle && (article.status === BOT_DRAFT_READY_STATUS || canQuickPublishDraft(article)) && (
                              <DropdownMenuItem
                                onSelect={() => (article.status === "draft" ? setQuickPublishing(article) : publishMutation.mutate(article.id))}
                                disabled={publishMutation.isPending}
                                className="gap-2"
                                data-testid={`button-publish-mobile-${article.id}`}
                              >
                                <Send className="h-4 w-4" />
                                نشر
                              </DropdownMenuItem>
                            )}

                            {canEditArticle(article) && article.status === BOT_DRAFT_READY_STATUS && (
                              <DropdownMenuItem
                                onSelect={() => revertReadyMutation.mutate(article.id)}
                                disabled={revertReadyMutation.isPending}
                                className="gap-2"
                                data-testid={`button-revert-draft-mobile-${article.id}`}
                              >
                                <Undo2 className="h-4 w-4" />
                                إرجاع لمسودة
                              </DropdownMenuItem>
                            )}

                            {canSocialPublish && article.status === "published" && (
                              <DropdownMenuItem
                                onSelect={() => setSocialPublishArticle(article)}
                                className="gap-2"
                                data-testid={`button-social-publish-mobile-${article.id}`}
                              >
                                <Share2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                                <span className="flex-1">نشر على X</span>
                                {signalDoneLabel(article.signals?.socialPublishedAt) ? (
                                  <span className="text-[11px] text-muted-foreground">نُشر · {signalDoneLabel(article.signals?.socialPublishedAt)}</span>
                                ) : null}
                              </DropdownMenuItem>
                            )}

                            {canPublishArticle && article.status === "published" && (
                              <DropdownMenuItem
                                onSelect={() => setNotifyArticle(article)}
                                className="gap-2"
                                data-testid={`button-notify-mobile-${article.id}`}
                              >
                                <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                <span className="flex-1">إرسال إشعار</span>
                                {signalDoneLabel(article.signals?.notifiedAt) ? (
                                  <span className="text-[11px] text-muted-foreground">أُرسل · {signalDoneLabel(article.signals?.notifiedAt)}</span>
                                ) : null}
                              </DropdownMenuItem>
                            )}

                            {canFeatureArticle && (
                              <DropdownMenuItem
                                onSelect={() => featureMutation.mutate({ id: article.id, featured: !article.isFeatured })}
                                disabled={featureMutation.isPending}
                                className="gap-2"
                                data-testid={`button-feature-mobile-${article.id}`}
                              >
                                <Star className={`h-4 w-4 ${article.isFeatured ? 'text-yellow-500 fill-yellow-500' : 'text-muted-foreground'}`} />
                                {article.isFeatured ? "إلغاء التمييز" : "تمييز"}
                              </DropdownMenuItem>
                            )}

                            {canPublishArticle && article.status === "published" && (
                              <DropdownMenuItem
                                onSelect={() => setTranslateTarget({ id: article.id, title: article.title })}
                                className="gap-2"
                                data-testid={`button-translate-mobile-${article.id}`}
                              >
                                <Languages className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                ترجمة
                              </DropdownMenuItem>
                            )}

                            {canPublishArticle && article.status === "published" && (
                              <DropdownMenuItem
                                onSelect={() => resurfaceMutation.mutate(article.id)}
                                disabled={resurfaceMutation.isPending}
                                className="gap-2"
                                data-testid={`button-resurface-mobile-${article.id}`}
                              >
                                {resurfaceMutation.isPending ? (
                                  <Loader2 className="h-4 w-4 animate-spin text-rose-500" />
                                ) : (
                                  <HeartPulse className="h-4 w-4 text-rose-500" />
                                )}
                                إنعاش
                              </DropdownMenuItem>
                            )}

                            {canEditAny && activeStatus !== "archived" && article.status !== "archived" && (
                              <DropdownMenuItem
                                onSelect={() => setRevisionArticle(article)}
                                className="gap-2"
                                data-testid={`button-revision-mobile-${article.id}`}
                              >
                                <FilePenLine className="h-4 w-4 text-amber-600" />
                                طلب تعديل
                              </DropdownMenuItem>
                            )}

                            {canArchiveArticle && article.status !== "archived" && (
                              <DropdownMenuItem
                                onSelect={() => setDeletingArticle(article)}
                                className="gap-2"
                                data-testid={`button-archive-mobile-${article.id}`}
                              >
                                <Archive className="h-4 w-4 text-muted-foreground" />
                                أرشفة
                              </DropdownMenuItem>
                            )}

                            {canDeleteArticle && (
                              <DropdownMenuItem
                                onSelect={() => setDeletingArticle(article)}
                                className="gap-2 text-destructive focus:text-destructive"
                                data-testid={`button-delete-mobile-${article.id}`}
                              >
                                <Trash2 className="h-4 w-4" />
                                حذف
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </div>
                  )}
                </div>
                );
              })
            )}
          </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-4 py-4 border-t mt-4" data-testid="pagination-container">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setListParams(previous => ({ ...previous, page: Math.max(1, previous.page - 1) }))}
                disabled={currentPage === 1 || articlesBusy || articlesLoading}
                data-testid="button-pagination-prev"
              >
                <ChevronRight className="h-4 w-4 ml-1" />
                السابق
              </Button>
              <span className="text-sm tabular-nums text-muted-foreground" data-testid="text-pagination-info">
                الصفحة {displayedPage.toLocaleString("en-US")} من {totalPages.toLocaleString("en-US")}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setListParams(previous => ({ ...previous, page: Math.min(totalPages, previous.page + 1) }))}
                disabled={currentPage >= totalPages || totalPages <= 1 || articlesBusy || articlesLoading}
                data-testid="button-pagination-next"
              >
                التالي
                <ChevronLeft className="h-4 w-4 mr-1" />
              </Button>
            </div>
          )}
        </div>
      </DashboardPageShell>

      {/* Bulk Action Bar - Mobile Only */}
      {selectedArticles.size > 0 && isMobile && (
        <div className="fixed bottom-0 left-0 right-0 bg-card border-t shadow-lg p-3 z-50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium tabular-nums">
              {selectedArticles.size.toLocaleString("en-US")} مقال محدد
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedArticles(new Set())}
              data-testid="button-clear-selection-mobile"
            >
              إلغاء التحديد
            </Button>
          </div>
          <div className="flex gap-2">
            {activeStatus !== "archived" && (
              <Button
                size="default"
                variant="outline"
                onClick={handleBulkArchive}
                disabled={articlesBusy || bulkArchiveMutation.isPending}
                className="flex-1"
                data-testid="button-bulk-archive-mobile"
              >
                <Archive className="ml-2 h-4 w-4" />
                أرشفة ({selectedArticles.size})
              </Button>
            )}
            {activeStatus === "archived" && (
              <Button
                size="default"
                variant="destructive"
                onClick={handleBulkPermanentDelete}
                className="flex-1"
                disabled={articlesBusy || bulkPermanentDeleteMutation.isPending}
                data-testid="button-bulk-delete-mobile"
              >
                <Trash className="ml-2 h-4 w-4" />
                حذف ({selectedArticles.size})
              </Button>
            )}
          </div>
        </div>
      )}

      {/* «نشر» من القائمة: تأكيد، أو النواقص مع «افتح في المحرر». النشر نفسه
          بمسار النشر السريع (الصلاحية، القفل، الكلمات المحظورة). */}
      <AlertDialog open={!!quickPublishing} onOpenChange={(open) => !open && setQuickPublishing(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>نشر «{quickPublishing?.title || "المادة"}» الآن؟</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 text-sm">
                {quickPublishing && missingForPublish(quickPublishing).length === 0 ? (
                  <p className="text-[#55667A]">✓ العنوان والصورة والتصنيف مكتملة.</p>
                ) : (
                  <>
                    <p className="font-semibold text-[#BF3038]">ينقصها قبل النشر:</p>
                    <ul className="list-inside list-disc text-[#1B2B3A]">
                      {quickPublishing && missingForPublish(quickPublishing).map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>تراجع</AlertDialogCancel>
            {quickPublishing && missingForPublish(quickPublishing).length === 0 ? (
              <AlertDialogAction
                disabled={publishMutation.isPending}
                onClick={() => {
                  const article = quickPublishing;
                  setQuickPublishing(null);
                  if (article) publishMutation.mutate(article.id);
                }}
                data-testid="button-confirm-quick-publish"
              >
                انشر الآن
              </AlertDialogAction>
            ) : (
              <AlertDialogAction
                onClick={() => {
                  const article = quickPublishing;
                  setQuickPublishing(null);
                  if (article) handleEdit(article);
                }}
                data-testid="button-quick-publish-open-editor"
              >
                افتح في المحرر
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Archive Confirmation Dialog — captures the reason that's pushed
          back to the author/reporter as a notification body. */}
      <AlertDialog
        open={!!deletingArticle}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingArticle(null);
            setArchiveReason("");
            setArchiveReasonError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>أرشفة — عدم النشر</AlertDialogTitle>
            <AlertDialogDescription>
              يُرسل للكاتب/المراسل: «يؤسفنا إبلاغكم بعدم نشر المقال/الخبر» مع السبب (إشعار + إيميل). هذا قرار نهائي وليس طلب تعديل — استخدم زر «طلب تعديل» إذا أردت إعادة المحتوى للكاتب.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <div className="text-sm font-medium">المقال:</div>
            <div className="text-sm text-muted-foreground rounded-md border bg-muted/30 px-3 py-2">
              {deletingArticle?.title}
            </div>
            <label htmlFor="archive-reason" className="text-sm font-medium block pt-2">
              السبب <span className="text-destructive">*</span>
            </label>
            <Textarea
              id="archive-reason"
              data-testid="textarea-archive-reason"
              placeholder="اكتب سبب عدم النشر بوضوح..."
              value={archiveReason}
              onChange={(e) => {
                setArchiveReason(e.target.value);
                if (archiveReasonError) setArchiveReasonError(null);
              }}
              rows={4}
              className="resize-none"
            />
            {archiveReasonError && (
              <p className="text-xs text-destructive">{archiveReasonError}</p>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">إلغاء</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                const trimmed = archiveReason.trim();
                if (trimmed.length < 5) {
                  setArchiveReasonError("اكتب سبباً واضحاً للأرشفة (5 أحرف على الأقل)");
                  return;
                }
                if (deletingArticle) {
                  deleteMutation.mutate({
                    id: deletingArticle.id,
                    reviewNotes: trimmed,
                  });
                }
              }}
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? "جاري الأرشفة..." : "أرشفة وإرسال الإشعار"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Request revision — returns article to author/reporter as draft */}
      <AlertDialog
        open={!!revisionArticle}
        onOpenChange={(open) => {
          if (!open) {
            setRevisionArticle(null);
            setRevisionNotes("");
            setRevisionNotesError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>طلب تعديل</AlertDialogTitle>
            <AlertDialogDescription>
              يُرسل للكاتب/المراسل: «يؤسفنا إبلاغكم بوجود بعض الملاحظات» مع الملاحظات أدناه.
              يعود المحتوى لمسوداته ويستطيع التعديل ثم الضغط على «إرسال».
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <div className="text-sm text-muted-foreground rounded-md border bg-muted/30 px-3 py-2">
              {revisionArticle?.title}
            </div>
            <label htmlFor="revision-notes" className="text-sm font-medium block">
              الملاحظات <span className="text-destructive">*</span>
            </label>
            <Textarea
              id="revision-notes"
              data-testid="textarea-revision-notes"
              placeholder="اكتب ملاحظات التحرير التي يحتاج الكاتب/المراسل لمعالجتها..."
              value={revisionNotes}
              onChange={(e) => {
                setRevisionNotes(e.target.value);
                if (revisionNotesError) setRevisionNotesError(null);
              }}
              rows={4}
              className="resize-none"
            />
            {revisionNotesError && (
              <p className="text-xs text-destructive">{revisionNotesError}</p>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              disabled={requestRevisionMutation.isPending}
              className="bg-amber-600 hover:bg-amber-700"
              onClick={(e) => {
                e.preventDefault();
                const trimmed = revisionNotes.trim();
                if (trimmed.length < 5) {
                  setRevisionNotesError("اكتب ملاحظات واضحة (5 أحرف على الأقل)");
                  return;
                }
                if (revisionArticle) {
                  requestRevisionMutation.mutate({
                    id: revisionArticle.id,
                    reviewNotes: trimmed,
                  });
                }
              }}
              data-testid="button-confirm-revision"
            >
              {requestRevisionMutation.isPending ? "جاري الإرسال..." : "إرسال طلب التعديل"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Archive Confirmation Dialog — captures the reason that's
          pushed to every reporter/author in the batch (in-app + email).
          Backend treats the body field as optional, but we strongly
          prompt for one so colleagues don't get a faceless "تم أرشفة
          المقال" ping. */}
      <AlertDialog
        open={showBulkArchiveDialog}
        onOpenChange={(open) => {
          setShowBulkArchiveDialog(open);
          if (!open) {
            setBulkArchiveReason("");
            setBulkArchiveReasonError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد الأرشفة الجماعية</AlertDialogTitle>
            <AlertDialogDescription>
              سيتم أرشفة {selectedArticles.size} مقال. عند الأرشفة، يصل لكل كاتب/مراسل إشعار داخل التطبيق + إيميل بالسبب الذي تكتبه أدناه.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <label htmlFor="bulk-archive-reason" className="text-sm font-medium block">
              سبب الأرشفة <span className="text-destructive">*</span>
            </label>
            <Textarea
              id="bulk-archive-reason"
              data-testid="textarea-bulk-archive-reason"
              placeholder="مثال: تكرار الموضوع، تجاوز الفترة الزمنية، حملة تحديث محتوى..."
              value={bulkArchiveReason}
              onChange={(e) => {
                setBulkArchiveReason(e.target.value);
                if (bulkArchiveReasonError) setBulkArchiveReasonError(null);
              }}
              rows={4}
              maxLength={1000}
              className="resize-none"
              dir="rtl"
            />
            {bulkArchiveReasonError && (
              <p className="text-xs text-destructive">{bulkArchiveReasonError}</p>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-bulk-archive">إلغاء</AlertDialogCancel>
            <AlertDialogAction
              disabled={articlesBusy || bulkArchiveMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                const trimmed = bulkArchiveReason.trim();
                if (trimmed.length < 5) {
                  setBulkArchiveReasonError("اكتب سبباً واضحاً للأرشفة (5 أحرف على الأقل)");
                  return;
                }
                bulkArchiveMutation.mutate({
                  articleIds: Array.from(selectedArticles),
                  reviewNotes: trimmed,
                });
              }}
              data-testid="button-confirm-bulk-archive"
              className="bg-amber-600 hover:bg-amber-700"
            >
              {bulkArchiveMutation.isPending ? "جاري الأرشفة..." : "أرشفة وإرسال الإشعار"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Permanent Delete Confirmation Dialog — like archive, the
          reason captured here is sent (in-app push + email) to every
          affected reporter/author. Required so colleagues never get a
          faceless "content deleted" notification. */}
      <AlertDialog
        open={showBulkDeleteDialog}
        onOpenChange={(open) => {
          setShowBulkDeleteDialog(open);
          if (!open) {
            setBulkDeleteReason("");
            setBulkDeleteReasonError(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد الحذف النهائي</AlertDialogTitle>
            <AlertDialogDescription>
              سيتم حذف {selectedArticles.size} مقال نهائياً ولن يمكن استرجاعها.
              يصل لكل كاتب/مراسل إشعار داخل التطبيق + إيميل اعتذاري بالسبب الذي تكتبه أدناه.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <label htmlFor="bulk-delete-reason" className="text-sm font-medium block">
              سبب الحذف النهائي <span className="text-destructive">*</span>
            </label>
            <Textarea
              id="bulk-delete-reason"
              data-testid="textarea-bulk-delete-reason"
              placeholder="مثال: محتوى غير دقيق، طلب من جهة رسمية، انتهاك سياسة، تكرار نهائي..."
              value={bulkDeleteReason}
              onChange={(e) => {
                setBulkDeleteReason(e.target.value);
                if (bulkDeleteReasonError) setBulkDeleteReasonError(null);
              }}
              rows={4}
              maxLength={1000}
              className="resize-none"
              dir="rtl"
            />
            {bulkDeleteReasonError && (
              <p className="text-xs text-destructive">{bulkDeleteReasonError}</p>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-bulk-delete">إلغاء</AlertDialogCancel>
            <AlertDialogAction
              disabled={articlesBusy || bulkPermanentDeleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                const trimmed = bulkDeleteReason.trim();
                if (trimmed.length < 5) {
                  setBulkDeleteReasonError("اكتب سبباً واضحاً للحذف النهائي (5 أحرف على الأقل)");
                  return;
                }
                bulkPermanentDeleteMutation.mutate({
                  articleIds: Array.from(selectedArticles),
                  deletionReason: trimmed,
                });
              }}
              data-testid="button-confirm-bulk-delete"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {bulkPermanentDeleteMutation.isPending ? "جاري الحذف..." : "حذف نهائي وإرسال الإشعار"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {translateTarget && (
        <TranslateArticleDialog
          articleId={translateTarget.id}
          articleTitle={translateTarget.title}
          open
          onOpenChange={(open) => { if (!open) setTranslateTarget(null); }}
        />
      )}

      {/* AI Classification Results Dialog */}
      <Dialog open={showClassificationDialog} onOpenChange={setShowClassificationDialog}>
        <DialogContent className="max-w-2xl" data-testid="dialog-classification-results">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              نتائج التصنيف الذكي
            </DialogTitle>
            <DialogDescription>
              تم تحليل المقال بواسطة الذكاء الاصطناعي وتصنيفه تلقائياً
            </DialogDescription>
          </DialogHeader>
          
          {classificationResult && (
            <div className="space-y-4">
              {/* Primary Category */}
              <div className="bg-primary/10 border border-primary/20 rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold text-lg">التصنيف الأساسي</h3>
                  <Badge variant="default" data-testid="badge-primary-category">
                    {Math.round(classificationResult.primaryCategory.confidence * 100)}% ثقة
                  </Badge>
                </div>
                <p className="text-xl font-bold text-primary mb-2" data-testid="text-primary-category-name">
                  {classificationResult.primaryCategory.categoryName}
                </p>
                <p className="text-sm text-muted-foreground" data-testid="text-primary-reasoning">
                  {classificationResult.primaryCategory.reasoning}
                </p>
              </div>

              {/* Suggested Categories */}
              {classificationResult.suggestedCategories && classificationResult.suggestedCategories.length > 0 && (
                <div>
                  <h3 className="font-semibold mb-3">تصنيفات مقترحة إضافية</h3>
                  <div className="space-y-3">
                    {classificationResult.suggestedCategories.map((cat: any, index: number) => (
                      <div 
                        key={cat.categoryId} 
                        className="bg-muted/50 border rounded-lg p-3"
                        data-testid={`suggested-category-${index}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <p className="font-medium">{cat.categoryName}</p>
                          <Badge variant="secondary">
                            {Math.round(cat.confidence * 100)}%
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{cat.reasoning}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Model Info */}
              <div className="text-xs text-muted-foreground border-t pt-3">
                النموذج المستخدم: {classificationResult.model} ({classificationResult.provider})
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* طلب تعديل: المراجعة عند المحرر، والنموذج عند صاحب الخبر */}
      <ReviewEditRequestDialog requestId={reviewRequestId} open={!!reviewRequestId} onOpenChange={(open) => !open && setReviewRequestId(null)} />
      <RequestEditDialog articleId={requestEditArticleId} open={!!requestEditArticleId} onOpenChange={(open) => !open && setRequestEditArticleId(null)} />

      {/* النشر على X */}
      {socialPublishArticle && (
        <SocialPublishDialog
          articleId={socialPublishArticle.id}
          articleTitle={socialPublishArticle.title}
          open={!!socialPublishArticle}
          onOpenChange={(open) => {
            if (!open) setSocialPublishArticle(null);
          }}
        />
      )}

      {/* إرسال إشعار للمستخدمين - موبايل */}
      <AlertDialog
        open={!!notifyArticle}
        onOpenChange={(open) => {
          if (!open && !isSendingNotification) {
            setNotifyArticle(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="sm:max-w-md w-[95vw] rounded-2xl p-4 sm:p-6">
          <AlertDialogHeader className="text-right space-y-1.5">
            <AlertDialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
              <Bell className="h-5 w-5 text-blue-600" />
              <span>إرسال إشعار للمستخدمين</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs sm:text-sm text-muted-foreground text-right">
              سيتم إرسال إشعار فوري بهذا الخبر لجميع مستخدمي التطبيق ومتابعي سبق.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {notifyArticle && (
            <div className="py-2">
              <div className="p-3 rounded-xl border bg-muted/40 text-xs sm:text-sm font-semibold text-foreground leading-relaxed">
                "{notifyArticle.title}"
              </div>
            </div>
          )}
          <AlertDialogFooter className="flex flex-row items-center justify-end gap-2 pt-2 border-t border-border/60">
            <AlertDialogCancel disabled={isSendingNotification} className="text-xs h-9 px-3 mt-0">
              إلغاء
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (notifyArticle) {
                  handleSendNotification(notifyArticle);
                }
              }}
              disabled={isSendingNotification}
              className="text-xs font-bold h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white"
              data-testid="button-confirm-send-notification"
            >
              {isSendingNotification ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 ml-1.5 animate-spin" />
                  جاري الإرسال...
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5 ml-1.5" />
                  إرسال الإشعار
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
