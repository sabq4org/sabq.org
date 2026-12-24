import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { PublisherRequestDialog, REQUEST_TYPE_LABELS } from "@/components/publisher/PublisherRequestDialog";
import { PublisherRenewalCard } from "@/components/publisher/PublisherRenewalCard";
import { Check, CreditCard, RefreshCw, Send } from "lucide-react";
import { formatDateShort, formatNumber, formatTime } from "@/lib/format";
import { AsideRow, Num, PageTop, PortalHero, PortalPage, Sec } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { days, slashDate } from "@/components/publishers-portal/agencyUi";

interface CreditLog {
  id: string;
  actionType: string;
  creditsBefore: number;
  creditsAfter: number;
  creditsChanged: number;
  notes: string | null;
  createdAt: string;
  article: { id: string; title: string } | null;
  creditPackage: { packageName: string; isUnlimited?: boolean };
}

interface PublisherRequest {
  id: string;
  type: string;
  message: string | null;
  status: string;
  createdAt: string;
  handledAt: string | null;
  adminNote: string | null;
}

interface CreditPackage {
  id: string;
  packageName: string;
  totalCredits: number;
  usedCredits: number;
  publishedCount?: number;
  remainingCredits: number;
  isUnlimited: boolean;
  period: string;
  startDate: string;
  countingFrom?: string;
  expiryDate: string | null;
  isActive: boolean;
  status: "active" | "inactive" | "expired";
  notes: string | null;
  createdAt: string;
}

interface OverviewRenewal {
  renewal: {
    due: boolean;
    request: { id: string; status: string } | null;
    upcoming: { packageName: string; startDate: string } | null;
  } | null;
}

const REQUEST_STATUS: Record<string, [string, string]> = {
  open: ["قيد المعالجة", "t-b"],
  offered: ["وصل العرض", "t-a"],
  accepted: ["بانتظار الدفع", "t-v"],
  closed: ["مقبول", "t-g"],
  rejected: ["غير مقبول", "t-r"],
};

const PACKAGE_STATUS: Record<CreditPackage["status"], [string, string]> = {
  active: ["نشطة", "t-g"],
  expired: ["منتهية", "t-n"],
  inactive: ["معطّلة", "t-r"],
};

const ACTION_LABEL: Record<string, [string, string]> = {
  credit_added: ["إضافة رصيد", "t-g"],
  credit_used: ["قيد خصم", "t-b"],
  credit_refunded: ["استرجاع", "t-v"],
  credit_settled: ["تسوية", "t-v"],
  package_expired: ["انتهت الباقة", "t-n"],
};

const periodLabel: Record<string, string> = {
  monthly: "شهرية",
  quarterly: "ربع سنوية",
  yearly: "سنوية",
  "one-time": "مرة واحدة",
};

const monthLong = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", { month: "long", year: "numeric", timeZone: "UTC" });

export default function PublisherCredits() {
  usePublisherAccess();
  const [page, setPage] = useState(1);
  const [requestOpen, setRequestOpen] = useState(false);
  const limit = 20;

  const { data: packagesData, isLoading: packagesLoading } = useQuery<{ packages: CreditPackage[] }>({
    queryKey: ["/api/publisher/portal/credit-packages"],
  });
  const { data: requestsData } = useQuery<{ requests: PublisherRequest[] }>({ queryKey: ["/api/publisher/portal/requests"] });
  const requests = Array.isArray(requestsData?.requests) ? requestsData!.requests : [];
  const hasOpenRequest = requests.some((r) => ["open", "offered", "accepted"].includes(r.status));

  const { data: statementData } = useQuery<{
    months: Array<{ month: string; published: number; charged: number; settled: number; missing: number }>;
  }>({ queryKey: ["/api/publisher/portal/statement"] });
  const statement = Array.isArray(statementData?.months) ? statementData!.months : [];

  const { data: overview } = useQuery<OverviewRenewal>({ queryKey: ["/api/publisher/portal/overview"] });
  const renewal = overview?.renewal ?? null;

  const { data: dataRaw, isLoading: logsLoading } = useQuery<{ logs: CreditLog[]; total: number }>({
    queryKey: ["/api/publisher/portal/credit-logs", { page, limit }],
  });

  const packages = Array.isArray(packagesData?.packages) ? packagesData!.packages : [];
  const logs = Array.isArray(dataRaw?.logs) ? dataRaw!.logs : [];
  const total = Number(dataRaw?.total) || 0;
  const totalPages = Math.ceil(total / limit) || 1;
  const activePackage = packages.find((p) => p.status === "active") ?? null;
  const activeUsed = activePackage?.usedCredits ?? 0;

  // الانتهاء مخزّن كبداية اليوم التالي بتوقيت الرياض، فآخر يوم = الانتهاء ناقص لحظة
  const timeline = (() => {
    if (!activePackage?.expiryDate) return null;
    const start = new Date(activePackage.startDate).getTime();
    const end = new Date(activePackage.expiryDate).getTime();
    if (!(end > start)) return null;
    const day = 86_400_000;
    const now = Date.now();
    const elapsed = Math.min(Math.max(now - start, 0), end - start);
    return {
      percent: Math.round((elapsed / (end - start)) * 100),
      elapsedDays: Math.floor(elapsed / day),
      remainingDays: Math.max(0, Math.ceil((end - now) / day)),
      lastDay: new Date(end - 1).toISOString(),
    };
  })();
  const activeCountingFrom = activePackage?.countingFrom || activePackage?.startDate;
  const allMatched = statement.length > 0 && statement.every((m) => m.missing === 0);

  // رحلة التجديد: أين تقف الوكالة الآن
  const reqStatus = renewal?.request?.status ?? null;
  const stage = renewal?.upcoming ? 5 : reqStatus === "accepted" ? 4 : reqStatus === "offered" || reqStatus === "open" ? 3 : 2;
  const steps: Array<[string, string]> = [
    ["التنبيه", activePackage?.expiryDate ? `تنتهي ${slashDate(timeline?.lastDay ?? activePackage.expiryDate)}` : "عند اقتراب الانتهاء"],
    ["طلبكم", stage > 2 ? "أُرسل" : "بضغطة واحدة"],
    ["عرض سبق", reqStatus === "offered" ? "بانتظار ردكم" : stage > 3 ? "قبلتموه" : "يصلكم بالبريد"],
    ["الدفع", stage > 4 ? "تم" : "مع فريق سبق"],
    ["التفعيل", renewal?.upcoming ? `تبدأ ${slashDate(renewal.upcoming.startDate)}` : "فور انتهاء الحالية"],
  ];

  const tips: PortalTip[] = [];
  if (!hasOpenRequest && stage === 2) {
    tips.push({
      say: <>الخطوة التالية عليكم: طلب التجديد بضغطة، ثم يصلكم عرض سبق بالبريد.</>,
      target: "steps",
      action: { label: "اطلب التجديد", run: () => setRequestOpen(true) },
    });
  } else if (reqStatus === "offered") {
    tips.push({ say: <>وصلكم عرض سبق للتجديد. راجعوه واقبلوه من البطاقة تحت الرحلة.</>, target: "steps" });
  }
  if (statement.length) {
    const settled = statement.find((m) => m.settled > 0);
    tips.push({
      say: allMatched ? (
        <>كل شهر في الكشف مطابق: لكل خبر منشور قيد واحد{settled ? <>، وتسويات {monthLong(settled.month)} قديمة بلا خصم</> : null}.</>
      ) : (
        <>في الكشف أخبار بلا قيد. تواصلوا مع إدارة سبق لمراجعتها.</>
      ),
      target: "stmt",
    });
  }
  if (!tips.length) tips.push({ say: <>هنا باقتكم وما خُصم منها كما تراه إدارة سبق، شهرًا بشهر.</>, home: true });

  const requestButton = (
    <button
      type="button"
      className="pp-btn p"
      onClick={() => setRequestOpen(true)}
      disabled={hasOpenRequest}
      style={hasOpenRequest ? { opacity: 0.6 } : undefined}
      data-testid="button-request-renewal"
    >
      <Send size={18} />
      {hasOpenRequest ? "طلبكم قيد المعالجة" : "اطلبوا التجديد"}
    </button>
  );

  return (
    <PublisherLayout>
      <PortalPage bot="bea" tips={tips} pageKey="agency-credits">
        <PageTop crumb="الباقة" title="الباقة وكشف الحساب" sub="باقتكم وما خُصم منها، كما تظهر لدى إدارة سبق شهرًا بشهر." actions={requestButton} />

        {packagesLoading ? (
          <div className="pp-hero" style={{ minHeight: 200 }} />
        ) : activePackage ? (
          <PortalHero
            testId="card-active-package"
            eyebrow={
              <>
                <span className="pp-tag t-g">نشطة</span> {activePackage.packageName} ·{" "}
                {activePackage.isUnlimited ? "نشر بلا حد" : `${periodLabel[activePackage.period] || activePackage.period} · ${formatNumber(activePackage.totalCredits)} خبر`}
              </>
            }
            big={timeline ? <><Num>{formatNumber(timeline.remainingDays)}</Num> {timeline.remainingDays >= 3 && timeline.remainingDays <= 10 ? "أيام" : "يومًا"}</> : activePackage.isUnlimited ? "بلا حد" : <><Num>{formatNumber(activePackage.remainingCredits)}</Num> متبقٍ</>}
            unit={timeline ? <>باقية حتى {formatDateShort(timeline.lastDay)}</> : !activePackage.isUnlimited ? <>من {formatNumber(activePackage.totalCredits)}</> : null}
            say={
              <>
                {statement.length ? (
                  allMatched ? (
                    <>لكل خبر منشور قيد خصم واحد، فالكشف <b>مطابق</b>. </>
                  ) : (
                    <>في الكشف أخبار بلا قيد خصم، راجعوها مع الإدارة. </>
                  )
                ) : null}
                {stage === 2 && timeline && timeline.remainingDays <= 45 ? <>اطلبوا التجديد الآن ليصلكم عرض سبق قبل الانتهاء.</> : null}
                {renewal?.upcoming ? <>جُددت الباقة، والجديدة تبدأ {formatDateShort(renewal.upcoming.startDate)}.</> : null}
              </>
            }
            extra={
              timeline ? (
                <div data-testid="package-timeline">
                  <div className="pp-bar" style={{ marginTop: 12, height: 8, background: "rgba(30,155,230,.15)" }}>
                    <i style={{ width: `${timeline.percent}%` }} />
                  </div>
                  <div className="pp-meta" style={{ justifyContent: "space-between" }}>
                    <span className="pp-num">{slashDate(activePackage.startDate)}</span>
                    <span>مضى {days(timeline.elapsedDays)}</span>
                    <span className="pp-num">{slashDate(timeline.lastDay)}</span>
                  </div>
                </div>
              ) : null
            }
            aside={
              activePackage.isUnlimited ? (
                <>
                  <AsideRow label="نُشر خلال الباقة" value={<span data-testid="text-open-published-count"><Num>{formatNumber(activeUsed)}</Num> خبرًا</span>} />
                  {activeCountingFrom ? <AsideRow label="يُحتسب منذ" value={<Num>{slashDate(activeCountingFrom)}</Num>} /> : null}
                  {activeCountingFrom && activeCountingFrom !== activePackage.startDate ? <AsideRow label="قبلها" value="باقة محدودة" /> : null}
                </>
              ) : (
                <>
                  <AsideRow label="الرصيد المتبقي" value={<Num>{formatNumber(activePackage.remainingCredits)} / {formatNumber(activePackage.totalCredits)}</Num>} />
                  <div className="pp-bar">
                    <i style={{ width: `${activePackage.totalCredits ? Math.round((activePackage.remainingCredits / activePackage.totalCredits) * 100) : 0}%` }} />
                  </div>
                  <AsideRow label="مستخدم" value={<Num>{formatNumber(activeUsed)}</Num>} />
                </>
              )
            }
          />
        ) : (
          <PortalHero
            testId="card-no-active-package"
            eyebrow="الباقة"
            big="لا باقة نشطة"
            say={<>ستظهر هنا فور تفعيلها من إدارة سبق. اطلبوا باقة جديدة من الزر أعلاه.</>}
          />
        )}

        <div className="pp-grp" style={{ padding: "18px 20px" }}>
          <div className="pp-sec" style={{ margin: 0 }}>
            <h3 style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <RefreshCw size={18} />
              رحلة التجديد
            </h3>
            {timeline ? <span className={`pp-tag ${timeline.remainingDays <= 30 ? "t-a" : "t-n"}`}>تنتهي بعد {days(timeline.remainingDays)}</span> : null}
          </div>
          <div className="pp-steps" data-pp-target="steps">
            {steps.map(([title, hint], i) => {
              const n = i + 1;
              const cls = n < stage ? "done" : n === stage ? "now" : "";
              return (
                <div key={title} className={`pp-st ${cls}`}>
                  <b>
                    {n}. {title}
                  </b>
                  {hint}
                  {n === 2 && stage === 2 && !hasOpenRequest ? (
                    <button type="button" className="pp-btn sm s" style={{ marginTop: 8, alignSelf: "flex-start" }} onClick={() => setRequestOpen(true)}>
                      اطلب الآن
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <PublisherRenewalCard />

        {statement.length > 0 ? (
          <>
            <div className="pp-sec">
              <h3>كشف الحساب الشهري</h3>
              <div className="pp-legend">
                <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <i style={{ background: "#1E9BE6" }} />
                  قيد خصم
                </span>
                <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <i style={{ background: "#8B7FE0" }} />
                  تسوية
                </span>
              </div>
            </div>
            <div className="pp-grp" data-pp-target="stmt" data-testid="card-statement">
              {statement.map((row) => (
                <div key={row.month} className="pp-row" data-testid={`statement-${row.month}`}>
                  <div className="pp-tx">
                    <b>{monthLong(row.month)}</b>
                    <small className="pp-num">
                      {formatNumber(row.published)} منشور · {formatNumber(row.charged)} قيد خصم · {formatNumber(row.settled)} تسوية
                    </small>
                  </div>
                  <div style={{ flex: 1, maxWidth: 280, display: "flex", height: 8, borderRadius: 999, overflow: "hidden", gap: 2, background: "var(--pp-hair)" }} aria-hidden="true">
                    {row.charged ? <i style={{ flex: row.charged, background: "#1E9BE6" }} /> : null}
                    {row.settled ? <i style={{ flex: row.settled, background: "#8B7FE0" }} /> : null}
                    {row.missing ? <i style={{ flex: row.missing, background: "#F0A92E" }} /> : null}
                  </div>
                  {row.missing === 0 ? (
                    <span className="pp-tag t-g">
                      <Check size={14} />
                      مطابق
                    </span>
                  ) : (
                    <span className="pp-tag t-a">{formatNumber(row.missing)} بلا قيد</span>
                  )}
                </div>
              ))}
              <div className="pp-foot">«تسوية» قيد دفتري بلا خصم سُجّل في 6 أكتوبر 2026 لأخبار نُشرت قبل توحيد الخصم. «مطابق» يعني أن لكل خبر منشور قيدًا واحدًا.</div>
            </div>
          </>
        ) : null}

        <Sec title="باقات الوكالة" />
        <div className="pp-grp" data-testid="card-all-packages">
          {packagesLoading ? (
            <div className="pp-empty">جارٍ التحميل…</div>
          ) : packages.length === 0 ? (
            <div className="pp-empty">لا توجد باقات مسجّلة. <Link href="/dashboard/publisher/store" className="underline">اختاروا باقة من المتجر</Link></div>
          ) : (
            packages.map((pkg) => {
              const [label, tone] = PACKAGE_STATUS[pkg.status];
              const isFakeOpenName = !pkg.isUnlimited && /مفتوح/.test(pkg.packageName);
              return (
                <div key={pkg.id} className="pp-row" data-testid={`package-card-${pkg.id}`}>
                  <div className="pp-ico c-b">
                    <CreditCard size={20} />
                  </div>
                  <div className="pp-tx">
                    <b>{pkg.packageName}</b>
                    <small className="pp-num">
                      {slashDate(pkg.countingFrom || pkg.startDate)}
                      {pkg.expiryDate ? ` إلى ${slashDate(new Date(new Date(pkg.expiryDate).getTime() - 1).toISOString())}` : ""} ·{" "}
                      {pkg.isUnlimited
                        ? `مفتوحة · نُشر ${formatNumber(pkg.usedCredits)}`
                        : `${periodLabel[pkg.period] || pkg.period} · متبقٍ ${formatNumber(pkg.remainingCredits)} من ${formatNumber(pkg.totalCredits)}`}
                    </small>
                    {isFakeOpenName ? <small style={{ color: "var(--pp-a)" }}>ليست باقة مفتوحة فعليًا، بل محدودة برصيد عددي.</small> : null}
                  </div>
                  <span className={`pp-tag ${tone}`}>{label}</span>
                </div>
              );
            })
          )}
        </div>

        {requests.length > 0 ? (
          <>
            <Sec title="طلباتكم لدى الإدارة" />
            <div className="pp-grp" data-testid="card-publisher-requests">
              {requests.map((r) => {
                const [label, tone] = REQUEST_STATUS[r.status] ?? REQUEST_STATUS.open;
                return (
                  <div key={r.id} className="pp-row" data-testid={`own-request-${r.id}`}>
                    <div className="pp-tx">
                      <b>{REQUEST_TYPE_LABELS[r.type] ?? r.type}</b>
                      {r.message ? <small>{r.message}</small> : null}
                      {r.adminNote ? (
                        <small style={{ color: r.status === "rejected" ? "var(--pp-r)" : "var(--pp-ink2)" }} data-testid={`request-admin-note-${r.id}`}>
                          ردّ الإدارة: {r.adminNote}
                        </small>
                      ) : null}
                      <div className="pp-meta">
                        <span className="pp-num">أُرسل {slashDate(r.createdAt)}</span>
                        {r.handledAt ? <span className="pp-num">عولج {slashDate(r.handledAt)}</span> : null}
                      </div>
                    </div>
                    <span className={`pp-tag ${tone}`}>{label}</span>
                  </div>
                );
              })}
            </div>
          </>
        ) : null}

        <Sec title="سجل العمليات" aside={total ? `${formatNumber(total)} عملية` : undefined} />
        <div className="pp-grp" data-testid="card-credit-logs">
          {logsLoading ? (
            <div className="pp-empty">جارٍ التحميل…</div>
          ) : logs.length === 0 ? (
            <div className="pp-empty" data-testid="text-no-logs">لم تُسجَّل عمليات على الرصيد بعد.</div>
          ) : (
            logs.map((log) => {
              const isOpenUse = log.actionType === "credit_used" && (log.creditPackage?.isUnlimited || log.creditsChanged === 0);
              const [label, tone] = ACTION_LABEL[log.actionType] ?? [log.actionType, "t-n"];
              return (
                <div key={log.id} className="pp-row" data-testid={`row-log-${log.id}`}>
                  <div className="pp-num" style={{ width: 86, fontSize: 12.5, color: "var(--pp-ink2)", flex: "none" }}>
                    {slashDate(log.createdAt)}
                    <div style={{ color: "var(--pp-ink3)" }}>{formatTime(log.createdAt, { format24: true })}</div>
                  </div>
                  <div className="pp-tx">
                    <b style={{ fontWeight: 500 }}>{log.article?.title ?? log.notes ?? "—"}</b>
                    <small>{log.creditPackage.packageName}</small>
                  </div>
                  <div className="pp-end">
                    <span className={`pp-tag ${tone}`} data-testid={`badge-action-${log.actionType}`}>{label}</span>
                    <b
                      className="pp-num"
                      style={{ width: 44, textAlign: "left", color: log.creditsChanged > 0 ? "var(--pp-g)" : log.creditsChanged < 0 ? "var(--pp-r)" : "var(--pp-ink3)" }}
                      data-testid={`text-change-${log.id}`}
                    >
                      {isOpenUse ? "∞" : log.creditsChanged > 0 ? `+${log.creditsChanged}` : String(log.creditsChanged)}
                    </b>
                    <span className="pp-num" style={{ width: 40, textAlign: "left", color: "var(--pp-ink3)", fontSize: 13 }} data-testid={`text-after-${log.id}`}>
                      {isOpenUse ? "∞" : log.creditsAfter}
                    </span>
                  </div>
                </div>
              );
            })
          )}
          {totalPages > 1 ? (
            <div className="pp-row" style={{ justifyContent: "space-between" }}>
              <small style={{ color: "var(--pp-ink3)" }} data-testid="text-pagination-info">
                صفحة <Num>{page}</Num> من <Num>{totalPages}</Num>
              </small>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="pp-btn sm s" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} data-testid="button-prev-page">
                  السابق
                </button>
                <button type="button" className="pp-btn sm s" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} data-testid="button-next-page">
                  التالي
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </PortalPage>

      <PublisherRequestDialog open={requestOpen} onOpenChange={setRequestOpen} defaultType="renewal" />
    </PublisherLayout>
  );
}
