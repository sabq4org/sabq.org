/**
 * قائمة الناشرين لمسؤول النظام (تصور 2026-12-15، الشاشة 1).
 * بطاقة رئيسية مع «سَنَد»: نشر الشهر، وشريط صحة الوكالات يعمل فلترًا،
 * ثم «بانتظار قرارك» والحملات الجارية، ثم صفوف الوكالات بخط نشاط 14 يومًا وشريط الرصيد.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { AdminPublisherNav } from "@/components/admin/publishers/AdminPublisherNav";
import { PublisherRequestsPanel } from "@/components/admin/publishers/PublisherRequestsPanel";
import { getHealthMeta } from "@/components/admin/publishers/publisherHealth";
import { CreatePublisherDialog } from "@/components/admin/publishers/CreatePublisherDialog";
import { campaignPeriod, type CampaignSummary } from "@/components/publisher/campaignTypes";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AgencyMark,
  AsideRow,
  Chip,
  Num,
  PageTop,
  PortalHero,
  PortalPage,
  PortalRoot,
  SearchBox,
  Sec,
  Spark,
  todayLong,
  waitAge,
} from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { formatDateShort, formatNumber, formatRelativeTime } from "@/lib/format";
import { ACTION_KIND_LABELS, type ActionQueueItem } from "@shared/publisherCampaigns";
import {
  ChevronLeft,
  Clock,
  FileText,
  Infinity as InfinityIcon,
  Plus,
  RefreshCw,
  Send,
  Share2,
  UserPlus,
  Undo2,
  CheckCircle2,
} from "lucide-react";

interface AgencyPulse {
  publishedThisMonth: number;
  publishedPreviousPeriod: number;
  last14Days: number[];
}

interface RichPublisher {
  id: string;
  kind?: "organization" | "individual" | string;
  agencyName: string;
  logoUrl: string | null;
  contactPerson: string;
  isActive: boolean;
  autoPublish: boolean;
  publishingEndsAt: string | null;
  createdAt: string;
  health: string;
  activeCredit: {
    packageName: string;
    isUnlimited: boolean;
    totalCredits: number;
    usedCredits: number;
    remainingCredits: number;
    expiryDate: string | null;
  } | null;
  lastPackage: {
    packageName: string;
    expiryDate: string | null;
    cancelled: boolean;
  } | null;
  totalArticles: number;
  publishedArticles: number;
  lastActivityAt: string | null;
  openRequests: number;
  pulse?: AgencyPulse;
}

interface PublishersSummary {
  total: number;
  active: number;
  suspended: number;
  noValidPackage: number;
  windowEnded: number;
  needsAttention: number;
  expiringSoon: number;
  openRequests: number;
}

/** أربع مجموعات صحة يفهمها المسؤول بنظرة، وكل حالة من الخادم تقع في واحدة. */
const HEALTH_GROUPS = [
  { key: "ok", label: "تعمل", color: "#22B07D", states: ["healthy"] },
  { key: "warn", label: "تحتاج انتباه", color: "#F0A92E", states: ["expiring_soon", "credits_out", "package_expired", "window_ended"] },
  { key: "none", label: "بلا باقة", color: "#9BB6CC", states: ["no_package"] },
  { key: "off", label: "موقوفة", color: "#C6D0DA", states: ["suspended"] },
] as const;
type GroupKey = "all" | (typeof HEALTH_GROUPS)[number]["key"];

const groupOf = (health: string): GroupKey =>
  (HEALTH_GROUPS.find((g) => (g.states as readonly string[]).includes(health))?.key ?? "none") as GroupKey;

const daysUntil = (date: string | null) =>
  date ? Math.ceil((new Date(date).getTime() - Date.now()) / 86_400_000) : null;

const KIND_ICON: Record<string, { icon: typeof FileText; tone: string }> = {
  article_review: { icon: FileText, tone: "c-a" },
  agency_tweet: { icon: Share2, tone: "c-v" },
  request_open: { icon: RefreshCw, tone: "c-b" },
  renewal_accepted: { icon: CheckCircle2, tone: "c-g" },
  article_returned: { icon: Undo2, tone: "c-n" },
  offer_sent: { icon: Send, tone: "c-n" },
};

function QueueLink({ href, primary, children }: { href: string; primary: boolean; children: React.ReactNode }) {
  const [path, hash] = href.split("#");
  const cls = `pp-btn sm ${primary ? "p" : "sb"}`;
  if (hash && typeof window !== "undefined" && window.location.pathname === path) {
    return (
      <a
        href={href}
        className={cls}
        onClick={(e) => {
          e.preventDefault();
          document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

function expiryTag(p: RichPublisher): { text: string; tone: string } {
  if (!p.isActive) return { text: "موقوفة", tone: "t-n" };
  const date = p.activeCredit?.expiryDate ?? p.publishingEndsAt;
  if (!p.activeCredit) {
    if (p.lastPackage) {
      return {
        text: `${p.lastPackage.cancelled ? "أُلغيت" : "انتهت"} الباقة${p.lastPackage.expiryDate ? ` ${formatDateShort(p.lastPackage.expiryDate)}` : ""}`,
        tone: "t-r",
      };
    }
    return { text: "لم تُضف باقة", tone: "t-n" };
  }
  const days = daysUntil(date);
  if (days === null) return { text: "بلا تاريخ انتهاء", tone: "t-n" };
  if (days < 0) return { text: `انتهت ${formatDateShort(date)}`, tone: "t-r" };
  return { text: `تنتهي بعد ${formatNumber(days)} يومًا`, tone: days <= 7 ? "t-r" : days <= 30 ? "t-a" : "t-n" };
}

function CreditCell({ p }: { p: RichPublisher }) {
  const c = p.activeCredit;
  if (!c) return <div style={{ width: 130, fontSize: 12.5, color: "var(--pp-ink3)" }}>بلا باقة نشطة</div>;
  if (c.isUnlimited) {
    return (
      <div style={{ width: 130 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: "var(--pp-ink2)" }}>
          <span style={{ display: "flex", gap: 4, alignItems: "center", color: "var(--pp-link)", fontWeight: 600 }}>
            <InfinityIcon className="h-4 w-4" aria-hidden="true" />
            مفتوحة
          </span>
          <Num>{formatNumber(c.usedCredits)} نُشر</Num>
        </div>
        <div className="pp-bar" style={{ marginTop: 6, background: "#D6ECFB" }} />
      </div>
    );
  }
  const low = c.remainingCredits <= 2;
  const pct = c.totalCredits > 0 ? (c.usedCredits / c.totalCredits) * 100 : 0;
  return (
    <div style={{ width: 130 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: "var(--pp-ink2)" }}>
        <span>
          متبقٍ <b className="pp-num" style={{ color: low ? "var(--pp-a)" : "var(--pp-ink)" }}>{formatNumber(c.remainingCredits)}</b>
        </span>
        <Num>
          {formatNumber(c.usedCredits)}/{formatNumber(c.totalCredits)}
        </Num>
      </div>
      <div className="pp-bar" style={{ marginTop: 6 }}>
        <i style={{ width: `${Math.min(100, pct)}%`, background: low ? "#F0A92E" : "#1E9BE6" }} />
      </div>
    </div>
  );
}

export default function AdminPublishers() {
  useRoleProtection("admin");
  const [, navigate] = useLocation();
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<GroupKey>("all");
  const [side, setSide] = useState<"sabq" | "agency">("sabq");
  const [showAllQueue, setShowAllQueue] = useState(false);
  const [page, setPage] = useState(1);
  const [kindFilter, setKindFilter] = useState<"all" | "organization" | "individual">("all");
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  const { data: listData, isLoading } = useQuery<{
    publishers: RichPublisher[];
    total: number;
    limit: number;
    healthCounts?: Record<string, number> | null;
    kindCounts?: { organization: number; individual: number } | null;
  }>({
    queryKey: ["/api/admin/publishers/rich-list", { page, limit: 60, ...(kindFilter === "all" ? {} : { kind: kindFilter }) }],
  });
  const publishers = Array.isArray(listData?.publishers) ? listData!.publishers : [];
  const total = Number(listData?.total) || 0;
  const limit = Number(listData?.limit) || 60;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const { data: monthStats } = useQuery<{ published: number; previousPeriod: number | null }>({
    queryKey: ["/api/admin/publishers/analytics", { range: "month" }],
    refetchInterval: 300_000,
  });
  const { data: summary } = useQuery<PublishersSummary>({
    queryKey: ["/api/admin/publishers/summary"],
    refetchInterval: 120_000,
  });
  const { data: queue, isLoading: queueLoading } = useQuery<{ sabq: ActionQueueItem[]; agency: ActionQueueItem[] }>({
    queryKey: ["/api/admin/publishers/action-queue"],
    refetchInterval: 60_000,
  });
  const { data: campaignsData } = useQuery<{ campaigns: CampaignSummary[] }>({
    queryKey: ["/api/admin/publishers/campaigns"],
  });
  const { data: applications } = useQuery<{ counts: { pending: number } }>({
    queryKey: ["/api/admin/publisher-applications?status=pending"],
  });

  const sabqQueue = Array.isArray(queue?.sabq) ? queue!.sabq : [];
  const agencyQueue = Array.isArray(queue?.agency) ? queue!.agency : [];
  const campaigns = Array.isArray(campaignsData?.campaigns) ? campaignsData!.campaigns : [];
  const pendingApplications = Number(applications?.counts?.pending) || 0;
  const queueItems = side === "sabq" ? sabqQueue : agencyQueue;

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { ok: 0, warn: 0, none: 0, off: 0 };
    // من الخادم على كل الوكالات؛ وعند غيابه نعدّ الصفحة المحمّلة
    const all = listData?.healthCounts;
    if (all) {
      for (const [state, n] of Object.entries(all)) counts[groupOf(state)] += Number(n) || 0;
    } else {
      for (const p of publishers) counts[groupOf(p.health)] += 1;
    }
    return counts;
  }, [publishers, listData?.healthCounts]);

  // إجمالي نشر الشهر لكل الوكالات من مسار التحليلات (لا من صفحة القائمة)
  const monthPublished = Number(monthStats?.published ?? 0);
  const prevPublished = Number(monthStats?.previousPeriod ?? 0);
  const hasPulse = !!monthStats;
  const delta = prevPublished > 0 ? Math.round(((monthPublished - prevPublished) / prevPublished) * 100) : null;
  const agencyTotal = summary?.total ?? total;

  const filtered = publishers.filter((p) => {
    if (search && !p.agencyName.toLowerCase().includes(search.toLowerCase())) return false;
    return group === "all" || groupOf(p.health) === group;
  });

  const oldest = sabqQueue[0];
  const oldestAge = oldest ? waitAge(oldest.waitingSince) : null;
  const firstRequest = sabqQueue.findIndex((i) => i.kind === "request_open" || i.kind === "renewal_accepted");

  const tips: PortalTip[] = [];
  if (oldest) {
    tips.push({
      say: (
        <>
          أقدم ما ينتظرك {ACTION_KIND_LABELS[oldest.kind]} من «{oldest.agencyName}» {oldestAge?.text}.
        </>
      ),
      target: "queue-0",
      action: { label: oldest.action, run: () => navigate(oldest.href.split("#")[0] || oldest.href) },
    });
  }
  if (groupCounts.warn > 0) {
    tips.push({
      say: (
        <>
          <Num>{groupCounts.warn}</Num> {groupCounts.warn === 1 ? "وكالة تحتاج" : "وكالات تحتاج"} انتباهًا: باقة تنتهي قريبًا أو نفدت موادها.
        </>
      ),
      target: "health",
      action: { label: "اعرضها", run: () => setGroup("warn") },
    });
  }
  if (firstRequest > 0 && firstRequest < 3) {
    const r = sabqQueue[firstRequest];
    tips.push({
      say: <>«{r.agencyName}» تنتظر ردك على طلبها {waitAge(r.waitingSince).text}.</>,
      target: `queue-${firstRequest}`,
      action: { label: r.action, run: () => document.getElementById("requests")?.scrollIntoView({ behavior: "smooth" }) },
    });
  }
  if (!tips.length && !queueLoading) {
    tips.push({ say: <>لا شيء ينتظر قرارك الآن. أخبرك هنا حين يصل خبر أو طلب جديد.</>, home: true });
  }

  const shownQueue = showAllQueue ? queueItems : queueItems.slice(0, 3);

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <PortalPage bot="sanad" tips={tips} pageKey="admin-publishers-list">
            <PageTop
              title="إدارة الناشرين"
              sub="الوكالات التي تنشر في سبق: باقاتها، وموادها، وما ينتظر قرارك."
              actions={
                <button type="button" className="pp-btn p" onClick={() => setShowCreateDialog(true)} data-testid="button-add-publisher">
                  <Plus className="h-[18px] w-[18px]" />
                  إضافة ناشر
                </button>
              }
            />
            <div style={{ marginBottom: 18 }}>
              <AdminPublisherNav />
            </div>

            <PortalHero
              testId="publishers-hero"
              eyebrow={
                <>
                  <span className="pp-pulse" />
                  {todayLong()}
                </>
              }
              big={
                <>
                  <Num>{formatNumber(groupCounts.ok + groupCounts.warn)}</Num> وكالة تعمل
                </>
              }
              unit={`من ${formatNumber(agencyTotal)}`}
              say={
                <>
                  {hasPulse ? (
                    <>
                      نشرت الوكالات <b className="pp-num">{formatNumber(monthPublished)}</b> خبرًا هذا الشهر
                      {delta !== null ? (
                        <>
                          ، {delta >= 0 ? "أعلى" : "أقل"} من الفترة نفسها في الشهر الماضي بـ <b className="pp-num">{Math.abs(delta)}%</b>
                        </>
                      ) : null}
                      .{" "}
                    </>
                  ) : null}
                  {sabqQueue.length ? (
                    <>
                      أمامك <b className="pp-num">{formatNumber(sabqQueue.length)}</b> {sabqQueue.length === 1 ? "أمر" : "أمور"} اليوم
                      {oldest ? (
                        <>
                          ، أقدمها من «{oldest.agencyName}» {oldestAge?.text}
                        </>
                      ) : null}
                      .
                    </>
                  ) : (
                    <>لا شيء ينتظر قرارك الآن.</>
                  )}
                </>
              }
              extra={
                <>
                  <div className="pp-health" data-pp-target="health" role="group" aria-label="صحة الوكالات">
                    {HEALTH_GROUPS.filter((g) => groupCounts[g.key] > 0).map((g) => (
                      <button
                        key={g.key}
                        type="button"
                        title={`${g.label}: ${groupCounts[g.key]}`}
                        aria-label={`${g.label}: ${groupCounts[g.key]}`}
                        style={{ flex: groupCounts[g.key], background: g.color }}
                        className={group !== "all" && group !== g.key ? "dim" : ""}
                        onClick={() => setGroup(group === g.key ? "all" : g.key)}
                        data-testid={`health-bar-${g.key}`}
                      />
                    ))}
                  </div>
                  <div className="pp-legend">
                    <button type="button" className={group === "all" ? "on" : ""} onClick={() => setGroup("all")}>
                      الكل <Num>{formatNumber(publishers.length)}</Num>
                    </button>
                    {HEALTH_GROUPS.map((g) => (
                      <button
                        key={g.key}
                        type="button"
                        className={group === g.key ? "on" : ""}
                        onClick={() => setGroup(group === g.key ? "all" : g.key)}
                        data-testid={`health-legend-${g.key}`}
                      >
                        <i style={{ background: g.color }} />
                        {g.label} <Num>{formatNumber(groupCounts[g.key])}</Num>
                      </button>
                    ))}
                  </div>
                </>
              }
              aside={
                <>
                  <AsideRow label="بانتظار سبق" value={<Num>{formatNumber(sabqQueue.length)}</Num>} />
                  <AsideRow label="بانتظار الوكالات" value={<Num>{formatNumber(agencyQueue.length)}</Num>} />
                  <AsideRow label="حملات جارية" value={<Num>{formatNumber(campaigns.length)}</Num>} />
                  <AsideRow label="طلبات انضمام" value={<Num>{formatNumber(pendingApplications)}</Num>} />
                </>
              }
            />

            <div className="pp-grid2">
              <div>
                <div className="pp-sec">
                  <h3>بانتظار قرارك</h3>
                  <div className="pp-chips">
                    <Chip on={side === "sabq"} onClick={() => setSide("sabq")} count={sabqQueue.length} testId="queue-tab-sabq">
                      عند سبق
                    </Chip>
                    <Chip on={side === "agency"} onClick={() => setSide("agency")} count={agencyQueue.length} testId="queue-tab-agency">
                      عند الوكالات
                    </Chip>
                  </div>
                </div>
                <div className="pp-cards" data-testid="admin-action-queue">
                  {queueLoading ? (
                    <Skeleton className="h-24 rounded-2xl" />
                  ) : shownQueue.length === 0 ? (
                    <div className="pp-card">
                      <div className="pp-empty" style={{ width: "100%" }}>
                        {side === "sabq" ? "لا شيء ينتظر سبق الآن." : "لا شيء ينتظر الوكالات الآن."}
                      </div>
                    </div>
                  ) : (
                    shownQueue.map((item, i) => {
                      const k = KIND_ICON[item.kind] ?? KIND_ICON.article_review;
                      const Icon = k.icon;
                      const age = waitAge(item.waitingSince);
                      return (
                        <div
                          key={`${item.kind}-${item.id}`}
                          className="pp-card"
                          data-pp-target={side === "sabq" ? `queue-${i}` : undefined}
                          data-testid={`queue-item-${item.id}`}
                        >
                          <div className={`pp-ico ${k.tone}`}>
                            <Icon />
                          </div>
                          <div className="pp-tx">
                            <b>
                              {ACTION_KIND_LABELS[item.kind]}: «{item.agencyName}»
                            </b>
                            <small>{item.title}</small>
                            <div className="pp-meta">
                              <span className={`pp-age ${age.tone}`}>{age.text}</span>
                              {item.detail ? <span>{item.detail}</span> : null}
                              {side === "agency" ? <span>الدور على: {item.owner}</span> : null}
                            </div>
                          </div>
                          <QueueLink href={item.href} primary={side === "sabq" && i === 0}>
                            {item.action}
                          </QueueLink>
                        </div>
                      );
                    })
                  )}
                  {pendingApplications > 0 && side === "sabq" ? (
                    <div className="pp-card">
                      <div className="pp-ico c-v">
                        <UserPlus />
                      </div>
                      <div className="pp-tx">
                        <b>
                          {pendingApplications === 1 ? "طلب انضمام جديد" : `${formatNumber(pendingApplications)} طلبات انضمام`}
                        </b>
                        <small>وكالات تريد النشر في سبق، بياناتها كاملة في صفحة الطلبات.</small>
                      </div>
                      <Link href="/dashboard/admin/publisher-applications" className="pp-btn sm sb">
                        افتح الطلبات
                      </Link>
                    </div>
                  ) : null}
                  {queueItems.length > 3 ? (
                    <button type="button" className="pp-btn sm s" style={{ alignSelf: "flex-start" }} onClick={() => setShowAllQueue((v) => !v)}>
                      {showAllQueue ? "أقل" : `كل ما ينتظر (${formatNumber(queueItems.length)})`}
                    </button>
                  ) : null}
                </div>
              </div>

              <div>
                <Sec title="الحملات الجارية" aside="كل ملفات الوكالات" />
                <div className="pp-grp" style={{ margin: 0 }} data-testid="admin-running-campaigns">
                  {campaigns.length === 0 ? (
                    <div className="pp-empty">لا حملات جارية الآن.</div>
                  ) : (
                    campaigns.slice(0, 5).map((c) => {
                      const pct = c.counts.total > 0 ? (c.counts.published / c.counts.total) * 100 : 0;
                      return (
                        <Link key={c.id} href={`/dashboard/admin/publisher-campaigns/${c.id}`} className="pp-row">
                          <div className="pp-tx">
                            <b>{c.name}</b>
                            <small>
                              {[c.agencyName, c.clientName ? `العميل: ${c.clientName}` : null, campaignPeriod(c.startsOn, c.endsOn)]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            <div className="pp-bar" style={{ marginTop: 8 }}>
                              <i style={{ width: `${pct}%` }} />
                            </div>
                            <div className="pp-meta">
                              <Num>
                                {formatNumber(c.counts.published)} منشورة من {formatNumber(c.counts.total)}
                              </Num>
                              {c.counts.withSabq ? <span>{formatNumber(c.counts.withSabq)} عند المحرر</span> : null}
                            </div>
                          </div>
                          <div className="pp-end" style={{ flexDirection: "column", alignItems: "flex-end", gap: 0 }}>
                            <b className="pp-num" style={{ fontSize: 18 }}>
                              {formatNumber(c.views)}
                            </b>
                            <small style={{ color: "var(--pp-ink3)", fontSize: 12 }}>قراءة</small>
                          </div>
                        </Link>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="pp-tools">
              <div className="pp-sec" style={{ margin: 0 }}>
                <h3>{kindFilter === "individual" ? "الأفراد" : kindFilter === "organization" ? "الجهات" : "الناشرون"}</h3>
                <small>{group === "all" ? "كل الحالات" : HEALTH_GROUPS.find((g) => g.key === group)?.label}</small>
              </div>
              <div className="pp-chips" data-testid="publisher-kind-filter">
                <Chip
                  on={kindFilter === "all"}
                  onClick={() => { setKindFilter("all"); setPage(1); }}
                  count={(listData?.kindCounts?.organization ?? 0) + (listData?.kindCounts?.individual ?? 0)}
                  testId="kind-all"
                >
                  الكل
                </Chip>
                <Chip
                  on={kindFilter === "organization"}
                  onClick={() => { setKindFilter("organization"); setPage(1); }}
                  count={listData?.kindCounts?.organization ?? 0}
                  testId="kind-organization"
                >
                  جهات
                </Chip>
                <Chip
                  on={kindFilter === "individual"}
                  onClick={() => { setKindFilter("individual"); setPage(1); }}
                  count={listData?.kindCounts?.individual ?? 0}
                  testId="kind-individual"
                >
                  أفراد
                </Chip>
              </div>
              <SearchBox value={search} onChange={setSearch} placeholder="ابحث بالاسم" testId="input-search" />
            </div>
            <div className="pp-grp" data-testid="agency-list">
              {isLoading ? (
                <div style={{ padding: 16 }}>
                  <Skeleton className="h-48 rounded-2xl" />
                </div>
              ) : filtered.length === 0 ? (
                <div className="pp-empty">{search || group !== "all" || kindFilter !== "all" ? "لا نتائج تطابق هذا الاختيار." : "ابدأ بإضافة ناشر جديد."}</div>
              ) : (
                filtered.map((p) => {
                  const health = getHealthMeta(p.health);
                  const exp = expiryTag(p);
                  return (
                    <Link key={p.id} href={`/dashboard/admin/publishers/${p.id}`} className="pp-row" data-testid={`publisher-card-${p.id}`}>
                      <div style={{ opacity: p.isActive ? 1 : 0.6 }}>
                        <AgencyMark name={p.agencyName} logoUrl={p.logoUrl} />
                      </div>
                      <div className="pp-tx">
                        <b>{p.agencyName}</b>
                        <div className="pp-meta">
                          {p.kind === "individual" ? <span className="pp-tag t-b">فرد</span> : null}
                          <span className={`pp-tag ${p.autoPublish ? "t-v" : "t-n"}`}>{p.autoPublish ? "نشر فوري" : "بمراجعة التحرير"}</span>
                          <span className={`pp-tag ${exp.tone}`} data-testid={`publisher-health-${p.id}`} title={health.label}>
                            {exp.text}
                          </span>
                          {p.openRequests > 0 ? <span className="pp-tag t-a">{formatNumber(p.openRequests)} طلب مفتوح</span> : null}
                          <span>آخر نشاط {p.lastActivityAt ? formatRelativeTime(p.lastActivityAt) : "—"}</span>
                        </div>
                      </div>
                      <div className="pp-end">
                        {p.pulse ? <Spark values={p.pulse.last14Days} color={health.operational ? "#1E9BE6" : "#C6D0DA"} /> : null}
                        <CreditCell p={p} />
                        <ChevronLeft className="h-[18px] w-[18px]" style={{ color: "#B5C1CD" }} />
                      </div>
                    </Link>
                  );
                })
              )}
              <div className="pp-foot">
                <Clock className="h-[15px] w-[15px] shrink-0" />
                الخط الصغير نشاط آخر 14 يومًا (اليوم على اليسار). الشريط رصيد الباقة، والمفتوحة بلا حد تظهر بعلامة ∞.
              </div>
            </div>

            {totalPages > 1 ? (
              <div className="pp-tools">
                <small style={{ color: "var(--pp-ink3)" }}>
                  صفحة <Num>{page}</Num> من <Num>{totalPages}</Num> · <Num>{formatNumber(total)}</Num> وكالة
                </small>
                <div className="pp-chips">
                  <button type="button" className="pp-btn sm s" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                    السابق
                  </button>
                  <button type="button" className="pp-btn sm s" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                    التالي
                  </button>
                </div>
              </div>
            ) : null}

            <div id="requests" className="scroll-mt-24">
              <PublisherRequestsPanel openCount={summary?.openRequests ?? 0} />
            </div>
          </PortalPage>
        </PortalRoot>

        <CreatePublisherDialog open={showCreateDialog} onOpenChange={setShowCreateDialog} mode="create" />
      </div>
    </DashboardLayout>
  );
}
