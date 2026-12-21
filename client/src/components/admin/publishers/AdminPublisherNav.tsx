import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { hasRole, type User } from "@/hooks/useAuth";
import { Users, FileCheck, BarChart3, BellRing, ShoppingBag } from "lucide-react";
import { PortalRoot } from "@/components/publishers-portal/PortalUi";
import type { ActionQueueItem } from "@shared/publisherCampaigns";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  testId: string;
  /** يظهر لمسؤول النظام فقط */
  adminOnly?: boolean;
}

const navItems: NavItem[] = [
  {
    href: "/dashboard/admin/publishers",
    label: "قائمة الناشرين",
    icon: Users,
    testId: "nav-publishers",
  },
  {
    href: "/dashboard/admin/publisher-articles",
    label: "مراجعة المقالات",
    icon: FileCheck,
    testId: "nav-review-articles",
  },
  {
    href: "/dashboard/admin/publisher-analytics",
    label: "التحليلات",
    icon: BarChart3,
    testId: "nav-analytics",
  },
  {
    href: "/dashboard/admin/publisher-store",
    label: "المتجر",
    icon: ShoppingBag,
    testId: "nav-publisher-store",
  },
  {
    href: "/dashboard/admin/publisher-notifications",
    label: "سجل الإشعارات",
    icon: BellRing,
    testId: "nav-notifications",
    adminOnly: true,
  },
];

/** تبويبات البوابة بشكل حبة واحدة (تصور 2026-12-15)، ومع «مراجعة المقالات» عدد ما ينتظر سبق. */
export function AdminPublisherNav() {
  const [location] = useLocation();
  const { data: user } = useQuery<User>({ queryKey: ["/api/auth/user"], retry: false });
  const isAdmin = hasRole(user, "admin");
  const { data: queue } = useQuery<{ sabq: ActionQueueItem[]; agency: ActionQueueItem[] }>({
    queryKey: ["/api/admin/publishers/action-queue"],
    refetchInterval: 60_000,
  });
  const { data: storeOrders } = useQuery<{ orders: Array<{ status: string }> }>({
    queryKey: ["/api/admin/publisher-store/orders"],
    refetchInterval: 60_000,
    retry: false,
  });
  // ما ينتظر قرار الفريق: طلب جديد أو إيصال تحويل وصل
  const storeCount = (Array.isArray(storeOrders?.orders) ? storeOrders!.orders : []).filter(
    (o) => o.status === "pending_review" || o.status === "payment_submitted",
  ).length;
  const reviewCount = (Array.isArray(queue?.sabq) ? queue!.sabq : []).filter((i) => i.kind === "article_review").length;

  const isActive = (href: string) => {
    if (href === "/dashboard/admin/publishers") {
      // القائمة + صفحة تفاصيل وكالة (UUID/id) — دون مقالات/تحليلات/دليل
      if (location === href || location === "/dashboard/admin/publishers/") return true;
      const detailMatch = location.match(/^\/dashboard\/admin\/publishers\/([^/]+)$/);
      if (!detailMatch) return false;
      return !["articles", "analytics", "guide"].includes(detailMatch[1]);
    }
    return location.startsWith(href);
  };

  return (
    <PortalRoot>
      <nav className="pp-tabs" style={{ marginBottom: 0 }} data-testid="admin-publisher-nav">
        {navItems.filter((item) => !item.adminOnly || isAdmin).map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          const count = item.testId === "nav-review-articles" ? reviewCount : item.testId === "nav-publisher-store" ? storeCount : 0;
          return (
            <Link key={item.href} href={item.href} className={active ? "on" : ""} data-testid={item.testId}>
              <Icon className="h-[18px] w-[18px]" />
              {item.label}
              {count > 0 ? <em className="pp-num">{count}</em> : null}
            </Link>
          );
        })}
      </nav>
    </PortalRoot>
  );
}
