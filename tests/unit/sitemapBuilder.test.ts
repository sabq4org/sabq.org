import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));

import {
  formatCategoriesSitemapXml,
  formatSitemapIndexXml,
  formatStaticSitemapXml,
} from "../../server/services/sitemapBuilderService";

describe("sitemapBuilderService (trilingual sitemaps)", () => {
  it("stamps per-bucket lastmod independently per locale in /sitemap.xml", () => {
    const arBuckets = new Map<number, string>([[1, "2026-11-30T10:00:00.000Z"]]);
    const enBuckets = new Map<number, string>([[2, "2026-11-28T08:00:00.000Z"]]);
    const urBuckets = new Map<number, string>([[1, "2026-11-25T06:00:00.000Z"]]);

    const xml = formatSitemapIndexXml(
      {
        categories: "2026-11-30T10:00:00.000Z",
        news: "2026-11-30T10:00:00.000Z",
        arBuckets,
        enBuckets,
        urBuckets,
      },
      "https://sabq.org",
      { ar: 2, en: 2, ur: 2 },
    );

    expect(xml).toContain(
      "<sitemap><loc>https://sabq.org/sitemap-articles-1.xml</loc><lastmod>2026-11-30T10:00:00.000Z</lastmod></sitemap>",
    );
    // Bucket 2 has no timestamp → must NOT inherit Arabic bucket 1's timestamp
    expect(xml).toContain(
      "<sitemap><loc>https://sabq.org/sitemap-articles-2.xml</loc></sitemap>",
    );
    expect(xml).toContain(
      "<sitemap><loc>https://sabq.org/sitemap-en-articles-1.xml</loc></sitemap>",
    );
    expect(xml).toContain(
      "<sitemap><loc>https://sabq.org/sitemap-en-articles-2.xml</loc><lastmod>2026-11-28T08:00:00.000Z</lastmod></sitemap>",
    );
    expect(xml).toContain(
      "<sitemap><loc>https://sabq.org/sitemap-ur-articles-1.xml</loc><lastmod>2026-11-25T06:00:00.000Z</lastmod></sitemap>",
    );
    expect(xml).toContain(
      "<sitemap><loc>https://sabq.org/sitemap-ur-articles-2.xml</loc></sitemap>",
    );
  });

  it("includes Arabic, English, and Urdu categories in /sitemap-categories.xml", () => {
    const xml = formatCategoriesSitemapXml({
      ar: ["saudi", "sports"],
      en: ["saudi-arabia", "world"],
      ur: ["saudi", "international"],
    });

    expect(xml).toContain("<loc>https://sabq.org/category/saudi</loc>");
    expect(xml).toContain("<loc>https://sabq.org/en/category/saudi-arabia</loc>");
    expect(xml).toContain("<loc>https://sabq.org/ur/category/international</loc>");
  });

  it("includes key localized and institutional pages in /sitemap-static.xml", () => {
    const xml = formatStaticSitemapXml();
    expect(xml).toContain("<loc>https://sabq.org/en</loc>");
    expect(xml).toContain("<loc>https://sabq.org/ur</loc>");
    expect(xml).toContain("<loc>https://sabq.org/ai-policy</loc>");
    expect(xml).toContain("<loc>https://sabq.org/moment-by-moment</loc>");
    expect(xml).toContain("<loc>https://sabq.org/en/categories</loc>");
    expect(xml).toContain("<loc>https://sabq.org/ur/news</loc>");
  });
});
