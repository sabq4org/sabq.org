import React, { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";
import { LocalizedEditionPage } from "../../web-next/components/LocalizedEditionPage";
import type { EditionBundle } from "../../web-next/lib/seoBundle";

vi.mock("../../web-next/components/SiteHeader", () => ({ SiteHeader: () => createElement("header") }));
vi.mock("../../web-next/components/SiteFooter", () => ({ SiteFooter: () => createElement("footer") }));
vi.mock("../../web-next/components/ArticleCard", () => ({
  ArticleCard: ({ item }: { item: { href: string; title: string } }) => createElement("a", { href: item.href }, item.title),
}));

function bundle(lang: "en" | "ur", count: number, category = false): EditionBundle {
  return {
    lang,
    name: lang === "en" ? "World" : "دنیا",
    title: lang === "en" ? "Sabq News" : "سبق نیوز",
    description: "Description",
    canonical: `https://sabq.org/${lang}${category ? "/category/world" : ""}`,
    sections: [{ href: `/${lang}/category/world`, title: lang === "en" ? "World" : "دنیا" }],
    pagination: category ? { page: 1, limit: count, previousHref: null, nextHref: `/${lang}/category/world?page=2`, hasMore: true } : null,
    articles: Array.from({ length: count }, (_, index) => ({
      id: `${lang}-${index}`, slug: `story-${index}`, englishSlug: `story-${index}`,
      href: `/${lang}/article/story-${index}`, title: `${lang} story ${index}`, excerpt: "",
      imageUrl: null, publishedAt: null, newsType: null, category: null, categoryColor: null, views: 0,
    })),
  };
}

describe("localized SSR listing render", () => {
  it("renders all 60 English home links in LTR", () => {
    const html = renderToStaticMarkup(createElement(LocalizedEditionPage, { bundle: bundle("en", 60), lang: "en" }));
    expect(html).toContain('<div lang="en" dir="ltr">');
    expect((html.match(/href="\/en\/article\//g) || []).length).toBe(60);
  });

  it("renders a visible Urdu category H1, 40 links, and next page", () => {
    const html = renderToStaticMarkup(createElement(LocalizedEditionPage, { bundle: bundle("ur", 40, true), lang: "ur" }));
    expect(html).toContain('<div lang="ur" dir="rtl">');
    expect(html).toContain("<h1");
    expect(html).toContain("دنیا");
    expect((html.match(/href="\/ur\/article\//g) || []).length).toBe(40);
    expect(html).toContain('href="/ur/category/world?page=2"');
    expect(html).toContain('rel="next"');
  });
});
