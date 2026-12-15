/**
 * تحليلات الناشرين (تصور 2026-12-15، الشاشة 3): نشر الفترة مقارنة بالشهر الماضي،
 * والأشهر الستة، ونسبة الموافقة، ومن تُعاد موادها، ومدة انتظار المراجعة، والأكثر نشرًا.
 * الأرقام كلها من الخادم (/api/admin/publishers/analytics)، ولا إيرادات مقدّرة.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { AdminPublisherNav } from "@/components/admin/publishers/AdminPublisherNav";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDecimal, formatNumber } from "@/lib/format";
import {
  AgencyMark,
  AsideRow,
  Bars,
  Donut,
  Num,
  PageTop,
  PortalHero,
  PortalPage,
  PortalRoot,
  Sec,
} from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { ChevronLeft, Clock } from "lucide-react";

type Range = "month" | "30d" | "all";

interface Analytics {
  range: Range;
  published: number;
  previousPeriod: number | null;
  rejected: number;
  returnedNow: number;
  pendingNow: number;
  review: { avgHours: number | null; maxHours: number | null; samples: number };
  monthly: Array<{ month: string; published: number }>;
  credits: { used: number; total: number; unlimitedPackages: number; activePackages: number };
  topAgencies: Array<{ publisherId: string; agencyName: string; logoUrl: string | null; published: number; remaining: number | "unlimited" | null }>;
  rework: Array<{ publisherId: string; agencyName: string; returnedNow: number; rejected: number; published: number }>;
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1] ?? key;
const RANGES: { key: Range; label: string }[] = [
  { key: "month", label: "هذا الشهر" },
  { key: "30d", label: "آخر 30 يومًا" },
  { key: "all", label: "كل الفترات" },
];

const hours = (h: number | null) => (h === null ? "—" : h < 1 ? `${Math.max(1, Math.round(h * 60))} دقيقة` : `${formatDecimal(h, 1)} ساعة`);

export default function AdminPublisherAnalytics() {
  useRoleProtection("admin");
  const [, navigate] = useLocation();
  const [range, setRange] = useState<Range>("month");
  const { data, isLoading } = useQuery<Analytics>({ queryKey: [`/api/admin/publishers/analytics?range=${range}`] });

  const decided = (data?.published ?? 0) + (data?.rejected ?? 0);
  const approval = decided ? ((data?.published ?? 0) / decided) * 100 : null;
  const delta =
    data?.previousPeriod !== null && data?.previousPeriod !== undefined && data.previousPeriod > 0
      ? Math.round(((data.published - data.previousPeriod) / data.previousPeriod) * 100)
      : null;
  const top = data?.topAgencies ?? [];
  const leader = top[0];
  const leaderShare = leader && data?.published ? Math.round((leader.published / data.published) * 100) : null;
  const worst = data?.rework?.[0];
  const worstShare = worst ? Math.round(((worst.returnedNow + worst.rejected) / Math.max(1, worst.returnedNow + worst.rejected + worst.published)) * 100) : null;
  const maxTop = Math.max(1, ...top.map((t) => t.published));
  const creditPct = data?.credits.total ? (data.credits.used / data.credits.total) * 100 : 0;

  const tips: PortalTip[] = [];
  if (worst && worstShare !== null && worstShare >= 20) {
    tips.push({
      say: (
        <>
          <Num>{worstShare}%</Num> من مواد «{worst.agencyName}» أُعيدت أو رُفضت. رسالة توجيه قصيرة لهم توفر وقت المحررين.
        </>
      ),
      target: "rework",
      action: { label: "افتح ملف الوكالة", run: () => navigate(`/dashboard/admin/publishers/${worst.publisherId}`) },
    });
  }
  if (data?.pendingNow) {
    tips.push({
      say: (
        <>
          <Num>{data.pendingNow}</Num> {data.pendingNow === 1 ? "مادة تنتظر" : "مواد تنتظر"} المراجعة الآن، ومتوسط الانتظار {hours(data.review.avgHours)}.
        </>
      ),
      target: "wait",
      action: { label: "راجِع الآن", run: () => navigate("/dashboard/admin/publisher-articles") },
    });
  }
  if (!tips.length && data) tips.push({ say: <>الأرقام هادئة في هذه الفترة. لا وكالة تتكرر إعادة موادها.</>, home: true });

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <PortalPage bot="sanad" tips={tips} pageKey="admin-publishers-analytics">
            <PageTop
              crumb={
                <>
                  الرئيسية <ChevronLeft className="h-3.5 w-3.5" /> الأعمال والاشتراكات <ChevronLeft className="h-3.5 w-3.5" /> الناشرون
                </>
              }
              title="إدارة الناشرين"
              sub="الوكالات التي تنشر في سبق: باقاتها، وموادها، وما ينتظر قرارك."
            />
            <div style={{ marginBottom: 18 }}>
              <AdminPublisherNav />
            </div>

            <PortalHero
              eyebrow={
                <div className="pp-seg" data-testid="select-time-range">
                  {RANGES.map((r) => (
                    <button key={r.key} type="button" className={range === r.key ? "on" : ""} onClick={() => setRange(r.key)}>
                      {r.label}
                    </button>
                  ))}
                </div>
              }
              big={
                <>
                  <Num>{isLoading ? "…" : formatNumber(data?.published ?? 0)}</Num> خبرًا نُشر
                </>
              }
              unit={RANGES.find((r) => r.key === range)?.label}
              say={
                data ? (
                  <>
                    {delta !== null ? (
                      <>
                        {delta >= 0 ? "أعلى" : "أقل"} من الفترة نفسها في الشهر الماضي بـ <b className="pp-num">{Math.abs(delta)}%</b>.{" "}
                      </>
                    ) : null}
                    {leader && leaderShare !== null ? (
                      <>
                        «{leader.agencyName}» وحدها نشرت <b className="pp-num">{leaderShare}%</b> من أخبار الوكالات.
                      </>
                    ) : (
                      <>لم تنشر الوكالات شيئًا في هذه الفترة.</>
                    )}
                  </>
                ) : null
              }
              aside={
                <>
                  <AsideRow label="الباقات السارية" value={<Num>{formatNumber(data?.credits.activePackages ?? 0)}</Num>} />
                  <AsideRow
                    label="الرصيد المستخدم (المحدودة)"
                    value={
                      <Num>
                        {formatNumber(data?.credits.used ?? 0)} / {formatNumber(data?.credits.total ?? 0)}
                      </Num>
                    }
                  />
                  <div className="pp-bar">
                    <i style={{ width: `${Math.min(100, creditPct)}%` }} />
                  </div>
                  <AsideRow label="باقات مفتوحة بلا حد" value={<Num>{formatNumber(data?.credits.unlimitedPackages ?? 0)}</Num>} />
                </>
              }
            />

            {isLoading || !data ? (
              <Skeleton className="h-64 rounded-3xl" />
            ) : (
              <>
                <div className="pp-grid2">
                  <div className="pp-grp" style={{ margin: 0 }}>
                    <div className="pp-sec" style={{ margin: "16px 18px 0" }}>
                      <h3>الأخبار المنشورة شهريًا</h3>
                      <small>آخر 6 أشهر</small>
                    </div>
                    <Bars data={data.monthly.map((m, i) => ({ label: monthName(m.month), value: m.published, shown: formatNumber(m.published), on: i === data.monthly.length - 1 }))} />
                  </div>
                  <div className="pp-grp" style={{ margin: 0 }}>
                    <div className="pp-row">
                      <Donut percent={approval ?? 0} color="#22B07D" soft="#E8F6EF" />
                      <div className="pp-tx">
                        <b>نسبة الموافقة</b>
                        <small>
                          {decided ? (
                            <>
                              من <Num>{formatNumber(decided)}</Num> مادة حُسمت: <Num>{formatNumber(data.published)}</Num> نُشرت، و<Num>{formatNumber(data.rejected)}</Num> رُفضت. وعند الوكالات الآن{" "}
                              <Num>{formatNumber(data.returnedNow)}</Num> مادة أُعيدت للتعديل.
                            </>
                          ) : (
                            "لا مواد حُسمت في هذه الفترة."
                          )}
                        </small>
                      </div>
                    </div>
                    <div className="pp-row" data-pp-target="rework">
                      <Donut percent={worstShare ?? 0} color="#F0A92E" soft="#FFF6E5" />
                      <div className="pp-tx">
                        {worst ? (
                          <>
                            <b>«{worst.agencyName}» أكثر من تُعاد موادها</b>
                            <small>
                              <Num>{formatNumber(worst.returnedNow)}</Num> معادة الآن، و<Num>{formatNumber(worst.rejected)}</Num> مرفوضة، مقابل <Num>{formatNumber(worst.published)}</Num> منشورة.
                            </small>
                          </>
                        ) : (
                          <>
                            <b>لا مواد معادة أو مرفوضة</b>
                            <small>كل ما أرسلته الوكالات في هذه الفترة نُشر.</small>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="pp-row" data-pp-target="wait">
                      <div className="pp-ico c-b">
                        <Clock />
                      </div>
                      <div className="pp-tx">
                        <b>متوسط انتظار المراجعة {hours(data.review.avgHours)}</b>
                        <small>
                          {data.review.samples ? (
                            <>
                              أطول انتظار في الفترة {hours(data.review.maxHours)}، من <Num>{formatNumber(data.review.samples)}</Num> مادة رُوجعت ثم نُشرت.
                            </>
                          ) : (
                            "لا مواد رُوجعت ثم نُشرت في هذه الفترة."
                          )}
                        </small>
                      </div>
                    </div>
                  </div>
                </div>

                <Sec title="الأكثر نشرًا" aside="المتبقي من الباقة على اليسار" />
                <div className="pp-grp" data-testid="top-agencies">
                  {top.length === 0 ? (
                    <div className="pp-empty">لا نشر في هذه الفترة.</div>
                  ) : (
                    top.map((t, i) => {
                      const remaining = t.remaining === "unlimited" ? "∞" : t.remaining === null ? "0" : formatNumber(t.remaining);
                      const low = t.remaining !== "unlimited" && (t.remaining ?? 0) <= 2;
                      return (
                        <Link key={t.publisherId} href={`/dashboard/admin/publishers/${t.publisherId}`} className="pp-row">
                          <b className="pp-num" style={{ width: 20, color: "var(--pp-ink3)" }}>
                            {i + 1}
                          </b>
                          <AgencyMark name={t.agencyName} logoUrl={t.logoUrl} size={40} />
                          <div className="pp-tx">
                            <b>{t.agencyName}</b>
                            <div className="pp-bar" style={{ marginTop: 8, maxWidth: 420 }}>
                              <i style={{ width: `${(t.published / maxTop) * 100}%` }} />
                            </div>
                          </div>
                          <div className="pp-end">
                            <b className="pp-num" style={{ fontSize: 18 }}>
                              {formatNumber(t.published)}
                            </b>
                            <span className={`pp-tag ${low ? "t-a" : "t-n"}`}>
                              متبقٍ <Num>{remaining}</Num>
                            </span>
                          </div>
                        </Link>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </PortalPage>
        </PortalRoot>
      </div>
    </DashboardLayout>
  );
}
