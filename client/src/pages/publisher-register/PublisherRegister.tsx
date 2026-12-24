// رابط تسجيل الناشرين العام (/publisher/register) مع البوت «سَنَد» (Scout).
// النموذج المعتمد 2026-12-19: https://claude.ai/artifact/StRUfS69dLxhM7Rb2KifPC
// جهة: 3 خطوات (الجهة والشعار / التواصل / حساب الدخول والإرسال). فرد: خطوتان.
// العقد مع الخادم كما هو: POST /api/publisher-applications (multipart).
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import sabqLogo from "@assets/sabq-logo.png";
import { apiUrl } from "@/lib/queryClient";
import {
  PUBLISHER_LOGO_ACCEPT,
  publisherApplicationSchema,
  publisherLogoProblem,
  type PublisherKind,
} from "@shared/publisherApplications";
import { CircleAlert, Loader2 } from "lucide-react";
import { prepareRegistrationImage } from "../opinion-author/registrationUpload";
import {
  BOT_DONE,
  BOT_DONE_INDIVIDUAL,
  BOT_LINES,
  BOT_WELCOME,
  BOT_WELCOME_SHORT,
  EMPTY_PUBLISHER_FIELDS,
  REQUIRED_FIELDS,
  STEP_FIELDS,
  STEP_NAMES,
  botErrorLine,
  completionPercent,
  formatFileSize,
  normalizeDigits,
  normalizePhone,
  stepOfField,
  type PublisherFieldKey,
  type PublisherFields,
} from "./publisherRegisterForm";
import "./PublisherRegister.css";

const MASCOT = "/desk-assets/mascots/scout.webp";

type Errors = Partial<Record<PublisherFieldKey, string>>;
type Done = { reference: string; email: string; loginEmail: string; name: string; kind: PublisherKind };

const IconOrg = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M9 8h2M13 8h2M9 12h2M13 12h2M10 21v-4h4v4" />
  </svg>
);
const IconPerson = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" />
  </svg>
);
const IconLock = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);
const IconCheck = ({ color = "#fff" }: { color?: string }) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3.5" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);
const IconChevron = () => (
  <svg className="pr-choice-chev" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0B6FA8" strokeWidth="2" aria-hidden="true">
    <path d="M15 6l-6 6 6 6" />
  </svg>
);

function Bot({ line, small, error, hop }: { line: string; small?: boolean; error?: boolean; hop?: boolean }) {
  return (
    <div className={`pr-bot${small ? " sm" : ""}`} data-testid="publisher-register-bot">
      <img src={MASCOT} alt="سَنَد، بوت بوابة الناشرين" className={hop ? "pr-hop" : undefined} />
      {/* key يعيد حركة الفقاعة عند تغيّر الجملة */}
      <div className={`pr-bubble${error ? " err" : ""}`} key={line} aria-live="polite">
        <b>سَنَد:</b> {line}
      </div>
    </div>
  );
}

function Field({
  label,
  optional,
  hint,
  error,
  children,
}: {
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="pr-f" data-field-error={error ? "true" : undefined}>
      <span>
        {label}
        {optional ? <span className="opt"> (اختياري)</span> : null}
      </span>
      {children}
      {hint && !error ? <span className="pr-hint">{hint}</span> : null}
      {error ? <span className="pr-err">{error}</span> : null}
    </label>
  );
}

function LiveCard({
  kind,
  name,
  imageUrl,
  percent,
  testId,
}: {
  kind: PublisherKind;
  name: string;
  imageUrl: string | null;
  percent: number;
  testId?: string;
}) {
  const individual = kind === "individual";
  const trimmed = name.trim();
  const shown = trimmed || (individual ? "اسمك" : "اسم جهتك");
  return (
    <div className="pr-live">
      <div className="lbl">
        <span>{individual ? "هكذا يظهر اسمك في سبق" : "هكذا تظهر جهتكم في سبق"}</span>
        <span className="pr-chip blue">معاينة حيّة</span>
      </div>
      <div className="pr-thumb">
        <span className="pr-chip">{individual ? "محليات" : "اقتصاد"}</span>
      </div>
      <p className="pr-ttl">
        {individual
          ? "افتتاح ممشى جديد على الواجهة البحرية في جدة بطول 3 كيلومترات"
          : "إطلاق مبادرة لتمكين المنشآت الصغيرة والمتوسطة في منطقة الرياض"}
      </p>
      <div className="pr-by">
        <span className={`pr-av${individual ? (imageUrl || !trimmed ? "" : " warm") : " sq"}`}>
          {imageUrl ? <img src={imageUrl} alt="" /> : individual ? (trimmed ? trimmed.charAt(0) : "؟") : null}
        </span>
        <div className="pr-by-txt">
          <span className="pr-name" data-testid={testId}>
            {shown}
          </span>
          <span className="pr-role">{individual ? "ناشر فرد في سبق" : "ناشر في سبق"}</span>
        </div>
      </div>
      <div className="pr-meter-wrap">
        <div className="lbl">
          <span>اكتمال الطلب</span>
          <b>{percent}%</b>
        </div>
        <div className="pr-meter" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="اكتمال الطلب">
          <i style={{ width: `${percent}%` }} />
        </div>
      </div>
    </div>
  );
}

export default function PublisherRegister() {
  const [kind, setKind] = useState<PublisherKind | null>(null);
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState<PublisherFields>(EMPTY_PUBLISHER_FIELDS);
  const [errors, setErrors] = useState<Errors>({});
  const [consent, setConsent] = useState(false);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoDims, setLogoDims] = useState<string | null>(null);
  const [loginEmailTouched, setLoginEmailTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = "سجّل ناشرًا في سبق | سبق";
  }, []);

  useEffect(() => {
    return () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  const individual = kind === "individual";
  const loginKey = individual ? "email" : "loginEmail";
  const loginEmail = fields[loginKey].trim();
  const onLoginStep = !!kind && step === stepOfField(kind, loginKey);

  // تنويه مبكر: بريد الدخول المسجّل في سبق يظهر هنا قبل إرسال الطلب. تعذر الفحص لا يعطل
  // النموذج، فالخادم يعيد الفحص عند الإرسال.
  useEffect(() => {
    if (!kind || !onLoginStep || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(loginEmail)) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(apiUrl("/api/publisher-applications/check-email"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: loginEmail, kind }),
          credentials: "include",
        });
        const data = res.ok ? await res.json() : null;
        if (!stale && data?.registered) setErrors((prev) => ({ ...prev, [loginKey]: data.message }));
      } catch {
        // يُعاد الفحص عند الإرسال.
      }
    }, 800);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [kind, onLoginStep, loginEmail, loginKey]);

  const steps = kind ? STEP_NAMES[kind] : [];
  const lastStep = steps.length - 1;
  const percent = useMemo(
    () => (kind ? completionPercent(kind, fields, !!logo, consent) : 0),
    [kind, fields, logo, consent],
  );

  const chooseKind = (next: PublisherKind | null) => {
    setKind(next);
    setStep(0);
    setErrors({});
    setFormError(null);
    window.scrollTo({ top: 0 });
  };

  const set = (key: keyof PublisherFields) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = e.target.value;
    setFields((prev) => {
      const next = { ...prev, [key]: value };
      // بريد الدخول يتبع البريد العام حتى يغيّره المتقدم.
      if (key === "email" && !loginEmailTouched) next.loginEmail = value;
      return next;
    });
    if (key === "loginEmail") setLoginEmailTouched(true);
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const pickLogo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) return;
    const problem = publisherLogoProblem(file, { individual });
    if (problem) {
      setErrors((prev) => ({ ...prev, logo: problem }));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth < 64 || img.naturalHeight < 64) {
        URL.revokeObjectURL(url);
        setErrors((prev) => ({
          ...prev,
          logo: individual
            ? "الصورة صغيرة جدًا. ارفع صورة لا تقل عن 64×64 بكسل."
            : "الشعار صغير جدًا. ارفع صورة لا تقل عن 64×64 بكسل.",
        }));
        return;
      }
      setLogo(file);
      setLogoPreview(url);
      setLogoDims(`${img.naturalWidth}×${img.naturalHeight}`);
      setErrors((prev) => ({ ...prev, logo: undefined }));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setErrors((prev) => ({ ...prev, logo: "تعذر قراءة الصورة. جرّب ملفًا آخر." }));
    };
    img.src = url;
  };

  const removeLogo = () => {
    setLogo(null);
    setLogoPreview(null);
    setLogoDims(null);
  };

  /** Values as they will be sent: Arabic digits converted, text trimmed. */
  const normalized = (): PublisherFields => ({
    ...fields,
    phoneNumber: normalizePhone(fields.phoneNumber),
    commercialRegistration: normalizeDigits(fields.commercialRegistration),
    taxNumber: normalizeDigits(fields.taxNumber),
  });

  /** Every problem in the whole form, keyed by field (same rules as the server). */
  const allErrors = (): Errors => {
    if (!kind) return {};
    const values = normalized();
    const parsed = publisherApplicationSchema.safeParse(
      individual
        ? { kind: "individual", agencyName: values.agencyName, email: values.email, phoneNumber: values.phoneNumber, consent }
        : { kind: "organization", ...values, consent },
    );
    const found: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as PublisherFieldKey;
        if (key && !found[key]) found[key] = issue.message;
      }
    }
    for (const k of REQUIRED_FIELDS[kind]) {
      if (!fields[k].trim()) found[k] = individual && k === "agencyName" ? "الاسم مطلوب" : "هذا الحقل مطلوب";
    }
    // خطأ سابق على الشعار (رفض ملف جديد، أو فشل رفع مؤقت من الخادم) لا يمنع
    // إعادة المحاولة ما دام عندنا ملف صالح؛ يُعاد فحصه عند الإرسال.
    if (!logo) found.logo = errors.logo || (individual ? "الصورة المقترحة مطلوبة" : "شعار الجهة مطلوب");
    return found;
  };

  const errorsOfStep = (all: Errors, s: number): Errors => {
    if (!kind) return {};
    const out: Errors = {};
    for (const k of STEP_FIELDS[kind][s]) if (all[k]) out[k] = all[k];
    return out;
  };

  const scrollToTop = () => {
    const el = topRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToFirstError = () => {
    requestAnimationFrame(() => {
      document.querySelector("[data-field-error='true']")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const goNext = () => {
    const stepErrors = errorsOfStep(allErrors(), step);
    if (Object.keys(stepErrors).length) {
      setErrors((prev) => ({ ...prev, ...stepErrors }));
      scrollToFirstError();
      return;
    }
    // الخطوة سليمة: امسح ما بقي عليها من أخطاء سابقة (مثل فشل رفع مؤقت).
    setErrors((prev) => {
      const next = { ...prev };
      for (const k of STEP_FIELDS[kind as PublisherKind][step]) delete next[k];
      return next;
    });
    setStep((s) => Math.min(lastStep, s + 1));
    scrollToTop();
  };

  const goTo = (s: number) => {
    setStep(s);
    scrollToTop();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!kind) return;
    if (step < lastStep) {
      goNext();
      return;
    }
    setFormError(null);
    const found = allErrors();
    if (Object.keys(found).length) {
      setErrors(found);
      const firstStep = Math.min(...Object.keys(found).map((k) => stepOfField(kind, k)));
      if (firstStep !== step) setStep(firstStep);
      scrollToFirstError();
      return;
    }

    const values = normalized();
    const body = new FormData();
    body.append("kind", kind);
    if (individual) {
      body.append("agencyName", values.agencyName.trim());
      body.append("email", values.email.trim());
      body.append("phoneNumber", values.phoneNumber);
    } else {
      for (const [k, v] of Object.entries(values)) if (v.trim()) body.append(k, v.trim());
    }
    body.append("consent", "true");

    setSubmitting(true);
    try {
      // صورة الفرد تُصغَّر قبل الرفع (صور الجوال الكبيرة). شعار الجهة يُرسل كما هو
      // حتى لا تضيع الخلفية الشفافة عند التحويل إلى JPEG.
      const upload = individual ? await prepareRegistrationImage(logo as File, 1200) : (logo as File);
      body.append("logo", upload);
      const res = await fetch(apiUrl("/api/publisher-applications"), { method: "POST", body, credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.field) {
          setErrors((prev) => ({ ...prev, [data.field]: data.message }));
          const fieldStep = stepOfField(kind, data.field);
          if (fieldStep !== step) setStep(fieldStep);
          scrollToFirstError();
        }
        setFormError(data?.message || "تعذر إرسال الطلب. حاول مرة أخرى.");
        return;
      }
      setDone({
        reference: data.reference,
        email: data.email,
        loginEmail: data.loginEmail,
        name: values.agencyName.trim(),
        kind,
      });
      window.scrollTo({ top: 0 });
    } catch {
      setFormError("تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <header className="pr-hd">
      <a href="/" className="pr-brand">
        <img src={sabqLogo} alt="سبق" />
        <span>بوابة الناشرين</span>
      </a>
      <a href="/login" className="pr-link">
        <span className="pr-only-d">لديك حساب؟ سجّل الدخول</span>
        <span className="pr-only-m">دخول</span>
      </a>
    </header>
  );

  /* ---------------- تم الإرسال ---------------- */
  if (done) {
    const doneIndividual = done.kind === "individual";
    const card = (
      <div className="pr-stamp-wrap">
        <LiveCard kind={done.kind} name={done.name} imageUrl={logoPreview} percent={100} />
        <span className="pr-stamp">قيد المراجعة</span>
      </div>
    );
    return (
      <div dir="rtl" className="pr-page">
        {header}
        <main className="pr-done" data-testid="publisher-register-done">
          <section className="pr-done-main">
            <div className="pr-done-bot">
              <img src={MASCOT} alt="سَنَد" className="pr-hop" />
            </div>
            <span className="pr-chip ok">وصلنا طلبك</span>
            <h1 className="pr-h1">
              <span className="pr-only-d">
                {done.name ? `شكرًا، طلب «${done.name}» عند فريق سبق الآن` : "شكرًا، طلبك عند فريق سبق الآن"}
              </span>
              <span className="pr-only-m">طلبك عند فريق سبق الآن</span>
            </h1>
            <p className="pr-lead">
              رقم الطلب <b className="pr-ref">{done.reference}</b>
              {done.email ? (
                <>
                  {" "}
                  · أرسلنا تأكيدًا إلى <span dir="ltr">{done.email}</span>
                </>
              ) : null}
            </p>
            <div className="pr-only-m">{card}</div>
            <ol className="pr-group">
              <li className="pr-row lead">
                <span className="pr-num green">✓</span>
                <span className="grow">{doneIndividual ? "استلمنا الطلب والصورة" : "استلمنا الطلب والشعار"}</span>
                <span className="meta">الآن</span>
              </li>
              <li className="pr-row lead">
                <span className="pr-num amber">2</span>
                <span className="grow">يراجعه فريق سبق</span>
                <span className="meta">خلال يومي عمل</span>
              </li>
              <li className="pr-row lead">
                <span className="pr-num blue">3</span>
                <span className="grow">تصلك بيانات الدخول</span>
                <span className="meta" dir="ltr">
                  {done.loginEmail}
                </span>
              </li>
            </ol>
            <div className="pr-done-actions">
              <a className="pr-btn pr-only-d" href="/publishers">
                تعرّف على بوابة الناشرين
              </a>
              <a className="pr-btn ghost" href="/">
                العودة إلى سبق
              </a>
            </div>
          </section>
          <aside className="pr-done-side">
            <Bot line={doneIndividual ? BOT_DONE_INDIVIDUAL : BOT_DONE} hop />
            {card}
          </aside>
        </main>
      </div>
    );
  }

  /* ---------------- اختيار النوع ---------------- */
  if (!kind) {
    return (
      <div dir="rtl" className="pr-page">
        {header}
        <div className="pr-wrap">
          <section className="pr-main">
            <div className="pr-intro choose">
              <span className="pr-eyebrow">بوابة الناشرين في سبق</span>
              <h1 className="pr-h1">
                انشر أخبارك على <span className="accent">منصة سبق</span>
              </h1>
              <p className="pr-lead">
                <span className="pr-only-d">سجّل جهتك أو اسمك. يراجع فريق سبق الطلب، وعند الموافقة تصلك بيانات الدخول على بريدك.</span>
                <span className="pr-only-m">سجّل جهتك أو اسمك، ويراجع فريق سبق الطلب.</span>
              </p>
            </div>
            <div className="pr-only-d">
              <Bot line={BOT_WELCOME} />
            </div>
            <div className="pr-only-m">
              <Bot line={BOT_WELCOME_SHORT} small />
            </div>
            <div className="pr-choices">
              <button type="button" className="pr-choice hi" onClick={() => chooseKind("organization")} data-testid="choice-organization">
                <span className="pr-ic">
                  <IconOrg />
                </span>
                <span className="pr-choice-body">
                  <span className="pr-choice-title">شركة أو مؤسسة</span>
                  <span className="pr-choice-desc">وكالة أو جهة تنشر أخبارها باسمها وشعارها، ويدخل لوحتها شخص مسؤول.</span>
                  <span className="pr-choice-sub">شعار، شخص مسؤول، وحساب دخول</span>
                  <ul className="pr-need">
                    <li>شعار الجهة</li>
                    <li>الشخص المسؤول وبريده وجواله</li>
                    <li>السجل التجاري والرقم الضريبي (اختياري)</li>
                  </ul>
                  <span className="pr-choice-foot">
                    <span className="pr-chip blue">3 خطوات · 4 دقائق</span>
                    <span className="pr-btn sm pr-choice-cta">ابدأ كجهة</span>
                  </span>
                </span>
                <IconChevron />
              </button>
              <button type="button" className="pr-choice" onClick={() => chooseKind("individual")} data-testid="choice-individual">
                <span className="pr-ic">
                  <IconPerson />
                </span>
                <span className="pr-choice-body">
                  <span className="pr-choice-title">فرد</span>
                  <span className="pr-choice-desc">تنشر باسمك وصورتك. بلا سجل تجاري ولا رقم ضريبي.</span>
                  <span className="pr-choice-sub">اسمك وصورتك وبريدك وجوالك</span>
                  <ul className="pr-need">
                    <li>الاسم الذي يظهر تحت الخبر</li>
                    <li>صورة مقترحة لك</li>
                    <li>بريدك وجوالك</li>
                  </ul>
                  <span className="pr-choice-foot">
                    <span className="pr-chip blue">خطوتان · دقيقتان</span>
                    <span className="pr-btn sm ghost pr-choice-cta">ابدأ كفرد</span>
                  </span>
                </span>
                <IconChevron />
              </button>
            </div>
            <div className="pr-only-m">
              <div className="pr-group">
                <div className="pr-row">
                  <span>المراجعة</span>
                  <span>يوما عمل عادةً</span>
                </div>
                <div className="pr-row">
                  <span>بيانات الدخول</span>
                  <span>على بريدك</span>
                </div>
              </div>
            </div>
          </section>
          <aside className="pr-side">
            <div className="pr-group">
              <div className="pr-row">
                <b>كيف تسير الأمور</b>
              </div>
              <div className="pr-row lead">
                <span className="pr-num blue">1</span>
                <span className="grow">تقدّم الطلب من هنا</span>
              </div>
              <div className="pr-row lead">
                <span className="pr-num amber">2</span>
                <span className="grow">يراجعه فريق سبق خلال يومي عمل</span>
              </div>
              <div className="pr-row lead">
                <span className="pr-num green">3</span>
                <span className="grow">تصلك بيانات الدخول، ويبدأ النشر بعد تفعيل الباقة</span>
              </div>
            </div>
            <div className="pr-group">
              <div className="pr-row">
                <span>للأفراد</span>
                <span>باقة تختارها من المتجر بعد القبول</span>
              </div>
              <div className="pr-row">
                <span>للجهات</span>
                <span>باقة حسب الاتفاق</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* ---------------- النموذج ---------------- */
  const err = (k: PublisherFieldKey) => errors[k];
  const stepErrorKeys = STEP_FIELDS[kind][step].filter((k) => errors[k]);
  const botLine = stepErrorKeys.length ? botErrorLine(kind, stepErrorKeys[0]) : BOT_LINES[kind][step];
  const botIsError = stepErrorKeys.length > 0;
  const nextLabel = step < lastStep ? `التالي: ${steps[step + 1]}` : "إرسال الطلب";

  const sideRows = individual ? (
    <div className="pr-group">
      <div className="pr-row">
        <span>الباقة</span>
        <span>تختارها من المتجر بعد القبول</span>
      </div>
      <div className="pr-row">
        <span>المراجعة</span>
        <span>يوما عمل عادةً</span>
      </div>
      <div className="pr-row">
        <span>بيانات الدخول</span>
        <span>على بريدك</span>
      </div>
    </div>
  ) : (
    <div className="pr-group">
      <div className="pr-row">
        <span>بعد الإرسال</span>
        <span>يراجع فريق سبق الطلب</span>
      </div>
      <div className="pr-row">
        <span>مدة المراجعة</span>
        <span>يوما عمل عادةً</span>
      </div>
      <div className="pr-row">
        <span>بيانات الدخول</span>
        <span>على بريدك</span>
      </div>
    </div>
  );

  const logoBlock = (
    <div className="pr-logo" data-field-error={err("logo") ? "true" : undefined}>
      <button
        type="button"
        className={`pr-drop${individual ? " round" : ""}${logoPreview ? " has" : ""}${err("logo") ? " bad" : ""}`}
        onClick={() => fileRef.current?.click()}
        aria-label={logo ? (individual ? "تغيير الصورة" : "تغيير الشعار") : individual ? "اختيار صورة" : "اختيار الشعار"}
        data-testid="button-logo-pick"
      >
        {logoPreview ? (
          <img src={logoPreview} alt="" data-testid="img-logo-preview" />
        ) : individual ? (
          <>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1E9BE6" strokeWidth="1.8" aria-hidden="true">
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            <span>اختر صورة</span>
          </>
        ) : (
          <>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1E9BE6" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
            </svg>
            <span>اختر الشعار</span>
          </>
        )}
      </button>
      <div className="pr-logo-meta">
        <b>{individual ? "صورتك المقترحة" : "شعار الجهة"}</b>
        {logo ? (
          <span className="pr-chip ok file">
            ✓ {logo.name} · {formatFileSize(logo.size)}
            {logoDims ? ` · ${logoDims}` : ""}
          </span>
        ) : null}
        <span className="pr-hint" style={{ fontSize: 13 }}>
          {individual
            ? "وجه واضح وخلفية فاتحة. JPG أو PNG أو WebP حتى 10 ميجا. يمكن لسبق استبدالها عند القبول."
            : "JPG أو PNG أو WebP حتى 10 ميجا. الأفضل مربع بخلفية شفافة."}
        </span>
        {err("logo") ? (
          <span className="pr-alert" role="alert" data-testid="text-logo-error">
            <CircleAlert size={16} />
            {err("logo")}
          </span>
        ) : null}
        <div className="pr-logo-actions">
          <button type="button" className="pr-btn sm ghost" onClick={() => fileRef.current?.click()}>
            {logo ? "تغيير" : "اختيار ملف"}
          </button>
          {logo ? (
            <button type="button" className="pr-back red" onClick={removeLogo}>
              إزالة
            </button>
          ) : null}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={PUBLISHER_LOGO_ACCEPT}
          className="pr-file-input"
          onChange={pickLogo}
          data-testid="input-logo"
        />
      </div>
    </div>
  );

  const consentBox = (
    <div className="pr-f" data-field-error={err("consent") ? "true" : undefined}>
      <label className={`pr-check${err("consent") ? " bad" : ""}`}>
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            setErrors((prev) => ({ ...prev, consent: undefined }));
          }}
          data-testid="checkbox-consent"
        />
        <span className={`pr-box${consent ? " on" : ""}`} aria-hidden="true">
          {consent ? <IconCheck /> : null}
        </span>
        <span style={{ fontWeight: 400 }}>أقر بصحة البيانات، وأوافق على معالجتها لغرض مراجعة الطلب.</span>
      </label>
      {err("consent") ? <span className="pr-err">{err("consent")}</span> : null}
    </div>
  );

  const input = (key: keyof PublisherFields, opts: { ltr?: boolean; type?: string; inputMode?: "tel" | "numeric" | "email"; autoComplete?: string; placeholder?: string; testId?: string } = {}) => (
    <input
      className={`pr-in${opts.ltr ? " ltr" : ""}${err(key) ? " bad" : ""}`}
      dir={opts.ltr ? "ltr" : undefined}
      type={opts.type || "text"}
      inputMode={opts.inputMode}
      autoComplete={opts.autoComplete}
      placeholder={opts.placeholder}
      value={fields[key]}
      onChange={set(key)}
      name={key}
      aria-invalid={err(key) ? true : undefined}
      data-testid={opts.testId}
    />
  );

  let body: ReactNode;
  if (individual) {
    body =
      step === 0 ? (
        <>
          <h2>اسمك وصورتك</h2>
          {logoBlock}
          <div className="pr-sep" />
          <Field label="الاسم الذي يظهر تحت الخبر" hint="يظهر للقراء كما تكتبه هنا." error={err("agencyName")}>
            {input("agencyName", { autoComplete: "name", testId: "input-agency-name" })}
          </Field>
        </>
      ) : (
        <>
          <h2>التواصل</h2>
          <Field label="البريد الإلكتروني" error={err("email")}>
            {input("email", { ltr: true, type: "email", autoComplete: "email" })}
          </Field>
          <Field label="رقم الجوال" hint="نقبل الأرقام العربية والإنجليزية، ونحوّلها عند الإرسال." error={err("phoneNumber")}>
            {input("phoneNumber", { ltr: true, type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "05x xxx xxxx" })}
          </Field>
          <div className="pr-note">
            <IconLock />
            <span>بريدك هذا هو بريد الدخول. بعد الموافقة تصلك كلمة مرور مؤقتة عليه، وتغيّرها عند أول دخول.</span>
          </div>
          {consentBox}
        </>
      );
  } else if (step === 0) {
    body = (
      <>
        <h2>الجهة والشعار</h2>
        {logoBlock}
        <div className="pr-sep" />
        <div className="pr-grid stack">
          <Field label="اسم الجهة بالعربية" error={err("agencyName")}>
            {input("agencyName", { autoComplete: "organization", testId: "input-agency-name" })}
          </Field>
          <Field label="اسم الجهة بالإنجليزية" optional error={err("agencyNameEn")}>
            {input("agencyNameEn", { ltr: true })}
          </Field>
        </div>
      </>
    );
  } else if (step === 1) {
    body = (
      <>
        <div className="pr-card-head">
          <h2>التواصل</h2>
          <span className="pr-sub">من يتواصل معه فريق سبق بشأن الطلب.</span>
        </div>
        <div className="pr-grid stack">
          <Field label="الشخص المسؤول" error={err("contactPerson")}>
            {input("contactPerson", { autoComplete: "name" })}
          </Field>
          <Field label="الشخص المسؤول بالإنجليزية" optional error={err("contactPersonEn")}>
            {input("contactPersonEn", { ltr: true })}
          </Field>
          <Field label="البريد الإلكتروني" error={err("email")}>
            {input("email", { ltr: true, type: "email", autoComplete: "email" })}
          </Field>
          <Field label="رقم الجوال" hint="نقبل الأرقام العربية والإنجليزية." error={err("phoneNumber")}>
            {input("phoneNumber", { ltr: true, type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "05x xxx xxxx" })}
          </Field>
        </div>
        <div className="pr-sep" />
        <div className="pr-sec-title">
          البيانات التجارية <span className="pr-sub">اختيارية</span>
        </div>
        <div className="pr-grid stack">
          <Field label="السجل التجاري" optional error={err("commercialRegistration")}>
            {input("commercialRegistration", { ltr: true, inputMode: "numeric" })}
          </Field>
          <Field label="الرقم الضريبي" optional error={err("taxNumber")}>
            {input("taxNumber", { ltr: true, inputMode: "numeric" })}
          </Field>
        </div>
        <Field label="العنوان" optional error={err("address")}>
          <textarea
            className={`pr-in${err("address") ? " bad" : ""}`}
            value={fields.address}
            onChange={set("address")}
            name="address"
          />
        </Field>
      </>
    );
  } else {
    body = (
      <>
        <div className="pr-card-head">
          <h2>حساب الدخول</h2>
          <span className="pr-sub">الشخص الذي يدخل لوحة الجهة وينشر منها.</span>
        </div>
        <div className="pr-grid">
          <Field label="الاسم الأول" error={err("loginFirstName")}>
            {input("loginFirstName", { autoComplete: "given-name" })}
          </Field>
          <Field label="اسم العائلة" error={err("loginLastName")}>
            {input("loginLastName", { autoComplete: "family-name" })}
          </Field>
        </div>
        <Field label="بريد تسجيل الدخول" error={err("loginEmail") === "البريد الإلكتروني غير صحيح" ? "اكتب بريدًا صحيحًا مثل name@example.com" : err("loginEmail")}>
          {input("loginEmail", { ltr: true, type: "email", autoComplete: "email" })}
        </Field>
        <div className="pr-note">
          <IconLock />
          <span>لا كلمة مرور الآن. بعد الموافقة تصلك كلمة مؤقتة على هذا البريد، وتغيّرها عند أول دخول.</span>
        </div>
        <div className="pr-sep" />
        <div className="pr-group flat">
          <div className="pr-row">
            <span>الجهة</span>
            <span>
              {fields.agencyName.trim() || "—"}
              <button type="button" className="edit" onClick={() => goTo(0)}>
                تعديل
              </button>
            </span>
          </div>
          <div className="pr-row">
            <span>الشعار</span>
            {logo ? <span className="pr-chip ok">جاهز</span> : <span className="pr-chip warn">لم يُرفع بعد</span>}
          </div>
          <div className="pr-row">
            <span>التواصل</span>
            <span>
              {[fields.contactPerson.trim().split(/\s+/)[0], normalizePhone(fields.phoneNumber)].filter(Boolean).join(" · ") || "—"}
              <button type="button" className="edit" onClick={() => goTo(1)}>
                تعديل
              </button>
            </span>
          </div>
        </div>
        {consentBox}
      </>
    );
  }

  return (
    <div dir="rtl" className="pr-page">
      {header}
      <div className="pr-wrap" ref={topRef}>
        <section className="pr-main">
          <div className="pr-intro">
            <span className="pr-eyebrow">
              {individual ? "تسجيل فرد" : "للشركات والمؤسسات"} ·{" "}
              <button type="button" onClick={() => chooseKind(null)}>
                تغيير النوع
              </button>
            </span>
            <h1 className="pr-h1">{individual ? "سجّل اسمك ناشرًا في سبق" : "سجّل جهتك ناشرًا في سبق"}</h1>
            <p className="pr-lead pr-only-d">
              {individual
                ? "تنشر باسمك وصورتك. يراجع فريق سبق الطلب، وعند الموافقة تصلك كلمة مرور مؤقتة على بريدك."
                : "املأ بيانات الجهة وارفع شعارها. يراجع فريق سبق الطلب، وعند الموافقة تصلك بيانات الدخول."}
            </p>
          </div>
          <div className="pr-prep">
            <b>جهّز قبل أن تبدأ:</b>
            {individual ? (
              <>
                <span>صورة واضحة لك</span>
                <span className="dot">•</span>
                <span>بريدك وجوالك</span>
                <span className="t">دقيقتان تقريبًا</span>
              </>
            ) : (
              <>
                <span>شعار الجهة</span>
                <span className="dot">•</span>
                <span>بريد وجوال للتواصل</span>
                <span className="dot">•</span>
                <span>السجل التجاري (اختياري)</span>
                <span className="t">4 دقائق تقريبًا</span>
              </>
            )}
          </div>

          {/* على الجوال: البطاقة الحية ثم سَنَد فوق النموذج */}
          <div className="pr-only-m">
            <LiveCard kind={kind} name={fields.agencyName} imageUrl={logoPreview} percent={percent} />
          </div>
          <div className="pr-only-m">
            <Bot line={botLine} error={botIsError} small />
          </div>

          <nav className="pr-steps" aria-label="خطوات الطلب">
            {steps.map((name, i) => (
              <button
                key={name}
                type="button"
                className={`pr-step${i === step ? " on" : i < step ? " done" : ""}`}
                disabled={i >= step}
                onClick={() => goTo(i)}
                aria-current={i === step ? "step" : undefined}
              >
                <i>{i < step ? "✓" : i + 1}</i>
                {name}
              </button>
            ))}
          </nav>
          <div className="pr-seg-wrap">
            <div className="pr-seg">
              {steps.map((name, i) => (
                <i key={name} className={i <= step ? "on" : undefined} />
              ))}
            </div>
            <div className="pr-seg-cap">
              <b>{steps[step]}</b>
              <span>
                الخطوة {step + 1} من {steps.length}
              </span>
            </div>
          </div>

          <form onSubmit={submit} noValidate className="pr-card" data-testid="publisher-register-form">
            {body}
            {formError ? (
              <div className="pr-alert" role="alert" data-testid="text-form-error">
                <CircleAlert size={16} />
                {formError}
              </div>
            ) : null}
            <div className="pr-foot">
              <span className="pr-hint pr-step-label" style={{ fontSize: 13 }}>
                الخطوة {step + 1} من {steps.length}
              </span>
              <div className="pr-foot-actions">
                {step > 0 ? (
                  <button type="button" className="pr-back" onClick={() => goTo(step - 1)}>
                    السابق
                  </button>
                ) : null}
                {/* key مختلف لكل زر حتى لا يتحول زر «التالي» إلى إرسال عند الوصول للخطوة الأخيرة */}
                {step < lastStep ? (
                  <button key="next" type="button" className="pr-btn" onClick={goNext} data-testid="button-next">
                    {nextLabel}
                  </button>
                ) : (
                  <button key="submit" type="submit" className="pr-btn" disabled={submitting} data-testid="button-submit">
                    {submitting ? <Loader2 size={20} className="animate-spin" /> : null}
                    {submitting ? (individual ? "جارٍ رفع الصورة وإرسال الطلب" : "جارٍ رفع الشعار وإرسال الطلب") : nextLabel}
                  </button>
                )}
              </div>
            </div>
          </form>
        </section>

        <aside className="pr-side">
          <Bot line={botLine} error={botIsError} />
          <LiveCard kind={kind} name={fields.agencyName} imageUrl={logoPreview} percent={percent} testId="text-preview-agency" />
          {sideRows}
        </aside>
      </div>
    </div>
  );
}
