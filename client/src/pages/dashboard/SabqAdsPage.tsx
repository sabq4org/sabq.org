/**
 * «إعلانات سبق» (/dashboard/ads): خدمة واحدة للبنرات والمحتوى المدفوع، ومعها البوت «لافت».
 * خمس شاشات مطابقة للنموذج المعتمد (2026-12-13): https://claude.ai/artifact/8Rc7w4GAdfzCZBtphdkWxm
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { LAFET_IMG, LafetBot, LafetSays, Num, SabqAdsStyle } from "@/components/sabq-ads/SabqAdsUi";
import { ReportView, type SabqAdReport } from "@/components/sabq-ads/ReportView";
import { AwaitingTab, PaymentSettingsTab, useAwaiting } from "@/components/sabq-ads/TransferTabs";
import { InvoiceSheet } from "@/components/sabq-ads/InvoiceSheet";
import {
  SABQ_AD_DISPLAY_LABELS,
  SABQ_AD_DURATIONS,
  SABQ_AD_GOALS,
  SABQ_AD_KIND_LABELS,
  SABQ_AD_PLACEMENTS_BY_KIND,
  SABQ_AD_PLACEMENT_LABELS,
  SABQ_AD_REJECT_REASONS,
  checkAdContent,
  fmtNum,
  normalizeAdImageUrl,
  isSabqAdKind,
  riyadhDay,
  type SabqAdDisplayStatus,
  type SabqAdKind,
  type SabqAdPlacement,
} from "@shared/sabqAds";

type AdminAd = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string;
  destinationUrl: string;
  advertiserName: string;
  isSelfServe: boolean;
  adKind: string;
  placement: SabqAdPlacement;
  status: string;
  display: SabqAdDisplayStatus;
  startDate: string;
  endDate: string | null;
  goalImpressions: number | null;
  viewableImpressions: number;
  impressions: number;
  clicks: number;
  percent: number;
  createdAt: string;
  reportToken: string | null;
  check: { ok: boolean; notes: string[] };
  paidHalalas: number;
  pausedByAdvertiser?: boolean;
};
type Overview = { kpis: { viewable: number; clicks: number; ctr: number; bots: number }; pending: AdminAd[]; running: AdminAd[]; drafts?: AdminAd[]; ended?: AdminAd[] };
type Stats = {
  days: { day: string; viewable: number }[];
  funnel: { loaded: number; viewable: number; clicks: number };
  bots: number;
  placements: { placement: SabqAdPlacement; viewable: number; clicks: number; ctr: number; mobileShare: number | null }[];
};

const TABS = [
  ["home", "نظرة عامة"],
  ["new", "إعلان جديد"],
  ["awaiting", "بانتظار السداد"],
  ["queue", "طلبات المعلنين"],
  ["stats", "الإحصائيات"],
  ["report", "تقرير المعلن"],
  ["payment", "إعدادات الدفع"],
] as const;
type Tab = (typeof TABS)[number][0];

const PILL: Record<SabqAdDisplayStatus, string> = {
  pending: "amb",
  running: "grn",
  scheduled: "blu",
  near_goal: "amb",
  done: "blu",
  paused: "rd",
  rejected: "rd",
  draft: "blu",
};

const kindLabel = (k: string) => (isSabqAdKind(k) ? SABQ_AD_KIND_LABELS[k] : "إعلان");

function todayLabel() {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Riyadh" }).format(new Date());
}

function sinceLabel(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 60) return `${mins} دقيقة`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} ساعة`;
  return `${Math.round(h / 24)} يوم`;
}

function timeLabel(iso: string) {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" }).format(new Date(iso));
}

function progressLine(ad: AdminAd) {
  if (ad.display === "scheduled") return <>يبدأ <Num>{riyadhDay(new Date(ad.startDate))}</Num></>;
  const base = ad.goalImpressions ? (
    <>
      <Num>{fmtNum(ad.viewableImpressions)}</Num> من <Num>{fmtNum(ad.goalImpressions)}</Num> ظهور مرئي
    </>
  ) : (
    <>
      <Num>{fmtNum(ad.viewableImpressions)}</Num> ظهور مرئي
    </>
  );
  if (ad.endDate) {
    const days = Math.ceil((Date.parse(ad.endDate) - Date.now()) / 86_400_000);
    if (days >= 0 && days <= 7) return <>{base} · ينتهي بعد {days <= 1 ? "يوم" : days === 2 ? "يومين" : `${days} أيام`}</>;
  }
  return base;
}

// ─── معاينة الإعلان في مكانه ───

function AdMock({ kind, title, imageUrl, cta }: { kind: SabqAdKind; title: string; imageUrl?: string; cta?: string }) {
  if (kind === "banner")
    return (
      <div className="banner" style={imageUrl ? { backgroundImage: `url(${imageUrl})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
        <span>{title || "عنوان الإعلان"}</span>
        <span>{cta || "اقرأ المزيد"}</span>
      </div>
    );
  return (
    <div className="native">
      <div className="ph">{imageUrl ? <img src={imageUrl} alt="" /> : null}</div>
      <div>
        <small>محتوى مدفوع</small>
        {title || "عنوان الإعلان"}
      </div>
    </div>
  );
}

function PlacementPreview({ kind, placement, title, imageUrl }: { kind: SabqAdKind; placement: SabqAdPlacement; title: string; imageUrl?: string }) {
  const slot = (p: SabqAdPlacement) => (
    <div className={`slot ${placement === p ? "show" : ""}`}>
      <AdMock kind={kind} title={title} imageUrl={imageUrl} />
    </div>
  );
  return (
    <div className="mini" aria-label="أين سيظهر الإعلان">
      <div className="hd">سبق</div>
      {slot("home_top")}
      <div className="ln" />
      <div className="ln s" />
      {slot("home_feed")}
      <div className="ln" />
      {slot("article_side")}
      <div className="ln" />
      <div className="ln s" />
      {slot("article_bottom")}
      <div className="ln" />
      <div className="ln s" />
    </div>
  );
}

// ─── بطاقة قرار ───

function DecisionCard({ ad, full, onDecide, busy }: { ad: AdminAd; full?: boolean; onDecide: (decision: "approve" | "reject", reason?: string) => void; busy: boolean }) {
  const [rejecting, setRejecting] = useState(false);
  const [preview, setPreview] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  const kind: SabqAdKind = ad.adKind === "banner" ? "banner" : "native";
  const meta = [kindLabel(ad.adKind), SABQ_AD_PLACEMENT_LABELS[ad.placement]];
  if (full) meta.push(ad.paidHalalas > 0 ? `مدفوع ${fmtNum(ad.paidHalalas / 100)} ريال` : ad.isSelfServe ? "لم يدفع بعد" : "إعلان داخلي");
  else meta.push(ad.isSelfServe ? "طلب معلن" : "إعلان داخلي");
  return (
    <div className="card" data-testid={`sabq-ad-card-${ad.id}`}>
      <div className="thumb">{ad.imageUrl ? <AdImg src={ad.imageUrl} fallback={ad.advertiserName} /> : ad.advertiserName}</div>
      <div>
        <div className="t">{ad.advertiserName}</div>
        <div className="d">{meta.join(" · ")}</div>
        <div className="d">وصل {timeLabel(ad.createdAt)}</div>
        {ad.check.ok ? (
          <div className="check">✓ فحص لافت: لا شيء ممنوع</div>
        ) : (
          <div className="check warn">! فحص لافت: {ad.check.notes.join("، ")}</div>
        )}
      </div>
      {preview ? (
        <div style={{ gridColumn: "1/-1" }}>
          <PlacementPreview kind={kind} placement={ad.placement} title={ad.title} imageUrl={ad.imageUrl} />
          <p className="note">
            الرابط:{" "}
            <a href={ad.destinationUrl} target="_blank" rel="noopener noreferrer nofollow" className="num">
              {ad.destinationUrl}
            </a>
          </p>
        </div>
      ) : null}
      {rejecting ? (
        <div className="reasons">
          <span className="d" style={{ width: "100%" }}>
            اختر السبب، ويصل للمعلن بالبريد:
          </span>
          {SABQ_AD_REJECT_REASONS.map((r) => (
            <button key={r} className="chip" disabled={busy} onClick={() => onDecide("reject", r)}>
              {r}
            </button>
          ))}
          <button className="btn ghost" onClick={() => setRejecting(false)}>
            تراجع
          </button>
        </div>
      ) : (
        <div className="acts">
          <button className="btn" disabled={busy} onClick={() => onDecide("approve")}>
            اعتمد وانشر
          </button>
          <button className="btn ghost" disabled={busy} onClick={() => setRejecting(true)}>
            {full ? "ارفض مع سبب" : "ارفض"}
          </button>
          <button className="btn sec" onClick={() => setPreview((v) => !v)}>
            {preview ? "أخفِ المعاينة" : "معاينة"}
          </button>
          {ad.isSelfServe && (
            <button className="btn ghost" onClick={() => setShowInvoice(true)}>
              بيانات الفاتورة
            </button>
          )}
        </div>
      )}
      {showInvoice && <InvoiceSheet adId={ad.id} title={ad.advertiserName} onClose={() => setShowInvoice(false)} />}
    </div>
  );
}

/**
 * صورة إعلان: تجرب المسار المحفوظ، ثم نسخة /public-objects/ للصور القديمة المحفوظة بمسار /uploads/،
 * ثم تعود لاسم المعلن بدل أيقونة صورة مكسورة.
 */
function AdImg({ src, fallback }: { src: string; fallback: string }) {
  const candidates = useMemo(() => {
    const alt = normalizeAdImageUrl(src);
    return alt && alt !== src ? [src, alt] : [src];
  }, [src]);
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  const next = () => setIdx((i) => i + 1);
  useEffect(() => {
    setIdx(0);
  }, [src]);
  useEffect(() => {
    // الخطأ قد يقع قبل ربط المعالج؛ نتحقق من الحالة بعد التركيب.
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) next();
  }, [idx]);
  if (idx >= candidates.length) return <>{fallback}</>;
  return <img ref={ref} src={candidates[idx]} alt="" onError={next} />;
}

function useDecide() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (v: { id: string; decision: "approve" | "reject" | "pause" | "resume"; reason?: string }) =>
      apiRequest(`/api/sabq-ads/${v.id}/decision`, { method: "POST", body: JSON.stringify({ decision: v.decision, reason: v.reason }) }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["/api/sabq-ads/overview"] });
      const msg = { approve: "اعتُمد الإعلان وبدأ ظهوره", reject: "رُفض الإعلان وأُبلغ المعلن", pause: "أُوقف الإعلان", resume: "عاد الإعلان للعمل" }[v.decision];
      toast({ title: msg });
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });
}

// ─── نظرة عامة ───

function HomeTab({ data, go }: { data: Overview; go: (t: Tab) => void }) {
  const decide = useDecide();
  const pendingN = data.pending.length;
  const allOk = data.pending.every((a) => a.check.ok);
  return (
    <>
      <div className="hero">
        <div>
          <p className="k">ظهور مرئي هذا الأسبوع</p>
          <div className="big num">{fmtNum(data.kpis.viewable)}</div>
          <div className="meta">
            <span>
              نقرات <b className="num">{fmtNum(data.kpis.clicks)}</b>
            </span>
            <span>
              نسبة النقر <b className="num">{data.kpis.ctr.toFixed(2)}%</b>
            </span>
            <span>
              استُبعد <b className="num">{fmtNum(data.kpis.bots)}</b> ظهور بوتات
            </span>
          </div>
        </div>
        <LafetBot>
          {pendingN === 0 ? (
            <>لا شيء ينتظرك الآن. أراقب الإعلانات العاملة وأنبهك عند أي طلب جديد.</>
          ) : (
            <>
              عندك <b>{pendingN === 1 ? "إعلان واحد" : pendingN === 2 ? "إعلانان" : `${pendingN} إعلانات`}</b> {pendingN === 1 ? "ينتظر" : "تنتظر"} قرارك.{" "}
              {allOk ? "فحصتها ولا شيء ممنوع." : "في بعضها ملاحظة، راجعها قبل الاعتماد."}
            </>
          )}
        </LafetBot>
      </div>
      {pendingN > 0 ? (
        <>
          <h3>ينتظر قرارك</h3>
          <div className="cards">
            {data.pending.slice(0, 4).map((ad) => (
              <DecisionCard key={ad.id} ad={ad} busy={decide.isPending} onDecide={(decision, reason) => decide.mutate({ id: ad.id, decision, reason })} />
            ))}
          </div>
        </>
      ) : null}
      {data.drafts && data.drafts.length > 0 ? (
        <>
          <h3>مسوداتك</h3>
          <div className="group">
            {data.drafts.map((ad) => (
              <div className="item" key={ad.id}>
                <div className="ico blu">{ad.imageUrl ? <AdImg src={ad.imageUrl} fallback={ad.advertiserName.slice(0, 1)} /> : ad.advertiserName.slice(0, 1)}</div>
                <div className="grow">
                  <div className="row">
                    <span className="t grow">{ad.advertiserName}</span>
                    <span className={`pill ${PILL[ad.display]}`}>{ad.pausedByAdvertiser ? "أوقفه المعلن" : SABQ_AD_DISPLAY_LABELS[ad.display]}</span>
                  </div>
                  <div className="d">
                    {ad.title} · {kindLabel(ad.adKind)} · {SABQ_AD_PLACEMENT_LABELS[ad.placement]}
                  </div>
                  <div className="row" style={{ marginTop: 6 }}>
                    <button className="btn" disabled={decide.isPending} onClick={() => decide.mutate({ id: ad.id, decision: "approve" })}>
                      انشره الآن
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <h3>إعلانات تعمل الآن</h3>
      {data.running.length === 0 ? (
        <div className="empty">لا يوجد إعلان يعمل الآن. أضف أول إعلان من «إعلان جديد».</div>
      ) : (
        <div className="group">
          {data.running.map((ad) => (
            <div className="item" key={ad.id}>
              <div className="ico blu">{ad.imageUrl ? <AdImg src={ad.imageUrl} fallback={ad.advertiserName.slice(0, 1)} /> : ad.advertiserName.slice(0, 1)}</div>
              <div className="grow">
                <div className="row">
                  <span className="t grow">{ad.advertiserName}</span>
                  <span className={`pill ${PILL[ad.display]}`}>{ad.pausedByAdvertiser ? "أوقفه المعلن" : SABQ_AD_DISPLAY_LABELS[ad.display]}</span>
                </div>
                <div className="d">
                  {kindLabel(ad.adKind)} · {SABQ_AD_PLACEMENT_LABELS[ad.placement]}
                </div>
                <div className="bar" style={{ marginTop: 8 }}>
                  <i style={{ width: `${ad.goalImpressions ? ad.percent : 0}%` }} />
                </div>
                <div className="row" style={{ marginTop: 2 }}>
                  <button
                    className="d"
                    style={{ border: 0, background: "none", padding: 0, color: "var(--link)" }}
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: ad.id, decision: ad.status === "paused" ? "resume" : "pause" })}
                  >
                    {ad.status === "paused" ? "شغّله" : "أوقفه"}
                  </button>
                  <span className="d grow" style={{ textAlign: "end" }}>
                    {progressLine(ad)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {data.ended && data.ended.length > 0 ? (
        <>
          <h3>مفعّلة لكن انتهت مدتها</h3>
          <div className="group">
            {data.ended.map((ad) => (
              <div className="item" key={ad.id}>
                <div className="ico blu">{ad.imageUrl ? <AdImg src={ad.imageUrl} fallback={ad.advertiserName.slice(0, 1)} /> : ad.advertiserName.slice(0, 1)}</div>
                <div className="grow">
                  <div className="row">
                    <span className="t grow">{ad.advertiserName}</span>
                    <span className={`pill ${PILL[ad.display]}`}>{ad.pausedByAdvertiser ? "أوقفه المعلن" : SABQ_AD_DISPLAY_LABELS[ad.display]}</span>
                  </div>
                  <div className="d">
                    {ad.title} · {SABQ_AD_PLACEMENT_LABELS[ad.placement]}
                  </div>
                  <div className="d">
                    {ad.goalImpressions && ad.viewableImpressions >= ad.goalImpressions
                      ? `لا يظهر للقراء: بلغ هدفه ${fmtNum(ad.goalImpressions)} ظهور.`
                      : ad.endDate
                        ? `لا يظهر للقراء: انتهت مدته في ${riyadhDay(new Date(ad.endDate))}.`
                        : "لا يظهر للقراء."}{" "}
                    ظهر {fmtNum(ad.impressions)} مرة و{fmtNum(ad.clicks)} نقرة.
                  </div>
                  <div className="row" style={{ marginTop: 6 }}>
                    <button className="btn sec" disabled={decide.isPending} onClick={() => decide.mutate({ id: ad.id, decision: "pause" })}>
                      أوقفه
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <div className="row" style={{ marginTop: 16, flexWrap: "wrap" }}>
        <button className="btn" onClick={() => go("new")}>
          + إعلان جديد
        </button>
        <button className="btn sec" onClick={() => go("stats")}>
          كل الإحصائيات
        </button>
      </div>
    </>
  );
}

// ─── إعلان جديد ───

type Duration = (typeof SABQ_AD_DURATIONS)[number]["id"] | "custom";

function NewTab({ go }: { go: (t: Tab) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [fill, setFill] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [fillMsg, setFillMsg] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [advertiserName, setAdvertiserName] = useState("");
  const [advertiserEmail, setAdvertiserEmail] = useState("");
  const [uploading, setUploading] = useState(false);
  const [kind, setKind] = useState<SabqAdKind>("native");
  const [placement, setPlacement] = useState<SabqAdPlacement>("article_bottom");
  const [duration, setDuration] = useState<Duration>("week");
  const [startDay, setStartDay] = useState(riyadhDay());
  const [endDay, setEndDay] = useState("");
  const [goal, setGoal] = useState<number | null>(50_000);

  const today = riyadhDay();
  const { start, end } = useMemo(() => {
    if (duration === "custom") return { start: startDay || today, end: endDay || null };
    const days = SABQ_AD_DURATIONS.find((d) => d.id === duration)!.days;
    return { start: today, end: riyadhDay(new Date(Date.now() + days * 86_400_000)) };
  }, [duration, startDay, endDay, today]);

  const check = checkAdContent({ title, description, imageUrl, destinationUrl: url });

  async function autofill() {
    if (!url.trim()) return;
    setFill("busy");
    try {
      const r = await apiRequest<{ title: string | null; description: string | null; imageUrl: string | null; siteName: string | null; url: string }>("/api/sabq-ads/autofill", {
        method: "POST",
        body: JSON.stringify({ url: url.trim() }),
        silent: true,
      });
      if (r.title) setTitle(r.title);
      if (r.description) setDescription(r.description);
      if (r.imageUrl) setImageUrl(r.imageUrl);
      if (r.siteName && !advertiserName) setAdvertiserName(r.siteName);
      if (r.url && r.url !== url) setUrl(r.url);
      const got = [r.title && "العنوان", r.description && "الوصف", r.imageUrl && "الصورة"].filter(Boolean) as string[];
      setFillMsg(got.length ? `عبّأت لك ${got.join(" و")} من الرابط.` : "فتحت الرابط لكن الصفحة لا تحمل عنوانًا أو صورة جاهزة. اكتبها بنفسك.");
      setFill("done");
    } catch (e) {
      setFillMsg(e instanceof Error && e.message ? e.message : "تعذر قراءة الرابط");
      setFill("error");
    }
  }

  async function upload(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await apiRequest<{ url: string }>("/api/native-ads/upload", { method: "POST", body: fd, isFormData: true, timeoutMs: 60_000 });
      if (r?.url) setImageUrl(r.url);
    } catch (e) {
      toast({ title: "تعذر رفع الصورة", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  }

  const create = useMutation({
    mutationFn: (publish: boolean) =>
      apiRequest("/api/sabq-ads", {
        method: "POST",
        body: JSON.stringify({
          title,
          description: description || null,
          imageUrl,
          destinationUrl: url.trim(),
          advertiserName: advertiserName || title.slice(0, 60),
          advertiserEmail: advertiserEmail || null,
          adKind: kind,
          placement,
          startDate: `${start}T00:00:00+03:00`,
          endDate: end ? `${end}T23:59:59+03:00` : null,
          goalImpressions: goal,
          publish,
        }),
      }),
    onSuccess: (_d, publish) => {
      qc.invalidateQueries({ queryKey: ["/api/sabq-ads/overview"] });
      toast({ title: publish ? (start > today ? "جُدول الإعلان" : "نُشر الإعلان") : "حُفظت المسودة" });
      go("home");
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });

  const canSave = url.trim() && title.trim().length >= 4 && imageUrl && (duration !== "custom" || !endDay || endDay >= start);

  return (
    <div className="form">
      <div>
        <div className="step">
          <span className="n">1</span>
          <label htmlFor="sa-url">رابط المعلن</label>
          <input id="sa-url" className="in" dir="ltr" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
          {fill === "busy" ? (
            <div className="filled">
              <img src={LAFET_IMG} alt="" />
              <div className="typing">
                لافت يقرأ الرابط <span /> <span /> <span />
              </div>
            </div>
          ) : fill === "done" || fill === "error" ? (
            <div className={`filled ${fill === "error" ? "err" : ""}`}>
              <img src={LAFET_IMG} alt="" />
              <div>
                <b>{fillMsg}</b>
                {fill === "done" ? (
                  <>
                    <br />
                    راجعها وعدّل ما تريد.
                  </>
                ) : null}
              </div>
            </div>
          ) : null}
          {fill !== "busy" ? (
            <button className="btn sec" style={{ marginTop: 10 }} disabled={!url.trim()} onClick={autofill}>
              {fill === "idle" ? "املأ من الرابط" : "اقرأ الرابط مرة أخرى"}
            </button>
          ) : null}
        </div>

        <div className="step">
          <span className="n">2</span>
          <label htmlFor="sa-title">العنوان والصورة</label>
          <input id="sa-title" className="in" placeholder="عنوان الإعلان" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="in area" placeholder="وصف قصير (اختياري)" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
          <input className="in" placeholder="اسم المعلن" maxLength={120} value={advertiserName} onChange={(e) => setAdvertiserName(e.target.value)} />
          <input className="in" dir="ltr" type="email" placeholder="بريد المعلن للتقرير الأسبوعي (اختياري)" value={advertiserEmail} onChange={(e) => setAdvertiserEmail(e.target.value)} />
          <div className="chips">
            <span className={`pill ${imageUrl ? "grn" : "blu"}`}>{imageUrl ? "صورة جاهزة" : "ارفع صورة واحدة، أو تأتي من الرابط"}</span>
            <button className="chip" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? "يرفع…" : imageUrl ? "غيّر الصورة" : "ارفع صورة"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        <div className="step">
          <span className="n">3</span>
          <label>النوع والمكان</label>
          <div className="chips">
            {(["native", "banner"] as const).map((k) => (
              <button
                key={k}
                className={`chip ${kind === k ? "on" : ""}`}
                onClick={() => {
                  setKind(k);
                  setPlacement(SABQ_AD_PLACEMENTS_BY_KIND[k][0]);
                }}
              >
                {SABQ_AD_KIND_LABELS[k]}
              </button>
            ))}
          </div>
          <div className="chips">
            {SABQ_AD_PLACEMENTS_BY_KIND[kind].map((p) => (
              <button key={p} className={`chip ${placement === p ? "on" : ""}`} onClick={() => setPlacement(p)}>
                {SABQ_AD_PLACEMENT_LABELS[p]}
              </button>
            ))}
          </div>
        </div>

        <div className="step">
          <span className="n">4</span>
          <label>المدة والهدف</label>
          <div className="chips">
            {SABQ_AD_DURATIONS.map((d) => (
              <button key={d.id} className={`chip ${duration === d.id ? "on" : ""}`} onClick={() => setDuration(d.id)}>
                {d.label}
              </button>
            ))}
            <button className={`chip ${duration === "custom" ? "on" : ""}`} onClick={() => setDuration("custom")}>
              تاريخ محدد
            </button>
          </div>
          {duration === "custom" ? (
            <div className="chips">
              <label className="d">
                من{" "}
                <input className="sel num" type="date" min={today} value={startDay} onChange={(e) => setStartDay(e.target.value)} />
              </label>
              <label className="d">
                إلى <input className="sel num" type="date" min={startDay || today} value={endDay} onChange={(e) => setEndDay(e.target.value)} />
              </label>
            </div>
          ) : null}
          <div className="chips">
            {SABQ_AD_GOALS.map((g) => (
              <button key={g} className={`chip ${goal === g ? "on" : ""}`} onClick={() => setGoal(g)}>
                <Num>{fmtNum(g)}</Num> ظهور
              </button>
            ))}
            <button className={`chip ${goal === null ? "on" : ""}`} onClick={() => setGoal(null)}>
              بلا هدف
            </button>
          </div>
        </div>
      </div>

      <div className="preview">
        <div className="pv">
          <p className="k" style={{ marginBottom: 8 }}>
            أين سيظهر
          </p>
          <PlacementPreview kind={kind} placement={placement} title={title} imageUrl={imageUrl || undefined} />
          <div className="sum">
            <span>{start === today ? "يبدأ اليوم" : <>يبدأ <Num>{start}</Num></>}</span>
            <span>{end ? <>ينتهي <Num>{end}</Num></> : "بلا تاريخ نهاية"}</span>
            <span>{goal ? <>الهدف <Num>{fmtNum(goal)}</Num> ظهور مرئي</> : "بلا هدف ظهور"}</span>
          </div>
          {!check.ok && (url || title) ? <p className="note" style={{ color: "var(--amber)" }}>لافت: {check.notes.join("، ")}</p> : null}
          <div className="save">
            <button className="btn" disabled={!canSave || create.isPending} onClick={() => create.mutate(true)}>
              {start > today ? "جدوِل الإعلان" : "انشر الآن"}
            </button>
            <button className="btn ghost" disabled={!canSave || create.isPending} onClick={() => create.mutate(false)}>
              احفظ مسودة
            </button>
          </div>
          <p className="note">4 خطوات في صفحة واحدة. لا حساب ولا مجموعة ولا ربط منفصل.</p>
        </div>
      </div>
    </div>
  );
}

// ─── طلبات المعلنين ───

function QueueTab({ data }: { data: Overview }) {
  const decide = useDecide();
  const n = data.pending.length;
  const oldest = data.pending.reduce<string | null>((m, a) => (!m || a.createdAt < m ? a.createdAt : m), null);
  const allOk = data.pending.every((a) => a.check.ok);
  return (
    <>
      <div className="hero">
        <div>
          <p className="k">بانتظار قرارك</p>
          <div className="big num">{n}</div>
          <div className="meta">
            {oldest ? (
              <span>
                أقدم طلب منذ <b>{sinceLabel(oldest)}</b>
              </span>
            ) : null}
            <span>يصلك تنبيه في «مكتب سبق» مع كل طلب</span>
          </div>
        </div>
        <LafetBot>
          {n === 0 ? (
            <>لا طلبات الآن. أي طلب يصل من صفحة «أعلن معنا» أنبهك به فورًا.</>
          ) : allOk ? (
            <>
              قرأت {n === 1 ? "الطلب" : "الطلبات"}. <b>الصورة موجودة</b> والرابط آمن، ولا يوجد ادعاء طبي أو مالي.
            </>
          ) : (
            <>
              قرأت {n === 1 ? "الطلب" : "الطلبات"}. <b>في بعضها ملاحظة</b> مكتوبة تحت اسم المعلن.
            </>
          )}
        </LafetBot>
      </div>
      <h3>الطلبات</h3>
      {n === 0 ? (
        <div className="empty">لا طلبات بانتظارك.</div>
      ) : (
        <div className="cards">
          {data.pending.map((ad) => (
            <DecisionCard key={ad.id} ad={ad} full busy={decide.isPending} onDecide={(decision, reason) => decide.mutate({ id: ad.id, decision, reason })} />
          ))}
        </div>
      )}
      <p className="note">عند الاعتماد يُبلَّغ المعلن بالبريد ويبدأ الإعلان فورًا. عند الرفض تختار سببًا جاهزًا يصل للمعلن.</p>
    </>
  );
}

// ─── الإحصائيات ───

function StatsTab({ running }: { running: AdminAd[] }) {
  const { data, isLoading } = useQuery<Stats | null>({ queryKey: ["/api/sabq-ads/stats"] });
  if (isLoading || !data) return <div className="empty">{isLoading ? "يحمّل…" : "تعذر تحميل الإحصائيات"}</div>;
  const total = data.days.reduce((s, d) => s + d.viewable, 0);
  const max = Math.max(1, ...data.days.map((d) => d.viewable));
  const pts = data.days.map((d, i) => `${(i / Math.max(1, data.days.length - 1)) * 300},${140 - (d.viewable / max) * 120}`).join(" ");
  const f = data.funnel;
  const pct = (n: number) => (f.loaded ? Math.max(2, Math.round((n / f.loaded) * 100)) : 0);
  const best = data.placements[0];
  const second = data.placements[1];
  const near = running.find((a) => a.display === "near_goal");
  return (
    <>
      <div className="kpi">
        <div className="chart">
          <p className="k">ظهور مرئي يوميًا</p>
          <div className="big num" style={{ fontSize: 34 }}>
            {fmtNum(total)}
          </div>
          <svg viewBox="0 0 300 150" preserveAspectRatio="none" aria-label="منحنى الظهور اليومي">
            <polyline fill="none" stroke="#1E9BE6" strokeWidth={3} points={pts} />
            <polyline fill="rgba(30,155,230,.08)" stroke="none" points={`0,150 ${pts} 300,150`} />
          </svg>
        </div>
        <div className="chart funnel">
          <p className="k">من التحميل إلى النقر</p>
          {(
            [
              ["حُمّل في الصفحة", f.loaded],
              ["ظهر للقارئ", f.viewable],
              ["نقر", f.clicks],
            ] as const
          ).map(([label, n]) => (
            <div className="fr" key={label}>
              <span>{label}</span>
              <div className="fb">
                <i style={{ width: `${pct(n)}%` }} />
              </div>
              <b className="num">{fmtNum(n)}</b>
            </div>
          ))}
          <p className="note">«ظهر» = نصف الإعلان على الشاشة ثانية كاملة. البوتات ({fmtNum(data.bots)}) والتكرار مستبعدة.</p>
        </div>
      </div>
      <h3>حسب المكان</h3>
      {data.placements.length === 0 ? (
        <div className="empty">لا أرقام بعد. تظهر هنا بعد أول ظهور حقيقي لإعلان.</div>
      ) : (
        <div className="group" style={{ overflow: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>المكان</th>
                <th>ظهور مرئي</th>
                <th>نقر</th>
                <th className="opt">نسبة النقر</th>
                <th className="opt">جوال</th>
              </tr>
            </thead>
            <tbody>
              {data.placements.map((p) => (
                <tr key={p.placement}>
                  <td>{SABQ_AD_PLACEMENT_LABELS[p.placement]}</td>
                  <td className="num">{fmtNum(p.viewable)}</td>
                  <td className="num">{fmtNum(p.clicks)}</td>
                  <td className="opt num">{p.ctr.toFixed(2)}%</td>
                  <td className="opt num">{p.mobileShare != null ? `${p.mobileShare}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ marginTop: 14 }}>
        <LafetSays>
          <b>ملخص لافت:</b>{" "}
          {best && best.viewable > 0 ? (
            <>
              «{SABQ_AD_PLACEMENT_LABELS[best.placement]}» يتصدر بنسبة نقر <Num>{best.ctr.toFixed(2)}%</Num>
              {second && second.ctr > 0 && best.ctr >= second.ctr * 1.5 ? <>، أي أعلى بوضوح من «{SABQ_AD_PLACEMENT_LABELS[second.placement]}»</> : null}.
            </>
          ) : (
            <>لا أرقام كافية بعد.</>
          )}{" "}
          {near ? <>إعلان «{near.advertiserName}» قارب هدفه.</> : null}
        </LafetSays>
      </div>
    </>
  );
}

// ─── تقرير المعلن ───

function ReportTab({ ads, initialId }: { ads: AdminAd[]; initialId: string | null }) {
  const { toast } = useToast();
  const [id, setId] = useState<string | null>(initialId && ads.some((a) => a.id === initialId) ? initialId : ads[0]?.id ?? null);
  const ad = ads.find((a) => a.id === id) ?? null;
  const { data: report, isLoading } = useQuery<SabqAdReport | null>({ queryKey: [`/api/sabq-ads/ads/${id}/report`], enabled: Boolean(id) });
  if (ads.length === 0) return <div className="empty">لا يوجد إعلان عامل لعرض تقريره بعد.</div>;
  const link = ad?.reportToken ? `${window.location.origin}/ads-report/${ad.reportToken}` : null;
  return (
    <>
      <div className="row noprint" style={{ marginBottom: 12, flexWrap: "wrap" }}>
        <label className="d" htmlFor="sa-rep">
          الإعلان
        </label>
        <select id="sa-rep" className="sel" value={id ?? ""} onChange={(e) => setId(e.target.value)}>
          {ads.map((a) => (
            <option key={a.id} value={a.id}>
              {a.advertiserName} · {a.title.slice(0, 40)}
            </option>
          ))}
        </select>
      </div>
      {isLoading || !report ? (
        <div className="empty">{isLoading ? "يحمّل…" : "تعذر تحميل التقرير"}</div>
      ) : (
        <ReportView
          report={report}
          actions={
            <>
              <button className="btn" onClick={() => window.print()}>
                تنزيل PDF
              </button>
              <button
                className="btn sec"
                disabled={!link}
                onClick={async () => {
                  if (!link) return;
                  try {
                    await navigator.clipboard.writeText(link);
                    toast({ title: "نُسخ رابط التقرير" });
                  } catch {
                    toast({ title: "انسخ الرابط", description: link });
                  }
                }}
              >
                نسخ رابط التقرير
              </button>
              <span className="d">يصل للمعلن تلقائيًا كل أحد</span>
            </>
          }
        />
      )}
    </>
  );
}

// ─── الصفحة ───

export default function SabqAdsPage() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const params = new URLSearchParams(search);
  const rawTab = params.get("tab");
  const tab: Tab = TABS.some(([t]) => t === rawTab) ? (rawTab as Tab) : rawTab === "requests" ? "queue" : "home";
  const go = (t: Tab) => setLocation(t === "home" ? "/dashboard/ads" : `/dashboard/ads?tab=${t}`);

  useEffect(() => {
    document.title = "إعلانات سبق";
  }, []);

  const { data, isLoading, isError } = useQuery<Overview | null>({ queryKey: ["/api/sabq-ads/overview"], refetchInterval: 60_000 });
  const awaiting = useAwaiting();
  const awaitingCount = Array.isArray(awaiting.data?.orders) ? awaiting.data!.orders.length : 0;
  const overview: Overview = data && Array.isArray(data.pending) ? data : { kpis: { viewable: 0, clicks: 0, ctr: 0, bots: 0 }, pending: [], running: [] };

  return (
    <DashboardLayout>
      <SabqAdsStyle />
      <div className="sabq-ads" dir="rtl">
        <div className="top noprint">
          <div>
            <p className="k">{tab === "home" ? todayLabel() : tab === "stats" ? "آخر 7 أيام · كل الإعلانات" : "إعلانات سبق"}</p>
            <h2 style={{ marginBottom: 0 }}>{tab === "home" ? "إعلانات سبق" : TABS.find(([t]) => t === tab)![1]}</h2>
          </div>
          <div className="tabs" role="tablist">
            {TABS.map(([t, label]) => (
              <button key={t} className="tab" role="tab" aria-selected={t === tab} onClick={() => go(t)}>
                {label}
                {t === "queue" && overview.pending.length > 0 ? <span className="cnt num">{overview.pending.length}</span> : null}
                {t === "awaiting" && awaitingCount > 0 ? <span className="cnt num">{awaitingCount}</span> : null}
              </button>
            ))}
          </div>
        </div>
        {isLoading ? (
          <div className="empty">يحمّل…</div>
        ) : isError ? (
          <div className="empty">تعذر تحميل الإعلانات. حدّث الصفحة.</div>
        ) : tab === "home" ? (
          <HomeTab data={overview} go={go} />
        ) : tab === "new" ? (
          <NewTab go={go} />
        ) : tab === "awaiting" ? (
          <AwaitingTab go={go} />
        ) : tab === "payment" ? (
          <PaymentSettingsTab />
        ) : tab === "queue" ? (
          <QueueTab data={overview} />
        ) : tab === "stats" ? (
          <StatsTab running={overview.running} />
        ) : (
          <ReportTab ads={overview.running} initialId={params.get("ad")} />
        )}
        <p className="note noprint" style={{ marginTop: 28 }}>
          الحملات القديمة ما زالت في{" "}
          <a href="/dashboard/ads/campaigns" style={{ color: "var(--link)" }}>
            الإعلانات القديمة
          </a>{" "}
          للرجوع فقط.
        </p>
      </div>
    </DashboardLayout>
  );
}
