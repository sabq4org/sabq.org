import { afterEach, describe, expect, it, vi } from "vitest";
import { readLocalizedPage } from "../../web-next/lib/localizedPage";
import { getEditionBundle, localizedEditionArticleHref } from "../../web-next/lib/seoBundle";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("localized SSR edition bundle", () => {
  it("builds a localized canonical article link from englishSlug", () => {
    expect(localizedEditionArticleHref({ slug: "عربي", englishSlug: "english-story" }, "en"))
      .toBe("/en/article/english-story");
    expect(localizedEditionArticleHref({ slug: "urdu-story", englishSlug: null }, "ur"))
      .toBe("/ur/article/urdu-story");
  });

  it("requests home without category/page and normalizes localized links", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe("https://api.sabq.org/api/edge/edition-bundle?lang=en");
      return new Response(JSON.stringify({
        lang: "en", name: "Sabq News", title: "Latest", description: "News",
        canonical: "https://sabq.org/en", sections: [], pagination: null,
        articles: [{ id: "1", slug: "legacy", englishSlug: "story", title: "Story", views: 4 }],
      }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const bundle = await getEditionBundle("en");
    expect(bundle?.articles[0].href).toBe("/en/article/story");
    expect(bundle?.pagination).toBeNull();
  });

  it("includes category and page only for a later category page", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe("https://api.sabq.org/api/edge/edition-bundle?lang=ur&category=world&page=2");
      return new Response(JSON.stringify({
        lang: "ur", name: "دنیا", title: "دنیا", description: "", canonical: "https://sabq.org/ur/category/world",
        sections: [], articles: [], pagination: { page: 2, limit: 40, previousHref: "/ur/category/world", nextHref: null, hasMore: false },
      }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const bundle = await getEditionBundle("ur", { category: "world", page: 2 });
    expect(bundle?.pagination?.previousHref).toBe("/ur/category/world");
  });

  it("treats a real 404 as missing and rejects invalid page values", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("missing", { status: 404 })));
    await expect(getEditionBundle("en", { category: "missing" })).resolves.toBeNull();
    expect(readLocalizedPage(undefined)).toBe(1);
    expect(readLocalizedPage("0")).toBeNull();
    expect(readLocalizedPage("1.5")).toBeNull();
    expect(readLocalizedPage("10001")).toBeNull();
  });

  it("rejects malformed identity and does not turn a 5xx into an empty page", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("malformed")) {
        return new Response(JSON.stringify({ lang: "en", articles: [], sections: [], pagination: null }), { status: 200 });
      }
      return new Response("upstream failure", { status: 503 });
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(getEditionBundle("en", { category: "malformed" })).rejects.toThrow("malformed identity");
    await expect(getEditionBundle("en", { category: "upstream-failure" })).rejects.toThrow("503");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
