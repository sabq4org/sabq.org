import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error Pages middleware has no TypeScript declaration.
import { onRequest, isInjectablePath, isNoindexPrefix } from "../../functions/_middleware.js";

// Records what the edge injects into <head> so the test can read the share tags.
let injectedHead = "";
class RecordingRewriter {
  on(selector: string, handler: { element?: (el: unknown) => void }) {
    if (selector === "head" && handler.element) {
      handler.element({ append: (html: string) => { injectedHead += html; }, prepend: (html: string) => { injectedHead += html; } });
    }
    return this;
  }
  transform(res: Response) { return res; }
}

const put = vi.fn();

beforeEach(() => {
  injectedHead = "";
  vi.clearAllMocks();
  put.mockResolvedValue(undefined);
  vi.stubGlobal("caches", { default: { match: vi.fn().mockResolvedValue(undefined), put } });
  vi.stubGlobal("HTMLRewriter", RecordingRewriter);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const meta = {
  title: "سجّل ناشرًا في سبق — للجهات والأفراد | سبق",
  description: "انشر أخبارك على منصة سبق باسم جهتك أو باسمك.",
  image: "https://sabq.org/og/publisher-register.jpg",
  imageWidth: 1200,
  imageHeight: 630,
  canonical: "https://sabq.org/publisher/register",
  robots: "noindex, follow",
  type: "website",
  locale: "ar_SA",
  siteName: "سبق",
};

async function shareRequest(path: string, ua: string) {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/edge/slug-redirect")) return Response.json({ redirect: null });
    if (url.includes("/api/edge/seo-meta")) return Response.json(meta);
    return new Response("missing", { status: 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  const next = vi.fn(async () => new Response("<html><head></head><body><div id=\"root\"></div></body></html>", { headers: { "Content-Type": "text/html" } }));
  const response = await onRequest({
    request: new Request(`https://sabq.org${path}`, { headers: { "User-Agent": ua } }),
    env: { CF_PAGES_COMMIT_SHA: "abc", EDGE_SEO: "on", SSR_ROUTES: "on", NEXT_ORIGIN: "https://next.example", EDGE_PROXY_SHARED_SECRET: "test" },
    next,
    waitUntil: vi.fn((promise: Promise<unknown>) => promise),
  });
  return { response, fetcher };
}

describe("publisher register share card", () => {
  it("is the only private /publisher page that gets share meta", () => {
    expect(isNoindexPrefix("/publisher/register")).toBe(true);
    expect(isInjectablePath("/publisher/register")).toBe(true);
    expect(isInjectablePath("/publisher/dashboard")).toBe(false);
    expect(isInjectablePath("/dashboard")).toBe(false);
  });

  it.each([
    ["WhatsApp", "WhatsApp/2.23.20.0 A"],
    ["a browser", "Mozilla/5.0 (Macintosh)"],
  ])("injects the page title and image for %s, stays noindex and uncached", async (_name, ua) => {
    const { response, fetcher } = await shareRequest("/publisher/register?v=1", ua);
    await response.text();
    expect(fetcher.mock.calls.some((c) => String(c[0]).includes("seo-meta?path=%2Fpublisher%2Fregister"))).toBe(true);
    expect(fetcher.mock.calls.some((c) => String(c[0]).includes("next.example"))).toBe(false);
    expect(injectedHead).toContain("og:image");
    expect(injectedHead).toContain("/og/publisher-register.jpg");
    expect(injectedHead).toContain("للجهات والأفراد");
    expect(response.headers.get("X-Robots-Tag") || "").toContain("noindex");
    expect(response.headers.get("Cache-Control") || "").toContain("no-store");
    // Only the JSON lookups may be edge-cached, never the page itself.
    for (const call of put.mock.calls) expect(String((call[0] as Request).url ?? call[0])).toContain("/api/edge/");
  });
});
