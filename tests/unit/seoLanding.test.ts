import { describe, expect, it } from "vitest";
import { isNoindexPrefix } from "../../functions/_middleware.js";
import { isNoindexPath } from "../../server/utils/noindexPaths";
import { editionHeroStories } from "../../shared/editionHero";
import { buildArticleAuthorPerson } from "../../server/utils/creatorSchema";

describe("SEO landing and byline consistency", () => {
  it.each(["/publishers", "/advertise"])("keeps %s public", path => {
    expect(isNoindexPath(path)).toBe(false);
    expect(isNoindexPrefix(path)).toBe(false);
  });
  it.each(["/publisher/register", "/advertise/create", "/advertise/payment/callback", "/advertise/dashboard"])("excludes %s", path => {
    expect(isNoindexPath(path)).toBe(true);
    expect(isNoindexPrefix(path)).toBe(true);
  });
  it("preserves distinct fallback rules for English and Urdu", () => {
    const now = Date.UTC(2026, 11, 12);
    const newest = { isFeatured: false, publishedAt: new Date(now) };
    const old = { isFeatured: true, publishedAt: new Date(0) };
    const current = { isFeatured: true, publishedAt: new Date(now - 86400000) };
    expect(editionHeroStories([newest, old], "en", now)).toEqual([old]);
    expect(editionHeroStories([newest, old], "ur", now)).toEqual([newest]);
    for (const lang of ["en", "ur"] as const) {
      expect(editionHeroStories([newest, old, current], lang, now)).toEqual([current]);
      expect(editionHeroStories([], lang, now)).toEqual([]);
      expect(editionHeroStories([...Array(20).fill(newest), current], lang, now)).toEqual([newest]);
    }
  });
  it("cleans the public author name before encoding it, without using a member ID", () => {
    const byline = buildArticleAuthorPerson("https://sabq.org", {
      reporterName: "   ", editorName: " كاتب    الخبر  ", authorId: "id",
    });
    expect(byline.url).toBe("https://sabq.org/author/" + encodeURIComponent("كاتب الخبر"));
    expect(byline.name).toBe("كاتب الخبر");
  });
});
