// «القائمة الجانبية الحية» للوحة التحكم (2026-12-16) — تطابق التصور المعتمد
// https://claude.ai/artifact/5Uk2Cd97da8gZQhAs11qPg
// الرأس (الشعار، النسخة، الجرس، البحث، الطي) ← «الرئيسية» و«اسأل حِبر» ← الأولويات
// ← «بانتظار قرارك» ← «مباشر الآن» ← «الأقسام» بأرقامها ← إنفاق الذكاء ← بطاقة المستخدم.
// الأرقام من useSidebarPulse (طلب واحد كل دقيقة) ومن استعلامات قائمة (العاجل، المناوب، الاجتماعات).

import { Fragment, useEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronsUpDown,
  FileText,
  Home,
  Layers,
  ListTodo,
  LogOut,
  Mail,
  MessageSquare,
  Mic,
  MoreVertical,
  PanelRight,
  PenLine,
  Plus,
  Radar,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Undo2,
  User as UserIcon,
  Video,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSidebar } from "@/components/ui/sidebar";
import { NewBadge } from "@/components/writer/NewBadge";
import { useContentDutyCard } from "@/hooks/useContentDuty";
import { useSidebarPulse } from "@/hooks/useSidebarPulse";
import type { NavItem } from "@/nav/types";
import { cn } from "@/lib/utils";
import {
  arabicMonthName,
  buildSidebarPendingRows,
  formatPulseCount,
  sidebarMascotForHour,
  sumSidebarPending,
  type SidebarPendingKey,
  type SidebarPulseResponse,
} from "@shared/sidebarPulse";

const INK = "text-[#1B2B3A] dark:text-foreground";
const SEC = "text-[#55667A] dark:text-muted-foreground";
const TER = "text-[#617183] dark:text-muted-foreground";
const ROW_HOVER = "hover:bg-white dark:hover:bg-muted/60";
/** لون لوح القائمة: أزرق سبق فاتح يفصلها عن خلفية الصفحة الرمادية. */
const PANEL_BG = "bg-[#E4F1FB]";
const MASCOT_SRC: Record<"pom" | "zip" | "atlas", string> = {
  pom: "/desk-assets/mascots/pom.webp",
  zip: "/desk-assets/mascots/zip.webp",
  atlas: "/desk-assets/mascots/atlas.webp",
};
const PENDING_ICONS: Record<SidebarPendingKey, LucideIcon> = {
  reporters: FileText,
  email: Mail,
  opinion: PenLine,
  editRequests: Undo2,
  social: Send,
  tickets: MessageSquare,
  holds: ShieldAlert,
};
const EDITIONS = [
  { code: "ar", label: "العربية", path: "/dashboard" },
  { code: "en", label: "English", path: "/en/dashboard" },
  { code: "ur", label: "اردو", path: "/ur/dashboard" },
] as const;
const PRIORITY_ROW_ORDER = ["tasks", "meetings", "new_article"] as const;
const PRIORITY_ROW_IDS = new Set<string>(PRIORITY_ROW_ORDER);
/** صفوف «بانتظار قرارك» الظاهرة على الجوال قبل «عرض الكل». */
const MOBILE_PENDING_LIMIT = 4;

interface LiveMeeting {
  id: string;
  status?: string;
}

interface BreakingActive {
  topic?: { topicTitle?: string | null; createdAt?: string | null; updatedAt?: string | null } | null;
}

export interface LiveSidebarProps {
  tree: NavItem[];
  flat: NavItem[];
  activeItemId: string | null;
  openGroupId: string | null;
  onOpenGroupChange: (id: string | null) => void;
  onNavClick: (item: NavItem) => void;
  hasNew: (path?: string) => boolean;
  userId: string;
  displayName: string;
  roleLabel: string;
  initials: string;
  avatarUrl?: string | null;
  permissions: string[];
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  searchInputRef: RefObject<HTMLInputElement>;
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  searchResults: NavItem[];
  createBlocked: boolean;
  createBlockedReason?: string;
  onCreateBlocked: () => void;
  onLogout: () => void;
}

function canSee(permissions: string[], ...codes: string[]) {
  return permissions.includes("*") || codes.some((code) => permissions.includes(code));
}

function minutesSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((now - t) / 60_000));
}

function sinceLabel(min: number | null): string | null {
  if (min === null) return null;
  if (min < 1) return "الآن";
  if (min < 60) return `منذ ${min} د`;
  const h = Math.floor(min / 60);
  return `منذ ${h} س`;
}

/** رقم كل عنصر في «الأقسام» من نتيجة النبض. */
function navItemCount(id: string, pulse: SidebarPulseResponse | null): number {
  if (!pulse) return 0;
  const p = pulse.pending;
  switch (id) {
    case "articles":
      return p.reporters + p.email + p.editRequests;
    case "social_publishing":
      return p.social;
    case "publish_banned_words":
      return p.holds;
    case "opinion_writers":
      return p.opinion;
    case "opinion_tickets":
      return p.tickets;
    case "smart_radar":
      return pulse.radar?.newToday ?? 0;
    default:
      return 0;
  }
}

function GreyCount({ value }: { value: number }) {
  if (value <= 0) return null;
  return <span className={cn("shrink-0 text-[13px] tabular-nums", TER)}>{formatPulseCount(value)}</span>;
}

function AmberCount({ value, tone = "amber" }: { value: number; tone?: "amber" | "red" }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-[9px] py-[2px] text-[12.5px] font-semibold tabular-nums",
        tone === "red" ? "bg-[#FDECEC] text-[#BF3038]" : "bg-[#FFF6E5] text-[#946000]",
      )}
    >
      {formatPulseCount(value)}
    </span>
  );
}

function LiveTag({ label = "مباشر", color = "#13734E" }: { label?: string; color?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-[5px] text-xs font-semibold" style={{ color }}>
      <span className="sabq-pulse-dot h-[7px] w-[7px] rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function PlainIcon({ icon: Icon }: { icon?: LucideIcon }) {
  return (
    <span className={cn("inline-flex h-7 w-7 shrink-0 items-center justify-center", SEC)}>
      {Icon ? <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} /> : null}
    </span>
  );
}

function Tile({ icon: Icon, bg, fg }: { icon: LucideIcon; bg: string; fg: string }) {
  return (
    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px]" style={{ background: bg, color: fg }}>
      <Icon className="h-4 w-4" strokeWidth={2} />
    </span>
  );
}

function SectionHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <>
      <div className="mx-1 mt-3.5 h-px bg-[#BFD8EC] dark:bg-border" aria-hidden="true" />
      <div className="mb-1 mt-3 flex h-6 items-center justify-between px-2">
        <span className="text-[12.5px] font-bold text-[#3F5368] dark:text-muted-foreground">{title}</span>
        {right}
      </div>
    </>
  );
}

function Row({
  href,
  lead,
  label,
  sub,
  right,
  tall = false,
  active = false,
  labelClassName,
  onClick,
  testId,
}: {
  href: string;
  lead: ReactNode;
  label: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  tall?: boolean;
  active?: boolean;
  labelClassName?: string;
  onClick?: () => void;
  testId?: string;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      data-testid={testId}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 rounded-xl px-2 transition-colors",
        tall ? "min-h-[50px] py-1" : "min-h-[38px]",
        active ? "bg-[#E6F4FD] dark:bg-primary/15" : ROW_HOVER,
        INK,
      )}
    >
      {lead}
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className={cn("truncate text-[14.5px] font-medium", active && "font-semibold text-[#0B6FA8]", labelClassName)}>{label}</span>
        {sub ? <span className={cn("truncate text-xs", TER)}>{sub}</span> : null}
      </span>
      {right}
    </Link>
  );
}

function IconButton({
  label,
  onClick,
  children,
  dot = false,
  href,
  testId,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  dot?: boolean;
  href?: string;
  testId?: string;
}) {
  const className = cn(
    "relative inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] transition-colors",
    SEC,
    ROW_HOVER,
  );
  const inner = (
    <>
      {children}
      {dot ? (
        <span className="absolute left-[7px] top-[6px] h-2 w-2 rounded-full border-2 border-[#E4F1FB] bg-[#E5484D] dark:border-card" />
      ) : null}
    </>
  );
  if (href) {
    return (
      <Link href={href} aria-label={label} title={label} className={className} data-testid={testId}>
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={className} data-testid={testId}>
      {inner}
    </button>
  );
}

function SpendRing({ percent }: { percent: number }) {
  const r = 14;
  const circumference = 2 * Math.PI * r;
  const shown = Math.min(100, Math.max(0, percent));
  const color = percent >= 100 ? "#BF3038" : percent >= 80 ? "#E5A100" : "#1E9BE6";
  return (
    <svg width="34" height="34" viewBox="0 0 36 36" role="img" aria-label={`${percent} بالمئة`} className="shrink-0">
      <circle cx="18" cy="18" r={r} fill="none" stroke="#EEF2F6" strokeWidth="4" />
      <circle
        cx="18"
        cy="18"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${(shown / 100) * circumference} ${circumference}`}
        transform="rotate(-90 18 18)"
      />
    </svg>
  );
}

export function LiveSidebar(props: LiveSidebarProps) {
  const {
    tree,
    flat,
    activeItemId,
    openGroupId,
    onOpenGroupChange,
    onNavClick,
    hasNew,
    userId,
    permissions,
  } = props;
  const { isMobile, toggleSidebar, setOpenMobile } = useSidebar();
  const pulse = useSidebarPulse(true, userId);
  const [now, setNow] = useState(() => Date.now());
  const [sectionsOpenMobile, setSectionsOpenMobile] = useState(false);
  const [pendingExpanded, setPendingExpanded] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const navIds = useMemo(() => new Set(flat.map((item) => item.id)), [flat]);
  const mascot = sidebarMascotForHour(new Date(now).getHours());

  // الاجتماعات المباشرة — المصدر نفسه لشريط «اجتماع مباشر الآن».
  const canMeetings = canSee(permissions, "meetings.view", "meetings.manage");
  const { data: meetingsRaw } = useQuery({
    queryKey: ["/api/meetings"],
    enabled: canMeetings && navIds.has("meetings"),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });
  const meetingsLive = useMemo(() => {
    const data = meetingsRaw as { live?: LiveMeeting[] } | null | undefined;
    const live = Array.isArray(data?.live) ? data!.live! : [];
    return live.some((m) => m.status === "live");
  }, [meetingsRaw]);

  // العاجل: الرد العام نفسه للموقع (مخزن على الحافة).
  const { data: breakingRaw } = useQuery<BreakingActive | null>({
    queryKey: ["/api/breaking-ticker/active"],
    enabled: navIds.has("breaking_ticker"),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });
  const breakingTopic = breakingRaw?.topic?.topicTitle ? breakingRaw.topic : null;

  // المناوب الآن — لمن يرى بطاقة المناوبة (403 لغيره فتختفي).
  const { data: dutyCard } = useContentDutyCard();
  const onDuty = Array.isArray(dutyCard?.onDuty) ? dutyCard!.onDuty[0] ?? null : null;

  const pendingRows = buildSidebarPendingRows(pulse?.pending);
  const pendingTotal = sumSidebarPending(pulse?.pending);
  const showPending = Boolean(pulse?.hasDecisionQueue);
  const visiblePendingRows =
    isMobile && !pendingExpanded && pendingRows.length > MOBILE_PENDING_LIMIT
      ? pendingRows.slice(0, MOBILE_PENDING_LIMIT - 1)
      : pendingRows;
  const hiddenPendingRows = pendingRows.slice(visiblePendingRows.length);

  const dashboardItem = flat.find((item) => item.id === "dashboard");
  // ترتيب التصور: مركز المهام، الاجتماعات، خبر جديد.
  const priorityItems = PRIORITY_ROW_ORDER.flatMap((id) => tree.filter((item) => item.id === id));
  const sectionItems = tree.filter((item) => item.id !== "dashboard" && !PRIORITY_ROW_IDS.has(item.id));
  const isHome = activeItemId === "dashboard";

  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  const handleClick = (item: NavItem) => {
    onNavClick(item);
    closeOnMobile();
  };

  const liveRows: ReactNode[] = [];
  if (breakingTopic) {
    const since = sinceLabel(minutesSince(breakingTopic.updatedAt ?? breakingTopic.createdAt, now));
    liveRows.push(
      <Row
        key="breaking"
        href="/dashboard/breaking-ticker"
        tall
        lead={<Tile icon={Zap} bg="#FDECEC" fg="#BF3038" />}
        label="شريط العاجل"
        sub={[breakingTopic.topicTitle, since].filter(Boolean).join(" · ")}
        right={<LiveTag color="#BF3038" />}
        onClick={closeOnMobile}
        testId="sidebar-live-breaking"
      />,
    );
  }
  if (onDuty) {
    liveRows.push(
      <Row
        key="duty"
        href="/dashboard/content-duty"
        tall
        lead={
          <span className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-visible rounded-full bg-white text-[13px] font-bold text-[#0B6FA8]">
            {onDuty.avatarUrl ? (
              <img src={onDuty.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
            ) : (
              onDuty.initial
            )}
            {onDuty.status === "active" ? (
              <span className="absolute -bottom-px -left-px h-[9px] w-[9px] rounded-full border-2 border-[#E4F1FB] bg-[#2DB37A] dark:border-card" />
            ) : null}
          </span>
        }
        label={`المناوب الآن: ${onDuty.name}`}
        sub={
          <>
            حتى <bdi dir="ltr" className="tabular-nums">{onDuty.end}</bdi> · مراسلة
          </>
        }
        onClick={closeOnMobile}
        testId="sidebar-live-duty"
      />,
    );
  }
  if (pulse?.radar && navIds.has("smart_radar")) {
    liveRows.push(
      <Row
        key="radar"
        href="/dashboard/radar"
        tall
        lead={<Tile icon={Radar} bg="#E8F6EF" fg="#13734E" />}
        label="الرادار"
        right={
          pulse.radar.newToday > 0 ? (
            <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-[#13734E]">
              {formatPulseCount(pulse.radar.newToday)} جديد
            </span>
          ) : (
            <span className={cn("shrink-0 text-xs", TER)}>هادئ</span>
          )
        }
        onClick={closeOnMobile}
        testId="sidebar-live-radar"
      />,
    );
  }
  if (pulse?.audioBulletin?.awaiting && navIds.has("audio_bulletin")) {
    liveRows.push(
      <Row
        key="audio"
        href="/dashboard/audio-bulletin"
        tall
        lead={<Tile icon={Mic} bg="#EFEAFE" fg="#6B4FD8" />}
        label={pulse.audioBulletin.title || "نشرة سبق"}
        sub="المسودة جاهزة، تنتظر اعتمادك"
        onClick={closeOnMobile}
        testId="sidebar-live-audio"
      />,
    );
  }

  const groupSum = (item: NavItem) =>
    (item.children ?? []).reduce((sum, child) => sum + navItemCount(child.id, pulse), 0);

  const renderChildRight = (child: NavItem) => {
    if (child.id === "breaking_ticker" && breakingTopic) return <LiveTag color="#BF3038" />;
    if (child.id === "audio_bulletin" && pulse?.audioBulletin?.awaiting) {
      return <span className="shrink-0 text-xs text-[#946000]">تنتظرك</span>;
    }
    return <GreyCount value={navItemCount(child.id, pulse)} />;
  };

  const renderSection = (item: NavItem) => {
    const Icon = item.icon;
    const children = item.children ?? [];
    if (children.length === 0) {
      return (
        <Row
          key={item.id}
          href={item.path || "#"}
          lead={<PlainIcon icon={Icon} />}
          label={item.labelAr || item.labelKey}
          active={activeItemId === item.id}
          right={
            <span className="inline-flex items-center gap-2">
              {hasNew(item.path) ? <NewBadge /> : null}
              <GreyCount value={navItemCount(item.id, pulse)} />
            </span>
          }
          onClick={() => handleClick(item)}
          testId={`sidebar-nav-${item.id}`}
        />
      );
    }
    const open = openGroupId === item.id;
    const sum = groupSum(item);
    const groupHasNew = children.some((child) => hasNew(child.path));
    return (
      <Collapsible key={item.id} open={open} onOpenChange={(next) => onOpenGroupChange(next ? item.id : null)}>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className={cn(
              "flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-2 text-start transition-colors",
              open ? "bg-white dark:bg-muted/60" : ROW_HOVER,
              INK,
            )}
            data-testid={`sidebar-group-${item.id}`}
          >
            <PlainIcon icon={Icon} />
            <span className="flex-1 truncate text-[14.5px] font-medium">{item.labelAr || item.labelKey}</span>
            {item.id === "workspace_ai" ? (
              <span className="inline-flex shrink-0 items-center gap-[3px] rounded-full bg-[#E6F4FD] px-2 py-[2px] text-[11.5px] font-semibold text-[#0B6FA8]">
                <Sparkles className="h-3 w-3" />
                ذكي
              </span>
            ) : null}
            {groupHasNew && !open ? <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-[#1E9BE6]" /> : null}
            {!open ? <GreyCount value={sum} /> : null}
            <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform duration-200", TER, open && "rotate-180")} />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col pb-1.5 pt-0.5">
            {children.map((child, index) => {
              const previous = index > 0 ? children[index - 1]?.sectionLabel : undefined;
              const showLabel = Boolean(child.sectionLabel) && child.sectionLabel !== previous;
              const childActive = activeItemId === child.id;
              return (
                <Fragment key={child.id}>
                  {showLabel ? (
                    <span className={cn("mb-0.5 mr-[34px] mt-1.5 text-xs", TER)}>{child.sectionLabel}</span>
                  ) : null}
                  <Link
                    href={child.path || "#"}
                    onClick={() => handleClick(child)}
                    aria-current={childActive ? "page" : undefined}
                    data-testid={`sidebar-nav-${child.id}`}
                    className={cn(
                      "mr-[22px] flex h-[34px] items-center gap-2 border-r border-[#BFD8EC] pl-2 pr-3 text-sm transition-colors dark:border-border",
                      childActive
                        ? "rounded-l-lg border-r-2 border-r-[#1E9BE6] bg-[#E6F4FD] font-semibold text-[#0B6FA8] dark:bg-primary/15"
                        : cn(INK, "hover:bg-white dark:hover:bg-muted/60"),
                    )}
                  >
                    <span className="flex-1 truncate">{child.labelAr || child.labelKey}</span>
                    {hasNew(child.path) ? <NewBadge /> : null}
                    {renderChildRight(child)}
                  </Link>
                </Fragment>
              );
            })}
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  };

  const currentEdition = EDITIONS[0];
  const settingsItem = flat.find((item) => item.id === "system_settings");
  const showSections = !isMobile || sectionsOpenMobile;
  const searching = props.searchQuery.trim().length > 0;

  return (
    <div
      className={cn("flex h-full flex-col border-l border-[#BFD8EC] dark:border-border dark:bg-background", PANEL_BG)}
      dir="rtl"
      data-testid="live-sidebar"
    >
      <style>{`
        @keyframes sabqSbFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px) rotate(-4deg)}}
        @keyframes sabqSbJoy{0%,100%{transform:translateY(0) scale(1)}40%{transform:translateY(-6px) scale(1.04)}}
        @keyframes sabqSbPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.8)}}
        .sabq-float{animation:sabqSbFloat 3.2s ease-in-out infinite}
        .sabq-joy{animation:sabqSbJoy 1.6s ease-in-out infinite}
        .sabq-pulse-dot{animation:sabqSbPulse 1.8s ease-out infinite}
        @media (prefers-reduced-motion:reduce){.sabq-float,.sabq-joy,.sabq-pulse-dot{animation:none}}
      `}</style>
      <nav
        aria-label="القائمة الجانبية"
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3 pt-4",
          "[scrollbar-width:thin]",
        )}
        style={{ fontFamily: "'IBM Plex Sans Arabic', var(--font-sans, sans-serif)" }}
      >
        {/* الرأس */}
        <div className="flex items-center gap-1.5 pr-1">
          <img src="/branding/sabq-logo.png" alt="سبق" className="h-[26px] w-auto" data-testid="img-sabq-logo" />
          <DropdownMenu dir="rtl">
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn("inline-flex items-center gap-0.5 rounded-lg px-1 py-1 text-[15px] font-semibold", INK, ROW_HOVER)}
                data-testid="sidebar-edition-switcher"
              >
                {currentEdition.label}
                <ChevronsUpDown className={cn("h-3.5 w-3.5", TER)} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-40">
              {EDITIONS.map((edition) => (
                <DropdownMenuItem key={edition.code} asChild>
                  <Link href={edition.path} onClick={closeOnMobile} className="cursor-pointer">
                    <span className={cn("flex-1", edition.code === currentEdition.code && "font-semibold text-[#0B6FA8]")}>
                      {edition.label}
                    </span>
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="flex-1" />
          {pulse?.hasDecisionQueue ? (
            <IconButton label="التنبيهات" href="/desk" dot={(pulse?.notificationsUnread ?? 0) > 0} testId="sidebar-bell">
              <Bell className="h-[19px] w-[19px]" strokeWidth={1.8} />
            </IconButton>
          ) : null}
          <IconButton
            label="بحث ⌘K"
            onClick={() => {
              const next = !props.searchOpen;
              props.onSearchOpenChange(next);
              if (!next) props.onSearchQueryChange("");
            }}
            testId="sidebar-search-toggle"
          >
            {props.searchOpen ? <X className="h-[19px] w-[19px]" /> : <Search className="h-[19px] w-[19px]" strokeWidth={1.8} />}
          </IconButton>
          {!isMobile ? (
            <IconButton label="طي القائمة" onClick={toggleSidebar} testId="sidebar-collapse">
              <PanelRight className="h-[19px] w-[19px]" strokeWidth={1.8} />
            </IconButton>
          ) : null}
        </div>

        {props.searchOpen ? (
          <div className="relative mt-2.5">
            <Search className={cn("pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2", TER)} />
            <input
              ref={props.searchInputRef}
              value={props.searchQuery}
              onChange={(event) => props.onSearchQueryChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  props.onSearchQueryChange("");
                  props.onSearchOpenChange(false);
                }
              }}
              placeholder="ابحث في لوحة التحكم"
              className="h-10 w-full rounded-xl border border-[#BFD8EC] bg-white pl-12 pr-9 text-sm outline-none transition-colors placeholder:text-[#617183] focus:border-[#1E9BE6] focus:bg-white dark:border-border dark:bg-muted/40"
              aria-label="البحث في لوحة التحكم"
              data-testid="sidebar-navigation-search"
            />
            <kbd className={cn("pointer-events-none absolute left-2 top-1/2 hidden -translate-y-1/2 rounded border bg-white px-1.5 py-0.5 text-[10px] md:inline dark:bg-card", TER)}>
              ⌘K
            </kbd>
          </div>
        ) : null}

        {searching ? (
          <div className="mt-2">
            <p className={cn("mb-1 px-2 text-xs", TER)}>
              {props.searchResults.length > 0 ? `${props.searchResults.length} نتائج` : "لا توجد نتائج"}
            </p>
            {props.searchResults.map((item) => (
              <Row
                key={item.id}
                href={item.path || "#"}
                lead={<PlainIcon icon={item.icon} />}
                label={item.labelAr || item.labelKey}
                onClick={() => {
                  handleClick(item);
                  props.onSearchQueryChange("");
                  props.onSearchOpenChange(false);
                }}
              />
            ))}
          </div>
        ) : (
          <>
            {/* «الرئيسية» و«اسأل حِبر» */}
            <div className="mb-1.5 mt-3 flex gap-1.5">
              <Link
                href={dashboardItem?.path || "/dashboard"}
                onClick={() => (dashboardItem ? handleClick(dashboardItem) : closeOnMobile())}
                className={cn(
                  "inline-flex h-10 items-center gap-[7px] rounded-full px-4 text-[14.5px] transition-colors",
                  isHome
                    ? "bg-[#1E9BE6] font-semibold text-white shadow-[0_4px_12px_rgba(30,155,230,.3)]"
                    : cn("font-medium", SEC, ROW_HOVER),
                )}
                data-testid="sidebar-pill-home"
              >
                <Home className="h-[17px] w-[17px]" />
                الرئيسية
              </Link>
              {navIds.has("agent_studio") ? (
                <Link
                  href="/dashboard/agents"
                  onClick={closeOnMobile}
                  className={cn(
                    "inline-flex h-10 items-center gap-[7px] rounded-full pl-3.5 pr-4 text-[14.5px] font-medium transition-colors",
                    activeItemId === "agent_studio"
                      ? "bg-[#1E9BE6] font-semibold text-white shadow-[0_4px_12px_rgba(30,155,230,.3)]"
                      : cn(SEC, ROW_HOVER),
                  )}
                  data-testid="sidebar-pill-ask-bot"
                >
                  <img src={MASCOT_SRC[mascot.key]} alt="" className="sabq-float h-[26px] w-[26px] object-contain" />
                  اسأل {mascot.name}
                </Link>
              ) : null}
            </div>

            {/* الأولويات */}
            {priorityItems.map((item) => {
              if (item.id === "tasks") {
                return (
                  <Row
                    key={item.id}
                    href={item.path || "/dashboard/tasks"}
                    lead={<PlainIcon icon={ListTodo} />}
                    label={item.labelAr || "مركز المهام"}
                    active={activeItemId === item.id}
                    right={<GreyCount value={pulse?.tasksOpen ?? 0} />}
                    onClick={() => handleClick(item)}
                    testId="sidebar-nav-tasks"
                  />
                );
              }
              if (item.id === "meetings") {
                return (
                  <Row
                    key={item.id}
                    href={item.path || "/dashboard/meetings"}
                    lead={<PlainIcon icon={Video} />}
                    label={item.labelAr || "الاجتماعات"}
                    active={activeItemId === item.id}
                    right={meetingsLive ? <LiveTag /> : null}
                    onClick={() => handleClick(item)}
                    testId="sidebar-nav-meetings"
                  />
                );
              }
              if (props.createBlocked) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={props.createBlockedReason}
                    onClick={props.onCreateBlocked}
                    className={cn("flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-2 opacity-60", ROW_HOVER)}
                    data-testid="sidebar-quick-create-article-blocked"
                  >
                    <Tile icon={Plus} bg="#E6F4FD" fg="#0B6FA8" />
                    <span className="text-[14.5px] font-semibold text-[#0B6FA8]">خبر جديد</span>
                  </button>
                );
              }
              return (
                <Row
                  key={item.id}
                  href={item.path || "/dashboard/articles/new"}
                  lead={<Tile icon={Plus} bg="#E6F4FD" fg="#0B6FA8" />}
                  label="خبر جديد"
                  labelClassName="font-semibold text-[#0B6FA8]"
                  active={activeItemId === item.id}
                  onClick={() => handleClick(item)}
                  testId="sidebar-quick-create-article"
                />
              );
            })}

            {/* بانتظار قرارك */}
            {showPending ? (
              <>
                <SectionHead
                  title="بانتظار قرارك"
                  right={pendingTotal > 0 ? <AmberCount value={pendingTotal} /> : null}
                />
                {pendingRows.length > 0 ? (
                  <div className="flex flex-col" data-testid="sidebar-pending">
                    {visiblePendingRows.map((row) => (
                      <Row
                        key={row.key}
                        href={row.path}
                        lead={<PlainIcon icon={PENDING_ICONS[row.key]} />}
                        label={row.label}
                        right={<AmberCount value={row.count} tone={row.tone} />}
                        onClick={closeOnMobile}
                        testId={`sidebar-pending-${row.key}`}
                      />
                    ))}
                    {hiddenPendingRows.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setPendingExpanded(true)}
                        className="px-2 pt-1 text-start text-[13px] text-[#0B6FA8]"
                        data-testid="sidebar-pending-more"
                      >
                        {hiddenPendingRows.map((row) => row.label).join(" و")} (
                        {formatPulseCount(hiddenPendingRows.reduce((sum, row) => sum + row.count, 0))})
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div
                    className="mx-1 my-0.5 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE] p-3 dark:from-primary/10 dark:to-primary/5"
                    data-testid="sidebar-pending-empty"
                  >
                    <img src={MASCOT_SRC.pom} alt="" className="sabq-joy h-12 w-12 object-contain" />
                    <span className="flex flex-col leading-snug">
                      <span className={cn("text-[14.5px] font-semibold", INK)}>لا شيء بانتظارك</span>
                      <span className={cn("text-[12.5px]", SEC)}>أي خبر أو مقال يحتاج قرارك يظهر هنا فورًا</span>
                    </span>
                  </div>
                )}
              </>
            ) : null}

            {/* مباشر الآن */}
            {liveRows.length > 0 ? (
              <>
                <SectionHead title="مباشر الآن" />
                <div className="flex flex-col gap-1.5" data-testid="sidebar-live-now">
                  {liveRows}
                </div>
              </>
            ) : null}

            {/* الأقسام */}
            {sectionItems.length > 0 ? (
              <>
                <SectionHead title="الأقسام" />
                {isMobile ? (
                  <button
                    type="button"
                    onClick={() => setSectionsOpenMobile((open) => !open)}
                    className={cn("flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-2 text-start", ROW_HOVER, INK)}
                    data-testid="sidebar-sections-toggle"
                  >
                    <PlainIcon icon={Layers} />
                    <span className="flex-1 text-[14.5px] font-medium">كل الأقسام</span>
                    <GreyCount value={sectionItems.length} />
                    {sectionsOpenMobile ? (
                      <ChevronDown className={cn("h-4 w-4 rotate-180", TER)} />
                    ) : (
                      <ChevronLeft className={cn("h-4 w-4", TER)} />
                    )}
                  </button>
                ) : null}
                {showSections ? <div className="flex flex-col">{sectionItems.map(renderSection)}</div> : null}
              </>
            ) : null}

            {/* إنفاق الذكاء */}
            {pulse?.aiSpend && !isMobile ? (
              <Link
                href="/dashboard/ai-hub"
                onClick={closeOnMobile}
                className="mx-0.5 mb-1.5 mt-4 flex items-center gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-[0_0_0_1px_#D6E6F3] dark:bg-card"
                data-testid="sidebar-ai-spend"
              >
                <SpendRing percent={pulse.aiSpend.percent} />
                <span className="flex flex-1 flex-col leading-snug">
                  <span className={cn("text-sm font-semibold", INK)}>
                    إنفاق الذكاء · {arabicMonthName(new Date(now).getMonth())}
                  </span>
                  <span className={cn("text-xs", TER)}>
                    من السقف الشهري، يتجدد 1 {arabicMonthName(new Date(now).getMonth() + 1)}
                  </span>
                </span>
                <span className={cn("text-[15px] font-bold tabular-nums", INK)}>{pulse.aiSpend.percent}%</span>
              </Link>
            ) : null}

            {!isMobile ? (
              <div className={cn("flex flex-col", !pulse?.aiSpend && "mt-3")}>
                <Row
                  href={settingsItem?.path || "/dashboard/profile"}
                  lead={<PlainIcon icon={Settings} />}
                  label="الإعدادات"
                  active={activeItemId === "system_settings"}
                  testId="sidebar-settings"
                />
              </div>
            ) : null}
          </>
        )}

        {/* بطاقة المستخدم */}
        <div className="mt-auto pt-2">
          <div className="flex items-center gap-2.5 rounded-2xl bg-white p-2.5 shadow-[0_0_0_1px_#D6E6F3] dark:bg-card" data-testid="sidebar-user-card">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E6F4FD] font-bold text-[#0B6FA8] shadow-[0_0_0_2px_#fff]">
              {props.avatarUrl ? (
                <img src={props.avatarUrl} alt="" className="h-10 w-10 object-cover" />
              ) : (
                props.initials
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-snug">
              <span className={cn("truncate text-[14.5px] font-semibold", INK)}>{props.displayName}</span>
              <span className={cn("truncate text-[12.5px]", TER)}>{props.roleLabel}</span>
            </span>
            <DropdownMenu dir="rtl">
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="خيارات الحساب"
                  className={cn("inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px]", SEC, "hover:bg-white dark:hover:bg-card")}
                  data-testid="sidebar-user-menu"
                >
                  <MoreVertical className="h-[19px] w-[19px]" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="top" className="w-48">
                <DropdownMenuItem asChild>
                  <Link href="/dashboard/profile" onClick={closeOnMobile} className="flex cursor-pointer items-center gap-2">
                    <UserIcon className="h-4 w-4" />
                    <span>الملف الشخصي</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={props.onLogout} className="cursor-pointer text-destructive focus:text-destructive">
                  <LogOut className="ml-2 h-4 w-4" />
                  <span>تسجيل الخروج</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </nav>
    </div>
  );
}
