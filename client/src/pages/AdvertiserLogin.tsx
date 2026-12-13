/**
 * دخول المعلنين (/advertise/login): البريد ثم رمز من 6 أرقام يصل بالبريد، بلا كلمة مرور.
 * الدخول بكلمة المرور يبقى رابطًا صغيرًا للحسابات القديمة.
 * النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU
 */
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Link, useLocation } from "wouter";
import { maskEmail } from "@shared/sabqAds";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAdvertiserProfile } from "@/hooks/useAdvertiser";
import { AdvertiseShell, LafetBubble } from "@/components/sabq-ads/AdvertiseUi";

type Mode = "email" | "code" | "password";

const toLatin = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));

async function post<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, silent: true });
}

export default function AdvertiserLogin() {
  const [, navigate] = useLocation();
  const { data: profile } = useAdvertiserProfile();
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    document.title = "دخول المعلنين - سبق";
  }, []);
  useEffect(() => {
    if (profile?.id) navigate("/advertise/dashboard");
  }, [profile, navigate]);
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
      setDigits(["", "", "", "", "", ""]);
      setMode("code");
      requestAnimationFrame(() => boxes.current[0]?.focus());
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إرسال الرمز");
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    await queryClient.invalidateQueries({ queryKey: ["/api/advertiser/me"] });
    navigate("/advertise/dashboard");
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
      setDigits(["", "", "", "", "", ""]);
      requestAnimationFrame(() => boxes.current[0]?.focus());
    } finally {
      setBusy(false);
    }
  }

  function setDigit(i: number, raw: string) {
    const v = toLatin(raw).replace(/\D/g, "");
    if (v.length > 1) {
      fillFrom(v);
      return;
    }
    const next = [...digits];
    next[i] = v;
    setDigits(next);
    if (v && i < 5) boxes.current[i + 1]?.focus();
    if (next.every(Boolean)) void verify(next.join(""));
  }
  function fillFrom(v: string) {
    const d = v.slice(0, 6).split("");
    const next = [0, 1, 2, 3, 4, 5].map((k) => d[k] ?? "");
    setDigits(next);
    boxes.current[Math.min(d.length, 5)]?.focus();
    if (d.length === 6) void verify(d.join(""));
  }
  function onKey(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
  }
  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const v = toLatin(e.clipboardData.getData("text")).replace(/\D/g, "");
    if (v) {
      e.preventDefault();
      fillFrom(v);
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
              <div className="codein" role="group" aria-label="رمز الدخول">
                {digits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      boxes.current[i] = el;
                    }}
                    value={d}
                    inputMode="numeric"
                    autoComplete={i === 0 ? "one-time-code" : "off"}
                    aria-label={`الرقم ${i + 1}`}
                    maxLength={6}
                    onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => onKey(i, e)}
                    onPaste={onPaste}
                    disabled={busy}
                    data-testid={`code-digit-${i}`}
                  />
                ))}
              </div>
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
                  <div className="d">أعلن الآن، وحسابك يُنشأ تلقائيًا مع أول إعلان.</div>
                </div>
                <Link href="/advertise/register" className="btn sec">
                  أعلن الآن
                </Link>
              </div>
            </div>
          </>
        )}
      </div>
    </AdvertiseShell>
  );
}
