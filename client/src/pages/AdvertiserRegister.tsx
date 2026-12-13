/**
 * «تسجيل جديد كمعلن» (/advertise/register): لا تسجيل منفصل بعد اليوم.
 * الحساب يُنشأ مع أول إعلان، فهذه الصفحة تأخذ الرابط وتفتح خطوة التجهيز ليقرأه «لافت».
 * النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU
 */
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { AdvertiseShell, LafetBubble } from "@/components/sabq-ads/AdvertiseUi";

export default function AdvertiserRegister() {
  const [, navigate] = useLocation();
  const [url, setUrl] = useState("");

  useEffect(() => {
    document.title = "ابدأ إعلانك الأول - سبق";
  }, []);

  function start(e: { preventDefault(): void }) {
    e.preventDefault();
    const v = url.trim();
    navigate(v ? `/advertise/create?url=${encodeURIComponent(v)}` : "/advertise/create");
  }

  return (
    <AdvertiseShell right={<Link href="/advertise/login">دخول المعلنين</Link>}>
      <div className="auth" data-testid="advertiser-register">
        <LafetBubble>
          لا حاجة لتسجيل منفصل. <b>الصق رابطك</b> وأجهز لك الإعلان، والحساب يُنشأ معه.
        </LafetBubble>
        <form className="card" onSubmit={start}>
          <h1 style={{ fontSize: 24 }}>ابدأ إعلانك الأول</h1>
          <p className="d" style={{ margin: "4px 0 12px" }}>رابط موقعك أو منتجك، ونكمل الباقي معًا.</p>
          <div className="paste">
            <input
              type="text"
              inputMode="url"
              autoComplete="url"
              placeholder="company.sa"
              aria-label="رابط موقعك"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              data-testid="input-url"
            />
            <button className="btn" type="submit" data-testid="button-start">
              جهّز إعلاني
            </button>
          </div>
          <div className="trust">
            <span>بلا كلمة مرور</span>
            <span>رابط التقرير يصلك بالبريد</span>
            <span>دخول برمز متى شئت</span>
          </div>
        </form>
        <div className="center" style={{ marginTop: 10 }}>
          <Link href="/advertise/login" className="link">
            عندك إعلان سابق؟ ادخل
          </Link>
        </div>
      </div>
    </AdvertiseShell>
  );
}
