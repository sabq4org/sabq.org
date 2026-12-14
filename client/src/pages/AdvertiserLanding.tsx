/**
 * «أعلن معنا» (/advertise): صفحة واحدة بثلاث خطوات (الصق رابطك ← اختر الميزانية ← أرسل الطلب).
 * الإعلان أسفل الخبر فقط (بقية أماكن الموقع حصرية لشركة DMS)، والفاتورة الضريبية ومرفقاتها إلزامية للجميع.
 * بلا حساب ولا كلمة مرور: البريد يكفي لإرسال رابط التقرير.
 * النموذج المعتمد: https://claude.ai/artifact/TW55UyXWvZrFt5Wmd5Cty4 (السابق Mwj2XxgXL9tGu5xyEPW8SR)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { AD_TITLE } from "@shared/advertisingOffers";
import { MAX_START_DELAY_DAYS, SELF_SERVE_PLACEMENT, checkAdContent, fmtNum, normalizeSaudiMobile } from "@shared/sabqAds";
import { useCanonical } from "@/hooks/useCanonical";
import { trackEvent } from "@/lib/analytics";
import { apiUrl } from "@/lib/queryClient";
import { EMPTY_INVOICE, InvoiceFields, invoiceMissing, invoicePayload, type InvoiceDraft, type SavedDocs } from "@/components/sabq-ads/InvoiceFields";
import type { NationalAddress } from "@shared/sabqAdsInvoice";
import { ADVERTISE_DRAFT_SLOT } from "@/lib/advertiseDraft";
import { AdvertiseShell, LafetBubble, MiniPage, fmtSar } from "@/components/sabq-ads/AdvertiseUi";
import { LAFET_IMG } from "@/components/sabq-ads/SabqAdsUi";

interface OrderPackage {
  id: string;
  nameAr: string;
  priceHalalas: number;
  vatHalalas: number;
  totalHalalas: number;
  impressions: number;
  bonusImpressions: number;
  featured: boolean;
}

type Step = "land" | "build" | "pay";

/** يوم في تقويم الرياض بصيغة YYYY-MM-DD، بعد n يومًا من اليوم. */
function riyadhDay(addDays: number): string {
  return new Date(Date.now() + 3 * 3600_000 + addDays * 86400_000).toISOString().slice(0, 10);
}

function fmtDay(day: string): string {
  const [y, m, dd] = day.split("-").map(Number);
  if (!y || !m || !dd) return day;
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", timeZone: "UTC" });
}

const CTA_OPTIONS = ["اعرف أكثر", "تسوّق الآن", "احجز الآن", "سجّل الآن", "تواصل معنا"];

/** مسودة المعلن في الجلسة: إن رجع من صفحة الدفع دون إكمال يجد بياناته كما هي. */
const DRAFT_SLOT = ADVERTISE_DRAFT_SLOT;

interface Draft {
  url: string;
  title: string;
  imageUrl: string;
  cta: string;
  /** "" = فور الموافقة. */
  startDay: string;
  packageId: string;
  name: string;
  mobile: string;
  email: string;
  company: string;
  invoice: InvoiceDraft;
}

const EMPTY: Draft = {
  url: "",
  title: "",
  imageUrl: "",
  cta: CTA_OPTIONS[0],
  startDay: "",
  packageId: "",
  name: "",
  mobile: "",
  email: "",
  company: "",
  invoice: { ...EMPTY_INVOICE, type: "tax" },
};

function loadDraft(): Draft {
  try {
    const raw = sessionStorage.getItem(DRAFT_SLOT);
    if (!raw) return EMPTY;
    const saved = JSON.parse(raw) as Partial<Draft> & { placement?: unknown };
    delete saved.placement;
    const startDay = typeof saved.startDay === "string" && saved.startDay > riyadhDay(0) ? saved.startDay : "";
    return {
      ...EMPTY,
      ...saved,
      startDay,
      // مسودة قديمة اختارت «فرد»: الفاتورة الضريبية إلزامية الآن.
      invoice: { ...EMPTY_INVOICE, ...(saved.invoice ?? {}), type: "tax", address: { ...EMPTY_INVOICE.address, ...(saved.invoice?.address ?? {}) } },
    };
  } catch {
    return EMPTY;
  }
}

function withHttps(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  return /^https?:\/\//i.test(v) ? v.replace(/^http:/i, "https:") : `https://${v}`;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // same-origin: إن كان المعلن مسجلًا دخوله تُستعمل ملفات فاتورته المحفوظة.
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { message?: string }).message || (r.status === 429 ? "طلبات كثيرة. حاول بعد قليل." : "تعذر إكمال الطلب، حاول بعد قليل"));
  return data as T;
}

interface SavedInvoiceView {
  email: string;
  type: "tax" | "simplified" | null;
  legalName: string | null;
  vatNumber: string | null;
  address: NationalAddress | null;
  hasVatCertificate: boolean;
  hasNationalAddress: boolean;
}

type Fill = { state: "idle" } | { state: "loading" } | { state: "ok"; siteName: string | null; gotImage: boolean } | { state: "fail"; message: string };

export default function AdvertiserLanding({ initialStep = "land" }: { initialStep?: Step }) {
  useCanonical("https://sabq.org/advertise");
  useEffect(() => {
    document.title = AD_TITLE;
  }, []);

  const resume = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("resume") === "1";
  const [step, setStep] = useState<Step>(resume ? "pay" : initialStep);
  const [d, setD] = useState<Draft>(() => (typeof window === "undefined" ? EMPTY : loadDraft()));
  const [fill, setFill] = useState<Fill>({ state: "idle" });
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [hp, setHp] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const set = (patch: Partial<Draft>) => setD((p) => ({ ...p, ...patch }));
  const setInvoice = (patch: Partial<InvoiceDraft>) => setD((p) => ({ ...p, invoice: { ...p.invoice, ...patch } }));
  const [savedInvoice, setSavedInvoice] = useState<SavedInvoiceView | null>(null);

  // معلن مسجل دخوله: نملأ بيانات منشأته المحفوظة فلا يرفع الشهادة كل مرة.
  useEffect(() => {
    let off = false;
    fetch(apiUrl("/api/sabq-ads/public/invoice-saved"), { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { saved: SavedInvoiceView | null } | null) => {
        const s = data?.saved;
        if (off || !s) return;
        setSavedInvoice(s);
        setD((p) => {
          if (p.invoice.legalName.trim() || s.type !== "tax") return p;
          return {
            ...p,
            email: p.email || s.email,
            invoice: { ...p.invoice, type: "tax", legalName: s.legalName ?? "", vatNumber: s.vatNumber ?? "", address: { ...EMPTY_INVOICE.address, ...(s.address ?? {}) } },
          };
        });
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_SLOT, JSON.stringify(d));
    } catch {
      /* التخزين غير متاح: لا مشكلة */
    }
  }, [d]);

  const packages = useQuery<{ data: OrderPackage[]; paymentMethod?: "bank" | "tap" }>({
    queryKey: ["/api/sabq-ads/public/packages"],
    queryFn: async () => {
      const r = await fetch(apiUrl("/api/sabq-ads/public/packages"), { credentials: "omit" });
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    },
    staleTime: 60_000,
    retry: 1,
  });
  const pkgs = Array.isArray(packages.data?.data) ? packages.data!.data : [];
  // بلا دفع إلكتروني: المعلن يرسل طلبه، والفريق يرسل بيانات التحويل (shared/sabqAdsTransfer.ts).
  const bankMode = packages.data?.paymentMethod !== "tap";
  // الباقة الوسطى (بالسعر) هي المقترحة كما في النموذج المعتمد.
  const featuredId = [...pkgs].sort((a, b) => a.priceHalalas - b.priceHalalas)[Math.floor((pkgs.length - 1) / 2)]?.id ?? "";
  const pkg = pkgs.find((p) => p.id === d.packageId) ?? pkgs.find((p) => p.id === featuredId) ?? null;
  useEffect(() => {
    if (!d.packageId && featuredId) set({ packageId: featuredId });
  }, [featuredId]);

  const go = (s: Step) => {
    setError(null);
    setStep(s);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start" }));
  };

  async function autofill(rawUrl: string) {
    const url = withHttps(rawUrl);
    if (!url) return;
    set({ url });
    setFill({ state: "loading" });
    try {
      const r = await postJson<{ title: string | null; imageUrl: string | null; siteName: string | null; url: string }>("/api/sabq-ads/public/autofill", { url });
      setD((p) => ({
        ...p,
        url: r.url || url,
        title: r.title || p.title,
        imageUrl: r.imageUrl || p.imageUrl,
        company: p.company || r.siteName || "",
      }));
      setFill({ state: "ok", siteName: r.siteName, gotImage: Boolean(r.imageUrl) });
    } catch (e) {
      setFill({ state: "fail", message: e instanceof Error ? e.message : "تعذر قراءة الصفحة" });
    }
  }

  function startFromHero() {
    if (!d.url.trim()) {
      go("build");
      return;
    }
    trackEvent("advertiser_start", "advertising");
    go("build");
    void autofill(d.url);
  }

  // «ابدأ إعلانك الأول» (/advertise/register) يرسل الرابط هنا ليقرأه «لافت» مباشرة.
  useEffect(() => {
    const u = new URLSearchParams(window.location.search).get("url");
    if (!u) return;
    window.history.replaceState(null, "", window.location.pathname);
    void autofill(u);
  }, []);

  async function onPickImage(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch(apiUrl("/api/native-ads/upload"), { method: "POST", body: fd, credentials: "omit" });
      const data = (await r.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!r.ok || !data.url) throw new Error(data.message || "تعذر رفع الصورة");
      set({ imageUrl: data.url });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر رفع الصورة");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const check = useMemo(() => checkAdContent({ title: d.title, imageUrl: d.imageUrl, destinationUrl: withHttps(d.url) }), [d.title, d.imageUrl, d.url]);
  const buildReady = Boolean(withHttps(d.url) && d.title.trim().length >= 8 && d.imageUrl && pkg);
  const mobileOk = normalizeSaudiMobile(d.mobile) != null;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email.trim());
  const savedDocs: SavedDocs =
    savedInvoice && savedInvoice.email === d.email.trim().toLowerCase()
      ? { vat: savedInvoice.hasVatCertificate, address: savedInvoice.hasNationalAddress }
      : { vat: false, address: false };
  const invoiceGap = invoiceMissing(d.invoice, savedDocs);
  const payReady = buildReady && d.name.trim().length >= 2 && mobileOk && emailOk && !invoiceGap;
  const advertiserLabel = d.company.trim() || null;

  async function pay() {
    if (!payReady || !pkg || paying) return;
    setPaying(true);
    setError(null);
    try {
      const r = await postJson<{ token: string; paymentUrl: string | null; method?: "bank" | "tap" }>("/api/sabq-ads/public/order", {
        destinationUrl: withHttps(d.url),
        title: d.title.trim(),
        imageUrl: d.imageUrl,
        callToAction: d.cta,
        placement: SELF_SERVE_PLACEMENT,
        startDay: d.startDay || null,
        packageId: pkg.id,
        name: d.name.trim(),
        mobile: d.mobile,
        email: d.email.trim(),
        company: d.company.trim() || null,
        invoice: invoicePayload(d.invoice),
        website: hp,
      });
      if (!r.paymentUrl) {
        trackEvent("advertiser_order_transfer", "advertising", SELF_SERVE_PLACEMENT, Math.round(pkg.totalHalalas / 100));
        try {
          sessionStorage.removeItem(DRAFT_SLOT);
        } catch {
          /* لا مشكلة */
        }
        window.location.assign(`/advertise/done?order=${encodeURIComponent(r.token)}&new=1`);
        return;
      }
      trackEvent("advertiser_pay_start", "advertising", SELF_SERVE_PLACEMENT, Math.round(pkg.totalHalalas / 100));
      window.location.assign(r.paymentUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : bankMode ? "تعذر إرسال الطلب" : "تعذر فتح صفحة الدفع");
      setPaying(false);
    }
  }

  return (
    <AdvertiseShell
      right={
        <Link href="/advertise/login" className="lk">
          دخول المعلنين
        </Link>
      }
    >
      <div ref={topRef} />
      {step === "land" && (
        <section>
          <div className="hero">
            <div>
              <div className="k">إعلانات سبق</div>
              <h1>إعلانك أمام قرّاء سبق، جاهز في ٣ دقائق</h1>
              <p className="lead">الصق رابط موقعك أو منتجك، ولافت يجهّز الإعلان من العنوان والصورة. يظهر في بطاقات أسفل الخبر، وتختار ميزانيتك، بلا حساب ولا كلمة مرور.</p>
              <form
                className="paste"
                onSubmit={(e) => {
                  e.preventDefault();
                  startFromHero();
                }}
              >
                <input
                  type="text"
                  inputMode="url"
                  placeholder="https://example.sa/offer"
                  aria-label="رابط موقعك"
                  value={d.url}
                  onChange={(e) => set({ url: e.target.value })}
                />
                <button className="btn" type="submit">
                  جهّز إعلاني
                </button>
              </form>
              <div className="trust">
                <span>نحسب الظهور المرئي فقط</span>
                <span>رابط تقرير يصلك على بريدك</span>
                <span>إن رُفض إعلانك نعيد المبلغ كاملًا</span>
              </div>
            </div>
            <LafetBubble>
              أنا <b>لافت</b>. أعطني رابطك وأنا أكتب الإعلان وأختار الصورة.
            </LafetBubble>
          </div>

          <h3>أين يظهر إعلانك</h3>
          <div className="place-one">
            <MiniPage placement="article_bottom" pulse title="إعلانك بعد الخبر" />
            <div>
              <div className="t">بطاقات أسفل الخبر</div>
              <div className="d">يظهر إعلانك بطاقةً بين «محتوى مدفوع» أسفل كل خبر، بعد أن يُنهي القارئ القراءة. لا تختار مكانًا: هذا هو المكان.</div>
            </div>
          </div>

          <h3>الميزانية</h3>
          {packages.isLoading ? (
            <p className="d">تحميل الباقات…</p>
          ) : pkgs.length === 0 ? (
            <p className="d">
              لا توجد باقات متاحة الآن. <Link href="/contact">تواصل معنا</Link>
            </p>
          ) : (
            <div className="pk">
              {pkgs.map((p) => {
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`pkc${pkg?.id === p.id ? " on" : ""}`}
                    aria-pressed={pkg?.id === p.id}
                    onClick={() => set({ packageId: p.id })}
                  >
                    <div className="row">
                      <span className="d grow">{p.nameAr.replace(/^باقة\s+/, "")}</span>
                      {p.id === featuredId && <span className="pill blu">ننصح بها</span>}
                    </div>
                    <div className="p num">
                      {fmtSar(p.priceHalalas)} <small>ر.س</small>
                    </div>
                    <div className="d">
                      <span className="num">{fmtNum(p.impressions)}</span> ظهور مرئي
                      {p.bonusImpressions > 0 && (
                        <>
                          {" "}(منها <span className="num">{fmtNum(p.bonusImpressions)}</span> هدية)
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          <p className="note">«ظهور مرئي» = نصف الإعلان ظاهر على الشاشة ثانية كاملة، والبوتات لا تُحسب. الأسعار قبل ضريبة القيمة المضافة 15%.</p>

          <h3>كيف يعمل</h3>
          <div className="group steps3">
            <div className="item">
              <span className="n">1</span>
              <span className="t">الصق رابطك</span>
              <span className="d">لافت يعبّئ العنوان والصورة، وتعدّل ما تريد.</span>
            </div>
            <div className="item">
              <span className="n">2</span>
              <span className="t">اختر ميزانيتك</span>
              <span className="d">ترى إعلانك أسفل خبر من سبق قبل أن ترسل الطلب.</span>
            </div>
            <div className="item">
              <span className="n">3</span>
              <span className="t">{bankMode ? "أرسل طلبك ونتواصل معك" : "ادفع ونراجعه"}</span>
              <span className="d">
                {bankMode ? "نرسل لك بيانات التحويل خلال يوم عمل، وبعد السداد نراجعه ويبدأ الظهور." : "مدى أو Apple Pay. نراجعه في ساعات العمل ويبدأ الظهور."}
              </span>
            </div>
          </div>
          <p className="note">
            لنشر أخبار جهتك وبياناتها الصحفية، تعرّف على <Link href="/publishers">ناشرو سبق</Link>. باستخدامك الخدمة توافق على{" "}
            <Link href="/terms">الشروط</Link> و<Link href="/privacy">سياسة الخصوصية</Link>.
          </p>
        </section>
      )}

      {step === "build" && (
        <section>
          <button type="button" className="back" onClick={() => go("land")}>
            → الرجوع
          </button>
          <div className="form">
            <div>
              <div className="step">
                <label htmlFor="adv-url">
                  <span className="n">1</span>رابط موقعك
                </label>
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void autofill(d.url);
                  }}
                >
                  <input
                    id="adv-url"
                    className="in ltr grow"
                    type="text"
                    inputMode="url"
                    placeholder="https://example.sa/offer"
                    value={d.url}
                    onChange={(e) => set({ url: e.target.value })}
                    onBlur={() => set({ url: withHttps(d.url) })}
                  />
                  <button className="btn sec" type="submit" style={{ marginTop: 10 }} disabled={!d.url.trim() || fill.state === "loading"}>
                    جهّزه
                  </button>
                </form>
                {fill.state !== "idle" && (
                  <div className="filled" role="status" aria-live="polite">
                    <img alt="" src={LAFET_IMG} />
                    <div>
                      {fill.state === "loading" && (
                        <>
                          <b>أقرأ صفحتك…</b>
                          <div className="typing" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </div>
                        </>
                      )}
                      {fill.state === "ok" && (
                        <>
                          <b>جهّزته لك.</b> {fill.gotImage ? "أخذت العنوان والصورة من صفحتك." : "أخذت العنوان من صفحتك، أضف صورة."} عدّل ما تحب.
                        </>
                      )}
                      {fill.state === "fail" && (
                        <>
                          <b>{fill.message}.</b> اكتب العنوان بنفسك وأضف صورة، والباقي عليّ.
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="step">
                <label htmlFor="adv-title">
                  <span className="n">2</span>نص الإعلان
                </label>
                <input
                  id="adv-title"
                  className="in"
                  maxLength={120}
                  placeholder="عنوان قصير يشد القارئ"
                  value={d.title}
                  onChange={(e) => set({ title: e.target.value })}
                />
                <div className="chips">
                  <button type="button" className="chip" onClick={() => fileRef.current?.click()} disabled={uploading}>
                    {uploading ? "يرفع الصورة…" : d.imageUrl ? "غيّر الصورة" : "أضف صورة"}
                  </button>
                  <button
                    type="button"
                    className="chip"
                    onClick={() => set({ cta: CTA_OPTIONS[(CTA_OPTIONS.indexOf(d.cta) + 1) % CTA_OPTIONS.length] })}
                    aria-label={`نص الزر: ${d.cta}. اضغط للتغيير`}
                  >
                    نص الزر: {d.cta}
                  </button>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  hidden
                  onChange={(e) => void onPickImage(e.target.files?.[0])}
                />
                {d.title.trim() || d.imageUrl ? (
                  check.ok ? (
                    <div className="check">✓ فحص لافت: لا وعود مضمونة ولا كلمات ممنوعة.</div>
                  ) : (
                    <div className="check warn">فحص لافت: {check.notes.join("، ")}.</div>
                  )
                ) : null}
              </div>

              <div className="step">
                <span className="lbl">
                  <span className="n">3</span>الميزانية
                </span>
                <div className="buds" role="radiogroup" aria-label="الميزانية">
                  {pkgs.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={pkg?.id === p.id}
                      className={`bud${pkg?.id === p.id ? " on" : ""}`}
                      onClick={() => set({ packageId: p.id })}
                    >
                      <span className="p num">
                        {fmtSar(p.priceHalalas)} <small>ر.س</small>
                      </span>
                      <span className="d">
                        <span className="num">{fmtNum(p.impressions)}</span> ظهور
                      </span>
                    </button>
                  ))}
                </div>
                <p className="d" style={{ margin: "10px 2px 0" }}>
                  يستمر الإعلان حتى يكتمل عدد الظهور، والمدة حسب عدد قرّاء الأخبار. الأسعار قبل الضريبة 15%.
                </p>
              </div>

              <div className="step">
                <span className="lbl">
                  <span className="n">4</span>متى يبدأ؟
                </span>
                <div className="chips" role="radiogroup" aria-label="موعد البدء">
                  <button type="button" role="radio" aria-checked={!d.startDay} className={`chip${!d.startDay ? " on" : ""}`} onClick={() => set({ startDay: "" })}>
                    فور الموافقة
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={Boolean(d.startDay)}
                    className={`chip${d.startDay ? " on" : ""}`}
                    onClick={() => set({ startDay: d.startDay || riyadhDay(1) })}
                  >
                    في يوم أحدده
                  </button>
                </div>
                {d.startDay && (
                  <input
                    className="in ltr"
                    type="date"
                    aria-label="يوم البدء"
                    min={riyadhDay(1)}
                    max={riyadhDay(MAX_START_DELAY_DAYS - 1)}
                    value={d.startDay}
                    onChange={(e) => set({ startDay: e.currentTarget.value })}
                  />
                )}
              </div>
            </div>

            <div className="preview">
              <div className="pv">
                <div className="row">
                  <span className="t grow">هكذا يراه القارئ</span>
                  {buildReady ? <span className="pill grn">جاهز</span> : <span className="pill amb">ينقصه {!d.imageUrl ? "صورة" : "عنوان"}</span>}
                </div>
                <div style={{ marginTop: 10 }}>
                  <MiniPage
                    placement="article_bottom"
                    title={d.title.trim() || "عنوان إعلانك هنا"}
                    imageUrl={d.imageUrl || null}
                    advertiser={advertiserLabel}
                    cta={d.cta}
                  />
                </div>
                <div className="sum">
                  <span>
                    المكان: <b>أسفل الخبر</b>
                  </span>
                  <span>
                    الظهور: <b className="num">{pkg ? fmtNum(pkg.impressions) : "—"}</b>
                  </span>
                  <span>
                    المبلغ:{" "}
                    <b>
                      <span className="num">{pkg ? fmtSar(pkg.priceHalalas) : "—"}</span> ر.س
                    </b>
                  </span>
                </div>
                <button type="button" className="btn" style={{ width: "100%" }} disabled={!buildReady} onClick={() => go("pay")}>
                  {bankMode ? "التالي: بياناتك" : "التالي: الدفع"}
                </button>
                {error && <p className="err">{error}</p>}
              </div>
            </div>
          </div>
        </section>
      )}

      {step === "pay" && (
        <section>
          <button type="button" className="back" onClick={() => go("build")}>
            → عدّل الإعلان
          </button>
          <form
            className="pay"
            onSubmit={(e) => {
              e.preventDefault();
              void pay();
            }}
          >
            <div>
              <div className="step">
                <span className="lbl">بياناتك (مرة واحدة فقط)</span>
                <input className="in" aria-label="الاسم" placeholder="الاسم" autoComplete="name" value={d.name} onChange={(e) => set({ name: e.target.value })} />
                <input
                  className="in ltr"
                  aria-label="الجوال"
                  placeholder="05xxxxxxxx"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={d.mobile}
                  aria-invalid={d.mobile.trim() !== "" && !mobileOk}
                  onChange={(e) => set({ mobile: e.target.value })}
                />
                <input
                  className="in ltr"
                  aria-label="البريد"
                  placeholder="name@company.sa"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={d.email}
                  aria-invalid={d.email.trim() !== "" && !emailOk}
                  onChange={(e) => set({ email: e.target.value })}
                />
                <input
                  className="in"
                  aria-label="اسم الجهة كما يظهر على الإعلان"
                  placeholder="اسم الجهة كما يظهر على الإعلان (اختياري)"
                  autoComplete="organization"
                  value={d.company}
                  onChange={(e) => set({ company: e.target.value })}
                />
                <div className="hp" aria-hidden="true">
                  <label>
                    الموقع
                    <input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
                  </label>
                </div>
                <p className="d" style={{ margin: "10px 2px 0" }}>
                  {bankMode ? "على هذا البريد نرسل لك بيانات التحويل ورابط تقرير إعلانك." : "على هذا البريد نرسل رابط تقرير إعلانك. لا حاجة لكلمة مرور."}
                </p>
              </div>
              <div className="step">
                <span className="lbl">بيانات الفاتورة الضريبية</span>
                <InvoiceFields value={d.invoice} onChange={setInvoice} saved={savedDocs} requireTax />
              </div>
              <div className="step">
                <span className="lbl">طريقة الدفع</span>
                {bankMode ? (
                  <div className="bankpay">
                    <span className="ic" aria-hidden="true">🏦</span>
                    <div>
                      <b>تحويل بنكي بعد التواصل</b>
                      <span className="d">لن تدفع الآن. يتواصل معك فريق سبق خلال يوم عمل ويرسل لك رقم الحساب والمبلغ. بعد التحويل نراجع الإعلان وننشره.</span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="methods">
                      <span className="method">مدى</span>
                      <span className="method">Apple Pay</span>
                      <span className="method">بطاقة ائتمانية</span>
                    </div>
                    <p className="small" style={{ margin: "10px 2px 0" }}>
                      تختار طريقتك في صفحة الدفع الآمنة عبر Tap. لا نحفظ بيانات بطاقتك.
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className="group">
              <div className="item">
                <span className="grow t">ملخص الطلب</span>
              </div>
              <div className="item">
                <span className="grow d">المكان</span>
                <span>أسفل الخبر</span>
              </div>
              <div className="item">
                <span className="grow d">البدء</span>
                <span>{d.startDay ? fmtDay(d.startDay) : "فور الموافقة"}</span>
              </div>
              <div className="item">
                <span className="grow d">الميزانية</span>
                <span>
                  <span className="num">{pkg ? fmtSar(pkg.priceHalalas) : "—"}</span> ر.س · <span className="num">{pkg ? fmtNum(pkg.impressions) : "—"}</span> ظهور
                </span>
              </div>
              <div className="item">
                <span className="grow d">ضريبة القيمة المضافة 15%</span>
                <span>
                  <span className="num">{pkg ? fmtSar(pkg.vatHalalas) : "—"}</span> ر.س
                </span>
              </div>
              <div className="item">
                <span className="grow d">الفاتورة</span>
                <span className="pill blu">ضريبية باسم المنشأة</span>
              </div>
              <div className="total">
                <span className="t">الإجمالي</span>
                <b>
                  <span className="num">{pkg ? fmtSar(pkg.totalHalalas) : "—"}</span> <small style={{ fontSize: 14 }}>ر.س</small>
                </b>
              </div>
              <div style={{ padding: "0 16px 16px" }}>
                <button className="btn" type="submit" style={{ width: "100%" }} disabled={!payReady || paying}>
                  {bankMode ? (paying ? "يرسل طلبك…" : "أرسل طلبي") : paying ? "يفتح صفحة الدفع…" : `ادفع ${pkg ? fmtSar(pkg.totalHalalas) : ""} ر.س`}
                </button>
                {!buildReady && (
                  <p className="err">
                    الإعلان ينقصه {!d.imageUrl ? "صورة" : "عنوان أو رابط"}. <button type="button" className="back" style={{ margin: 0 }} onClick={() => go("build")}>أكمله</button>
                  </p>
                )}
                {buildReady && invoiceGap && <p className="err">بيانات الفاتورة ينقصها: {invoiceGap}.</p>}
                {error && <p className="err">{error}</p>}
                <p className="small" style={{ margin: "10px 2px 0", textAlign: "center" }}>
                  {bankMode ? "لا يُنشر الإعلان قبل وصول التحويل ومراجعة الفريق." : "إن رفضت سبق الإعلان نعيد المبلغ كاملًا إلى بطاقتك."}
                </p>
              </div>
            </div>
          </form>
        </section>
      )}
    </AdvertiseShell>
  );
}

/** /advertise/create (روابط قديمة ولوحة المعلن): الصفحة نفسها مفتوحة على خطوة «جهّز إعلانك». */
export function AdvertiseBuildStep() {
  return <AdvertiserLanding initialStep="build" />;
}
