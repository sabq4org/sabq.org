import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  BarChart3,
  BellRing,
  CalendarClock,
  Heart,
  LayoutTemplate,
  Plus,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatReadDuration } from "@/lib/dailyKpiFormat";

export interface NewsroomPulseHeroStats {
  articles: {
    publishedToday: number;
    publishedYesterday: number;
    pendingReview: number;
    needsChanges: number;
    scheduled: number;
    viewsToday: number;
    viewsYesterday: number;
  };
  users: {
    activeToday: number;
  };
  comments: {
    pending: number;
    pendingOlderThanTwoHours: number;
  };
  reactions: {
    todayCount: number;
    yesterdayCount: number;
  };
  engagement: {
    averageTimeOnSite: number;
  };
  upcomingSchedule: Array<{ id: string; title: string; scheduledAt: string | null }>;
}

type MascotMood = "alert" | "celebrate" | "calm" | "watch";

interface PulseSlide {
  id: "priority" | "traffic" | "schedule" | "engagement";
  tabLabel: string;
  tabMetric: string;
  badgeLabel: string;
  headline: string;
  detail: string;
  ctaLabel: string;
  ctaHref: string;
  mascotImage: string;
  mascotName: string;
  mood: MascotMood;
  /** لون الهالة والشارات لكل حالة */
  accent: {
    glowLight: string;
    glowDark: string;
    ring: string;
    pillBg: string;
    pillText: string;
    barBg: string;
  };
  icon: ReactNode;
}

const CLASSIC_PREF_ID = "sabq-pulse-hero-classic";
const AUTO_ROTATE_MS = 9000;

const num = (value?: number) => (value ?? 0).toLocaleString("en-US");

const pctChange = (current: number, previous: number) => {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
};

function timeMascot(): { image: string; name: string } {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return { image: "/desk-assets/mascots/pom.webp", name: "بوم" };
  if (hour >= 12 && hour < 18) return { image: "/desk-assets/mascots/zip.webp", name: "حِبر" };
  return { image: "/desk-assets/mascots/atlas.webp", name: "أطلس" };
}

const ACCENTS = {
  amber: {
    glowLight: "radial-gradient(circle at 86% 50%, rgba(249, 115, 22, 0.13), transparent 54%)",
    glowDark: "radial-gradient(circle at 86% 50%, rgba(249, 115, 22, 0.22), transparent 56%)",
    ring: "from-orange-400/25 via-amber-300/15 to-transparent",
    pillBg: "bg-orange-500/10 border-orange-500/25",
    pillText: "text-orange-700 dark:text-orange-300",
    barBg: "bg-orange-500",
  },
  emerald: {
    glowLight: "radial-gradient(circle at 86% 50%, rgba(16, 185, 129, 0.13), transparent 54%)",
    glowDark: "radial-gradient(circle at 86% 50%, rgba(16, 185, 129, 0.22), transparent 56%)",
    ring: "from-emerald-400/25 via-teal-300/15 to-transparent",
    pillBg: "bg-emerald-500/10 border-emerald-500/25",
    pillText: "text-emerald-700 dark:text-emerald-300",
    barBg: "bg-emerald-500",
  },
  slate: {
    glowLight: "radial-gradient(circle at 86% 50%, rgba(100, 116, 139, 0.13), transparent 54%)",
    glowDark: "radial-gradient(circle at 86% 50%, rgba(148, 163, 184, 0.18), transparent 56%)",
    ring: "from-slate-400/25 via-slate-300/15 to-transparent",
    pillBg: "bg-slate-500/10 border-slate-500/25",
    pillText: "text-slate-700 dark:text-slate-300",
    barBg: "bg-slate-500",
  },
  gold: {
    glowLight: "radial-gradient(circle at 86% 50%, rgba(234, 179, 8, 0.14), transparent 54%)",
    glowDark: "radial-gradient(circle at 86% 50%, rgba(234, 179, 8, 0.22), transparent 56%)",
    ring: "from-amber-400/28 via-yellow-300/15 to-transparent",
    pillBg: "bg-amber-500/10 border-amber-500/25",
    pillText: "text-amber-700 dark:text-amber-300",
    barBg: "bg-amber-500",
  },
  rose: {
    glowLight: "radial-gradient(circle at 86% 50%, rgba(244, 63, 94, 0.11), transparent 54%)",
    glowDark: "radial-gradient(circle at 86% 50%, rgba(244, 63, 94, 0.20), transparent 56%)",
    ring: "from-rose-400/25 via-pink-300/15 to-transparent",
    pillBg: "bg-rose-500/10 border-rose-500/25",
    pillText: "text-rose-700 dark:text-rose-300",
    barBg: "bg-rose-500",
  },
  blue: {
    glowLight: "radial-gradient(circle at 86% 50%, rgba(30, 155, 230, 0.13), transparent 54%)",
    glowDark: "radial-gradient(circle at 86% 50%, rgba(56, 189, 248, 0.20), transparent 56%)",
    ring: "from-sky-400/25 via-blue-300/15 to-transparent",
    pillBg: "bg-sky-500/10 border-sky-500/25",
    pillText: "text-sky-700 dark:text-sky-300",
    barBg: "bg-sky-500",
  },
} as const;

const PULSE_HERO_CSS = `
@keyframes pulse-mascot-float {
  0%, 100% { transform: translateY(0px) rotate(0deg); }
  50% { transform: translateY(-6px) rotate(1.5deg); }
}
@keyframes pulse-mascot-alert {
  0%, 100% { transform: translateY(0px) rotate(-2deg) scale(1); }
  40% { transform: translateY(-7px) rotate(2.5deg) scale(1.03, .98); }
  70% { transform: translateY(-2px) rotate(-1deg) scale(.99, 1.02); }
}
@keyframes pulse-mascot-joy {
  0%, 100% { transform: translateY(0px) scale(1); }
  35% { transform: translateY(-10px) rotate(-4deg) scale(.96, 1.05); }
  65% { transform: translateY(-3px) rotate(3deg) scale(1.04, .96); }
}
@keyframes pulse-mascot-sway {
  0%, 100% { transform: translateY(0px) rotate(-2.5deg); }
  50% { transform: translateY(-4px) rotate(2.5deg); }
}
@keyframes pulse-mascot-tap {
  0% { transform: scale(1); }
  35% { transform: translateY(-14px) scale(.92, 1.08); }
  70% { transform: translateY(0px) scale(1.08, .92); }
  100% { transform: scale(1); }
}
@keyframes pulse-shadow-breath {
  0%, 100% { transform: scaleX(1); opacity: .22; }
  50% { transform: scaleX(.82); opacity: .12; }
}
@keyframes pulse-slide-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes pulse-progress {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
.np-mascot-calm { animation: pulse-mascot-float 3.4s ease-in-out infinite; }
.np-mascot-alert { animation: pulse-mascot-alert 2.4s ease-in-out infinite; }
.np-mascot-celebrate { animation: pulse-mascot-joy 2.2s ease-in-out infinite; }
.np-mascot-watch { animation: pulse-mascot-sway 3.6s ease-in-out infinite; }
.np-mascot-tapped { animation: pulse-mascot-tap .55s cubic-bezier(.3,1.5,.5,1) !important; }
.np-shadow { animation: pulse-shadow-breath 3.2s ease-in-out infinite; }
.np-slide-in { animation: pulse-slide-in .32s ease-out; }
.np-progress-bar { transform-origin: right center; animation: pulse-progress ${AUTO_ROTATE_MS}ms linear forwards; }
@media (prefers-reduced-motion: reduce) {
  .np-mascot-calm, .np-mascot-alert, .np-mascot-celebrate, .np-mascot-watch, .np-mascot-tapped, .np-shadow, .np-slide-in, .np-progress-bar {
    animation: none !important;
  }
}
`;

export function usePulseHeroClassicMode() {
  const [classic, setClassicState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CLASSIC_PREF_ID) === "1";
    } catch {
      return false;
    }
  });

  const setClassic = (next: boolean) => {
    setClassicState(next);
    try {
      window.localStorage.setItem(CLASSIC_PREF_ID, next ? "1" : "0");
    } catch {
      /* تجاهل */
    }
  };

  return { classic, setClassic };
}

function buildPulseSlides(params: {
  stats: NewsroomPulseHeroStats | undefined;
  muqtarabCount: number;
  operationalOnly: boolean;
  canViewReaderAnalytics: boolean;
}): PulseSlide[] {
  const { stats, muqtarabCount, operationalOnly, canViewReaderAnalytics } = params;
  const fallback = timeMascot();

  if (!stats) {
    return [
      {
        id: "priority",
        tabLabel: "النبض الآن",
        tabMetric: "مباشر",
        badgeLabel: "موجز غرفة الأخبار",
        headline: "جاري قراءة نبض غرفة الأخبار والأولويات التحريرية...",
        detail: "يُحدّث تلقائياً بأحدث أرقام النشر والتفاعل وحركة القراء.",
        ctaLabel: "إدارة المحتوى",
        ctaHref: "/dashboard/articles",
        mascotImage: fallback.image,
        mascotName: fallback.name,
        mood: "calm",
        accent: ACCENTS.blue,
        icon: <Sparkles className="h-3.5 w-3.5" />,
      },
    ];
  }

  const slides: PulseSlide[] = [];

  // 1. الأولوية الآن
  if (operationalOnly) {
    const urgentCount = stats.articles.needsChanges + stats.articles.pendingReview;
    if (stats.articles.needsChanges > 0) {
      slides.push({
        id: "priority",
        tabLabel: "الأولوية الآن",
        tabMetric: num(stats.articles.needsChanges),
        badgeLabel: "يتطلب تعديلاً",
        headline: `${num(stats.articles.needsChanges)} مواد تحتاج تعديلات قبل الاعتماد`,
        detail: stats.articles.pendingReview > 0
          ? `بالإضافة إلى ${num(stats.articles.pendingReview)} مواد تنتظر المراجعة التحريرية.`
          : "ابدأ بمعالجة التعديلات لتسريع جاهزية النشر.",
        ctaLabel: "ابدأ بالأولوية",
        ctaHref: "/dashboard/articles",
        mascotImage: "/desk-assets/mascots/zest.webp",
        mascotName: "زست",
        mood: "alert",
        accent: ACCENTS.amber,
        icon: <BellRing className="h-3.5 w-3.5" />,
      });
    } else if (stats.articles.pendingReview > 0) {
      slides.push({
        id: "priority",
        tabLabel: "الأولوية الآن",
        tabMetric: num(stats.articles.pendingReview),
        badgeLabel: "بانتظار المراجعة",
        headline: `${num(stats.articles.pendingReview)} مواد تنتظر المراجعة التحريرية`,
        detail: `نُشر اليوم ${num(stats.articles.publishedToday)} مادة ولا توجد مواد متعثرة.`,
        ctaLabel: "مراجعة المواد",
        ctaHref: "/dashboard/articles",
        mascotImage: "/desk-assets/mascots/pip.webp",
        mascotName: "بيب",
        mood: "alert",
        accent: ACCENTS.amber,
        icon: <BellRing className="h-3.5 w-3.5" />,
      });
    } else {
      slides.push({
        id: "priority",
        tabLabel: "الأولوية الآن",
        tabMetric: `${urgentCount} ✓`,
        badgeLabel: "الغرفة صافية",
        headline: "صفر متأخرات — كل المسودات والمراجعات تحت السيطرة",
        detail: `نُشر اليوم ${num(stats.articles.publishedToday)} مادة، وإيقاع التحرير يسير بسلاسة.`,
        ctaLabel: "إدارة المحتوى",
        ctaHref: "/dashboard/articles",
        mascotImage: "/desk-assets/mascots/jojo.webp",
        mascotName: "جوجو",
        mood: "celebrate",
        accent: ACCENTS.emerald,
        icon: <Sparkles className="h-3.5 w-3.5" />,
      });
    }
  } else {
    const overdue = stats.comments.pendingOlderThanTwoHours;
    const pendingComments = stats.comments.pending;
    if (overdue > 0) {
      slides.push({
        id: "priority",
        tabLabel: "الأولوية الآن",
        tabMetric: num(overdue),
        badgeLabel: "أولوية فورية",
        headline: `${num(overdue)} تعليقاً تجاوزت ساعتين دون مراجعة`,
        detail: muqtarabCount > 0
          ? `وهناك ${num(muqtarabCount)} موضوعاً في مُقترب بانتظار القرار التحريري.`
          : "المراجعة السريعة تحافظ على جودة النقاش وتفاعل القراء.",
        ctaLabel: "ابدأ بالأولوية",
        ctaHref: "/dashboard/ai-moderation",
        mascotImage: "/desk-assets/mascots/zest.webp",
        mascotName: "زست",
        mood: "alert",
        accent: ACCENTS.amber,
        icon: <BellRing className="h-3.5 w-3.5" />,
      });
    } else if (muqtarabCount > 0) {
      slides.push({
        id: "priority",
        tabLabel: "الأولوية الآن",
        tabMetric: num(muqtarabCount),
        badgeLabel: "مُقترب بانتظارك",
        headline: `${num(muqtarabCount)} موضوعاً في مُقترب بانتظار القرار`,
        detail: pendingComments > 0
          ? `ولديك ${num(pendingComments)} تعليقاً حديثاً ضمن الوقت الطبيعي.`
          : "التعليقات كلها مراجَعة، وبقيت مواضيع مُقترب لاعتمادها.",
        ctaLabel: "مراجعة مُقترب",
        ctaHref: "/dashboard/muqtarab",
        mascotImage: "/desk-assets/mascots/pip.webp",
        mascotName: "بيب",
        mood: "watch",
        accent: ACCENTS.amber,
        icon: <BellRing className="h-3.5 w-3.5" />,
      });
    } else if (pendingComments > 0) {
      slides.push({
        id: "priority",
        tabLabel: "الأولوية الآن",
        tabMetric: num(pendingComments),
        badgeLabel: "مراجعة التعليقات",
        headline: `${num(pendingComments)} تعليقاً بانتظار المراجعة`,
        detail: "لا توجد تعليقات متأخرة أكثر من ساعتين — الوضع تحت السيطرة.",
        ctaLabel: "مراجعة التعليقات",
        ctaHref: "/dashboard/ai-moderation",
        mascotImage: "/desk-assets/mascots/zip.webp",
        mascotName: "حِبر",
        mood: "calm",
        accent: ACCENTS.blue,
        icon: <BellRing className="h-3.5 w-3.5" />,
      });
    } else {
      slides.push({
        id: "priority",
        tabLabel: "الأولوية الآن",
        tabMetric: "0 ✓",
        badgeLabel: "إنجاز نظيف",
        headline: "غرفة الأخبار صافية — صفر تعليقات أو مواضيع معلّقة",
        detail: `نُشر اليوم ${num(stats.articles.publishedToday)} مادة وكل مسارات المراجعة مكتملة.`,
        ctaLabel: "إدارة المحتوى",
        ctaHref: "/dashboard/articles",
        mascotImage: "/desk-assets/mascots/jojo.webp",
        mascotName: "جوجو",
        mood: "celebrate",
        accent: ACCENTS.emerald,
        icon: <Sparkles className="h-3.5 w-3.5" />,
      });
    }
  }

  // 2. حركة القراء
  if (!operationalOnly) {
    const trend = pctChange(stats.articles.viewsToday, stats.articles.viewsYesterday);
    const trendLabel = `${trend > 0 ? "+" : ""}${trend}%`;
    const isSurge = trend >= 20;
    const isUp = trend > 0 && trend < 20;
    const isDown = trend < -10;

    slides.push({
      id: "traffic",
      tabLabel: "حركة القراء",
      tabMetric: trendLabel,
      badgeLabel: isSurge ? "ذروة حركة" : isUp ? "نمو إيجابي" : isDown ? "تحتاج التفاتة" : "إيقاع متزن",
      headline: isSurge
        ? `قفزة قوية في فتح الأخبار ${trendLabel} مقارنةً بأمس`
        : isUp
          ? `حركة فتح الأخبار أعلى بـ ${trendLabel} مقارنةً بأمس`
          : isDown
            ? `حركة فتح الأخبار أقل بـ ${Math.abs(trend)}% مقارنةً بأمس`
            : `حركة فتح الأخبار مستقرة عند ${num(stats.articles.viewsToday)} اليوم`,
      detail: isDown
        ? `${num(stats.articles.viewsToday)} عملية فتح حتى الآن مقابل ${num(stats.articles.publishedToday)} مادة منشورة — فرصة لدفع عناوين أقوى.`
        : `${num(stats.articles.viewsToday)} عملية فتح اليوم مع ${num(stats.articles.publishedToday)} مادة منشورة منذ منتصف الليل.`,
      ctaLabel: canViewReaderAnalytics ? "سلوك القراء" : "إدارة المحتوى",
      ctaHref: canViewReaderAnalytics ? "/dashboard/analytics/behavior" : "/dashboard/articles",
      mascotImage: isSurge
        ? "/desk-assets/mascots/scout.webp"
        : isUp
          ? "/desk-assets/mascots/bea.webp"
          : isDown
            ? "/desk-assets/mascots/ash.webp"
            : "/desk-assets/mascots/sprig.webp",
      mascotName: isSurge ? "سكاوت" : isUp ? "بيا" : isDown ? "آش" : "سبريغ",
      mood: isSurge ? "alert" : isUp ? "celebrate" : isDown ? "watch" : "calm",
      accent: isSurge ? ACCENTS.amber : isUp ? ACCENTS.gold : isDown ? ACCENTS.slate : ACCENTS.emerald,
      icon: trend >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />,
    });
  }

  // 3. المجدول اليوم
  const nextScheduled = stats.upcomingSchedule?.[0];
  slides.push({
    id: "schedule",
    tabLabel: "المجدول",
    tabMetric: num(stats.articles.scheduled),
    badgeLabel: stats.articles.scheduled > 0 ? "خط النشر المجدول" : "جدول مفتوح",
    headline:
      stats.articles.scheduled > 0
        ? `لديك ${num(stats.articles.scheduled)} مواد مجدولة بانتظار ساعة النشر`
        : "لا توجد مواد مجدولة حالياً في طابور النشر الآلي",
    detail: nextScheduled?.title
      ? `القادم على الخط: «${nextScheduled.title}»`
      : `نُشر اليوم ${num(stats.articles.publishedToday)} مادة — يمكنك جدولة مواد الساعات القادمة.`,
    ctaLabel: "إدارة المحتوى",
    ctaHref: "/dashboard/articles",
    mascotImage: stats.articles.scheduled > 0 ? "/desk-assets/mascots/nugget.webp" : fallback.image,
    mascotName: stats.articles.scheduled > 0 ? "ناجت" : fallback.name,
    mood: "calm",
    accent: stats.articles.scheduled > 0 ? ACCENTS.gold : ACCENTS.blue,
    icon: <CalendarClock className="h-3.5 w-3.5" />,
  });

  // 4. نبض التفاعل
  if (!operationalOnly) {
    const reactTrend = pctChange(stats.reactions.todayCount, stats.reactions.yesterdayCount);
    const reactSign = `${reactTrend > 0 ? "+" : ""}${reactTrend}%`;
    slides.push({
      id: "engagement",
      tabLabel: "تفاعل القرّاء",
      tabMetric: num(stats.reactions.todayCount),
      badgeLabel: reactTrend >= 0 ? `تفاعل متصاعد ${reactSign}` : "نبض التفاعل",
      headline: `${num(stats.reactions.todayCount)} تفاعلاً من القرّاء و${num(stats.users.activeToday)} عضواً نشطاً اليوم`,
      detail: `متوسط زمن القراءة ${formatReadDuration(stats.engagement.averageTimeOnSite)} — مقارنة بأمس (${reactSign}).`,
      ctaLabel: canViewReaderAnalytics ? "تحليلات السلوك" : "إدارة المحتوى",
      ctaHref: canViewReaderAnalytics ? "/dashboard/analytics/behavior" : "/dashboard/articles",
      mascotImage: reactTrend >= 0 ? "/desk-assets/mascots/romy.webp" : "/desk-assets/mascots/pip.webp",
      mascotName: reactTrend >= 0 ? "رومي" : "بيب",
      mood: reactTrend >= 15 ? "celebrate" : "calm",
      accent: ACCENTS.rose,
      icon: <Heart className="h-3.5 w-3.5" />,
    });
  }

  return slides;
}

export function NewsroomPulseHero(props: {
  stats: NewsroomPulseHeroStats | undefined;
  muqtarabCount: number;
  operationalOnly: boolean;
  canViewReaderAnalytics: boolean;
  greetingLabel: string;
  userName: string;
  dateLabel: string;
  refreshedAt: string;
  isFetching: boolean;
  onRefresh: () => void;
  onSwitchClassic: () => void;
}) {
  const {
    stats,
    muqtarabCount,
    operationalOnly,
    canViewReaderAnalytics,
    greetingLabel,
    userName,
    dateLabel,
    refreshedAt,
    isFetching,
    onRefresh,
    onSwitchClassic,
  } = props;

  const slides = useMemo(
    () => buildPulseSlides({ stats, muqtarabCount, operationalOnly, canViewReaderAnalytics }),
    [stats, muqtarabCount, operationalOnly, canViewReaderAnalytics],
  );

  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tapped, setTapped] = useState(false);

  const safeIdx = activeIdx < slides.length ? activeIdx : 0;
  const active = slides[safeIdx];

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIdx((i) => (i + 1) % slides.length);
    }, AUTO_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [paused, slides.length, safeIdx]);

  const handleMascotTap = () => {
    setTapped(false);
    window.requestAnimationFrame(() => setTapped(true));
    window.setTimeout(() => setTapped(false), 600);
    if (slides.length > 1) {
      setActiveIdx((i) => (i + 1) % slides.length);
    }
  };

  return (
    <Card
      className="hidden sm:block relative overflow-hidden rounded-2xl border border-border/75 bg-card shadow-sm transition-colors duration-500"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      data-testid="newsroom-pulse-hero"
    >
      <style>{PULSE_HERO_CSS}</style>

      {/* هالة لونية ناعمة تتغير بهدوء مع شخصية وحالة الشريحة النشطة */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 dark:hidden transition-opacity duration-500"
        style={{ background: active.accent.glowLight }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 hidden dark:block transition-opacity duration-500"
        style={{ background: active.accent.glowDark }}
      />

      <CardContent className="relative p-4 sm:p-5 space-y-3.5">
        {/* الصف العلوي: عنوان هادئ + تحية + مباشر + إجراءات سريعة */}
        <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-foreground">
              نبض سبق اليوم
            </h1>
            <span className="text-border">·</span>
            <p className="truncate text-xs sm:text-sm text-muted-foreground">
              {greetingLabel} <strong className="font-semibold text-foreground">{userName}</strong> — {dateLabel}
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              مباشر · {refreshedAt}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button asChild size="sm" className="h-8 gap-1.5 rounded-full px-3.5 text-xs font-semibold shadow-sm">
              <Link href="/dashboard/articles/new">
                <Plus className="h-3.5 w-3.5" />
                خبر جديد
              </Link>
            </Button>
            {canViewReaderAnalytics && (
              <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 rounded-full px-3 text-xs bg-background/80">
                <Link href="/dashboard/analytics/behavior">
                  <BarChart3 className="h-3.5 w-3.5 text-primary" />
                  سلوك القراء
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onRefresh}
              disabled={isFetching}
              title="تحديث أرقام النبض"
              aria-label="تحديث أرقام النبض"
              className="h-8 w-8 rounded-full bg-background/80"
              data-testid="button-pulse-refresh"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onSwitchClassic}
              title="الرجوع للشكل الكلاسيكي"
              aria-label="الرجوع للشكل الكلاسيكي"
              className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
              data-testid="button-pulse-classic-toggle"
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* قلب المسرح: الشخصية المتحركة + الجملة الذكية + زر الإجراء المباشر */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            {/* منصة الشخصية المتحركة */}
            <button
              type="button"
              onClick={handleMascotTap}
              title={`${active.mascotName} — اضغط للانتقال للشريحة التالية`}
              aria-label={`شخصية ${active.mascotName}، اضغط لتبديل مشهد النبض`}
              className="group relative flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              data-testid="pulse-mascot-button"
            >
              <span
                aria-hidden
                className={cn(
                  "absolute inset-0 rounded-full bg-gradient-to-br blur-md transition-all duration-500 group-hover:scale-110",
                  active.accent.ring,
                )}
              />
              <span
                aria-hidden
                className="np-shadow absolute bottom-1 left-4 right-4 h-2.5 rounded-full bg-slate-900/35 dark:bg-black/60 blur-[2px]"
              />
              <img
                key={active.id + active.mascotImage}
                src={active.mascotImage}
                alt={active.mascotName}
                draggable={false}
                className={cn(
                  "relative h-[80px] w-[80px] object-contain drop-shadow-[0_6px_12px_rgba(15,23,42,0.16)] select-none transition-transform duration-300 group-hover:scale-105",
                  `np-mascot-${active.mood}`,
                  tapped && "np-mascot-tapped",
                )}
                data-testid="pulse-mascot-img"
              />
            </button>

            {/* النص الذكي للشريحة النشطة */}
            <div key={active.id} className="np-slide-in min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                    active.accent.pillBg,
                    active.accent.pillText,
                  )}
                >
                  {active.icon}
                  {active.badgeLabel}
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">
                  مع «{active.mascotName}»
                </span>
              </div>
              <h2 className="text-base sm:text-[19px] font-extrabold leading-snug text-foreground">
                {active.headline}
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground line-clamp-2">
                {active.detail}
              </p>
            </div>
          </div>

          {/* زر الإجراء الواحد المركز للشريحة النشطة */}
          <div className="flex shrink-0 items-center gap-2 lg:flex-col lg:items-end xl:flex-row xl:items-center">
            <Button asChild size="sm" className="h-9 gap-1.5 rounded-full px-4 text-xs font-bold shadow-sm">
              <Link href={active.ctaHref}>
                <span>{active.ctaLabel}</span>
                <ArrowLeft className="h-3.5 w-3.5" />
              </Link>
            </Button>
            {active.ctaHref !== "/dashboard/articles" && (
              <Button asChild size="sm" variant="outline" className="h-9 rounded-full px-3.5 text-xs bg-background/80">
                <Link href="/dashboard/articles">إدارة المحتوى</Link>
              </Button>
            )}
          </div>
        </div>

        {/* شريط كبسولات التبديل بين مشاهد النبض مع معاينة مصغرة لكل شخصية */}
        {slides.length > 1 && (
          <div
            className="flex flex-wrap items-center gap-2 pt-1"
            role="tablist"
            aria-label="مشاهد نبض غرفة الأخبار"
          >
            {slides.map((slide, idx) => {
              const isActive = idx === safeIdx;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveIdx(idx)}
                  data-testid={`pulse-tab-${slide.id}`}
                  className={cn(
                    "relative flex items-center gap-2 overflow-hidden rounded-full border px-2.5 py-1 text-xs font-semibold transition-all",
                    isActive
                      ? "border-primary/40 bg-background text-foreground shadow-sm"
                      : "border-border/60 bg-muted/35 text-muted-foreground hover:border-border hover:bg-background/80 hover:text-foreground",
                  )}
                >
                  <img
                    src={slide.mascotImage}
                    alt=""
                    aria-hidden
                    className="h-5 w-5 rounded-full object-contain"
                  />
                  <span>{slide.tabLabel}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                      isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {slide.tabMetric}
                  </span>
                  {isActive && !paused && (
                    <span
                      key={`${slide.id}-${safeIdx}`}
                      aria-hidden
                      className={cn(
                        "np-progress-bar absolute bottom-0 left-0 right-0 h-[2px] opacity-75",
                        slide.accent.barBg,
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
