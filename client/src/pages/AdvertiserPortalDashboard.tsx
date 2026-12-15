/**
 * لوحة المعلن (/advertise/dashboard و /advertise/dashboard/receipts):
 * ترحيب «لافت» بملخص الأسبوع، 4 أرقام، بطاقة لكل إعلان (التقدم، آخر 7 أيام، التقرير، الإيقاف،
 * التجديد، التعديل وإعادة الإرسال)، والإيصالات وبيانات الحساب.
 * النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { SABQ_AD_PLACEMENT_LABELS, fmtNum, normalizeSaudiMobile } from "@shared/sabqAds";
import type { PortalAd, PortalData, PortalReceipt } from "@shared/advertiserPortal";
import { apiRequest, apiUrl, queryClient } from "@/lib/queryClient";
import { saveAdvertiseDraft } from "@/lib/advertiseDraft";
import { AdvertiseShell, LafetBubble, fmtSar } from "@/components/sabq-ads/AdvertiseUi";
import { EMPTY_INVOICE, InvoiceFields, invoiceMissing, invoicePayload, type InvoiceDraft } from "@/components/sabq-ads/InvoiceFields";
import { formatAddress, type NationalAddress } from "@shared/sabqAdsInvoice";

const NOT_SIGNED_IN = "NOT_SIGNED_IN";

/** عرض سعر أو فاتورة ضريبية أرسلها فريق سبق من «محاسب سبق». */
type PortalDoc = { id: string; kind: "quote" | "invoice"; number: string; totalHalalas: number; adTitle: string; sentAt: string | null; paid: boolean };

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(apiUrl(path), { credentials: "include", headers: { Accept: "application/json" } });
  if (r.status === 401) throw new Error(NOT_SIGNED_IN);
  if (!r.ok) throw new Error("تعذر التحميل، حدّث الصفحة");
  return r.json() as Promise<T>;
}

async function send<T = unknown>(path: string, method: string, body?: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    silent: true,
  });
}

const dayFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", timeZone: "Asia/Riyadh" });
const fmtDay = (v: string | null) => (v ? dayFmt.format(new Date(v.length === 10 ? `${v}T12:00:00+03:00` : v)) : "");

function useSignedInGuard(error: unknown) {
  const [, navigate] = useLocation();
  useEffect(() => {
    if (error instanceof Error && error.message === NOT_SIGNED_IN) navigate("/advertise/login");
  }, [error, navigate]);
}

const STATUS: Record<PortalAd["status"], { label: string; cls: string }> = {
  live: { label: "يعمل", cls: "grn" },
  reviewing: { label: "تحت المراجعة", cls: "blu" },
  paused: { label: "موقوف", cls: "amb" },
  rejected: { label: "مرفوض", cls: "amb" },
  done: { label: "انتهى", cls: "muted" },
  pending_payment: { label: "بانتظار الدفع", cls: "muted" },
  cancelled: { label: "ملغى", cls: "muted" },
};

type Filter = "all" | "live" | "reviewing" | "done";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "live", label: "تعمل" },
  { id: "reviewing", label: "تحت المراجعة" },
  { id: "done", label: "انتهت" },
];

function matches(ad: PortalAd, f: Filter): boolean {
  if (f === "all") return true;
  if (f === "live") return ad.status === "live" || ad.status === "paused";
  if (f === "reviewing") return ad.status === "reviewing";
  return ad.status === "done" || ad.status === "rejected";
}

function Tabs({ at }: { at: "ads" | "receipts" }) {
  return (
    <nav className="seg" aria-label="أقسام حساب المعلن" style={{ marginTop: 0 }}>
      <Link href="/advertise/dashboard" className={at === "ads" ? "on" : ""} aria-current={at === "ads" ? "page" : undefined}>
        إعلاناتي
      </Link>
      <Link href="/advertise/dashboard/receipts" className={at === "receipts" ? "on" : ""} aria-current={at === "receipts" ? "page" : undefined}>
        الإيصالات والحساب
      </Link>
    </nav>
  );
}

function shownOf(ad: PortalAd): number {
  return ad.viewable || ad.legacyImpressions;
}

function AdCard({ ad, onRenew, onToggle, busy }: { ad: PortalAd; onRenew: (ad: PortalAd) => void; onToggle: (ad: PortalAd, pause: boolean) => void; busy: boolean }) {
  const st = STATUS[ad.status];
  const max = Math.max(1, ...ad.last7);
  const report = ad.reportToken ? `/ads-report/${encodeURIComponent(ad.reportToken)}` : null;
  const place = SABQ_AD_PLACEMENT_LABELS[ad.placement];
  return (
    <article className="ad" data-testid={`portal-ad-${ad.id}`}>
      {ad.imageUrl ? <img className="ph" src={ad.imageUrl} alt="" loading="lazy" /> : <div className="ph" />}
      <div>
        <div className="row">
          <div className="t grow">{ad.title}</div>
          <span className={`pill ${st.cls}`}>{ad.status === "paused" && ad.pausedByAdvertiser ? "أوقفته" : st.label}</span>
        </div>

        {ad.status === "live" && (
          <>
            <div className="d">
              {place}
              {ad.goal ? (
                <>
                  {" "}· باقة <span className="num">{fmtNum(ad.goal)}</span> ظهور
                </>
              ) : null}
            </div>
            {ad.goal ? (
              <div className="bar" aria-hidden="true">
                <i style={{ width: `${Math.min(100, ad.percent)}%` }} />
              </div>
            ) : null}
            <div className="d">
              <span className="num">{fmtNum(shownOf(ad))}</span>
              {ad.goal ? (
                <>
                  {" "}من <span className="num">{fmtNum(ad.goal)}</span>
                </>
              ) : (
                " ظهور"
              )}
              {" · "}
              <span className="num">{fmtNum(ad.clicks)}</span> نقرة
              {ad.expectedDoneDay ? ` · ينتهي تقريبًا ${fmtDay(ad.expectedDoneDay)}` : ""}
            </div>
            <div className="adstats">
              {ad.startDate && (
                <span>
                  {Date.parse(ad.startDate) > Date.now() ? "يبدأ" : "بدأ"} <b>{fmtDay(ad.startDate)}</b>
                </span>
              )}
              <span>
                نسبة النقر <b className="num">{ad.ctr}%</b>
              </span>
              {ad.cpcHalalas != null && (
                <span>
                  تكلفة النقرة <b className="num">{fmtSar(ad.cpcHalalas)}</b> ر.س
                </span>
              )}
              {ad.spentHalalas != null && (
                <span>
                  صُرف <b className="num">{fmtSar(ad.spentHalalas)}</b> ر.س
                </span>
              )}
            </div>
            <div className="spark7" role="img" aria-label={`الظهور في آخر 7 أيام: ${ad.last7.join("، ")}`}>
              {ad.last7.map((n, i) => (
                <i key={i} className={i === 6 ? "t" : ""} style={{ height: `${Math.max(6, Math.round((n / max) * 100))}%` }} />
              ))}
            </div>
            <div className="acts">
              {report && (
                <Link href={report} className="btn sec">
                  التقرير
                </Link>
              )}
              <button className="btn ghost" disabled={busy} onClick={() => onToggle(ad, true)} data-testid={`pause-${ad.id}`}>
                أوقف مؤقتًا
              </button>
            </div>
          </>
        )}

        {ad.status === "paused" && (
          <>
            <div className="d">
              {place} · <span className="num">{fmtNum(shownOf(ad))}</span> ظهور · <span className="num">{fmtNum(ad.clicks)}</span> نقرة
            </div>
            <div className="d" style={{ marginTop: 6 }}>
              {ad.pausedByAdvertiser ? "أوقفته أنت. لا يظهر للقراء حتى تستأنفه، وما بقي من الباقة محفوظ." : "أوقفه فريق سبق مؤقتًا. تواصل معنا إن احتجت."}
            </div>
            <div className="acts">
              {ad.pausedByAdvertiser && (
                <button className="btn" disabled={busy} onClick={() => onToggle(ad, false)} data-testid={`resume-${ad.id}`}>
                  استأنف
                </button>
              )}
              {report && (
                <Link href={report} className="btn ghost">
                  التقرير
                </Link>
              )}
            </div>
          </>
        )}

        {ad.status === "reviewing" && (
          <>
            <div className="d">
              {place}
              {ad.paidHalalas > 0 ? (
                <>
                  {" "}· دُفع <span className="num">{fmtSar(ad.paidHalalas)}</span> ر.س
                </>
              ) : null}{" "}
              · أرسلته {fmtDay(ad.createdAt)}
            </div>
            <div className="d" style={{ marginTop: 6 }}>
              نراجعه عادة خلال ساعات العمل، ويصلك بريد عند القرار.
            </div>
          </>
        )}

        {ad.status === "rejected" && (
          <>
            <div className="d">{place}</div>
            <div className="rej">
              {ad.rejectionReason ? `السبب: ${ad.rejectionReason}.` : "لم نتمكن من نشره."}
              {ad.paidHalalas > 0 ? (
                <>
                  {" "}نعيد لك <span className="num">{fmtSar(ad.paidHalalas)}</span> ر.س إلى وسيلة الدفع نفسها.
                </>
              ) : null}
            </div>
            <div className="acts">
              <button className="btn" onClick={() => onRenew(ad)} data-testid={`edit-${ad.id}`}>
                عدّله وأرسله مرة ثانية
              </button>
            </div>
          </>
        )}

        {ad.status === "done" && (
          <>
            <div className="d">
              <span className="num">{fmtNum(shownOf(ad))}</span> ظهور · <span className="num">{fmtNum(ad.clicks)}</span> نقرة
              {ad.endedAt ? ` · انتهى ${fmtDay(ad.endedAt)}` : ""}
            </div>
            <div className="acts">
              <button className="btn sec" onClick={() => onRenew(ad)} data-testid={`renew-${ad.id}`}>
                جدّده بنقرة
              </button>
              {report && (
                <Link href={report} className="btn ghost">
                  التقرير
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </article>
  );
}

function AdsView({ data }: { data: PortalData }) {
  const [, navigate] = useLocation();
  const [filter, setFilter] = useState<Filter>("all");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = useMutation({
    mutationFn: ({ ad, pause }: { ad: PortalAd; pause: boolean }) => send(`/api/advertiser/portal/ads/${encodeURIComponent(ad.id)}/${pause ? "pause" : "resume"}`, "POST"),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["advertiser-portal"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر التنفيذ"),
  });

  const ads = data.ads;
  const list = useMemo(() => ads.filter((a) => matches(a, filter)), [ads, filter]);
  const live = ads.filter((a) => a.status === "live");
  const reviewing = ads.filter((a) => a.status === "reviewing");
  const firstReport = (live[0] ?? ads.find((a) => a.reportToken))?.reportToken ?? null;
  const name = data.profile.company || data.profile.name;

  let headline: JSX.Element;
  if (live.length) {
    headline = (
      <>
        {live.length > 1 ? "إعلاناتك تعمل" : "إعلانك يعمل"}، وظهر <span className="num">{fmtNum(data.week.viewable)}</span> مرة هذا الأسبوع
      </>
    );
  } else if (reviewing.length) headline = <>{reviewing.length > 1 ? "إعلاناتك تحت المراجعة" : "إعلانك تحت المراجعة"}، ويصلك بريد عند القرار</>;
  else if (ads.length) headline = <>لا إعلان يعمل الآن. جدّد إعلانًا سابقًا أو ابدأ جديدًا</>;
  else headline = <>ابدأ إعلانك الأول في سبق</>;

  const ch = data.week.changePercent;
  const bubble =
    live.length && ch != null ? (
      ch >= 0 ? (
        <>
          نقرات هذا الأسبوع أعلى من الماضي بـ<b className="num">{ch}%</b>.
        </>
      ) : (
        <>
          نقرات هذا الأسبوع أقل من الماضي بـ<b className="num">{Math.abs(ch)}%</b>. جرّب صورة أوضح.
        </>
      )
    ) : (
      <>
        أهلًا <b>{data.profile.name}</b>! أنا لافت، أتابع إعلاناتك هنا.
      </>
    );

  function renew(ad: PortalAd) {
    saveAdvertiseDraft({
      url: ad.destinationUrl,
      title: ad.title,
      imageUrl: ad.imageUrl,
      cta: ad.callToAction || "اعرف أكثر",
      name: data.profile.name,
      email: data.profile.email,
      mobile: normalizeSaudiMobile(data.profile.phone) ?? "",
      company: data.profile.company ?? "",
    });
    navigate("/advertise/create");
  }

  async function copyReport() {
    if (!firstReport) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/ads-report/${encodeURIComponent(firstReport)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("تعذر النسخ، افتح التقرير وانسخ الرابط من المتصفح");
    }
  }

  return (
    <>
      <section className="hello">
        <div>
          <div className="d">{name}</div>
          <h1 style={{ fontSize: 24 }}>{headline}</h1>
          <div className="acts">
            <Link href="/advertise" className="btn" data-testid="button-new-ad">
              إعلان جديد
            </Link>
            {firstReport && (
              <button className="btn ghost" onClick={() => void copyReport()}>
                {copied ? "نُسخ الرابط" : "انسخ رابط التقرير"}
              </button>
            )}
          </div>
        </div>
        <LafetBubble size={84}>{bubble}</LafetBubble>
      </section>

      <div className="kpis">
        <div className="kpi">
          <b className="num">{fmtNum(data.kpis.live)}</b>
          <span className="d">إعلانات تعمل</span>
        </div>
        <div className="kpi">
          <b className="num">{fmtNum(data.kpis.viewable)}</b>
          <span className="d">ظهور فعلي على الشاشة</span>
        </div>
        <div className="kpi">
          <b className="num">{fmtNum(data.kpis.clicks)}</b>
          <span className="d">نقرة</span>
        </div>
        <div className="kpi">
          <b className="num">{data.kpis.ctr}%</b>
          <span className="d">نسبة النقر</span>
        </div>
      </div>

      {ads.length > 0 && (
        <div className="seg" role="tablist" aria-label="تصفية الإعلانات">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? "on" : ""} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {list.map((ad) => (
        <AdCard key={ad.id} ad={ad} busy={toggle.isPending} onRenew={renew} onToggle={(a, pause) => toggle.mutate({ ad: a, pause })} />
      ))}
      {ads.length > 0 && list.length === 0 && <p className="note center">لا إعلانات في هذا القسم.</p>}
      {ads.length === 0 && (
        <div className="group empty">
          <p className="t">لا إعلانات بعد</p>
          <p className="d">الصق رابط موقعك، ولافت يجهز لك الإعلان في دقيقة.</p>
          <Link href="/advertise" className="btn" style={{ marginTop: 8 }}>
            ابدأ إعلانك الأول
          </Link>
        </div>
      )}
    </>
  );
}

interface PortalInvoice {
  type: "tax" | "simplified" | null;
  legalName: string | null;
  vatNumber: string | null;
  address: NationalAddress | null;
  hasVatCertificate: boolean;
  hasNationalAddress: boolean;
  updatedAt: string | null;
}

/** «بيانات الفاتورة»: تُحفظ في الحساب وتُستخدم في كل طلب قادم، فلا يرفع المعلن الشهادة كل مرة. */
function InvoiceCard() {
  const q = useQuery<PortalInvoice>({ queryKey: ["advertiser-portal", "invoice"], queryFn: () => getJson("/api/advertiser/portal/invoice") });
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saved = q.data;
  const savedDocs = { vat: !!saved?.hasVatCertificate, address: !!saved?.hasNationalAddress };
  const startEdit = () => {
    setError(null);
    setDraft({
      ...EMPTY_INVOICE,
      type: saved?.type === "tax" ? "tax" : "simplified",
      legalName: saved?.legalName ?? "",
      vatNumber: saved?.vatNumber ?? "",
      address: { ...EMPTY_INVOICE.address, ...(saved?.address ?? {}) },
    });
  };
  const save = useMutation({
    mutationFn: (d: InvoiceDraft) => send("/api/advertiser/portal/invoice", "PUT", invoicePayload(d)),
    onSuccess: () => {
      setDraft(null);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["advertiser-portal", "invoice"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر الحفظ"),
  });
  const gap = draft ? invoiceMissing(draft, savedDocs) : null;

  return (
    <>
      <h3>بيانات الفاتورة</h3>
      <div className="group" data-testid="portal-invoice">
        {q.isLoading && <div className="item d">لحظة…</div>}
        {!q.isLoading && !draft && (
          <div className="item">
            <div className="grow">
              {saved?.type === "tax" ? (
                <>
                  <div className="t" style={{ fontSize: 14 }}>{saved.legalName}</div>
                  <div className="d">
                    الرقم الضريبي <span className="num" dir="ltr">{saved.vatNumber}</span>
                  </div>
                  {saved.address && <div className="d">{formatAddress(saved.address)}</div>}
                  <div className="d">
                    {saved.hasVatCertificate ? "✓ الشهادة الضريبية" : "✗ الشهادة الضريبية"} ·{" "}
                    {saved.hasNationalAddress ? "✓ العنوان الوطني" : "✗ العنوان الوطني"}
                  </div>
                </>
              ) : (
                <>
                  <div className="t" style={{ fontSize: 14 }}>فاتورة مبسطة</div>
                  <div className="d">إن كانت منشأتك مسجلة في الضريبة، أضف بياناتها لنصدر لك فاتورة ضريبية باسمها.</div>
                </>
              )}
            </div>
            <button className="btn ghost" style={{ minHeight: 40 }} onClick={startEdit}>
              {saved?.type === "tax" ? "عدّل" : "أضف بيانات المنشأة"}
            </button>
          </div>
        )}
        {draft && (
          <div className="item" style={{ display: "block" }}>
            <InvoiceFields value={draft} onChange={(patch) => setDraft((p) => (p ? { ...p, ...patch } : p))} saved={savedDocs} compactLabels />
            {gap && <p className="err">ينقص: {gap}</p>}
            {error && <p className="err">{error}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <button className="btn" disabled={!!gap || save.isPending} onClick={() => save.mutate(draft)}>
                {save.isPending ? "يحفظ…" : "احفظ"}
              </button>
              <button className="btn ghost" onClick={() => setDraft(null)}>
                تراجع
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function ReceiptsView({ data }: { data: PortalData }) {
  const [, navigate] = useLocation();
  const receipts = useQuery<{ data: PortalReceipt[] }>({ queryKey: ["advertiser-portal", "receipts"], queryFn: () => getJson("/api/advertiser/portal/receipts") });
  useSignedInGuard(receipts.error);
  const rows = Array.isArray(receipts.data?.data) ? receipts.data!.data : [];
  const docsQ = useQuery<{ data: PortalDoc[] }>({ queryKey: ["advertiser-portal", "documents"], queryFn: () => getJson("/api/advertiser/portal/documents") });
  const docs = Array.isArray(docsQ.data?.data) ? docsQ.data!.data : [];
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(data.profile.name);
  const [company, setCompany] = useState(data.profile.company ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => send("/api/advertiser/portal/profile", "PATCH", { name: name.trim(), company: company.trim() }),
    onSuccess: () => {
      setEditing(false);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["advertiser-portal"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر الحفظ"),
  });
  const logout = useMutation({
    mutationFn: () => send("/api/advertiser/logout", "POST"),
    onSettled: () => {
      queryClient.removeQueries({ queryKey: ["advertiser-portal"] });
      queryClient.removeQueries({ queryKey: ["/api/sabq-ads/public/packages"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/advertiser/me"] });
      navigate("/advertise/login");
    },
  });

  return (
    <>
      <h1 style={{ fontSize: 24 }}>الإيصالات</h1>
      <p className="d" style={{ margin: "4px 0 0" }}>
        إيصال لكل دفعة، يوضح المبلغ قبل الضريبة وضريبة القيمة المضافة 15%.
      </p>
      <div className="group" style={{ marginTop: 14 }}>
        {receipts.isLoading && <div className="item d">لحظة…</div>}
        {!receipts.isLoading && rows.length === 0 && docs.length === 0 && <div className="item d">لا دفعات بعد.</div>}
        {docs.map((d) => (
          <div className="item" key={d.id} data-testid={`doc-${d.id}`}>
            <span className="pdf-ico" aria-hidden="true">
              PDF
            </span>
            <div className="grow">
              <div className="t" style={{ fontSize: 14 }}>
                {d.kind === "invoice" ? "فاتورة ضريبية" : "عرض سعر"} · {d.adTitle}
              </div>
              <div className="d">
                <span className="num">{d.number}</span> · <span className="num">{fmtSar(d.totalHalalas)}</span> ر.س · {fmtDay(d.sentAt)}
              </div>
            </div>
            <span className={`pill ${d.paid ? "grn" : "blu"}`}>{d.paid ? (d.kind === "invoice" ? "مسددة" : "مسدد") : "بانتظار السداد"}</span>
            <a href={apiUrl(`/api/advertiser/portal/documents/${encodeURIComponent(d.id)}/file`)} target="_blank" rel="noopener noreferrer" className="btn ghost" style={{ minHeight: 40 }}>
              حمّل
            </a>
          </div>
        ))}
        {rows.map((r) => (
          <div className="item" key={r.id} data-testid={`receipt-${r.id}`}>
            <div className="grow">
              <div className="t" style={{ fontSize: 14 }}>
                {r.adTitle || "إعلان"}
                {r.impressions ? (
                  <>
                    {" "}· باقة <span className="num">{fmtNum(r.impressions)}</span>
                  </>
                ) : null}
              </div>
              <div className="d">
                {fmtDay(r.createdAt)} · <span className="num">{fmtSar(r.totalHalalas)}</span> ر.س شامل الضريبة
              </div>
            </div>
            <span className={`pill ${r.state === "paid" ? "grn" : "amb"}`}>{r.state === "paid" ? "مدفوعة" : "تُعاد"}</span>
            <Link href={`/advertise/dashboard/receipts/${encodeURIComponent(r.id)}`} className="btn ghost" style={{ minHeight: 40 }}>
              الإيصال
            </Link>
          </div>
        ))}
      </div>

      <InvoiceCard />

      <h3>الحساب</h3>
      <div className="group">
        {editing ? (
          <div className="item" style={{ display: "block" }}>
            <input className="in" value={name} onChange={(e) => setName(e.target.value)} aria-label="الاسم" placeholder="الاسم" />
            <input className="in" value={company} onChange={(e) => setCompany(e.target.value)} aria-label="الجهة" placeholder="اسم الجهة (اختياري)" />
            {error && <p className="err">{error}</p>}
            <div className="acts">
              <button className="btn" disabled={save.isPending || name.trim().length < 2} onClick={() => save.mutate()}>
                احفظ
              </button>
              <button className="btn ghost" onClick={() => setEditing(false)}>
                إلغاء
              </button>
            </div>
          </div>
        ) : (
          <div className="item">
            <div className="grow">
              <div className="t">{data.profile.company || data.profile.name}</div>
              <div className="d">
                {data.profile.company ? `${data.profile.name} · ` : ""}
                <span className="num">{data.profile.email}</span>
              </div>
            </div>
            <button className="btn sec" onClick={() => setEditing(true)}>
              عدّل
            </button>
          </div>
        )}
        <div className="item">
          <div className="grow">
            <div className="t">خروج</div>
            <div className="d">من هذا الجهاز فقط.</div>
          </div>
          <button className="btn ghost" disabled={logout.isPending} onClick={() => logout.mutate()} data-testid="button-logout">
            خروج
          </button>
        </div>
      </div>
    </>
  );
}

export default function AdvertiserPortalDashboard() {
  const [location] = useLocation();
  const at: "ads" | "receipts" = location.startsWith("/advertise/dashboard/receipts") ? "receipts" : "ads";
  const portal = useQuery<PortalData>({ queryKey: ["advertiser-portal"], queryFn: () => getJson("/api/advertiser/portal"), retry: false, refetchInterval: 60_000 });
  useSignedInGuard(portal.error);

  useEffect(() => {
    document.title = at === "ads" ? "لوحة المعلن - سبق" : "الإيصالات - سبق";
  }, [at]);

  return (
    <AdvertiseShell right={<Link href="/advertise">أعلن معنا</Link>}>
      <div data-testid="advertiser-dashboard">
        <Tabs at={at} />
        {portal.isLoading && <p className="note">لحظة…</p>}
        {portal.error instanceof Error && portal.error.message !== NOT_SIGNED_IN && (
          <p className="err" role="alert">
            {portal.error.message}
          </p>
        )}
        {portal.data && (at === "ads" ? <AdsView data={portal.data} /> : <ReceiptsView data={portal.data} />)}
      </div>
    </AdvertiseShell>
  );
}
