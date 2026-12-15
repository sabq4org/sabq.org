/**
 * عدّ مشاهدة صفحة كيان أو صفحة قيادة مرة لكل زائر في الجلسة.
 * «من الأخبار» = وصل بالنقر على رابط داخل متن خبر (تنقل داخل التطبيق)،
 * أو فتح الصفحة مباشرة من رابط خبر في سبق (عنوان الصفحة السابقة).
 */
import { useEffect } from "react";
import { trackBeacon } from "@/lib/queryClient";
import { referrerIsArticle } from "@shared/entityDashboard";

const CLICK_KEY = "sabq-entity-from-article";
const SEEN_PREFIX = "sabq-entity-seen:";
let listening = false;

function listenForArticleClicks() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target as Element | null;
      const a = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || !a.closest(".article-prose")) return;
      const path = new URL(a.href, window.location.href).pathname;
      if (!/^\/(entity|leaders)\//.test(path)) return;
      try {
        sessionStorage.setItem(CLICK_KEY, JSON.stringify({ path, at: Date.now() }));
      } catch {
        /* التخزين غير متاح: تُعدّ المشاهدة بلا مصدر */
      }
    },
    true,
  );
}

// يُفعَّل مع أول تحميل للوحدة (تُحمَّل مع صفحات الأخبار عبر useEntityLinkRules).
listenForArticleClicks();

function cameFromArticle(path: string): boolean {
  try {
    const raw = sessionStorage.getItem(CLICK_KEY);
    if (raw) {
      sessionStorage.removeItem(CLICK_KEY);
      const v = JSON.parse(raw) as { path?: string; at?: number };
      if (v.path === path && typeof v.at === "number" && Date.now() - v.at < 60_000) return true;
    }
  } catch {
    /* تجاهل */
  }
  return documentReferrerFromArticle(path);
}

let referrerConsumed = false;

/** عنوان الصفحة السابقة يصلح فقط لأول صفحة فُتحت في هذه الوثيقة (لا بعد تنقل داخل التطبيق). */
function documentReferrerFromArticle(path: string): boolean {
  if (referrerConsumed || typeof document === "undefined") return false;
  referrerConsumed = true;
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const firstPath = nav?.name ? new URL(nav.name).pathname : null;
    if (firstPath !== path) return false;
  } catch {
    return false;
  }
  return referrerIsArticle(document.referrer);
}

const VISITOR_KEY = "sabq-entity-visitor";

/** معرّف عشوائي للجلسة لمنع تكرار العدّ دون خلط زوار الشبكة الواحدة. */
function sessionVisitorId(): string | undefined {
  try {
    let id = sessionStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "") : Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

export function useEntityPageView(slug: string | null | undefined) {
  useEffect(() => {
    if (!slug || typeof window === "undefined") return;
    const path = window.location.pathname;
    const fromArticle = cameFromArticle(path);
    try {
      if (sessionStorage.getItem(SEEN_PREFIX + slug)) return;
      sessionStorage.setItem(SEEN_PREFIX + slug, "1");
    } catch {
      /* بلا تخزين: يعتمد الخادم على منع التكرار لديه */
    }
    trackBeacon(`/api/entity-pages/${encodeURIComponent(slug)}/view`, { fromArticle, vid: sessionVisitorId() });
  }, [slug]);
}

export { listenForArticleClicks };
