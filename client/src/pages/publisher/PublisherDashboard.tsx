import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { AlertTriangle, Check, Clock, Hourglass, PenLine, Plus, Send } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { useAuth } from "@/hooks/useAuth";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { PublisherRequestDialog, REQUEST_TYPE_LABELS } from "@/components/publisher/PublisherRequestDialog";
import { PublisherRenewalCard } from "@/components/publisher/PublisherRenewalCard";
import type { VsUsual } from "@/components/publisher/ArticleInsights";
import { formatCompactNumber, formatNumber } from "@/lib/format";
import { AsideRow, Num, PageTop, PortalHero, PortalPage, Sec, waitAge } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { Thumb, days, greetingWord, monthName, ratioText, shortDateTime, slashDate } from "@/components/publishers-portal/agencyUi";

interface PortalOverview {
  publisher: {
    id: string;
    agencyName: string;
    logoUrl: string | null;
    isActive: boolean;
    publishingEndsAt: string | null;
    autoPublish: boolean;
  };
  publishBlock: { reason: string; requestType: string } | null;
  openRequest: { id: string; type: string; status: string; createdAt: string } | null;
  renewal: {
    due: boolean;
    request: { id: string; status: string } | null;
    upcoming: { packageName: string; startDate: string } | null;
  } | null;
  stats: {
    totalArticles: number;
    publishedArticles: number;
    draftArticles: number;
    publishedThisMonth: number;
    totalViews: number;
    pendingReview: number;
    needsChanges: number;
  };
  activeCredit: {
    packageName: string;
    totalCredits: number;
    usedCredits: number;
    remainingCredits: number;
    expiryDate: string | null;
    isUnlimited?: boolean;
  } | null;
  recentArticles: Array<{
    id: string;
    title: string;
    status: string;
    imageUrl?: string | null;
    views: number | null;
    createdAt: string;
    publishedAt: string | null;
    vsUsual?: VsUsual | null;
  }>;
  topArticles: Array<{
    id: string;
    title: string;
    englishSlug: string | null;
    imageUrl?: string | null;
    views: number | null;
    publishedAt: string | null;
    vsUsual?: VsUsual | null;
  }>;
  monthlyPublishing: Array<{ month: string; published: number; views: number }>;
  attention: Array<{
    type: string;
    severity: "warning" | "critical";
    message: string;
    action?: { kind: "request"; requestType: string; label: string } | { kind: "link"; href: string; label: string };
  }>;
}

interface ActionItems {
  yours: Array<{ kind: "needs_changes" | "offer"; id: string; title: string; note: string | null; campaignName: string | null; waitingSince: string; href: string }>;
  withSabq: Array<{ id: string; title: string; campaignName: string | null; waitingSince: string }>;
}

const RENEWAL_STATE: Record<string, string> = { open: "طلبكم قيد المعالجة", offered: "عرض بانتظار ردكم", accepted: "بانتظار الدفع" };

export default function PublisherDashboard() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { user } = useAuth();
  usePublisherAccess();
  const [requestType, setRequestType] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery<PortalOverview>({ queryKey: ["/api/publisher/portal/overview"] });
  const { data: actionData } = useQuery<ActionItems>({ queryKey: ["/api/publisher/portal/action-items"] });

  useEffect(() => {
    if (error) {
      toast({ variant: "destructive", title: "خطأ", description: "لا يمكن الوصول إلى لوحة الناشر. يرجى التأكد من صلاحياتك." });
      setLocation("/");
    }
  }, [error, setLocation, toast]);

  if (isLoading || !data) {
    return (
      <PublisherLayout>
        <div className="pp-page">
          <div className="pp-hero" style={{ minHeight: 220 }} />
        </div>
      </PublisherLayout>
    );
  }

  const { publisher, stats, activeCredit } = data;
  const attention = (data.attention ?? []).filter((item) => item.type !== "needs_changes");
  const recentArticles = Array.isArray(data.recentArticles) ? data.recentArticles : [];
  const topArticles = Array.isArray(data.topArticles) ? data.topArticles : [];
  const monthly = Array.isArray(data.monthlyPublishing) ? data.monthlyPublishing : [];
  const yours = (Array.isArray(actionData?.yours) ? actionData!.yours : []).filter((i) => i.kind === "needs_changes");
  const withSabq = Array.isArray(actionData?.withSabq) ? actionData!.withSabq : [];

  const nowMonth = new Date().toISOString().slice(0, 7);
  const currentMonth = monthly.find((m) => m.month === nowMonth) ?? null;
  // آخر ستة أشهر دائمًا (الشهر بلا بيانات يظهر خطًا منقطًا بدل فراغ)
  const shiftMonth = (ym: string, by: number) => {
    const d = new Date(`${ym}-01T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + by);
    return d.toISOString().slice(0, 7);
  };
  const prevMonth = shiftMonth(nowMonth, -1);
  const lastSixMonths = Array.from({ length: 6 }, (_, i) => {
    const ym = shiftMonth(nowMonth, i - 5);
    const row = monthly.find((m) => m.month === ym);
    return { month: ym, views: row?.views ?? 0 };
  });
  const sixMax = Math.max(1, ...lastSixMonths.map((m) => m.views));
  const monthsWithData = lastSixMonths.filter((m) => m.views > 0).length;
  const prevViews = monthly.find((m) => m.month === prevMonth)?.views ?? 0;
  const monthDelta = prevViews > 0 && currentMonth ? Math.round(((currentMonth.views - prevViews) / prevViews) * 100) : null;
  const expiryDays = activeCredit?.expiryDate
    ? Math.ceil((new Date(activeCredit.expiryDate).getTime() - Date.now()) / 86_400_000)
    : null;

  // أقوى خبر هذا الشهر مقارنة بالمعتاد في قسمه
  const monthStartIso = `${nowMonth}-01`;
  const best = [...recentArticles, ...topArticles]
    .filter((a) => a.vsUsual && a.publishedAt && a.publishedAt >= monthStartIso)
    .sort((a, b) => (b.vsUsual?.ratio ?? 0) - (a.vsUsual?.ratio ?? 0))[0];

  const renewalState = data.renewal?.upcoming
    ? `جُددت · تبدأ ${slashDate(data.renewal.upcoming.startDate)}`
    : data.renewal?.request
      ? RENEWAL_STATE[data.renewal.request.status] ?? "قيد المعالجة"
      : null;
  const showRenewButton = !data.renewal?.upcoming && !data.renewal?.request;

  const firstName = user?.firstName?.trim();
  const publishBlock = data.publishBlock;
  const openRequest = data.openRequest;

  const newArticle = publishBlock ? (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
      <button type="button" className="pp-btn p" disabled title={publishBlock.reason} data-testid="button-new-article" style={{ opacity: 0.55 }}>
        <Plus size={18} />
        خبر جديد
      </button>
      <small style={{ fontSize: 12, color: "var(--pp-ink3)", maxWidth: 260 }} data-testid="text-publish-blocked">
        {publishBlock.reason}
      </small>
    </div>
  ) : (
    <Link href="/dashboard/articles/new" className="pp-btn p" data-testid="button-new-article">
      <Plus size={18} />
      خبر جديد
    </Link>
  );

  const tips: PortalTip[] = [];
  if (yours[0]) {
    tips.push({
      say: (
        <>
          «{yours[0].title.slice(0, 60)}» عاد من المحرر{yours[0].note ? " بملاحظة" : ""}. عدّلوه وأعيدوا الإرسال.
        </>
      ),
      target: "ret-0",
      action: { label: "افتحه", run: () => setLocation(yours[0].href) },
    });
  }
  if (activeCredit && expiryDays !== null && expiryDays >= 0 && expiryDays <= 45 && showRenewButton) {
    tips.push({
      say: <>باقتكم تنتهي بعد {days(expiryDays)}. اطلبوا التجديد ليصلكم العرض مبكرًا.</>,
      target: "renew",
      action: { label: "اطلب التجديد", run: () => setLocation("/dashboard/publisher/credits") },
    });
  }
  if (best?.vsUsual && best.vsUsual.ratio >= 1.5) {
    tips.push({
      say: <>«{best.title.slice(0, 50)}…» قرأه {ratioText(best.vsUsual.ratio)} المعتاد في قسمه. اطلبوا له تغريدة خلال 72 ساعة من نشره.</>,
      target: "top",
      action: { label: "النشر الاجتماعي", run: () => setLocation("/dashboard/publisher/social") },
    });
  }
  if (!tips.length) {
    tips.push({ say: <>أهلًا بكم. من «خبر جديد» ترسلون أخباركم، وهنا تتابعون قراءاتها مقارنة بالمعتاد في سبق.</>, home: true });
  }

  return (
    <PublisherLayout>
      <PortalPage bot="sanad" tips={tips} pageKey="agency-dashboard">
        <PageTop
          crumb="لوحة أداء الوكالة"
          title={firstName ? `${greetingWord()}، ${firstName}` : greetingWord()}
          titleTestId="text-dashboard-greeting"
          actions={newArticle}
        />

        <PortalHero
          testId="card-kpi-month-views"
          eyebrow={`منذ 1 ${monthName(nowMonth)}`}
          big={
            <>
              <Num>{formatCompactNumber(currentMonth?.views ?? 0)}</Num> قراءة
            </>
          }
          unit={
            <>
              لـ <span data-testid="text-published-month">{formatNumber(stats.publishedThisMonth)}</span>{" "}
              {stats.publishedThisMonth >= 3 && stats.publishedThisMonth <= 10 ? "أخبار منشورة" : "خبرًا منشورًا"}
            </>
          }
          say={
            <>
              {best?.vsUsual && best.vsUsual.ratio >= 1.1 ? (
                <>
                  خبر «{best.title.length > 40 ? `${best.title.slice(0, 40)}…` : best.title}» قرأه <b>{ratioText(best.vsUsual.ratio)} المعتاد</b> في قسمه.{" "}
                </>
              ) : stats.publishedThisMonth === 0 ? (
                <>لم يُنشر لكم خبر هذا الشهر بعد. </>
              ) : null}
              {activeCredit && expiryDays !== null && expiryDays >= 0 ? (
                <>
                  وباقتكم تنتهي بعد <b className="pp-num">{formatNumber(expiryDays)}</b> {expiryDays >= 3 && expiryDays <= 10 ? "أيام" : "يومًا"}.
                </>
              ) : !activeCredit ? (
                <>لا باقة نشطة الآن، تواصلوا مع إدارة سبق.</>
              ) : null}
            </>
          }
          aside={
            <>
              <AsideRow
                label="الباقة"
                value={
                  activeCredit
                    ? activeCredit.isUnlimited
                      ? `${activeCredit.packageName} · بلا حد`
                      : `${formatNumber(activeCredit.remainingCredits)} / ${formatNumber(activeCredit.totalCredits)} متبقٍ`
                    : "لا توجد باقة"
                }
              />
              <AsideRow label="تنتهي" value={<Num>{slashDate(activeCredit?.expiryDate)}</Num>} />
              <AsideRow label="طريقة النشر" value={publisher.autoPublish ? "نشر فوري" : "بعد مراجعة المحرر"} />
              {renewalState ? <AsideRow label="التجديد" value={renewalState} /> : null}
              {showRenewButton ? (
                <Link href="/dashboard/publisher/credits" className="pp-btn sm p" data-pp-target="renew" style={{ justifyContent: "center" }} data-testid="button-renew">
                  <Send size={16} />
                  اطلبوا التجديد
                </Link>
              ) : null}
            </>
          }
        />

        <PublisherRenewalCard onlyWithRequest />

        {openRequest && openRequest.type !== "renewal" ? (
          <div className="pp-card" style={{ marginBottom: 14, background: "var(--pp-soft)", boxShadow: "none" }} data-testid="banner-open-request">
            <div className="pp-ico" style={{ background: "#fff", color: "var(--pp-link)" }}>
              <Hourglass size={20} />
            </div>
            <div className="pp-tx">
              <b>طلب «{REQUEST_TYPE_LABELS[openRequest.type] ?? openRequest.type}» قيد المعالجة لدى الإدارة</b>
              <small>منذ {slashDate(openRequest.createdAt)}</small>
            </div>
          </div>
        ) : null}

        {attention.length > 0 ? (
          <div className="pp-cards" style={{ marginBottom: 18 }} data-testid="attention-rail">
            {attention.map((item) => (
              <div
                key={item.type}
                className="pp-card"
                style={{ background: item.severity === "critical" ? "var(--pp-rs)" : "var(--pp-as)", boxShadow: "none" }}
                data-testid={`attention-${item.type}`}
              >
                <div className="pp-ico" style={{ background: "#fff", color: item.severity === "critical" ? "var(--pp-r)" : "var(--pp-a)" }}>
                  <AlertTriangle size={20} />
                </div>
                <div className="pp-tx">
                  <b>{item.message}</b>
                </div>
                {item.action?.kind === "link" ? (
                  <Link href={item.action.href} className="pp-btn sm s">
                    {item.action.label}
                  </Link>
                ) : null}
                {item.action?.kind === "request" && !openRequest ? (
                  <button
                    type="button"
                    className="pp-btn sm sb"
                    onClick={() => setRequestType(item.action!.kind === "request" ? item.action!.requestType : null)}
                    data-testid={`button-request-${item.type}`}
                  >
                    <Send size={16} />
                    {item.action.label}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <div className="pp-grid2 pp-now-row">
          <div className="pp-grp pp-now" data-testid="portal-action-items">
            <div className="pp-now-hd">
              <h3>موادكم الآن</h3>
              <small>
                {yours.length || withSabq.length
                  ? [
                      yours.length ? `${formatNumber(yours.length)} تحتاجكم` : null,
                      withSabq.length ? `${formatNumber(withSabq.length)} عند سبق` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "لا شيء ينتظركم"}
              </small>
            </div>

            <div className="pp-ns">
              <span className={`pp-ns-ic ${yours.length ? "act" : "ok"}`}>{yours.length ? <PenLine size={19} /> : <Check size={19} />}</span>
              <div className="pp-tx">
                <b>ينتظر إجراءك</b>
                <small>{yours.length ? "أعادها المحرر بملاحظة" : "لا مواد أعادها المحرر لكم"}</small>
              </div>
              <b className={`pp-num pp-ns-n${yours.length ? " act" : ""}`}>{formatNumber(yours.length)}</b>
            </div>
            {yours.length ? (
              <div className="pp-ns-list">
                {yours.slice(0, 4).map((item, i) => (
                  <div key={item.id} className="pp-ns-it" data-pp-target={`ret-${i}`} data-testid={`action-item-${item.id}`}>
                    <div className="pp-tx">
                      <b>{item.title}</b>
                      {item.note ? <small style={{ color: "var(--pp-a)" }}>ملاحظة المحرر: {item.note}</small> : null}
                      <div className="pp-meta">
                        <span>أعادها المحرر {waitAge(item.waitingSince).text}</span>
                        {item.campaignName ? <span>{item.campaignName}</span> : null}
                      </div>
                    </div>
                    <Link href={item.href} className="pp-btn sm p">
                      افتح للتعديل
                    </Link>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="pp-ns">
              <span className="pp-ns-ic wait">
                <Clock size={19} />
              </span>
              <div className="pp-tx">
                <b>عند سبق الآن</b>
                <small>{withSabq.length ? "بانتظار مراجعة المحرر" : "لا مواد بانتظار المراجعة"}</small>
              </div>
              <b className={`pp-num pp-ns-n${withSabq.length ? " wait" : ""}`}>{formatNumber(withSabq.length)}</b>
            </div>
            {withSabq.length ? (
              <div className="pp-ns-list">
                {withSabq.slice(0, 5).map((item) => {
                  const age = waitAge(item.waitingSince);
                  return (
                    <div key={item.id} className="pp-ns-it">
                      <div className="pp-tx">
                        <b>{item.title}</b>
                        {item.campaignName ? <small>{item.campaignName}</small> : null}
                      </div>
                      <span className={`pp-age ${age.tone}`}>{age.text}</span>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {!yours.length && !withSabq.length ? (
              <div className="pp-calm">
                <img src="/desk-assets/mascots/scout.webp" alt="" loading="lazy" />
                <span>كل موادكم منشورة. سَنَد بانتظار خبركم التالي.</span>
                {publishBlock ? null : (
                  <Link href="/dashboard/articles/new" data-testid="link-calm-new-article">
                    + خبر جديد
                  </Link>
                )}
              </div>
            ) : null}
          </div>

          <div className="pp-grp pp-reads" data-testid="card-monthly-chart">
            <div className="pp-now-hd">
              <h3>القراءات حسب الشهر</h3>
              <small>{monthName(nowMonth)} جارٍ</small>
            </div>
            {monthly.length ? (
              <>
                <div className="pp-reads-sum">
                  <div className="big">
                    <b className="pp-num">{formatCompactNumber(currentMonth?.views ?? 0)}</b>
                    <small>قراءة هذا الشهر</small>
                  </div>
                  <div className="chips">
                    <span>
                      <b className="pp-num">{formatNumber(currentMonth?.published ?? 0)}</b>
                      {(currentMonth?.published ?? 0) >= 3 && (currentMonth?.published ?? 0) <= 10 ? "أخبار" : "خبر"}
                    </span>
                    {currentMonth && currentMonth.published > 0 ? (
                      <span>
                        <b className="pp-num">{formatCompactNumber(Math.round(currentMonth.views / currentMonth.published))}</b>
                        للخبر
                      </span>
                    ) : null}
                    {monthDelta !== null ? (
                      <span className={monthDelta >= 0 ? "up" : "down"}>
                        <b className="pp-num">{`${monthDelta >= 0 ? "+" : "−"}${Math.abs(monthDelta)}%`}</b>
                        عن {monthName(prevMonth)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="pp-reads-bars">
                  {lastSixMonths.map((m) => (
                    <div key={m.month} className={`b${m.month === nowMonth ? " on" : ""}${m.views > 0 ? "" : " none"}`}>
                      <b className="pp-num">{m.views > 0 ? formatCompactNumber(m.views) : "—"}</b>
                      <i style={m.views > 0 ? { height: `${Math.max(6, (m.views / sixMax) * 100)}%` } : undefined} />
                      <small>{monthName(m.month)}</small>
                    </div>
                  ))}
                </div>
                {monthsWithData < 3 ? <div className="pp-reads-note">تمتلئ الأشهر تباعًا مع نشر أخباركم.</div> : null}
              </>
            ) : (
              <div className="pp-empty">تظهر القراءات بعد نشر أول خبر.</div>
            )}
          </div>
        </div>

        <Sec
          title="الأعلى قراءة"
          aside={
            <Link href="/dashboard/publisher/articles" className="pp-btn sm s" data-testid="button-view-all-articles">
              كل أخباري
            </Link>
          }
        />
        <div className="pp-grp" data-testid="card-top-articles">
          {topArticles.length === 0 ? (
            <div className="pp-empty">لا مواد منشورة بعد. ابدؤوا بخبر جديد.</div>
          ) : (
            topArticles.slice(0, 5).map((a, i) => (
              <Link
                key={a.id}
                href={`/dashboard/publisher/articles/${a.id}/report`}
                className="pp-row"
                data-pp-target={i === 0 ? "top" : undefined}
                data-testid={`top-article-${a.id}`}
              >
                <Thumb src={a.imageUrl} />
                <div className="pp-tx">
                  <b>{a.title}</b>
                  <div className="pp-meta">
                    <span>{shortDateTime(a.publishedAt)}</span>
                  </div>
                </div>
                <div className="pp-end" style={{ flexDirection: "column", alignItems: "flex-end", gap: 0 }}>
                  <b className="pp-num" style={{ fontSize: 18 }}>{formatNumber(a.views ?? 0)}</b>
                  {a.vsUsual ? (
                    <small className="pp-num" style={{ fontSize: 12, color: a.vsUsual.ratio >= 2 ? "var(--pp-g)" : "var(--pp-ink3)" }}>
                      {ratioText(a.vsUsual.ratio)} المعتاد
                    </small>
                  ) : null}
                </div>
              </Link>
            ))
          )}
          <div className="pp-foot">
            {!openRequest ? (
              <button type="button" className="pp-btn t sm" onClick={() => setRequestType("renewal")} data-testid="button-open-request-dialog">
                <Send size={15} />
                طلب من الإدارة
              </button>
            ) : null}
            <span>«× المعتاد» مقارنة بوسيط قراءات أخبار سبق في القسم نفسه خلال آخر 90 يومًا.</span>
          </div>
        </div>
      </PortalPage>

      <PublisherRequestDialog
        open={requestType !== null}
        onOpenChange={(open) => !open && setRequestType(null)}
        defaultType={requestType ?? undefined}
      />
    </PublisherLayout>
  );
}
