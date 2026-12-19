import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  purgeUrlsMock,
  purgeArticleMock,
  notifySearchEnginesMock,
  invalidateSitemapXmlCacheMock,
  clearNewsSitemapMemoryCacheMock,
  invalidatePatternMock,
} = vi.hoisted(() => ({
  purgeUrlsMock: vi.fn(async () => ({ success: true })),
  purgeArticleMock: vi.fn(async () => ({ success: true })),
  notifySearchEnginesMock: vi.fn(async () => undefined),
  invalidateSitemapXmlCacheMock: vi.fn(async () => undefined),
  clearNewsSitemapMemoryCacheMock: vi.fn(),
  invalidatePatternMock: vi.fn(),
}));

vi.mock("../../server/services/cloudflarePurge", () => ({
  purgeUrls: purgeUrlsMock,
  purgeArticle: purgeArticleMock,
}));
vi.mock("../../server/indexNow", () => ({
  notifySearchEngines: notifySearchEnginesMock,
}));
vi.mock("../../server/services/sitemapCacheService", () => ({
  invalidateSitemapXmlCache: invalidateSitemapXmlCacheMock,
}));
vi.mock("../../server/services/newsSitemapMemoryCache", () => ({
  clearNewsSitemapMemoryCache: clearNewsSitemapMemoryCacheMock,
}));
vi.mock("../../server/memoryCache", () => ({
  memoryCache: { invalidatePattern: invalidatePatternMock },
}));

import {
  applyEnBotDraftSurfaceEffects,
  enDiscoveryPurgeUrls,
} from "../../server/services/enBotDraftPublishEffects";

describe("enDiscoveryPurgeUrls", () => {
  it("includes /en hub, sitemap-news-en.xml, RSS on both origins, and the article URLs without duplicates", () => {
    const urls = enDiscoveryPurgeUrls("sample-en-story");
    expect(urls).toEqual([
      "https://sabq.org/en",
      "https://api.sabq.org/api/edge/seo-meta?path=%2Fen",
      "https://sabq.org/sitemap-news-en.xml",
      "https://api.sabq.org/sitemap-news-en.xml",
      "https://sabq.org/api/rss/en/articles",
      "https://api.sabq.org/api/rss/en/articles",
      "https://sabq.org/en/article/sample-en-story",
      "https://api.sabq.org/api/en/articles/sample-en-story",
      "https://sabq.org/api/en/articles/sample-en-story",
      "https://api.sabq.org/api/edge/seo-meta?path=%2Fen%2Farticle%2Fsample-en-story",
    ]);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("returns discovery surfaces even when slug is omitted", () => {
    const urls = enDiscoveryPurgeUrls();
    expect(urls).toContain("https://sabq.org/en");
    expect(urls).toContain("https://sabq.org/sitemap-news-en.xml");
    expect(urls).toContain("https://api.sabq.org/sitemap-news-en.xml");
    expect(urls).toContain("https://sabq.org/api/rss/en/articles");
    expect(urls).toContain("https://api.sabq.org/api/rss/en/articles");
  });
});

describe("applyEnBotDraftSurfaceEffects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("purges /en, sitemap-news-en.xml, RSS, and article URLs on publish", async () => {
    await applyEnBotDraftSurfaceEffects(
      { id: "1", slug: "short-slug", englishSlug: "readable-en-slug" },
      "publish",
    );

    expect(clearNewsSitemapMemoryCacheMock).toHaveBeenCalledTimes(1);
    expect(invalidateSitemapXmlCacheMock).toHaveBeenCalledWith(["__sitemapEnArticles", "index"]);
    expect(purgeUrlsMock).toHaveBeenCalledWith(enDiscoveryPurgeUrls("readable-en-slug"));
    expect(purgeArticleMock).toHaveBeenCalledWith("readable-en-slug");
    expect(notifySearchEnginesMock).toHaveBeenCalledWith("readable-en-slug", "en");
  });

  it("does not purge /en or sitemap-news-en.xml on content update", async () => {
    await applyEnBotDraftSurfaceEffects(
      { id: "1", slug: "short-slug", englishSlug: "readable-en-slug" },
      "update",
    );

    expect(clearNewsSitemapMemoryCacheMock).not.toHaveBeenCalled();
    expect(invalidateSitemapXmlCacheMock).not.toHaveBeenCalled();
    expect(notifySearchEnginesMock).not.toHaveBeenCalled();
    const calledUrls = (purgeUrlsMock.mock.calls[0]?.[0] ?? []) as string[];
    expect(calledUrls).not.toContain("https://sabq.org/en");
    expect(calledUrls).not.toContain("https://sabq.org/sitemap-news-en.xml");
    expect(calledUrls).toContain("https://sabq.org/en/article/readable-en-slug");
  });
});
