// WebSub (PubSubHubbub): tells feed readers subscribed through the hub that a
// Sabq feed changed, so a new story reaches them in seconds instead of on
// their next poll. Free, fire-and-forget, best effort.
//
// The feeds are edge-cached for up to five minutes (s-maxage=300 on /api/rss),
// so the ping waits until a fresh copy is guaranteed, and several publishes in
// that window share one ping.

export const WEBSUB_HUB_URL = "https://pubsubhubbub.appspot.com/";
const FEED_BASE = "https://sabq.org/api/rss";
// Only these feeds announce the hub, because only these are pinged. A hub
// subscription is tied to the exact feed URL, so announcing it on a feed we
// never ping would leave its subscribers waiting for nothing.
const WEBSUB_FEED_PATHS = ["/articles", "/articles.json", "/breaking", "/breaking.json"];
export const WEBSUB_FEED_URLS = WEBSUB_FEED_PATHS.map((path) => `${FEED_BASE}${path}`);

/** True when the feed at this URL is pinged, so it may announce the hub. */
export function websubAdvertised(feedUrl: string): boolean {
  try {
    const { pathname } = new URL(feedUrl);
    return WEBSUB_FEED_PATHS.some((path) => pathname === `/api/rss${path}`);
  } catch {
    return false;
  }
}
const PING_DELAY_MS = 5 * 60 * 1000 + 30 * 1000;

let pending: ReturnType<typeof setTimeout> | null = null;

export async function pingWebSubHub(feedUrls: string[] = WEBSUB_FEED_URLS): Promise<void> {
  const body = new URLSearchParams({ "hub.mode": "publish" });
  for (const url of feedUrls) body.append("hub.url", url);
  try {
    const res = await fetch(WEBSUB_HUB_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.warn(`[WebSub] hub answered ${res.status}`);
  } catch (err) {
    console.warn("[WebSub] ping failed:", err instanceof Error ? err.message : err);
  }
}

/** Schedule one hub ping after the edge cache window; repeated calls coalesce. */
export function scheduleWebSubPing(): void {
  if (process.env.NODE_ENV !== "production" || process.env.WEBSUB_DISABLED === "1") return;
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    void pingWebSubHub();
  }, PING_DELAY_MS);
  pending.unref?.();
}
