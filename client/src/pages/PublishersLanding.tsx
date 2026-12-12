import { useCanonical } from "@/hooks/useCanonical";
import sabqLogo from "@assets/sabq-logo.png";
import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/analytics";
import { PUBLISHER_DESCRIPTION, PUBLISHER_PLANS, PUBLISHER_TITLE } from "@shared/publisherLanding";
import "./PublishersLanding.css";

const REGISTER_URL = "/publisher/register";

export default function PublishersLanding() {
  useCanonical("https://sabq.org/publishers");
  const [planIndex, setPlanIndex] = useState(0);
  const plan = PUBLISHER_PLANS[planIndex];

  useEffect(() => {
    document.title = PUBLISHER_TITLE;
  }, []);

  const choosePlan = (index: number) => {
    setPlanIndex(index);
    trackEvent("publisher_plan_selected", "publishers", index === 0 ? "credit" : "open");
  };

  return (
    <div className="publishers-landing" dir="rtl">
      <nav className="publishers-nav" aria-label="التنقل الرئيسي">
        <div className="publishers-nav-inner">
          <a href="/" aria-label="العودة إلى صحيفة سبق"><img className="publishers-logo" src={sabqLogo} alt="سبق" /></a>
          <a className="publishers-login" href="/login" onClick={() => trackEvent("publisher_login_clicked", "publishers")}>دخول الناشرين ←</a>
        </div>
      </nav>
      <main className="publishers-main" id="main-content">
        <header className="publishers-header">
          <p className="publishers-kicker">خدمات الجهات والشركات</p>
          <h1>{PUBLISHER_TITLE}</h1>
          <p className="publishers-description">{PUBLISHER_DESCRIPTION}</p>
        </header>
        <section className="publishers-grid" aria-label="خدمات الناشرين">
          <article className="publishers-card">
            <h2>كم خبرًا تنوي نشره؟</h2>
            <div className="publishers-switch" role="group" aria-label="نوع الباقة">
              {PUBLISHER_PLANS.map((item, index) => <button key={item.title} type="button" aria-pressed={planIndex === index} onClick={() => choosePlan(index)}>{index === 0 ? "عدد محدد" : "نشر مستمر"}</button>)}
            </div>
            <div className="publishers-plan" aria-live="polite">
              {PUBLISHER_PLANS.map((item, index) => (
                <div key={item.title} hidden={index !== planIndex}>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              ))}
              <p>يُحدَّد السعر حسب الاتفاق مع فريق سبق.</p>
            </div>
            <div className="publishers-actions"><a className="publishers-primary" href={REGISTER_URL} onClick={() => trackEvent("publisher_register_clicked", "publishers", plan.title)}>سجّل جهتك</a><a href="/contact?service=publishers" onClick={() => trackEvent("publisher_quote_clicked", "publishers")}>اطلب عرض سعر ←</a></div>
          </article>
          <article className="publishers-card">
            <h2>من التسجيل إلى النشر</h2>
            <ol className="publishers-steps">
              <li className="publishers-step"><span className="publishers-step-number">1</span><span><strong>قدّم طلب الجهة</strong><p>أدخل بيانات الجهة وممثلها ليراجعها الفريق.</p></span></li>
              <li className="publishers-step"><span className="publishers-step-number">2</span><span><strong>اتفق على الباقة</strong><p>حدّد احتياجك ومدة الاتفاق قبل التفعيل.</p></span></li>
              <li className="publishers-step"><span className="publishers-step-number">3</span><span><strong>أرسل المادة وتابع حالتها</strong><p>يخضع النشر لسياسة المراجعة والإفصاح. تقديم الطلب لا يضمن نشر المادة.</p></span></li>
            </ol>
          </article>
        </section>
        <footer className="publishers-footer"><strong>تبحث عن مساحة إعلانية؟</strong><a href="/advertise" onClick={() => trackEvent("publisher_advertising_clicked", "publishers")}>الإعلان في صحيفة سبق ←</a></footer>
      </main>
    </div>
  );
}
