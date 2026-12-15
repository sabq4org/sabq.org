import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiUrl } from "@/lib/queryClient";
import sabqLogo from "@assets/sabq-logo.png";
import {
  FILE_REQUIRED_MESSAGE,
  SAUDI_REGIONS,
  SPECIALIZATIONS,
  STEP_FIELDS,
  STEP_FILES,
  completionPercent,
  formatFileSize,
  formatLicenseDate,
  minLicenseDate,
  normalizeNumberInput,
  registrationSchema,
  stepOf,
  type FileKind,
  type RegistrationFormData,
  type StepNumber,
} from "./correspondentRegisterForm";
import { prepareRegistrationImage } from "../opinion-author/registrationUpload";
import "./CorrespondentRegister.css";

const MASCOT = "/desk-assets/mascots/nugget.webp";
const STEP_LABELS: Record<StepNumber, string> = { 1: "هويتك", 2: "الترخيص المهني", 3: "خبرتك والإرسال" };
const BOT_LINES: Record<StepNumber, string> = {
  1: "أهلًا، أنا رحّال. أرافقك حتى ترسل طلبك. ابدأ بصورة واضحة لوجهك، فهي تظهر مع اسمك في كل خبر.",
  2: "الترخيص من هيئة تنظيم الإعلام شرط للانضمام. تأكد أن تاريخ انتهائه لم يمر.",
  3: "آخر خطوة! اختر المجالات التي تغطيها فعلًا، ثم أرفق سيرتك.",
};
const BOT_FIX_LINE = "بقي شيء صغير. تجده بالأحمر تحت الخانة.";

type Files = Record<FileKind, File | null>;

function Optional() {
  return <span className="cr-optional">(اختياري)</span>;
}

export default function CorrespondentRegister() {
  const { toast } = useToast();
  const [step, setStep] = useState<StepNumber>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [files, setFiles] = useState<Files>({ photo: null, license: null, cv: null });
  const [fileErrors, setFileErrors] = useState<Partial<Record<FileKind, string>>>({});
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [needsFix, setNeedsFix] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const licenseInput = useRef<HTMLInputElement>(null);
  const cvInput = useRef<HTMLInputElement>(null);

  const form = useForm<RegistrationFormData>({
    resolver: zodResolver(registrationSchema) as Resolver<RegistrationFormData>,
    mode: "onTouched",
    defaultValues: {
      arabicName: "",
      englishName: "",
      email: "",
      phone: "",
      nationalId: "",
      region: "",
      city: "",
      jobTitle: "مراسل صحفي",
      licenseNumber: "",
      licenseExpiresAt: "",
      specializations: [],
      yearsOfExperience: "",
      currentEmployer: "",
      portfolioLinks: "",
      bio: "",
      consent: false,
    },
  });
  const { register, formState, watch, setValue, trigger, handleSubmit } = form;
  const errors = formState.errors;
  const values = watch();

  useEffect(() => {
    const previous = document.title;
    document.title = "انضم مراسلًا | سبق";
    return () => {
      document.title = previous;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const percent = useMemo(
    () => completionPercent(values, { photo: !!files.photo, license: !!files.license, cv: !!files.cv }),
    [values, files],
  );

  const goTo = (next: StepNumber) => {
    setStep(next);
    setNeedsFix(false);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const missingFiles = (kinds: FileKind[]) => {
    const missing: Partial<Record<FileKind, string>> = {};
    for (const k of kinds) if (!files[k]) missing[k] = FILE_REQUIRED_MESSAGE[k];
    setFileErrors((prev) => ({ ...prev, ...missing }));
    return Object.keys(missing) as FileKind[];
  };

  const handleNext = async () => {
    const fieldsOk = await trigger(STEP_FIELDS[step]);
    const missing = missingFiles(STEP_FILES[step]);
    if (!fieldsOk || missing.length > 0) {
      setNeedsFix(true);
      return;
    }
    if (step < 3) goTo((step + 1) as StepNumber);
  };

  const pickFile = (kind: FileKind, file: File | undefined) => {
    if (!file) return;
    const limits: Record<FileKind, number> = { photo: 5, license: 10, cv: 10 };
    let error = "";
    if (kind === "photo" && !file.type.startsWith("image/")) error = "الصورة الشخصية يجب أن تكون ملف صورة";
    if (kind === "license" && !file.type.startsWith("image/") && file.type !== "application/pdf")
      error = "الترخيص المهني صورة أو ملف PDF";
    if (kind === "cv" && file.type !== "application/pdf") error = "السيرة الذاتية ملف PDF فقط";
    if (!error && file.size > limits[kind] * 1024 * 1024) error = `الملف أكبر من ${limits[kind]} ميجابايت`;
    if (error) {
      setFileErrors((prev) => ({ ...prev, [kind]: error }));
      return;
    }
    setFileErrors((prev) => ({ ...prev, [kind]: undefined }));
    setFiles((prev) => ({ ...prev, [kind]: file }));
    if (kind === "photo") setPhotoPreview(URL.createObjectURL(file));
  };

  const onSubmit = async (data: RegistrationFormData) => {
    const missing = missingFiles(["photo", "license", "cv"]);
    if (missing.length > 0) {
      setNeedsFix(true);
      goTo(stepOf(missing[0]));
      setNeedsFix(true);
      return;
    }
    try {
      setIsLoading(true);
      // Shrink large phone photos before upload (one at a time to limit memory
      // on iPhones); the license keeps more detail so its text stays readable.
      // PDFs and images the browser cannot decode are sent unchanged.
      const preparedPhoto = await prepareRegistrationImage(files.photo as File, 1200);
      const preparedLicense = await prepareRegistrationImage(files.license as File, 2400);
      const formData = new FormData();
      formData.append("profilePhoto", preparedPhoto);
      formData.append("licenseFile", preparedLicense);
      formData.append("cvFile", files.cv as File);
      formData.append("arabicName", data.arabicName.trim());
      formData.append("englishName", data.englishName.trim());
      formData.append("email", data.email.trim());
      formData.append("phone", data.phone);
      formData.append("nationalId", data.nationalId);
      formData.append("region", data.region);
      formData.append("city", data.city.trim());
      formData.append("jobTitle", data.jobTitle?.trim() || "مراسل صحفي");
      formData.append("licenseNumber", data.licenseNumber.trim());
      formData.append("licenseExpiresAt", data.licenseExpiresAt);
      formData.append("specializations", data.specializations.join("، "));
      if (data.yearsOfExperience) formData.append("yearsOfExperience", data.yearsOfExperience);
      if (data.currentEmployer) formData.append("currentEmployer", data.currentEmployer);
      if (data.portfolioLinks) formData.append("portfolioLinks", data.portfolioLinks);
      if (data.bio) formData.append("bio", data.bio);
      formData.append("consent", "true");

      const response = await fetch(apiUrl("/api/correspondent-applications"), {
        method: "POST",
        body: formData,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "حدث خطأ في تقديم الطلب");

      setIsSubmitted(true);
      window.scrollTo({ top: 0 });
    } catch (error: unknown) {
      toast({
        variant: "destructive",
        title: "لم يُرسل الطلب",
        description: error instanceof Error ? error.message : "حدث خطأ غير متوقع",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const onInvalid = (errs: Partial<Record<keyof RegistrationFormData, unknown>>) => {
    missingFiles(["photo", "license", "cv"]);
    const first = (Object.keys(errs) as (keyof RegistrationFormData)[])[0];
    if (first) goTo(stepOf(first));
    setNeedsFix(true);
  };

  const firstName = values.arabicName.trim().split(/\s+/)[0] || "";
  const initial = firstName.charAt(0) || "س";
  const placeLine = [values.city.trim(), values.region].filter(Boolean).join("، ");
  const licenseLine = values.licenseExpiresAt
    ? `ساري حتى ${formatLicenseDate(values.licenseExpiresAt)}`
    : "لم يُضف بعد";

  const avatar = (size: "lg" | "md") => (
    <div className={`cr-avatar cr-avatar-${size}`}>
      {photoPreview ? <img src={photoPreview} alt="" /> : <span>{initial}</span>}
    </div>
  );

  if (isSubmitted) {
    return (
      <div className="cr-page" dir="rtl">
        <TopBar />
        <main className="cr-success">
          <div className="cr-success-text">
            <span className="cr-chip-ok">وصلنا طلبك</span>
            <h1 data-testid="text-success-title">
              شكرًا{firstName ? ` يا ${firstName}` : ""}، طلبك الآن عند فريق التحرير
            </h1>
            <p data-testid="text-success-message">سنراسلك على البريد الذي سجلته. هذا ما سيحدث بعد الآن:</p>
            <ol className="cr-group cr-next-rows">
              <li>
                <span className="cr-num is-done">✓</span>
                <span className="cr-next-title">استلمنا طلبك ومستنداتك</span>
                <span className="cr-next-when">الآن</span>
              </li>
              <li>
                <span className="cr-num">2</span>
                <span className="cr-next-title">مراجعة الطلب والترخيص</span>
                <span className="cr-next-when">خلال 48 ساعة عمل</span>
              </li>
              <li>
                <span className="cr-num">3</span>
                <span className="cr-next-title">
                  رسالة القبول وبيانات الدخول
                  <small>حساب القارئ بالبريد نفسه يُرقّى ولا تفقد بياناتك</small>
                </span>
                <span className="cr-next-when">على بريدك</span>
              </li>
            </ol>
            <div className="cr-success-actions">
              <a href="/news" className="cr-btn cr-btn-primary">تصفح آخر الأخبار</a>
              <a href="/" className="cr-btn cr-btn-ghost" data-testid="button-go-home">العودة للرئيسية</a>
            </div>
          </div>
          <div className="cr-success-card">
            <img className="cr-bot cr-bot-hop" src={MASCOT} alt="" width={112} height={112} />
            <div className="cr-badge">
              <span className="cr-badge-slot" aria-hidden="true" />
              <img className="cr-badge-logo" src={sabqLogo} alt="" />
              <div className="cr-badge-person">
                {avatar("lg")}
                <div>
                  <div className="cr-badge-name">{values.arabicName || "مراسل سبق"}</div>
                  <div className="cr-badge-meta">{values.jobTitle || "مراسل صحفي"}{values.city ? ` · ${values.city}` : ""}</div>
                </div>
              </div>
              <span className="cr-stamp">قيد المراجعة</span>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const fieldError = (name: keyof RegistrationFormData) => {
    const message = errors[name]?.message;
    return message ? <span className="cr-error" role="alert">{String(message)}</span> : null;
  };
  const fileError = (kind: FileKind) =>
    fileErrors[kind] ? <span className="cr-error" role="alert">{fileErrors[kind]}</span> : null;

  const selected = values.specializations || [];
  const toggleSpec = (spec: string) => {
    const next = selected.includes(spec) ? selected.filter((s) => s !== spec) : [...selected, spec];
    setValue("specializations", next, { shouldValidate: formState.isSubmitted || !!errors.specializations });
  };

  const fileRow = (kind: "license" | "cv", file: File | null, input: React.RefObject<HTMLInputElement>, emptyTitle: string, emptyHint: string) =>
    file ? (
      <div className="cr-file is-attached">
        <span className="cr-file-icon is-ok" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4 10-10" /></svg>
        </span>
        <span className="cr-file-text">
          <span className="cr-file-name" dir="auto">{file.name}</span>
          <span className="cr-hint">{formatFileSize(file.size)} · أُرفق</span>
        </span>
        <button type="button" className="cr-btn cr-btn-ghost cr-btn-sm" onClick={() => input.current?.click()} data-testid={`button-upload-${kind}`}>
          استبدال
        </button>
      </div>
    ) : (
      <button
        type="button"
        className={`cr-file is-empty${fileErrors[kind] ? " has-error" : ""}`}
        onClick={() => input.current?.click()}
        data-testid={`button-upload-${kind}`}
      >
        <span className="cr-file-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>
        </span>
        <span className="cr-file-text">
          <span className="cr-file-name">{emptyTitle}</span>
          <span className="cr-hint">{emptyHint}</span>
        </span>
      </button>
    );

  const steps = [1, 2, 3] as StepNumber[];

  return (
    <div className="cr-page" dir="rtl">
      <TopBar />
      <main className="cr-main" ref={topRef}>
        <section className="cr-form-col">
          <div className="cr-intro">
            <div className="cr-eyebrow">شبكة مراسلي سبق</div>
            <h1 data-testid="text-page-title">كن عين سبق في مدينتك</h1>
            <p data-testid="text-page-description">
              انضم إلى مراسلي سبق في مناطق المملكة، وانشر أخبارك باسمك بعد مراجعة فريق التحرير.
            </p>
          </div>

          <div className="cr-prep">
            <strong>جهّز قبل أن تبدأ:</strong>
            <span>صورة شخصية واضحة</span>
            <span className="cr-dot" aria-hidden="true">•</span>
            <span>ترخيص هيئة تنظيم الإعلام</span>
            <span className="cr-dot" aria-hidden="true">•</span>
            <span>سيرتك الذاتية PDF</span>
            <span className="cr-prep-time">5 دقائق تقريبًا</span>
          </div>

          {/* بطاقة مصغرة + رحّال للجوال */}
          <div className="cr-mobile-only">
            <div className="cr-mini-badge">
              <div className="cr-mini-row">
                {avatar("md")}
                <div className="cr-mini-text">
                  <div className="cr-mini-name">{values.arabicName || "اسمك هنا"}</div>
                  <div className="cr-badge-meta">{values.jobTitle || "مراسل صحفي"}{placeLine ? ` · ${placeLine}` : ""}</div>
                </div>
                <span className="cr-press" dir="ltr">PRESS</span>
              </div>
              <div className="cr-progress-line"><span>اكتمل طلبك</span><span dir="ltr">{percent}%</span></div>
              <div className="cr-bar"><div style={{ width: `${percent}%` }} /></div>
            </div>
            <div className="cr-bot-row">
              <img className="cr-bot" src={MASCOT} alt="" width={70} height={70} />
              <div className="cr-bubble cr-bubble-side" aria-live="polite">
                <b>رحّال: </b>{needsFix ? BOT_FIX_LINE : BOT_LINES[step]}
              </div>
            </div>
          </div>

          <nav className="cr-steps" aria-label="خطوات الطلب">
            {steps.map((n) => {
              const state = n === step ? "is-current" : n < step ? "is-done" : "";
              return (
                <button
                  key={n}
                  type="button"
                  className={`cr-step ${state}`}
                  aria-current={n === step ? "step" : undefined}
                  disabled={n > step}
                  onClick={() => n < step && goTo(n)}
                  data-testid={`step-${n}`}
                >
                  <span className="cr-step-dot">{n < step ? "✓" : n}</span>
                  {STEP_LABELS[n]}
                </button>
              );
            })}
          </nav>
          <div className="cr-steps-bars" aria-hidden="true">
            {steps.map((n) => <span key={n} className={n <= step ? "is-on" : ""} />)}
          </div>
          <div className="cr-steps-caption"><strong>{STEP_LABELS[step]}</strong><span>الخطوة {step} من 3</span></div>

          <form className="cr-group cr-form" onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate>
            <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { pickFile("photo", e.target.files?.[0]); e.target.value = ""; }} data-testid="input-photo" />
            <input ref={licenseInput} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { pickFile("license", e.target.files?.[0]); e.target.value = ""; }} data-testid="input-license-file" />
            <input ref={cvInput} type="file" accept="application/pdf" hidden onChange={(e) => { pickFile("cv", e.target.files?.[0]); e.target.value = ""; }} data-testid="input-cv-file" />

            {step === 1 && (
              <div className="cr-step-body">
                <div className="cr-photo-row">
                  <button
                    type="button"
                    className={`cr-photo${photoPreview ? " has-photo" : ""}${fileErrors.photo ? " has-error" : ""}`}
                    onClick={() => photoInput.current?.click()}
                    aria-label="رفع الصورة الشخصية"
                    data-testid="button-upload-photo"
                  >
                    {photoPreview ? (
                      <img src={photoPreview} alt="معاينة الصورة" />
                    ) : (
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                    )}
                  </button>
                  <div className="cr-photo-text">
                    <div className="cr-photo-title">صورتك الشخصية</div>
                    <div className="cr-hint">تظهر بجانب اسمك في الأخبار. وجه واضح وخلفية فاتحة، حتى 5 ميجابايت.</div>
                    <button type="button" className="cr-link-btn" onClick={() => photoInput.current?.click()}>
                      {photoPreview ? "تغيير الصورة" : "اختر صورة"}
                    </button>
                    {fileError("photo")}
                  </div>
                </div>
                <div className="cr-grid">
                  <div className="cr-field">
                    <label htmlFor="cr-an">الاسم بالعربية</label>
                    <input id="cr-an" autoComplete="name" aria-invalid={!!errors.arabicName} {...register("arabicName")} data-testid="input-arabic-name" />
                    {fieldError("arabicName")}
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-en">الاسم بالإنجليزية</label>
                    <input id="cr-en" dir="ltr" lang="en" aria-invalid={!!errors.englishName} {...register("englishName")} data-testid="input-english-name" />
                    {fieldError("englishName")}
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-em">البريد الإلكتروني</label>
                    <input id="cr-em" type="email" dir="ltr" autoComplete="email" placeholder="name@example.com" aria-invalid={!!errors.email} {...register("email")} data-testid="input-email" />
                    {fieldError("email")}
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-ph">رقم الجوال</label>
                    <input
                      id="cr-ph"
                      type="tel"
                      dir="ltr"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="05xxxxxxxx"
                      aria-invalid={!!errors.phone}
                      {...register("phone")}
                      onChange={(e) => setValue("phone", normalizeNumberInput(e.target.value, true), { shouldValidate: !!errors.phone })}
                      data-testid="input-phone"
                    />
                    {fieldError("phone") ?? <span className="cr-hint">تقبل الأرقام العربية والإنجليزية</span>}
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-nid">رقم الهوية أو الإقامة</label>
                    <input
                      id="cr-nid"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="1xxxxxxxxx"
                      aria-invalid={!!errors.nationalId}
                      {...register("nationalId")}
                      onChange={(e) => setValue("nationalId", normalizeNumberInput(e.target.value).slice(0, 10), { shouldValidate: !!errors.nationalId })}
                      data-testid="input-national-id"
                    />
                    {fieldError("nationalId") ?? <span className="cr-hint">10 أرقام تبدأ بـ 1 أو 2</span>}
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-jt">المسمى <Optional /></label>
                    <input id="cr-jt" {...register("jobTitle")} data-testid="input-job-title" />
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-rg">المنطقة</label>
                    <select id="cr-rg" aria-invalid={!!errors.region} {...register("region")} data-testid="select-region">
                      <option value="">اختر المنطقة</option>
                      {SAUDI_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                    {fieldError("region")}
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-ct">المدينة</label>
                    <input id="cr-ct" aria-invalid={!!errors.city} {...register("city")} data-testid="input-city" />
                    {fieldError("city")}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="cr-step-body">
                <div className="cr-section-head">
                  <h2>الترخيص المهني</h2>
                  <p className="cr-hint">صادر من هيئة تنظيم الإعلام، ويجب أن يكون ساريًا يوم التقديم.</p>
                </div>
                <div className="cr-grid">
                  <div className="cr-field">
                    <label htmlFor="cr-ln">رقم الترخيص</label>
                    <input id="cr-ln" dir="ltr" aria-invalid={!!errors.licenseNumber} {...register("licenseNumber")} data-testid="input-license-number" />
                    {fieldError("licenseNumber")}
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-le">تاريخ انتهاء الترخيص</label>
                    <input id="cr-le" type="date" dir="ltr" min={minLicenseDate()} aria-invalid={!!errors.licenseExpiresAt} {...register("licenseExpiresAt")} data-testid="input-license-expiry" />
                    {fieldError("licenseExpiresAt") ?? (values.licenseExpiresAt ? <span className="cr-hint is-ok">{licenseLine}</span> : null)}
                  </div>
                </div>
                {fileRow("license", files.license, licenseInput, "أرفق صورة الترخيص المهني", "صورة أو PDF حتى 10 ميجابايت")}
                {fileError("license")}
              </div>
            )}

            {step === 3 && (
              <div className="cr-step-body">
                <fieldset className="cr-specs">
                  <legend>ما المجالات التي تغطيها؟ <span className="cr-optional">اختر مجالًا أو أكثر</span></legend>
                  <div className="cr-pills">
                    {SPECIALIZATIONS.map((spec) => {
                      const on = selected.includes(spec);
                      return (
                        <button key={spec} type="button" className={`cr-pill${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => toggleSpec(spec)} data-testid={`checkbox-spec-${spec}`}>
                          {spec}
                        </button>
                      );
                    })}
                  </div>
                  {fieldError("specializations")}
                </fieldset>
                <div className="cr-grid">
                  <div className="cr-field">
                    <label htmlFor="cr-yx">سنوات الخبرة <Optional /></label>
                    <input
                      id="cr-yx"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={2}
                      {...register("yearsOfExperience")}
                      onChange={(e) => setValue("yearsOfExperience", normalizeNumberInput(e.target.value).slice(0, 2))}
                      data-testid="input-experience"
                    />
                  </div>
                  <div className="cr-field">
                    <label htmlFor="cr-cw">جهة العمل الحالية أو الأخيرة <Optional /></label>
                    <input id="cr-cw" placeholder="اسم الجهة" {...register("currentEmployer")} data-testid="input-employer" />
                  </div>
                </div>
                <div className="cr-field">
                  <label htmlFor="cr-pl">روابط أعمال منشورة <span className="cr-optional">(اختياري، رابط في كل سطر)</span></label>
                  <textarea id="cr-pl" dir="ltr" placeholder="https://" {...register("portfolioLinks")} data-testid="input-portfolio" />
                </div>
                {fileRow("cv", files.cv, cvInput, "أرفق سيرتك الذاتية", "PDF حتى 10 ميجابايت")}
                {fileError("cv")}
                <div className="cr-field">
                  <label htmlFor="cr-bio">نبذة عنك <span className="cr-optional">(اختياري، تظهر في صفحتك)</span></label>
                  <textarea id="cr-bio" placeholder="سطران عن خبرتك وما تغطيه" {...register("bio")} data-testid="input-bio" />
                </div>
                <label className="cr-consent">
                  <input type="checkbox" {...register("consent")} data-testid="checkbox-consent" />
                  <span>
                    أقر بصحة البيانات والمستندات، وأوافق على معالجتها والاحتفاظ بها لدراسة طلبي وفق{" "}
                    <a href="/privacy" target="_blank" rel="noreferrer">سياسة الخصوصية</a> و<a href="/terms" target="_blank" rel="noreferrer">شروط الخدمة</a>.
                  </span>
                </label>
                {fieldError("consent")}
              </div>
            )}

            <div className="cr-actions">
              {step > 1 && (
                <button type="button" className="cr-btn cr-btn-ghost" onClick={() => goTo((step - 1) as StepNumber)} data-testid="button-back">
                  السابق
                </button>
              )}
              <span className="cr-actions-caption">الخطوة {step} من 3</span>
              {step < 3 ? (
                <button key="next" type="button" className="cr-btn cr-btn-primary cr-btn-main" onClick={handleNext} data-testid="button-next">
                  <span>التالي<span className="cr-mobile-inline">: {STEP_LABELS[(step + 1) as StepNumber]}</span></span>
                </button>
              ) : (
                <button key="submit" type="submit" className="cr-btn cr-btn-primary cr-btn-main" disabled={isLoading} data-testid="button-submit">
                  {isLoading ? (<><Loader2 className="cr-spin" aria-hidden="true" /> جارٍ الإرسال…</>) : "أرسل الطلب"}
                </button>
              )}
            </div>
          </form>
        </section>

        <aside className="cr-side" aria-label="بطاقتك الصحفية">
          <div className="cr-side-badge">
            <div className="cr-bot-perch">
              <img className="cr-bot" src={MASCOT} alt="" width={104} height={104} />
              <div className="cr-bubble" aria-live="polite">
                <div className="cr-bubble-name">رحّال</div>
                {needsFix ? BOT_FIX_LINE : BOT_LINES[step]}
              </div>
            </div>
            <div className="cr-badge">
              <span className="cr-badge-slot" aria-hidden="true" />
              <div className="cr-badge-top">
                <img className="cr-badge-logo" src={sabqLogo} alt="" />
                <span className="cr-press" dir="ltr">PRESS · مراسل</span>
              </div>
              <div className="cr-badge-person">
                {avatar("lg")}
                <div className="cr-badge-id">
                  <div className="cr-badge-name">{values.arabicName || "اسمك هنا"}</div>
                  {values.englishName && <div className="cr-badge-meta" dir="ltr">{values.englishName}</div>}
                  <div className="cr-badge-meta">{values.jobTitle || "مراسل صحفي"}{placeLine ? ` · ${placeLine}` : ""}</div>
                </div>
              </div>
              {selected.length > 0 && (
                <div className="cr-badge-chips">
                  {selected.map((s) => <span key={s}>{s}</span>)}
                </div>
              )}
              <div className="cr-badge-foot">
                <span>الترخيص: {licenseLine}</span>
                <span dir="ltr">{percent}%</span>
              </div>
              <div className="cr-bar"><div style={{ width: `${percent}%` }} /></div>
            </div>
          </div>
          <div className="cr-group cr-after">
            <div className="cr-eyebrow">بعد الإرسال</div>
            <ol>
              <li><span>1</span>يراجع فريق التحرير طلبك خلال 48 ساعة عمل.</li>
              <li><span>2</span>تصلك النتيجة على بريدك.</li>
              <li><span>3</span>إن كان لك حساب قارئ بالبريد نفسه يُرقّى إلى حساب مراسل، ولا تفقد بياناتك.</li>
            </ol>
          </div>
        </aside>
      </main>
    </div>
  );
}

function TopBar() {
  return (
    <header className="cr-top">
      <div className="cr-top-inner">
        <a href="/" aria-label="صحيفة سبق، الصفحة الرئيسية"><img src={sabqLogo} alt="صحيفة سبق" /></a>
        <a href="/" className="cr-top-back">العودة إلى سبق ←</a>
      </div>
    </header>
  );
}
