/**
 * «سجّل كمعلن» (/advertise/register): الاسم والمنشأة والجوال والبريد، ثم رمز من 6 أرقام على البريد.
 * الحساب يُنشأ بعد إدخال الرمز الصحيح، وبعدها تظهر الباقات وأسعارها (لا أسعار للعلن، قراره 2026-12-15).
 * النموذج المعتمد: https://claude.ai/artifact/Vg7MxG5tLgWsY44Va1oUYH
 */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { maskEmail, normalizeSaudiMobile } from "@shared/sabqAds";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAdvertiserProfile } from "@/hooks/useAdvertiser";
import { AdvertiseShell, LafetBubble } from "@/components/sabq-ads/AdvertiseUi";
import { CodeBoxes, EMPTY_CODE, safeAdvertiseNext, type CodeBoxesHandle } from "@/components/sabq-ads/CodeBoxes";

async function post<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, silent: true });
}

export default function AdvertiserRegister() {
  const [, navigate] = useLocation();
  const { data: profile } = useAdvertiserProfile();
  const params = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
  // رابط وصل من صفحة قديمة (?url=): يُحمل إلى خطوة التجهيز بعد اختيار الباقة.
  const carriedUrl = params?.get("url")?.trim() || "";
  const next = safeAdvertiseNext(params?.get("next"), carriedUrl ? `/advertise/packages?url=${encodeURIComponent(carriedUrl)}` : "/advertise/packages");

  const [mode, setMode] = useState<"form" | "code">("form");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [hp, setHp] = useState("");
  const [digits, setDigits] = useState<string[]>(EMPTY_CODE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const boxes = useRef<CodeBoxesHandle>(null);

  useEffect(() => {
    document.title = "سجّل كمعلن - سبق";
  }, []);
  // مسجل دخوله أصلًا: إلى الباقات مباشرة.
  useEffect(() => {
    if (profile?.id) navigate(next);
  }, [profile, navigate, next]);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const cleanEmail = email.trim().toLowerCase();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail);
  const mobileOk = normalizeSaudiMobile(mobile) != null;

  function formGap(): string | null {
    if (name.trim().length < 2) return "اكتب اسمك";
    if (company.trim().length < 2) return "اكتب اسم المنشأة";
    if (!mobileOk) return "اكتب رقم جوال سعودي يبدأ بـ 05";
    if (!emailOk) return "اكتب بريدًا صحيحًا";
    return null;
  }

  async function sendCode(e?: { preventDefault(): void }) {
    e?.preventDefault();
    const gap = formGap();
    if (gap) {
      setError(gap);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ ok: boolean; message: string; retryAfterSeconds: number | null }>("/api/advertiser/signup-code/send", {
        name: name.trim(),
        company: company.trim(),
        mobile,
        email: cleanEmail,
        website: hp,
      });
      setWait(r.retryAfterSeconds ?? 60);
      if (!r.ok) {
        setError(r.message);
        if (mode !== "code") return;
      }
      setDigits(EMPTY_CODE);
      setMode("code");
      requestAnimationFrame(() => boxes.current?.focusFirst());
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إرسال الرمز");
    } finally {
      setBusy(false);
    }
  }

  async function verify(code: string) {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await post("/api/advertiser/login-code/verify", { email: cleanEmail, code });
      await queryClient.invalidateQueries({ queryKey: ["/api/advertiser/me"] });
      // نسخة «مقفلة» مخزنة من قبل التسجيل تُرمى، فتُجلب الباقات من جديد بالجلسة.
      queryClient.removeQueries({ queryKey: ["/api/sabq-ads/public/packages"] });
      navigate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "الرمز غير صحيح");
      setDigits(EMPTY_CODE);
      requestAnimationFrame(() => boxes.current?.focusFirst());
    } finally {
      setBusy(false);
    }
  }

  const loginHref = `/advertise/login?next=${encodeURIComponent(next)}`;

  return (
    <AdvertiseShell right={<Link href={loginHref}>دخول المعلنين</Link>}>
      <div className="auth" data-testid="advertiser-register">
        {mode === "code" ? (
          <>
            <LafetBubble>
              أرسلت الرمز إلى <b className="num">{maskEmail(cleanEmail)}</b>. صالح 10 دقائق.
            </LafetBubble>
            <div className="card center">
              <h1 style={{ fontSize: 24 }}>اكتب رمز التأكيد</h1>
              <p className="d" style={{ margin: "4px 0 0" }}>الرمز من 6 أرقام، ويقبل الأرقام العربية أيضًا.</p>
              <CodeBoxes ref={boxes} digits={digits} onChange={setDigits} onComplete={(c) => void verify(c)} disabled={busy} label="رمز التأكيد" />
              {error && <p className="err" role="alert">{error}</p>}
              <button className="btn" style={{ width: "100%", marginTop: 6 }} disabled={busy || digits.some((x) => !x)} onClick={() => void verify(digits.join(""))}>
                {busy ? "لحظة…" : "تأكيد ومتابعة"}
              </button>
              <div style={{ marginTop: 8 }}>
                <button className="link" disabled={wait > 0 || busy} onClick={() => void sendCode()}>
                  {wait > 0 ? (
                    <>
                      لم يصلك؟ أعد الإرسال بعد <span className="num">{`${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, "0")}`}</span>
                    </>
                  ) : (
                    "لم يصلك؟ أعد الإرسال"
                  )}
                </button>
              </div>
              <button
                className="link"
                onClick={() => {
                  setMode("form");
                  setError(null);
                }}
              >
                غيّر البريد
              </button>
            </div>
          </>
        ) : (
          <>
            <LafetBubble>
              أربع خانات فقط، وأرسل لك <b>رمزًا</b> على بريدك. بعده أريك الباقات.
            </LafetBubble>
            <form className="card" onSubmit={sendCode} noValidate>
              <h1 style={{ fontSize: 24 }}>سجّل كمعلن</h1>
              <p className="d" style={{ margin: "4px 0 0" }}>نستخدم هذه البيانات للتواصل معك بشأن إعلانك فقط.</p>
              <input className="in" aria-label="اسمك" placeholder="اسمك" autoComplete="name" value={name} onChange={(e) => setName(e.currentTarget.value)} data-testid="input-name" />
              <input
                className="in"
                aria-label="اسم المنشأة"
                placeholder="اسم المنشأة"
                autoComplete="organization"
                value={company}
                onChange={(e) => setCompany(e.currentTarget.value)}
                data-testid="input-company"
              />
              <input
                className="in ltr"
                aria-label="رقم الجوال"
                placeholder="05xxxxxxxx"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={mobile}
                aria-invalid={mobile.trim() !== "" && !mobileOk}
                onChange={(e) => setMobile(e.currentTarget.value)}
                data-testid="input-mobile"
              />
              <input
                className="in ltr"
                aria-label="البريد الإلكتروني"
                placeholder="name@company.sa"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                aria-invalid={email.trim() !== "" && !emailOk}
                onChange={(e) => setEmail(e.currentTarget.value)}
                data-testid="input-email"
              />
              <div className="hp" aria-hidden="true">
                <label>
                  الموقع
                  <input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.currentTarget.value)} />
                </label>
              </div>
              {error && <p className="err" role="alert">{error}</p>}
              <button className="btn" type="submit" style={{ width: "100%", marginTop: 12 }} disabled={busy} data-testid="button-send-code">
                {busy ? "لحظة…" : "أرسل رمز التأكيد"}
              </button>
              <p className="small" style={{ textAlign: "center", marginTop: 10 }}>
                بالتسجيل توافق على <Link href="/terms">الشروط</Link> و<Link href="/privacy">سياسة الخصوصية</Link>.
              </p>
            </form>
            <div className="center" style={{ marginTop: 10 }}>
              <Link href={loginHref} className="link">
                عندك حساب؟ ادخل برمز البريد
              </Link>
            </div>
          </>
        )}
      </div>
    </AdvertiseShell>
  );
}
