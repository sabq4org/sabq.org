/**
 * دخول المعلنين (/advertise/login): البريد ثم رمز من 6 أرقام يصل بالبريد، بلا كلمة مرور.
 * الدخول بكلمة المرور يبقى رابطًا صغيرًا للحسابات القديمة.
 * النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU
 */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { maskEmail } from "@shared/sabqAds";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAdvertiserProfile } from "@/hooks/useAdvertiser";
import { AdvertiseShell, LafetBubble } from "@/components/sabq-ads/AdvertiseUi";
import { CodeBoxes, EMPTY_CODE, safeAdvertiseNext, type CodeBoxesHandle } from "@/components/sabq-ads/CodeBoxes";

type Mode = "email" | "code" | "password";

async function post<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, silent: true });
}

export default function AdvertiserLogin() {
  const [, navigate] = useLocation();
  const { data: profile } = useAdvertiserProfile();
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [digits, setDigits] = useState<string[]>(EMPTY_CODE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const boxes = useRef<CodeBoxesHandle>(null);
  // ?next=/advertise/packages: بعد الدخول يرجع المعلن إلى حيث كان (الباقات أو تجهيز الإعلان).
  const next = safeAdvertiseNext(typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("next"), "/advertise/dashboard");

  useEffect(() => {
    document.title = "دخول المعلنين - سبق";
  }, []);
  useEffect(() => {
    if (profile?.id) navigate(next);
  }, [profile, navigate, next]);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode(e?: { preventDefault(): void }) {
    e?.preventDefault();
    const v = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      setError("اكتب بريدًا صحيحًا");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ ok: boolean; message: string; retryAfterSeconds: number | null }>("/api/advertiser/login-code/send", { email: v });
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

  async function finish() {
    await queryClient.invalidateQueries({ queryKey: ["/api/advertiser/me"] });
    queryClient.removeQueries({ queryKey: ["/api/sabq-ads/public/packages"] });
    navigate(next);
  }

  async function verify(code: string) {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await post("/api/advertiser/login-code/verify", { email: email.trim().toLowerCase(), code });
      await finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : "الرمز غير صحيح");
      setDigits(EMPTY_CODE);
      requestAnimationFrame(() => boxes.current?.focusFirst());
    } finally {
      setBusy(false);
    }
  }

  async function passwordLogin(e: { preventDefault(): void }) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post("/api/advertiser/login", { email: email.trim().toLowerCase(), password });
      await finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الدخول");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdvertiseShell right={<Link href="/advertise">أعلن معنا</Link>}>
      <div className="auth" data-testid="advertiser-login">
        {mode === "code" ? (
          <>
            <LafetBubble>
              أرسلت الرمز إلى <b className="num">{maskEmail(email.trim().toLowerCase())}</b> إن كان مسجلًا لدينا. صالح 10 دقائق.
            </LafetBubble>
            <div className="card center">
              <h1 style={{ fontSize: 24 }}>اكتب الرمز</h1>
              <CodeBoxes ref={boxes} digits={digits} onChange={setDigits} onComplete={(c) => void verify(c)} disabled={busy} />
              <p className="small">يدخل تلقائيًا عند آخر رقم. تبقى مسجّلًا أسبوعًا على هذا الجهاز.</p>
              {error && <p className="err" role="alert">{error}</p>}
              <button className="btn" style={{ width: "100%", marginTop: 6 }} disabled={busy || digits.some((x) => !x)} onClick={() => void verify(digits.join(""))}>
                {busy ? "لحظة…" : "دخول"}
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
              <button className="link" onClick={() => { setMode("email"); setError(null); }}>
                غيّر البريد
              </button>
            </div>
          </>
        ) : (
          <>
            <LafetBubble>
              {mode === "password" ? (
                <>للحسابات القديمة فقط. الأسهل: <b>رمز الدخول</b> بالبريد.</>
              ) : (
                <>أهلًا! اكتب بريدك وأرسل لك <b>رمز دخول</b>. لا تحتاج كلمة مرور.</>
              )}
            </LafetBubble>
            <form className="card" onSubmit={mode === "password" ? passwordLogin : sendCode} noValidate>
              <h1 style={{ fontSize: 24 }}>دخول المعلنين</h1>
              <p className="d" style={{ margin: "4px 0 0" }}>بالبريد الذي طلبت به إعلانك.</p>
              <input
                className="in ltr"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="name@company.sa"
                aria-label="البريد الإلكتروني"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="input-email"
              />
              {mode === "password" && (
                <input
                  className="in ltr"
                  type="password"
                  autoComplete="current-password"
                  placeholder="كلمة المرور"
                  aria-label="كلمة المرور"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  data-testid="input-password"
                />
              )}
              {error && <p className="err" role="alert">{error}</p>}
              <button className="btn" type="submit" style={{ width: "100%", marginTop: 12 }} disabled={busy} data-testid="button-submit">
                {busy ? "لحظة…" : mode === "password" ? "دخول" : "أرسل الرمز"}
              </button>
              <div className="center" style={{ marginTop: 8 }}>
                <button type="button" className="link" onClick={() => { setMode(mode === "password" ? "email" : "password"); setError(null); }}>
                  {mode === "password" ? "ادخل برمز يصل بريدك" : "الدخول بكلمة المرور (للحسابات القديمة)"}
                </button>
              </div>
            </form>
            <div className="group" style={{ marginTop: 12 }}>
              <div className="item">
                <div className="grow">
                  <div className="t">ليس عندك حساب؟</div>
                  <div className="d">سجّل في دقيقة، وتظهر لك الباقات وأسعارها.</div>
                </div>
                <Link href={`/advertise/register?next=${encodeURIComponent(next === "/advertise/dashboard" ? "/advertise/packages" : next)}`} className="btn sec">
                  سجّل كمعلن
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </AdvertiseShell>
  );
}
