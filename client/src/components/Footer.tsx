import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useState, useEffect, type ReactNode, type ComponentType } from "react";
import { Facebook, Instagram, Youtube, Linkedin, ArrowUp, Mail, ChevronDown, ArrowLeft } from "lucide-react";
import { SiX, SiTiktok, SiWhatsapp, SiGoogleplay, SiApple, SiHuawei } from "react-icons/si";
import { SERVICE_PAGES } from "@shared/servicePages/catalog";
import { TrendXIcon } from "@/components/TrendXIcon";
import sabqLogo from "../../../public/branding/identity/sabq-logo.svg";

// الفوتر الفاتح (نموذج 2026-12-13): أربعة أعمدة (الأقسام، اقرأ في سبق،
// مواعيدك وخدماتك، عن سبق) وشريط سفلي ثابت للروابط القانونية واللغات.

const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.sabqorg.sabq&hl=ar";
const APP_STORE_URL = "https://apps.apple.com/us/app/%D8%B3%D8%A8%D9%82/id521017976?l=ar";
const HUAWEI_APPGALLERY_URL = "https://appgallery.huawei.com/app/C105897661";

interface Category {
  id: string;
  nameAr: string;
  slug: string;
  englishSlug?: string | null;
}

type FooterLink = { label: string; href: string };

const READ_LINKS: FooterLink[] = [
  { label: "الأخبار", href: "/news" },
  { label: "لحظة بلحظة", href: "/moment-by-moment" },
  { label: "مقالات الرأي", href: "/opinion" },
  { label: "مُقترب", href: "/muqtarab" },
  { label: "عُمق", href: "/omq" },
  { label: "الموجز اليومي", href: "/daily-brief" },
  { label: "عقل سبق", href: "/sabq-ai" },
  { label: "أخبار سبق للمساعدات", href: "/ai/news" },
  { label: "سبق لايت", href: "/lite" },
];

const SERVICE_LINKS: FooterLink[] = [
  { label: "مواعيدك", href: "/mawaeed" },
  ...SERVICE_PAGES.map((s) => ({ label: s.navLabel, href: s.path })),
  { label: "دليل سبق للخدمات", href: "/services/guide" },
];

const ABOUT_LINKS: FooterLink[] = [
  { label: "من نحن", href: "/about" },
  { label: "تواصل معنا", href: "/contact" },
  { label: "الإعلان في سبق", href: "/advertise" },
  { label: "انضم كناشر", href: "/publishers" },
  { label: "انضم مراسلًا", href: "/correspondent/register" },
  { label: "للمطورين", href: "/developers" },
  { label: "خلاصات RSS", href: "/rss" },
];

const LEGAL_LINKS: FooterLink[] = [
  { label: "سياسة الخصوصية", href: "/privacy" },
  { label: "شروط الاستخدام", href: "/terms" },
  { label: "سياسة الذكاء الاصطناعي", href: "/ai-policy" },
  { label: "إمكانية الوصول", href: "/accessibility-statement" },
];

const LANGS = [
  { label: "عربي", href: "/", current: true },
  { label: "English", href: "/en", current: false },
  { label: "اردو", href: "/ur", current: false },
];

const SOCIAL_LINKS: { icon: ComponentType<{ className?: string }>; href: string; label: string; iconClass?: string }[] = [
  { icon: SiX, href: "https://x.com/sabqorg", label: "إكس" },
  { icon: Facebook, href: "https://www.facebook.com/sabq.org", label: "فيسبوك" },
  { icon: Instagram, href: "https://www.instagram.com/sabqorg", label: "إنستغرام" },
  { icon: Youtube, href: "https://youtube.com/@sabqorg", label: "يوتيوب" },
  { icon: SiTiktok, href: "https://www.tiktok.com/@sabqorg", label: "تيك توك" },
  { icon: Linkedin, href: "https://www.linkedin.com/in/sabqorg", label: "لينكدإن" },
  { icon: SiWhatsapp, href: "https://whatsapp.com/channel/0029VaCUMDGEAKWA2soRAl02", label: "واتساب" },
  { icon: TrendXIcon, href: "https://community.trendx.co/profile/sabqorg", label: "TrendX", iconClass: "h-auto w-[72%]" },
];

const STORES = [
  { icon: SiApple, href: APP_STORE_URL, pre: "حمّل من", name: "App Store", testId: "footer-link-app-store" },
  { icon: SiGoogleplay, href: PLAY_STORE_URL, pre: "متاح على", name: "Google Play", testId: "footer-link-play-store" },
  { icon: SiHuawei, href: HUAWEI_APPGALLERY_URL, pre: "اكتشفه في", name: "AppGallery", testId: "footer-link-huawei-appgallery" },
];

const surface = "bg-white rounded-[22px] shadow-[0_1px_3px_rgba(27,43,58,0.06)]";
const linkText = "text-[#1B2B3A] hover:text-[#0B6FA8] transition-colors";

function StoreBadges({ suffix = "", compact = false }: { suffix?: string; compact?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center ${compact ? "justify-center gap-1.5" : "gap-2"}`}>
      {STORES.map((s) => (
        <a
          key={s.name}
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center min-h-[44px] rounded-full border border-[#E3EAF2] bg-white py-1.5 ${compact ? "gap-1.5 px-2 text-[12px]" : "gap-2 px-3 text-[12.5px]"} leading-tight text-[#1B2B3A] hover:border-[#1E9BE6] transition-colors`}
          data-testid={`${s.testId}${suffix}`}
          aria-label={`تحميل تطبيق سبق من ${s.name}`}
        >
          <s.icon className={compact ? "h-4 w-4" : "h-[18px] w-[18px]"} aria-hidden="true" />
          <span className="text-right">
            <small className="block text-[10.5px] text-[#55667A]">{s.pre}</small>
            <span dir="ltr">{s.name}</span>
          </span>
        </a>
      ))}
    </div>
  );
}

function LangSwitch() {
  return (
    <nav aria-label="لغة الموقع" className="inline-flex items-center rounded-full bg-white p-1 shadow-[0_1px_3px_rgba(27,43,58,0.08)]">
      {LANGS.map((l) =>
        l.current ? (
          <span key={l.label} aria-current="true" className="inline-flex h-8 items-center rounded-full bg-[#1E9BE6] px-3.5 text-[13px] font-medium text-white">
            {l.label}
          </span>
        ) : (
          <Link key={l.label} href={l.href} className="inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium text-[#1B2B3A] hover:text-[#0B6FA8]">
            {l.label}
          </Link>
        ),
      )}
    </nav>
  );
}

function SocialIcons({ size }: { size: "sm" | "lg" }) {
  const box = size === "lg" ? "h-11 w-11" : "h-9 w-9";
  // في الجوال صفّان من أربع: ثماني أيقونات بمساحة لمس 44px لا يسعها سطر واحد.
  return (
    <div className={size === "lg" ? "grid grid-cols-4 gap-x-4 gap-y-2.5" : "flex flex-wrap items-center justify-center gap-1.5"}>
      {SOCIAL_LINKS.map((s) => (
        <a
          key={s.label}
          href={s.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={s.label}
          className={`${box} group inline-flex items-center justify-center rounded-full bg-white text-[#55667A] shadow-[0_1px_2px_rgba(27,43,58,0.06)] hover:bg-[#E6F4FD] hover:text-[#0B6FA8] transition-colors`}
        >
          <s.icon className={s.iconClass ?? "h-4 w-4"} aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}

function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="روابط قانونية" className={`flex flex-wrap gap-x-4 gap-y-1.5 ${className}`}>
      {LEGAL_LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="text-[13px] text-[#55667A] hover:text-[#0B6FA8]">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

function Column({ title, links, children }: { title: string; links?: FooterLink[]; children?: ReactNode }) {
  return (
    <div>
      <h2 className="mb-3 text-[13px] font-semibold text-[#55667A]">{title}</h2>
      {children ?? (
        <ul className="grid gap-[9px]">
          {links!.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={`text-[14.5px] ${linkText}`}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MobileGroup({ title, links }: { title: string; links: FooterLink[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-[#EEF2F6] last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-[52px] w-full items-center justify-between px-4 text-[15px] font-semibold text-[#1B2B3A]"
        data-testid={`collapsible-${title}`}
      >
        {title}
        <ChevronDown className={`h-4 w-4 text-[#9AA8B6] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="grid px-4 pb-2.5">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={`flex min-h-[44px] items-center border-t border-[#EEF2F6] text-[14.5px] ${linkText}`}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Footer() {
  const currentYear = new Date().getFullYear();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Show the scroll-to-top button only after the reader has scrolled more
  // than a screen, so it doesn't cover the first stories.
  const [showScrollTop, setShowScrollTop] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > window.innerHeight * 1.5);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const { data: categoriesRaw } = useQuery<Category[]>({
    queryKey: ["/api/categories"],
    staleTime: 5 * 60 * 1000,
  });
  const categories = Array.isArray(categoriesRaw) ? categoriesRaw : [];
  const catHref = (c: Category) => `/category/${c.englishSlug || c.slug}`;

  return (
    <footer
      id="footer"
      className="border-t border-[#E3EAF2] bg-[#F4F7FB] text-[#1B2B3A]"
      data-testid="footer"
      dir="rtl"
    >
      {/* ===== Mobile ===== */}
      <div className="md:hidden px-4 pt-[22px] pb-[18px]">
        <div className={`${surface} p-[18px] text-center`}>
          <Link href="/" data-testid="footer-logo-mobile" className="inline-block">
            <img src={sabqLogo} alt="سبق" className="h-[52px] w-[58px] object-contain" loading="lazy" width={58} height={52} decoding="async" />
          </Link>
          <div className="mt-1 font-bold">صحيفة سبق</div>
          <div className="text-[13px] text-[#55667A]">منصة إخبارية سعودية ذكية</div>
          <Link
            href="/newsletter"
            className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1E9BE6] text-[14px] font-semibold text-white shadow-[0_6px_16px_rgba(30,155,230,0.25)]"
            data-testid="footer-newsletter-mobile"
          >
            <Mail className="h-4 w-4" />
            اشترك في نشرة سبق
          </Link>
          <div className="mt-4 flex justify-center">
            <StoreBadges suffix="-mobile" compact />
          </div>
        </div>

        {categories.length > 0 && (
          <>
            <h2 className="mx-1 mt-5 mb-2.5 text-[13px] font-semibold text-[#55667A]">الأقسام</h2>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1.5 [scrollbar-width:none]">
              {categories.map((c) => (
                <Link
                  key={c.id}
                  href={catHref(c)}
                  className="flex min-h-[40px] flex-none items-center rounded-full bg-white px-4 text-[14px] text-[#1B2B3A] shadow-[0_1px_3px_rgba(27,43,58,0.07)]"
                >
                  {c.nameAr}
                </Link>
              ))}
              <Link
                href="/categories"
                className="flex min-h-[40px] flex-none items-center rounded-full bg-white px-4 text-[14px] font-semibold text-[#0B6FA8] shadow-[0_1px_3px_rgba(27,43,58,0.07)]"
              >
                الكل
              </Link>
            </div>
          </>
        )}

        <h2 className="mx-1 mt-5 mb-2.5 text-[13px] font-semibold text-[#55667A]">المزيد</h2>
        <div className={`${surface} overflow-hidden`}>
          <MobileGroup title="اقرأ في سبق" links={READ_LINKS} />
          <MobileGroup title="مواعيدك وخدماتك" links={SERVICE_LINKS} />
          <MobileGroup title="عن سبق" links={ABOUT_LINKS} />
        </div>

        <div className="flex flex-col items-center gap-4 pt-5 text-center">
          <LangSwitch />
          <SocialIcons size="lg" />
          <LegalLinks className="justify-center" />
        </div>
        <p className="mt-3.5 text-center text-[12.5px] text-[#5B6B7C]">
          © {currentYear} سبق الذكية · صُنعت بكل <span className="text-[#13734E]">♥</span> في السعودية
        </p>
      </div>

      {/* ===== Desktop ===== */}
      <div className="hidden md:block mx-auto max-w-[1200px] px-7 pt-8 pb-[22px]">
        <div className={`${surface} grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] items-center gap-5 px-6 py-[22px]`}>
          <div className="flex items-center gap-4">
            <Link href="/" data-testid="footer-logo" className="flex-none">
              <img src={sabqLogo} alt="سبق" className="h-[57px] w-16 object-contain" loading="lazy" width={64} height={57} decoding="async" />
            </Link>
            <div>
              <div className="text-[17px] font-bold">صحيفة سبق</div>
              <div className="text-[13px] text-[#55667A]">منصة إخبارية سعودية ذكية</div>
              <div className="mt-4">
                <StoreBadges />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 lg:justify-end">
            <p className="m-0 text-[14px] text-[#55667A]">
              <b className="text-[#1B2B3A]">نشرة سبق</b> أهم الأخبار في بريدك كل صباح
            </p>
            <Link
              href="/newsletter"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1E9BE6] px-5 text-[14px] font-semibold text-white shadow-[0_6px_16px_rgba(30,155,230,0.25)] hover:bg-[#1789CC] transition-colors"
              data-testid="footer-newsletter"
            >
              <Mail className="h-4 w-4" />
              اشترك في النشرة
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-[1.35fr_1fr_1.15fr_1fr] gap-7 px-1 pt-[30px] pb-[26px]">
          <Column title="الأقسام">
            <ul className="grid grid-cols-2 gap-x-4 gap-y-[9px]">
              {categories.map((c) => (
                <li key={c.id}>
                  <Link href={catHref(c)} className={`text-[14.5px] ${linkText}`}>
                    {c.nameAr}
                  </Link>
                </li>
              ))}
              <li className="col-span-2">
                <Link href="/categories" className="inline-flex items-center gap-1 text-[14.5px] font-semibold text-[#0B6FA8]">
                  كل التصنيفات
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Link>
              </li>
            </ul>
          </Column>
          <Column title="اقرأ في سبق" links={READ_LINKS} />
          <Column title="مواعيدك وخدماتك" links={SERVICE_LINKS} />
          <Column title="عن سبق" links={ABOUT_LINKS} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E3EAF2] pt-[18px]">
          <LegalLinks />
          <LangSwitch />
          <SocialIcons size="sm" />
        </div>
        <div className="mt-3.5 flex flex-wrap justify-between gap-3 text-[12.5px] text-[#5B6B7C]">
          <span>© {currentYear} سبق الذكية</span>
          <span>
            صُنعت بكل <span className="text-[#13734E]">♥</span> في السعودية
          </span>
        </div>
      </div>

      {/* Scroll to Top */}
      <button
        onClick={scrollToTop}
        className={`fixed bottom-6 left-6 z-50 w-10 h-10 rounded-full bg-white text-primary border border-border/60 shadow-md hover:bg-white/90 dark:bg-card transition-all duration-200 flex items-center justify-center ${
          showScrollTop ? "opacity-100" : "opacity-0 pointer-events-none translate-y-2"
        }`}
        aria-label="العودة إلى الأعلى"
        aria-hidden={!showScrollTop}
        tabIndex={showScrollTop ? 0 : -1}
        data-testid="scroll-to-top"
      >
        <ArrowUp className="h-4 w-4" />
      </button>
    </footer>
  );
}
