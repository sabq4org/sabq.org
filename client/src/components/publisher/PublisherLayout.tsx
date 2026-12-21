import { type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import {
  LogOut,
  Globe,
  LayoutDashboard,
  UserRound,
  FileText,
  CreditCard,
  BookOpen,
  FileBarChart,
  Share2,
  FolderKanban,
  ShoppingBag,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import { NotificationBell } from "../NotificationBell";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { DashboardThemeProvider } from "@/dashboard-themes/DashboardThemeProvider";
import { formatNumber } from "@/lib/format";
import { PublisherAgreementBanner } from "./PublisherAgreementBanner";
import { PortalRoot, AgencyMark } from "@/components/publishers-portal/PortalUi";

interface PublisherLayoutProps {
  children: ReactNode;
}

interface PortalPublisherBrief {
  publisher: {
    id: string;
    agencyName: string;
    logoUrl: string | null;
    autoPublish: boolean;
    isActive: boolean;
    kind?: string;
  };
  stats?: { needsChanges?: number };
  activeCredit: {
    packageName: string;
    isUnlimited: boolean;
    remainingCredits: number;
    totalCredits: number;
    usedCredits?: number;
    expiryDate: string | null;
  } | null;
}

interface NavItem {
  id: string;
  href: string;
  label: string;
  short: string;
  icon: LucideIcon;
  testId: string;
}

const navItems: NavItem[] = [
  { id: "publisher-dashboard", href: "/dashboard/publisher", label: "لوحة التحكم", short: "لوحة التحكم", icon: LayoutDashboard, testId: "nav-publisher-dashboard" },
  { id: "publisher-profile", href: "/dashboard/publisher/profile", label: "بياناتي", short: "بياناتي", icon: UserRound, testId: "nav-publisher-profile" },
  { id: "publisher-articles", href: "/dashboard/publisher/articles", label: "أخباري", short: "أخباري", icon: FileText, testId: "nav-publisher-articles" },
  { id: "publisher-campaigns", href: "/dashboard/publisher/campaigns", label: "الحملات", short: "الحملات", icon: FolderKanban, testId: "nav-publisher-campaigns" },
  { id: "publisher-social", href: "/dashboard/publisher/social", label: "النشر الاجتماعي", short: "النشر الاجتماعي", icon: Share2, testId: "nav-publisher-social" },
  { id: "publisher-reports", href: "/dashboard/publisher/reports", label: "التقارير الشهرية", short: "التقارير", icon: FileBarChart, testId: "nav-publisher-reports" },
  { id: "publisher-store", href: "/dashboard/publisher/store", label: "المتجر", short: "المتجر", icon: ShoppingBag, testId: "nav-publisher-store" },
  { id: "publisher-orders", href: "/dashboard/publisher/orders", label: "طلباتي", short: "طلباتي", icon: ReceiptText, testId: "nav-publisher-orders" },
  { id: "publisher-credits", href: "/dashboard/publisher/credits", label: "الباقة وكشف الحساب", short: "الباقة", icon: CreditCard, testId: "nav-publisher-credits" },
  { id: "publisher-guide", href: "/dashboard/publisher/guide", label: "دليل النشر", short: "الدليل", icon: BookOpen, testId: "nav-publisher-guide" },
];

function getInitials(firstName?: string | null, lastName?: string | null, email?: string | null) {
  if (firstName && lastName) return `${firstName[0]}${lastName[0]}`;
  if (firstName) return firstName.slice(0, 2);
  if (email) return email[0].toUpperCase();
  return "ن";
}

function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86_400_000);
}

/**
 * إطار وجه الوكالة (تصور 2026-12-15): لوحة جانبية بيضاء فيها هوية الوكالة
 * وبطاقة الباقة المصغرة والقائمة وبطاقة المستخدم. على الجوال: شريط علوي
 * وأقراص تنقل أفقية. الصفحات نفسها ترسم بطاقتها وبوتها داخل المحتوى.
 */
export function PublisherLayout({ children }: PublisherLayoutProps) {
  const [location, navigate] = useLocation();
  const { user, isLoading } = useAuth({ redirectToLogin: true });
  const { toast } = useToast();

  const { data: portalBrief } = useQuery<PortalPublisherBrief>({
    queryKey: ["/api/publisher/portal/overview"],
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const { data: storeOrders } = useQuery<{ orders: Array<{ status: string }> }>({
    queryKey: ["/api/publisher/store/orders"],
    enabled: Boolean(user),
    staleTime: 60_000,
    retry: false,
  });
  const { data: socialSettings } = useQuery<{ mode: "off" | "approval" | "direct"; freeTweetMode?: "off" | "approval" | "direct" }>({
    queryKey: ["/api/publisher/portal/social/settings"],
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });
  const socialEnabled = Boolean(socialSettings && (socialSettings.mode !== "off" || (socialSettings.freeTweetMode ?? "off") !== "off"));
  // طلبات تنتظر فعلًا من الناشر (عرض سعر للسداد)
  const ordersWaiting = (Array.isArray(storeOrders?.orders) ? storeOrders!.orders : []).filter((o) => o.status === "awaiting_payment").length;

  if (isLoading || !user) {
    return (
      <DashboardThemeProvider>
        <div className="flex h-screen w-full items-center justify-center" dir="rtl">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto" />
            <p className="mt-4 text-muted-foreground">جاري التحميل...</p>
          </div>
        </div>
      </DashboardThemeProvider>
    );
  }

  const handleLogout = async () => {
    try {
      await apiRequest("/api/logout", { method: "POST" });
      toast({ title: "تم تسجيل الخروج", description: "نراك قريباً" });
      navigate("/login");
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const isActive = (href: string) => {
    if (href === "/dashboard/publisher") return location === href;
    return location.startsWith(href);
  };

  const publisher = portalBrief?.publisher;
  const activeCredit = portalBrief?.activeCredit ?? null;
  const needsChanges = portalBrief?.stats?.needsChanges ?? 0;
  const agencyName = publisher?.agencyName ?? "وكالة النشر";
  const displayName =
    user.firstName && user.lastName
      ? `${user.firstName} ${user.lastName}`
      : user.firstName || user.email || "ناشر";
  const initials = getInitials(user.firstName, user.lastName, user.email);

  const days = daysUntil(activeCredit?.expiryDate);
  let ringPercent = 0;
  let ringLabel = "—";
  let miniLine = "تواصل مع الإدارة للتفعيل";
  if (activeCredit) {
    if (activeCredit.isUnlimited) {
      ringPercent = days !== null ? Math.max(0, Math.min(100, (days / 365) * 100)) : 100;
      ringLabel = days !== null ? formatNumber(Math.max(days, 0)) : "∞";
      miniLine = `${days !== null ? `${formatNumber(Math.max(days, 0))} يومًا باقية · ` : ""}نُشر ${formatNumber(activeCredit.usedCredits ?? 0)}`;
    } else {
      const total = Math.max(activeCredit.totalCredits, 1);
      ringPercent = Math.max(0, Math.min(100, (activeCredit.remainingCredits / total) * 100));
      ringLabel = formatNumber(activeCredit.remainingCredits);
      miniLine = `متبقٍ ${formatNumber(activeCredit.remainingCredits)} من ${formatNumber(activeCredit.totalCredits)}${days !== null && days >= 0 ? ` · ${formatNumber(days)} يومًا` : ""}`;
    }
  }

  const items = navItems.filter((item) => item.id !== "publisher-social" || socialEnabled);
  const avatar = user.profileImageUrl ? <img src={user.profileImageUrl} alt="" /> : initials;

  return (
    <DashboardThemeProvider>
      <PortalRoot>
        <div className="pp-shell">
          <aside className="pp-side">
            <div className="pp-agency" data-testid="sidebar-agency-brand">
              <AgencyMark name={agencyName} logoUrl={publisher?.logoUrl} />
              <div style={{ minWidth: 0 }}>
                <b data-testid="text-agency-name-sidebar" title={agencyName}>{agencyName}</b>
                <span style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                  <span className="pp-tag t-b">{publisher?.kind === "individual" ? "فرد" : "جهة"}</span>
                  <span
                    className={`pp-tag ${publisher?.autoPublish ? "t-v" : "t-n"}`}
                    data-testid={publisher?.autoPublish ? "badge-auto-publish-sidebar" : "badge-review-publish-sidebar"}
                  >
                    {publisher?.autoPublish ? "نشر فوري" : "بمراجعة التحرير"}
                  </span>
                </span>
              </div>
            </div>

            <Link href="/dashboard/publisher/credits" className="pp-mini" data-testid="sidebar-package-info" style={{ textDecoration: "none", color: "inherit" }}>
              <div className="pp-ring" style={{ ["--p" as string]: ringPercent.toFixed(0) }}>
                <span className="pp-num">{ringLabel}</span>
              </div>
              <div style={{ minWidth: 0 }}>
                <b style={{ fontSize: 14, display: "block" }}>{activeCredit?.packageName ?? "بلا باقة نشطة"}</b>
                <small>{miniLine}</small>
              </div>
            </Link>

            <nav className="pp-nav" aria-label="قائمة بوابة الناشرين">
              <small className="h">القائمة</small>
              {items.map((item) => {
                const Icon = item.icon;
                const count = item.id === "publisher-articles" ? needsChanges : item.id === "publisher-orders" ? ordersWaiting : 0;
                return (
                  <Link key={item.id} href={item.href} className={isActive(item.href) ? "on" : ""} data-testid={item.testId}>
                    <Icon size={20} />
                    {item.label}
                    {count > 0 ? <em className="pp-num">{formatNumber(count)}</em> : null}
                  </Link>
                );
              })}
            </nav>

            <div className="pp-me" data-testid="sidebar-user-card">
              <div className="pp-av">{avatar}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 14 }} data-testid="text-user-name">{displayName}</b>
                <small data-testid="text-user-agency" title={agencyName}>{agencyName}</small>
              </div>
              <button
                type="button"
                className="pp-btn s sm"
                style={{ padding: "0 10px" }}
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
                onClick={handleLogout}
                data-testid="button-logout"
              >
                <LogOut size={18} />
              </button>
            </div>
          </aside>

          <main className="pp-main">
            <div className="pp-ptop">
              <AgencyMark name={agencyName} logoUrl={publisher?.logoUrl} size={38} />
              <b style={{ flex: 1, fontSize: 15, minWidth: 0 }}>{agencyName}</b>
              <NotificationBell />
              <div className="pp-av" style={{ width: 34, height: 34, fontSize: 12 }}>{avatar}</div>
              <button
                type="button"
                className="pp-btn sm s"
                style={{ padding: "0 10px" }}
                onClick={handleLogout}
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
                data-testid="button-logout-mobile"
              >
                <LogOut size={18} />
              </button>
            </div>
            <div className="pp-pnav">
              {items.map((item) => (
                <Link key={item.id} href={item.href} className={isActive(item.href) ? "on" : ""}>
                  {item.short}
                </Link>
              ))}
            </div>
            <div className="pp-bar-top">
              <span style={{ flex: 1 }} />
              <NotificationBell />
              <Link href="/" target="_blank" className="pp-iconbtn" data-testid="button-view-site" title="عرض الموقع">
                <Globe size={18} />
                <span className="sr-only">عرض الموقع</span>
              </Link>
            </div>
            <PublisherAgreementBanner />
            <div className="pp-content">{children}</div>
          </main>
        </div>
      </PortalRoot>
    </DashboardThemeProvider>
  );
}
