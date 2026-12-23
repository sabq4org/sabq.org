import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  Facebook,
  Instagram,
  Youtube,
  Linkedin,
  ArrowUp,
  Mail,
} from "lucide-react";
import { SiX, SiTiktok, SiWhatsapp } from "react-icons/si";
import { TrendXIcon } from "@/components/TrendXIcon";
import sabqLogo from "@assets/sabq-logo.png";
import { isPublicEnCategoryStatus } from "@shared/enCategoryStatus";

interface Category {
  id: string;
  name?: string;
  nameUr?: string;
  slug: string;
  status?: string;
}

export function UrduFooter() {
  const currentYear = new Date().getFullYear();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const { data: categoriesRaw } = useQuery<Category[]>({
    queryKey: ["/api/ur/categories"],
    staleTime: 5 * 60 * 1000,
  });
  const categories = Array.isArray(categoriesRaw)
    ? categoriesRaw.filter((c) => !c.status || isPublicEnCategoryStatus(c.status))
    : [];

  const quickLinks = [
    { label: "تازہ ترین خبریں", href: "/ur/news" },
    { label: "زمرے", href: "/ur/categories" },
    { label: "لمحہ بہ لمحہ", href: "/ur/moment-by-moment" },
    { label: "تلاش کریں", href: "/ur/search" },
  ];

  const infoLinks = [
    { label: "ہمارے بارے میں", href: "/ur/about" },
    { label: "رازداری کی پالیسی", href: "/ur/privacy" },
    { label: "استعمال کی شرائط", href: "/ur/terms" },
  ];

  const socialLinks = [
    { icon: SiX, href: "https://x.com/sabqorg", label: "ایکس" },
    { icon: Facebook, href: "https://www.facebook.com/sabq.org", label: "فیس بک" },
    { icon: Instagram, href: "https://www.instagram.com/sabqorg", label: "انسٹاگرام" },
    { icon: Youtube, href: "https://youtube.com/@sabqorg", label: "یوٹیوب" },
    { icon: SiTiktok, href: "https://www.tiktok.com/@sabqorg", label: "ٹک ٹاک" },
    { icon: Linkedin, href: "https://www.linkedin.com/in/sabqorg", label: "لنکڈ ان" },
    { icon: SiWhatsapp, href: "https://whatsapp.com/channel/0029VaCUMDGEAKWA2soRAl02", label: "واٹس ایپ" },
    { icon: TrendXIcon, href: "https://community.trendx.co/profile/sabqorg", label: "TrendX", iconClass: "h-4 w-12" },
  ];

  const mainCategories = categories.slice(0, 8);

  return (
    <footer
      id="footer"
      className="bg-muted/30 border-t mt-auto"
      data-testid="footer"
      dir="rtl"
    >
      <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-8">
          <div className="flex flex-col gap-3">
            <Link href="/ur" data-testid="footer-logo">
              <img
                src={sabqLogo}
                alt="سبق"
                className="h-8 w-auto"
                loading="lazy"
              />
            </Link>
            <p className="text-sm text-muted-foreground max-w-xs leading-relaxed">
              سبق سمارٹ — ذہین خبروں کا پلیٹ فارم، سعودی عرب، خلیج اور دنیا بھر کی تازہ ترین خبریں۔
            </p>
          </div>

          <div>
            <h4 className="font-semibold text-sm mb-3">حصے</h4>
            <ul className="space-y-2">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm mb-3">زمرے</h4>
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {mainCategories.map((cat) => (
                <li key={cat.id}>
                  <Link
                    href={`/ur/category/${cat.slug}`}
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {cat.name || cat.nameUr}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm mb-3">معلومات</h4>
            <ul className="space-y-2">
              {infoLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  ہم سے رابطہ کریں
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col md:flex-row items-center justify-between gap-4 pt-6 border-t border-border/50">
          <p className="text-xs text-muted-foreground">
            © {currentYear} سبق سمارٹ۔ تمام حقوق محفوظ ہیں
          </p>

          <div className="grid grid-cols-4 items-center justify-items-center gap-3.5 sm:flex md:pe-12 2xl:pe-0">
            {socialLinks.map((s) => (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label={s.label}
              >
                <s.icon className={s.iconClass ?? "h-4 w-4"} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={scrollToTop}
        className="fixed bottom-6 left-6 z-40 w-10 h-10 rounded-full bg-primary/90 text-primary-foreground shadow-md hover:bg-primary transition-colors flex items-center justify-center"
        aria-label="اوپر جائیں"
        data-testid="scroll-to-top"
      >
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </button>
    </footer>
  );
}
