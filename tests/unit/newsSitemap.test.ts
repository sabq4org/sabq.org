import express from "express";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
import { createNewsSitemapHandler, registerNewsSitemapRoutes } from "../../server/routes/newsSitemap";
import { clearNewsSitemapMemoryCache } from "../../server/services/newsSitemapMemoryCache";
import {
  buildNewsSitemapXml,
  NEWS_PUBLICATION_NAME,
  NEWS_SITEMAP_MAX_URLS,
  NEWS_SITEMAP_PATHS,
  newsSitemapLangForPath,
  type NewsSitemapEntry,
  type NewsSitemapLang,
} from "../../server/utils/newsSitemap";

const entry = (over: Partial<NewsSitemapEntry> = {}): NewsSitemapEntry => ({
  slug: "abc123",
  englishSlug: null,
  title: "Title",
  publishedAt: new Date("2026-12-12T05:00:00Z"),
  ...over,
});

const names = (xml: string) => [...xml.matchAll(/<news:name>([^<]*)<\/news:name>/g)].map((m) => m[1]);
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

describe("buildNewsSitemapXml", () => {
  it("uses one publication name for every language, with that language's code and path", () => {
    expect(NEWS_PUBLICATION_NAME).toBe("صحيفة سبق الإلكترونية");
    const cases: [NewsSitemapLang, string][] = [["ar", "/article/"], ["en", "/en/article/"], ["ur", "/ur/article/"]];
    for (const [lang, prefix] of cases) {
      const xml = buildNewsSitemapXml(lang, [entry({ englishSlug: "readable-slug" })]);
      expect(names(xml)).toEqual([NEWS_PUBLICATION_NAME]);
      expect(xml).toContain(`<news:language>${lang}</news:language>`);
      expect(locs(xml)).toEqual([`https://sabq.org${prefix}readable-slug`]);
    }
  });

  it("keeps the format: namespaces, ISO date, escaped title, slug fallback", () => {
    const xml = buildNewsSitemapXml("ar", [entry({ title: 'A & B <"c">', slug: "خبر" })]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">')).toBe(true);
    expect(xml).toContain("<news:publication_date>2026-12-12T05:00:00.000Z</news:publication_date>");
    expect(xml).toContain("<news:title>A &amp; B &lt;&quot;c&quot;&gt;</news:title>");
    expect(locs(xml)).toEqual([`https://sabq.org/article/${encodeURIComponent("خبر")}`]);
    expect(xml.endsWith("</urlset>")).toBe(true);
  });

  it("skips rows without a slug or title and caps at 1000 URLs", () => {
    const xml = buildNewsSitemapXml("en", [entry({ slug: null }), entry({ title: "" })]);
    expect(locs(xml)).toEqual([]);
    const many = Array.from({ length: NEWS_SITEMAP_MAX_URLS + 5 }, (_, i) => entry({ slug: `s${i}` }));
    expect(locs(buildNewsSitemapXml("ar", many))).toHaveLength(NEWS_SITEMAP_MAX_URLS);
  });

  it("maps each path to one language; the Arabic sitemap keeps its old URL", () => {
    expect(NEWS_SITEMAP_PATHS).toEqual({ ar: "/sitemap-news.xml", en: "/sitemap-news-en.xml", ur: "/sitemap-news-ur.xml" });
    expect(newsSitemapLangForPath("/sitemap-news.xml")).toBe("ar");
    expect(newsSitemapLangForPath("/sitemap-news-ur.xml")).toBe("ur");
    expect(newsSitemapLangForPath("/sitemap-news-fr.xml")).toBeNull();
  });
});

describe("news sitemap routes", () => {
  let server: Server | undefined;
  afterEach(() => { server?.close(); server = undefined; clearNewsSitemapMemoryCache(); });

  async function listen(app: express.Express): Promise<string> {
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("missing server address");
    return `http://127.0.0.1:${address.port}`;
  }

  it("serves each language from its own path, cached per language until cleared", async () => {
    const fetchEntries = vi.fn(async (lang: NewsSitemapLang) => [entry({ slug: `${lang}-1` })]);
    const app = express();
    for (const lang of ["ar", "en", "ur"] as const) app.get(NEWS_SITEMAP_PATHS[lang], createNewsSitemapHandler(lang, fetchEntries));
    const base = await listen(app);

    const ar = await fetch(`${base}/sitemap-news.xml`);
    expect(ar.status).toBe(200);
    expect(ar.headers.get("content-type")).toContain("application/xml");
    expect(ar.headers.get("cache-control")).toBe("public, max-age=180, s-maxage=180");
    expect(locs(await ar.text())).toEqual(["https://sabq.org/article/ar-1"]);
    expect(locs(await (await fetch(`${base}/sitemap-news-en.xml`)).text())).toEqual(["https://sabq.org/en/article/en-1"]);
    expect(locs(await (await fetch(`${base}/sitemap-news-ur.xml`)).text())).toEqual(["https://sabq.org/ur/article/ur-1"]);
    expect(fetchEntries.mock.calls.map((c) => c[0])).toEqual(["ar", "en", "ur"]);

    await fetch(`${base}/sitemap-news-en.xml`);
    expect(fetchEntries).toHaveBeenCalledTimes(3);
    clearNewsSitemapMemoryCache();
    await fetch(`${base}/sitemap-news-en.xml`);
    expect(fetchEntries).toHaveBeenCalledTimes(4);
  });

  it("answers 500 when the read fails, without caching", async () => {
    const fetchEntries = vi.fn(async () => { throw new Error("db down"); });
    const app = express();
    app.get("/sitemap-news.xml", createNewsSitemapHandler("ar", fetchEntries));
    const base = await listen(app);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await fetch(`${base}/sitemap-news.xml`)).status).toBe(500);
    expect((await fetch(`${base}/sitemap-news.xml`)).status).toBe(500);
    expect(fetchEntries).toHaveBeenCalledTimes(2);
  });

  it("registers the three paths", () => {
    const get = vi.fn();
    registerNewsSitemapRoutes({ get } as unknown as express.Express);
    expect(get.mock.calls.map((c) => c[0])).toEqual(["/sitemap-news.xml", "/sitemap-news-en.xml", "/sitemap-news-ur.xml"]);
  });
});
