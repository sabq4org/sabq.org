import { useEffect, useRef, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { SettingsPageProvider } from "@/components/admin/system-settings/primitives";
import { LiveSiteMap } from "@/components/admin/system-settings/LiveSiteMap";
import { VisitorsSection } from "@/components/admin/system-settings/VisitorsSection";
import { TournamentsSection } from "@/components/admin/system-settings/TournamentsSection";
import { VoiceSection } from "@/components/admin/system-settings/VoiceSection";
import { EditorialSection } from "@/components/admin/system-settings/EditorialSection";
import "@/styles/system-settings.css";

const TABS = [
  { id: "visitors", label: "ما يراه الزوار", count: 3 },
  { id: "tournaments", label: "البطولات", count: 5 },
  { id: "voice", label: "صوت الموجز" },
  { id: "editorial", label: "التحرير والنشر", count: 3 },
] as const;

/** يبرز شريحة القسم الظاهر حاليًا أثناء التمرير. */
function useActiveSection(query: string) {
  const [active, setActive] = useState<string>(TABS[0].id);
  useEffect(() => {
    const els = TABS.map((t) => document.getElementById(t.id)).filter((e): e is HTMLElement => !!e);
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-90px 0px -55% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [query]);
  return [active, setActive] as const;
}

export default function SystemSettings() {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useActiveSection(query);
  const [noResults, setNoResults] = useState(false);
  useEffect(() => {
    setNoResults(!!query && document.querySelectorAll(".ss .ss-sec:not([hidden])").length === 0);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const goTo = (id: string) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <DashboardLayout>
      <div className="ss" dir="rtl">
        <div className="ss-page">
          <div className="ss-crumb">
            الرئيسية <span aria-hidden>‹</span> النظام والتكاملات
          </div>
          <div className="ss-top">
            <h1 data-testid="text-page-title">إعدادات النظام</h1>
            <label className="ss-search">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7A8899" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                placeholder="ابحث عن إعداد… مثل: صوت، كأس، إعلان"
                aria-label="ابحث في الإعدادات"
                data-testid="input-settings-search"
              />
              <kbd>/</kbd>
            </label>
          </div>

          <SettingsPageProvider query={query}>
            {query ? null : <LiveSiteMap />}

            <nav className="ss-tabs" aria-label="أقسام الإعدادات">
              {TABS.map((t) => (
                <a
                  key={t.id}
                  href={`#${t.id}`}
                  className={active === t.id ? "is-on" : undefined}
                  aria-current={active === t.id ? "true" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    goTo(t.id);
                  }}
                >
                  {t.label}
                  {"count" in t ? <em className="ss-num">{t.count}</em> : null}
                </a>
              ))}
            </nav>

            <VisitorsSection />
            <TournamentsSection />
            <VoiceSection />
            <EditorialSection />
            {noResults ? (
              <p className="ss-hint" role="status" style={{ textAlign: "center", padding: "40px 0" }}>
                لا يوجد إعداد يطابق «{query}». جرّب كلمة أخرى مثل: صوت، كأس، إعلان.
              </p>
            ) : null}
          </SettingsPageProvider>
        </div>
      </div>
    </DashboardLayout>
  );
}
