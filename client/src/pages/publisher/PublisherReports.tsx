import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Printer } from "lucide-react";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import type { VsUsual } from "@/components/publisher/ArticleInsights";
import { PublisherPrintReport, type PrintReportArticle } from "@/components/publisher/PublisherPrintReport";
import { formatCompactNumber, formatDateShort, formatNumber } from "@/lib/format";
import { Bars, PageTop, PortalHero, PortalPage } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { monthName, ratioText } from "@/components/publishers-portal/agencyUi";

interface MonthlyReport {
  month: string;
  agencyName: string;
  totals: { published: number; views: number };
  previous: { published: number; views: number };
  categories: Array<{ name: string; published: number; views: number; usualMedian: number | null }>;
  topArticles: Array<{
    id: string;
    title: string;
    views: number | null;
    publishedAt: string | null;
    categoryName: string | null;
    vsUsual: VsUsual | null;
  }>;
  articles?: PrintReportArticle[];
  authors: Array<{ name: string; published: number; views: number }>;
  availableMonths: string[];
  generatedAt: string;
}

const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", { month: "long", year: "numeric", timeZone: "UTC" });

const currentMonth = () => new Date().toISOString().slice(0, 7);

const shortMonth = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("ar-SA-u-ca-gregory", { month: "short", timeZone: "UTC" });

function pct(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/**
 * التقرير الشهري للوكالة: شريط الأشهر ثم ورقة التقرير كما تُطبع.
 * الطباعة نفسها من PublisherPrintReport (ورقة مستقلة على body).
 */
export default function PublisherReports() {
  usePublisherAccess();
  const [month, setMonth] = useState(() => {
    const now = new Date();
    // مطلع الشهر يعرض الشهر المنقضي افتراضيًا: الحالي بالكاد بدأ
    if (now.getUTCDate() <= 5) {
      const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      return prev.toISOString().slice(0, 7);
    }
    return currentMonth();
  });

  const { data, isLoading } = useQuery<MonthlyReport>({ queryKey: ["/api/publisher/portal/reports/monthly", { month }] });

  const months = Array.from(new Set([currentMonth(), month, ...(Array.isArray(data?.availableMonths) ? data!.availableMonths : [])]))
    .sort()
    .slice(-12);
  const categories = Array.isArray(data?.categories) ? data!.categories : [];
  const topArticles = Array.isArray(data?.topArticles) ? data!.topArticles : [];
  const authors = Array.isArray(data?.authors) ? data!.authors : [];
  const reportMonth = data?.month ?? month;
  const inProgress = reportMonth === currentMonth();
  const [ry, rm] = reportMonth.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(ry, rm, 0)).getUTCDate();
  const countedDays = inProgress ? new Date().getUTCDate() : daysInMonth;

  const { data: overview } = useQuery<{
    monthlyPublishing?: Array<{ month: string; published: number; views: number }>;
    publisher?: { contactPerson?: string | null; logoUrl?: string | null };
    activeCredit?: { packageName?: string | null; isUnlimited?: boolean; remainingCredits?: number; expiryDate?: string | null } | null;
  }>({ queryKey: ["/api/publisher/portal/overview"] });
  const series = Array.isArray(overview?.monthlyPublishing) ? overview!.monthlyPublishing : [];
  const byMonth = new Map(series.map((m) => [m.month, m]));
  const trend = series.filter((m) => m.month <= reportMonth).slice(-6);
  const credit = overview?.activeCredit;
  const packageLine = credit
    ? [
        credit.packageName,
        credit.isUnlimited ? null : `المتبقي ${formatNumber(credit.remainingCredits ?? 0)}`,
        credit.expiryDate ? `حتى ${formatDateShort(new Date(new Date(credit.expiryDate).getTime() - 1))}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  const totalCat = categories.reduce((s, c) => s + c.published, 0) || 1;
  const viewsDelta = data ? pct(data.totals.views, data.previous.views) : null;
  const lead = topArticles[0];
  const leadShare = data && lead && data.totals.views > 0 ? Math.round(((lead.views ?? 0) / data.totals.views) * 100) : null;
  const print = () => void document.fonts.ready.then(() => window.print());

  const tips: PortalTip[] = [
    {
      say: <>هذا تقرير الشهر كما سيُطبع. اختاروا أي شهر من الشريط، ثم احفظوه PDF من نافذة الطباعة.</>,
      target: "paper",
      action: { label: "اطبعه", run: print },
    },
  ];

  return (
    <PublisherLayout>
      {data ? (
        <PublisherPrintReport
          data={{
            month: data.month,
            monthLabel: monthLabel(data.month),
            agencyName: data.agencyName,
            agencyLogoUrl: overview?.publisher?.logoUrl ?? null,
            contactPerson: overview?.publisher?.contactPerson ?? null,
            packageLine,
            generatedAt: String(data.generatedAt),
            inProgress,
            countedDays,
            daysInMonth,
            totals: data.totals,
            previous: data.previous,
            trend: trend.map((m) => ({ month: m.month, label: shortMonth(m.month), published: m.published })),
            categories,
            authors,
            topArticles,
            articles: Array.isArray(data.articles) ? data.articles : topArticles,
          }}
        />
      ) : null}
      <PortalPage bot="sanad" tips={tips} pageKey="agency-reports">
        <PageTop
          crumb="التقارير"
          title="التقارير الشهرية"
          sub="تقرير الوكالة بصفحة نظيفة، جاهز للطباعة والحفظ وإرساله لإدارتكم."
          actions={
            <button type="button" className="pp-btn p" onClick={print} data-testid="button-print-report">
              <Printer size={18} />
              طباعة / حفظ PDF
            </button>
          }
        />

        <PortalHero
          compact
          eyebrow={inProgress ? "الشهر الجاري" : "تقرير مكتمل"}
          big={monthName(reportMonth)}
          unit={inProgress ? "جارٍ" : "جاهز"}
          say={
            data ? (
              data.totals.published === 0 ? (
                <>لا أخبار منشورة في هذا الشهر.</>
              ) : (
                <>
                  <b className="pp-num">{formatCompactNumber(data.totals.views)}</b> قراءة لـ <b className="pp-num">{formatNumber(data.totals.published)}</b> خبرًا
                  {viewsDelta !== null ? (
                    <>
                      ، {viewsDelta >= 0 ? "أعلى" : "أقل"} من الشهر السابق بـ <b className="pp-num">{formatNumber(Math.abs(viewsDelta))}%</b>
                    </>
                  ) : null}
                  .{leadShare !== null && leadShare >= 30 ? <> ونحو {formatNumber(leadShare)}% منها من الخبر الأول.</> : null}
                </>
              )
            ) : (
              "جارٍ التحميل…"
            )
          }
        />

        <div className="pp-months" style={{ marginBottom: 18 }} data-testid="select-report-month">
          {months.map((m) => {
            const s = byMonth.get(m);
            return (
              <button key={m} type="button" className={`pp-mo${m === month ? " on" : ""}`} onClick={() => setMonth(m)} aria-pressed={m === month}>
                <b>{monthName(m)}</b>
                <small>{m === currentMonth() ? "جارٍ" : s ? `${formatNumber(s.published)} ${s.published >= 3 && s.published <= 10 ? "أخبار" : "خبرًا"}` : m.slice(0, 4)}</small>
              </button>
            );
          })}
        </div>

        {isLoading || !data ? (
          <div className="pp-paper">
            <div className="pp-empty">جارٍ التحميل…</div>
          </div>
        ) : (
          <div className="pp-paper" data-pp-target="paper" id="publisher-report" data-testid="publisher-report">
            <header>
              <div>
                <small style={{ color: "var(--pp-ink3)" }}>صحيفة سبق · تقرير الوكالة</small>
                <h3 style={{ margin: "2px 0 0", fontSize: 20 }}>
                  {data.agencyName} · {monthLabel(data.month)}
                </h3>
              </div>
              <small style={{ color: "var(--pp-ink3)" }} className="pp-num">
                أُعدّ في {formatDateShort(data.generatedAt)}
                {inProgress ? " · الشهر جارٍ" : ""}
              </small>
            </header>

            <div className="pp-kpis">
              <div>
                <b className="pp-num">{formatNumber(data.totals.published)}</b>
                <small>أخبار منشورة</small>
              </div>
              <div>
                <b className="pp-num">{formatCompactNumber(data.totals.views)}</b>
                <small>قراءة</small>
              </div>
              <div>
                <b className="pp-num">{data.totals.published ? formatCompactNumber(Math.round(data.totals.views / data.totals.published)) : "—"}</b>
                <small>متوسط الخبر</small>
              </div>
              <div>
                <b className="pp-num">
                  {countedDays} / {daysInMonth}
                </b>
                <small>{inProgress ? "الشهر جارٍ" : "شهر كامل"}</small>
              </div>
            </div>

            {trend.length > 1 ? (
              <>
                <div className="pp-sec">
                  <h3 style={{ fontSize: 15 }}>الأخبار المنشورة في آخر {formatNumber(trend.length)} أشهر</h3>
                </div>
                <Bars height={130} data={trend.map((m) => ({ label: monthName(m.month), value: m.published, on: m.month === data.month }))} />
              </>
            ) : null}

            {data.totals.published === 0 ? (
              <div className="pp-empty">لا توجد أخبار منشورة في هذا الشهر.</div>
            ) : (
              <>
                <div className="pp-grid2" style={{ margin: "10px 0 0" }}>
                  <div>
                    <div className="pp-sec">
                      <h3 style={{ fontSize: 15 }}>حسب القسم</h3>
                    </div>
                    {categories.map((c) => {
                      const share = Math.round((c.published / totalCat) * 100);
                      return (
                        <div key={c.name} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 13.5, margin: "6px 0" }}>
                          <span style={{ width: 70, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                          <div className="pp-bar" style={{ flex: 1 }}>
                            <i style={{ width: `${share}%` }} />
                          </div>
                          <span className="pp-num" style={{ width: 40, color: "var(--pp-ink3)" }}>{share}%</span>
                        </div>
                      );
                    })}
                  </div>
                  <div>
                    <div className="pp-sec">
                      <h3 style={{ fontSize: 15 }}>حسب عضو الفريق</h3>
                    </div>
                    {authors.length === 0 ? (
                      <small style={{ color: "var(--pp-ink3)" }}>—</small>
                    ) : (
                      authors.map((a) => (
                        <div key={a.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "7px 0", borderBottom: "1px solid var(--pp-hair)" }}>
                          <span>{a.name}</span>
                          <b className="pp-num">
                            {formatNumber(a.published)} {a.published >= 3 && a.published <= 10 ? "أخبار" : "خبرًا"}
                          </b>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="pp-sec" style={{ marginTop: 16 }}>
                  <h3 style={{ fontSize: 15 }}>الأعلى قراءة</h3>
                </div>
                {topArticles.map((a, i) => (
                  <div key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: "1px solid var(--pp-hair)", fontSize: 14 }}>
                    <b className="pp-num" style={{ width: 18, color: "var(--pp-ink3)" }}>{i + 1}</b>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Link href={`/dashboard/publisher/articles/${a.id}/report`} style={{ color: "inherit", fontWeight: 600 }}>
                        {a.title}
                      </Link>
                      <small style={{ display: "block", color: "var(--pp-ink3)", fontSize: 12 }}>
                        {[a.categoryName, a.publishedAt ? formatDateShort(a.publishedAt) : null].filter(Boolean).join(" · ")}
                      </small>
                    </div>
                    <div style={{ textAlign: "left" }}>
                      <b className="pp-num">{formatNumber(a.views ?? 0)}</b>
                      {a.vsUsual ? (
                        <small className="pp-num" style={{ display: "block", fontSize: 12, color: a.vsUsual.ratio >= 2 ? "var(--pp-g)" : "var(--pp-ink3)" }}>
                          {ratioText(a.vsUsual.ratio)} المعتاد
                        </small>
                      ) : null}
                    </div>
                  </div>
                ))}
              </>
            )}

            <p style={{ fontSize: 12, color: "var(--pp-ink3)", margin: "16px 0 0" }}>
              القراءات مجموع قراءات الأخبار المنشورة في الشهر حتى تاريخ إعداد التقرير. «المعتاد» وسيط قراءات أخبار سبق في القسم نفسه خلال آخر 90 يومًا.
            </p>
          </div>
        )}
      </PortalPage>
    </PublisherLayout>
  );
}
