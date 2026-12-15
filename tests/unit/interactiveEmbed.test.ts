import { describe, expect, it } from "vitest";
import {
  clampInteractiveHeight,
  interactiveAbsoluteUrl,
  isAllowedArticleIframeSrc,
  normalizeInteractiveUrl,
} from "@shared/interactiveEmbed";
import { readEmbedHeightMessage, sanitizeArticleBodyHtml, INTERACTIVE_EMBED_ATTRS } from "@/lib/articleEmbeds";
import { sanitizeArticleHtml } from "../../server/utils/sanitizeHtml";

// نفس إعداد صفحة المقال (ArticleDetail) مختصرًا لما يخص الإطارات.
const PAGE_CONFIG = {
  ADD_TAGS: ["iframe", "blockquote", "img", "figure", "figcaption"],
  ADD_ATTR: [
    "allow", "allowfullscreen", "frameborder", "scrolling", "src",
    "data-video-embed", "data-url", "data-embed-url", ...INTERACTIVE_EMBED_ATTRS,
    "class", "loading", "width", "height", "style", "target", "rel",
  ],
};

const EDITOR_BLOCK =
  '<div data-interactive-embed="" data-url="/interactive/riyadh-metro-students" data-height="1800" class="interactive-embed-wrapper my-4">' +
  '<iframe src="/interactive/riyadh-metro-students" title="خريطة" width="100%" height="1800" loading="lazy" frameborder="0" style="width: 100%; height: 1800px; border: 0; display: block;"></iframe>' +
  '<a class="interactive-embed-fallback" href="https://sabq.org/interactive/riyadh-metro-students" target="_blank" rel="noopener">استعرض المحتوى التفاعلي</a>' +
  "</div>";

describe("normalizeInteractiveUrl", () => {
  it.each([
    ["https://sabq.org/interactive/riyadh-metro-students", "/interactive/riyadh-metro-students"],
    ["https://www.sabq.org/interactive/riyadh-metro-students", "/interactive/riyadh-metro-students"],
    ["  https://SABQ.org/interactive/riyadh-metro-students.html  ", "/interactive/riyadh-metro-students.html"],
    ["/interactive/riyadh-metro-students", "/interactive/riyadh-metro-students"],
    ["https://sabq.org/interactive/map?lang=ar#top", "/interactive/map?lang=ar#top"],
  ])("accepts %s", (input, expected) => {
    expect(normalizeInteractiveUrl(input)).toBe(expected);
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "https://evil.com/interactive/x",
    "https://sabq.org.evil.com/interactive/x",
    "https://evil.com/?https://sabq.org/interactive/x",
    "https://sabq.org@evil.com/interactive/x",
    "https://user:pw@sabq.org/interactive/x",
    "//evil.com/interactive/x",
    "//sabq.org/interactive/x",
    "http://sabq.org/interactive/x",
    "https://sabq.org:8443/interactive/x",
    "https://sabq.org/interactive/",
    "https://sabq.org/interactive",
    "https://sabq.org/article/x",
    "https://sabq.org/interactive/../dashboard",
    "/interactive/%2e%2e/dashboard",
    "/interactive/a b",
    "/\\evil.com/interactive/x",
    "interactive/x",
    "",
    null,
    undefined,
    42,
  ])("rejects %s", (input) => {
    expect(normalizeInteractiveUrl(input as unknown)).toBeNull();
  });

  it("builds the absolute link for crawlers and apps", () => {
    expect(interactiveAbsoluteUrl("/interactive/riyadh-metro-students")).toBe(
      "https://sabq.org/interactive/riyadh-metro-students",
    );
    expect(interactiveAbsoluteUrl("https://evil.com/interactive/x")).toBeNull();
  });

  it("clamps heights", () => {
    expect(clampInteractiveHeight(undefined)).toBe(1800);
    expect(clampInteractiveHeight("abc")).toBe(1800);
    expect(clampInteractiveHeight(50)).toBe(200);
    expect(clampInteractiveHeight(999999)).toBe(20000);
    expect(clampInteractiveHeight("2400")).toBe(2400);
  });
});

describe("isAllowedArticleIframeSrc", () => {
  it.each([
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "//www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    "https://geo.dailymotion.com/player.html?video=x8abc",
    "https://player.vimeo.com/video/123",
    "/interactive/riyadh-metro-students",
    "https://sabq.org/interactive/riyadh-metro-students",
  ])("allows %s", (src) => {
    expect(isAllowedArticleIframeSrc(src)).toBe(true);
  });

  it.each([
    "https://evil.com/embed",
    "https://www.youtube.com.evil.com/embed/x",
    "https://sabq.org/dashboard",
    "/dashboard",
    "javascript:alert(1)",
    "data:text/html,hi",
    "",
    null,
  ])("blocks %s", (src) => {
    expect(isAllowedArticleIframeSrc(src as unknown)).toBe(false);
  });
});

describe("sanitizeArticleBodyHtml (iframe guard on the reader pages)", () => {
  it("keeps the interactive block with a same-origin src and its height", () => {
    const out = sanitizeArticleBodyHtml(EDITOR_BLOCK, PAGE_CONFIG);
    expect(out).toContain("data-interactive-embed");
    expect(out).toContain('data-height="1800"');
    expect(out).toContain('src="/interactive/riyadh-metro-students"');
    expect(out).toContain("height: 1800px");
  });

  it("rewrites an absolute sabq.org interactive src to a relative path", () => {
    const out = sanitizeArticleBodyHtml(
      '<div data-interactive-embed="" data-url="/interactive/x" data-height="900"><iframe src="https://sabq.org/interactive/x"></iframe></div>',
      PAGE_CONFIG,
    );
    expect(out).toContain('src="/interactive/x"');
    expect(out).toContain("height: 900px");
  });

  it("keeps YouTube / Dailymotion video embeds", () => {
    const yt = '<div data-video-embed=""><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe></div>';
    expect(sanitizeArticleBodyHtml(yt, PAGE_CONFIG)).toContain("youtube.com/embed/dQw4w9WgXcQ");
    const dm = '<iframe src="https://geo.dailymotion.com/player.html?video=x8abc"></iframe>';
    expect(sanitizeArticleBodyHtml(dm, PAGE_CONFIG)).toContain("geo.dailymotion.com");
  });

  it.each([
    '<iframe src="https://evil.com/phish"></iframe>',
    '<div data-interactive-embed="" data-url="/interactive/x"><iframe src="https://sabq.org.evil.com/interactive/x"></iframe></div>',
    '<iframe src="//evil.com/interactive/x"></iframe>',
    '<iframe src="javascript:alert(1)"></iframe>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    "<iframe></iframe>",
  ])("drops a foreign iframe: %s", (html) => {
    const out = sanitizeArticleBodyHtml(`<p>قبل</p>${html}<p>بعد</p>`, PAGE_CONFIG);
    expect(out).not.toContain("<iframe");
    expect(out).toContain("قبل");
    expect(out).toContain("بعد");
  });

  it("does not leak the hook into later DOMPurify calls", async () => {
    sanitizeArticleBodyHtml(EDITOR_BLOCK, PAGE_CONFIG);
    const { default: DOMPurify } = await import("isomorphic-dompurify");
    const out = DOMPurify.sanitize('<iframe src="https://evil.com/x"></iframe>', { ADD_TAGS: ["iframe"] });
    expect(out).toContain("evil.com");
  });
});

describe("readEmbedHeightMessage", () => {
  const origin = "https://sabq.org";
  it("accepts a same-origin numeric height", () => {
    expect(readEmbedHeightMessage({ origin, data: { sabqEmbedHeight: 2310.4 } }, origin)).toBe(2310);
  });
  it.each([
    [{ origin: "https://evil.com", data: { sabqEmbedHeight: 500 } }],
    [{ origin: "https://sabq.org.evil.com", data: { sabqEmbedHeight: 500 } }],
    [{ origin, data: { sabqEmbedHeight: "500" } }],
    [{ origin, data: { sabqEmbedHeight: -1 } }],
    [{ origin, data: "sabqEmbedHeight" }],
    [{ origin, data: null }],
  ])("ignores %j", (event) => {
    expect(readEmbedHeightMessage(event as any, origin)).toBeNull();
  });
});

describe("server sanitizeArticleHtml (SSR / crawlers)", () => {
  it("turns the interactive block into a text link and never keeps the iframe", () => {
    const out = sanitizeArticleHtml(`<p>متن</p>${EDITOR_BLOCK}`);
    expect(out).not.toContain("<iframe");
    expect(out).toContain('href="https://sabq.org/interactive/riyadh-metro-students"');
    expect(out).toContain("استعرض المحتوى التفاعلي");
    expect(out).not.toContain("data-url");
  });

  it("rebuilds the link when the block was saved without one", () => {
    const out = sanitizeArticleHtml(
      '<div data-interactive-embed="" data-url="/interactive/map"><iframe src="/interactive/map"></iframe></div>',
    );
    expect(out).toContain('href="https://sabq.org/interactive/map"');
  });

  it("drops a block whose data-url is not a sabq interactive page", () => {
    const out = sanitizeArticleHtml(
      '<p>a</p><div data-interactive-embed="" data-url="https://evil.com/interactive/x"><a href="https://evil.com">x</a></div>',
    );
    expect(out).not.toContain("evil.com");
    expect(out).toContain("<p>a</p>");
  });

  it("strips data-url from video blocks", () => {
    const out = sanitizeArticleHtml('<div data-video-embed="" data-url="https://youtu.be/x"><p>v</p></div>');
    expect(out).not.toContain("data-url");
  });
});
