import { useLocation } from "wouter";
import { useResolvedLanguage } from "@/hooks/useResolvedLanguage";
import { useCallback } from "react";
import { apiUrl } from "@/lib/queryClient";

const SKIP_LABELS = {
  ar: { main: "انتقل إلى المحتوى الرئيسي", nav: "انتقل إلى القائمة", footer: "انتقل إلى التذييل" },
  en: { main: "Skip to main content", nav: "Skip to menu", footer: "Skip to footer" },
  ur: { main: "مرکزی مواد پر جائیں", nav: "مینو پر جائیں", footer: "فوٹر پر جائیں" },
};

export function SkipLinks() {
  const [location] = useLocation();
  const currentLang = useResolvedLanguage();
  const labels = SKIP_LABELS[currentLang] ?? SKIP_LABELS.ar;

  // Track skip link events
  const trackEvent = useCallback(async (
    eventType: string,
    eventAction: string,
    eventValue?: string
  ) => {
    if (typeof window === 'undefined') return;
    
    try {
      await fetch(apiUrl('/api/accessibility/track'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType,
          eventAction,
          eventValue,
          language: currentLang,
          pageUrl: location,
        }),
      });
    } catch {
      // Tracking is best effort.
    }
  }, [currentLang, location]);

  const handleSkipLink = (e: React.MouseEvent<HTMLAnchorElement>, targetId: string) => {
    e.preventDefault();
    
    // Track skip link click
    trackEvent('skipLink', 'clicked', targetId);
    
    let target: HTMLElement | null = document.getElementById(targetId);
    // القائمة الرئيسية مخفية تحت عرض lg؛ على الجوال ننقل التركيز إلى زر فتح القائمة.
    if (target && targetId === 'main-nav' && target.getClientRects().length === 0) {
      target = document.querySelector<HTMLElement>('[data-testid="button-menu"]');
    }
    if (target) {
      target.focus();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="sr-only focus-within:not-sr-only">
      <a
        href="#main-content"
        onClick={(e) => handleSkipLink(e, 'main-content')}
        className="fixed top-4 right-4 z-[100] bg-primary text-primary-foreground px-4 py-2 rounded-md font-medium shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 transition-all"
        data-testid="skip-link-main"
      >
        {labels.main}
      </a>
      <a
        href="#main-nav"
        onClick={(e) => handleSkipLink(e, 'main-nav')}
        className="fixed top-16 right-4 z-[100] bg-primary text-primary-foreground px-4 py-2 rounded-md font-medium shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 transition-all"
        data-testid="skip-link-nav"
      >
        {labels.nav}
      </a>
      <a
        href="#footer"
        onClick={(e) => handleSkipLink(e, 'footer')}
        className="fixed top-28 right-4 z-[100] bg-primary text-primary-foreground px-4 py-2 rounded-md font-medium shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 transition-all"
        data-testid="skip-link-footer"
      >
        {labels.footer}
      </a>
    </div>
  );
}
