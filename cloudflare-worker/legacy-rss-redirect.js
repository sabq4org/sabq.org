// Legacy RSS URLs from the previous sabq.org platform (/rss/رياضة,
// /rss/المملكة/محليات, /rss/sports.xml …) still receive ~260k requests a day
// from FeedBurner and news apps (Cloudflare analytics, 2026-12-13). The SPA had
// no route for them, so every reader got a blank HTML page. They now move
// permanently to the current feeds under /api/rss.

const FEED_BASE = "https://sabq.org/api/rss";

// First (or only) legacy section segment → current category slug. "opinion"
// and "main" are not categories: they map to their own feeds.
const LEGACY_SECTION_TARGETS = {
  "رياضة": "sports",
  "رياضة-عالمية": "sports",
  "رياضة-المملكة": "sports",
  "sport": "sports",
  "sports": "sports",
  "deportes": "sports",
  "أخبار-العالم": "world",
  "سيارات": "cars",
  "سياحة": "tourism",
  "المملكة": "saudi",
  "محليات": "saudi",
  "تقنية": "technology",
  "محطات": "stations",
  "أخبار-المناطق": "regions",
  "ثقافة": "culture",
  "مجتمع": "community",
  "صوتك-وصل": "community",
  "إقتصاد": "business",
  "اقتصاد": "business",
  "مقالات": "opinion",
};

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch (_) {
    return segment;
  }
}

function feedUrlFor(target) {
  if (!target || target === "main") return `${FEED_BASE}/articles`;
  if (target === "opinion") return `${FEED_BASE}/opinion`;
  return `${FEED_BASE}/articles/category/${target}`;
}

/**
 * Returns the feed URL a legacy RSS request should move to, or null when the
 * request is not a legacy feed request (e.g. a person opening the /rss page).
 */
export function legacyRssTarget(pathname, acceptHeader = "") {
  if (pathname === "/rss" || pathname === "/rss/") {
    // The /rss page itself stays for people; feed readers do not ask for HTML.
    const accept = String(acceptHeader || "").toLowerCase();
    return accept.includes("text/html") ? null : feedUrlFor("main");
  }
  if (!pathname.startsWith("/rss/")) return null;
  const segments = pathname
    .slice("/rss/".length)
    .split("/")
    .filter(Boolean)
    .map((segment) => decodeSegment(segment).replace(/\.(xml|php|rss)$/i, "").replace(/RSS$/, ""));
  // The most specific known segment wins (/rss/المملكة/ثقافة → culture).
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const target = LEGACY_SECTION_TARGETS[segments[i]] || LEGACY_SECTION_TARGETS[segments[i].toLowerCase()];
    if (target) return feedUrlFor(target);
  }
  return feedUrlFor("main");
}

export function legacyRssRedirect(request) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  const target = legacyRssTarget(url.pathname, request.headers.get("accept"));
  if (!target) return null;
  // /rss is also a page for people, so its redirect depends on Accept and must
  // never be stored by a shared cache.
  const pageAlso = url.pathname === "/rss" || url.pathname === "/rss/";
  const headers = {
    Location: target,
    "Cache-Control": pageAlso ? "private, max-age=3600" : "public, max-age=86400",
    "X-Sabq-Legacy-Rss": "1",
  };
  if (pageAlso) headers.Vary = "Accept";
  return new Response(null, { status: 301, headers });
}
