"use client";

import { useState } from "react";
import styles from "./publishers.module.css";

const PUBLISHER_TITLE = "ناشرو سبق";
const PUBLISHER_DESCRIPTION = "أرسل أخبار جهتك وبياناتها الصحفية، وتابع حالة كل مادة من لوحة الناشر.";
const PUBLISHER_PLANS = [
  { title: "باقة برصيد أخبار", description: "لديك حملة أو مناسبة بعدد أخبار معروف؟ اتفق على رصيد يناسبها وتابع المتبقي من لوحة الناشر." },
  { title: "باقة مفتوحة لمدة محددة", description: "إذا كانت أخبار جهتك متواصلة، ناقش مع الفريق باقة مفتوحة خلال المدة المتفق عليها." },
] as const;

export default function PublishersLandingClient() {
  const [planIndex, setPlanIndex] = useState(0);

  return (
    <div className={styles.landing} dir="rtl">
      <nav className={styles.nav} aria-label="التنقل الرئيسي"><div className={styles.navInner}>
        <a href="/" aria-label="العودة إلى صحيفة سبق"><img className={styles.logo} src="/branding/sabq-logo.png" alt="سبق" /></a>
        <a className={styles.login} href="/login">دخول الناشرين ←</a>
      </div></nav>
      <main className={styles.main} id="main-content">
        <header className={styles.header}><p className={styles.kicker}>خدمات الجهات والشركات</p><h1>{PUBLISHER_TITLE}</h1><p className={styles.description}>{PUBLISHER_DESCRIPTION}</p></header>
        <section className={styles.grid} aria-label="خدمات الناشرين">
          <article className={styles.card}><h2>كم خبرًا تنوي نشره؟</h2>
            <div className={styles.switch} role="group" aria-label="نوع الباقة">
              {PUBLISHER_PLANS.map((item, index) => <button key={item.title} type="button" aria-pressed={planIndex === index} onClick={() => setPlanIndex(index)}>{index === 0 ? "عدد محدد" : "نشر مستمر"}</button>)}
            </div>
            <div className={styles.plan} aria-live="polite">
              {PUBLISHER_PLANS.map((item, index) => (
                <div key={item.title} hidden={index !== planIndex}>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              ))}
              <p>يُحدَّد السعر حسب الاتفاق مع فريق سبق.</p>
            </div>
            <div className={styles.actions}><a className={styles.primary} href="/publisher/register">سجّل جهتك</a><a href="/contact?service=publishers">اطلب عرض سعر ←</a></div>
          </article>
          <article className={styles.card}><h2>من التسجيل إلى النشر</h2><ol className={styles.steps}>
            <li className={styles.step}><span className={styles.stepNumber}>1</span><span><strong>قدّم طلب الجهة</strong><p>أدخل بيانات الجهة وممثلها ليراجعها الفريق.</p></span></li>
            <li className={styles.step}><span className={styles.stepNumber}>2</span><span><strong>اتفق على الباقة</strong><p>حدّد احتياجك ومدة الاتفاق قبل التفعيل.</p></span></li>
            <li className={styles.step}><span className={styles.stepNumber}>3</span><span><strong>أرسل المادة وتابع حالتها</strong><p>يخضع النشر لسياسة المراجعة والإفصاح. تقديم الطلب لا يضمن نشر المادة.</p></span></li>
          </ol></article>
        </section>
        <footer className={styles.footer}><strong>تبحث عن مساحة إعلانية؟</strong><a href="/advertise">الإعلان في صحيفة سبق ←</a></footer>
      </main>
    </div>
  );
}
