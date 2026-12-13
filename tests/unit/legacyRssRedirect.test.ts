import { describe, expect, it } from "vitest";
import { legacyRssRedirect, legacyRssTarget } from "../../cloudflare-worker/legacy-rss-redirect.js";

const FEEDS = "https://sabq.org/api/rss";

describe("legacy RSS redirect", () => {
  it("maps old Quintype category feeds to current category feeds", () => {
    expect(legacyRssTarget("/rss/" + encodeURIComponent("رياضة"), "")).toBe(`${FEEDS}/articles/category/sports`);
    expect(legacyRssTarget("/rss/" + encodeURIComponent("أخبار-العالم"), "")).toBe(`${FEEDS}/articles/category/world`);
    expect(legacyRssTarget("/rss/" + encodeURIComponent("مقالات"), "")).toBe(`${FEEDS}/opinion`);
    expect(legacyRssTarget("/rss/" + encodeURIComponent("المملكة") + ".xml", "")).toBe(`${FEEDS}/articles/category/saudi`);
    expect(legacyRssTarget("/rss/unknown-section", "")).toBe(`${FEEDS}/articles`);
  });

  it("keeps the /rss page for browsers and sends feed readers to the main feed", () => {
    expect(legacyRssTarget("/rss", "text/html,application/xhtml+xml")).toBeNull();
    expect(legacyRssTarget("/rss", "application/rss+xml")).toBe(`${FEEDS}/articles`);
    expect(legacyRssTarget("/rss/", "*/*")).toBe(`${FEEDS}/articles`);
  });

  it("leaves unrelated paths alone", () => {
    expect(legacyRssTarget("/rssx", "")).toBeNull();
    expect(legacyRssTarget("/api/rss/articles", "")).toBeNull();
    expect(legacyRssTarget("/article/x", "")).toBeNull();
  });

  it("answers 301 for GET/HEAD only, with a private cache on the shared /rss path", () => {
    const res = legacyRssRedirect(new Request("https://sabq.org/rss/" + encodeURIComponent("رياضة")));
    expect(res?.status).toBe(301);
    expect(res?.headers.get("location")).toBe(`${FEEDS}/articles/category/sports`);
    expect(res?.headers.get("cache-control")).toContain("public");

    const root = legacyRssRedirect(new Request("https://sabq.org/rss", { headers: { accept: "application/xml" } }));
    expect(root?.status).toBe(301);
    expect(root?.headers.get("cache-control")).toContain("private");
    expect(root?.headers.get("vary")).toContain("Accept");

    expect(legacyRssRedirect(new Request("https://sabq.org/rss/x", { method: "POST" }))).toBeNull();
  });
});
