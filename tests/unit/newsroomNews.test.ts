import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  selectedLimit: 0,
  selectCalls: 0,
}));

vi.mock("../../server/db", () => ({
  get db() {
    return {
      select: () => {
        state.selectCalls += 1;
        const query = {
          from: () => query,
          leftJoin: () => query,
          where: () => query,
          orderBy: () => query,
          limit: async (value: number) => {
            state.selectedLimit = value;
            return state.rows;
          },
        };
        return query;
      },
    };
  },
}));

import { getArticle, listNews, listSections } from "../../server/services/newsroom/news";

const row = (overrides: Record<string, unknown> = {}) => ({
  status: "published",
  title: "خبر منشور",
  slug: "arabic-slug",
  englishSlug: "canonical-slug",
  excerpt: "ملخص الخبر",
  publishedAt: "2025-12-13T10:00:00.000Z",
  updatedAt: null,
  newsType: "breaking",
  articleType: "news",
  categorySlug: "local",
  categoryEnglishSlug: "local",
  categoryName: "محليات",
  authorFirstName: "أحمد",
  authorLastName: "المحرر",
  authorFirstNameEn: "Ahmad",
  authorLastNameEn: "Editor",
  reporterFirstName: null,
  reporterLastName: null,
  reporterFirstNameEn: null,
  reporterLastNameEn: null,
  ...overrides,
});

describe("newsroom public news data layer", () => {
  it("returns canonical localized summaries with bounded limits", async () => {
    state.rows = [row()];
    const result = await listNews({ lang: "ar", limit: 500 });

    expect(state.selectedLimit).toBe(100);
    expect(result[0]).toMatchObject({
      title: "خبر منشور",
      slug: "canonical-slug",
      url: "https://sabq.org/article/canonical-slug",
      lang: "ar",
      publishedAt: "2025-12-13T10:00:00.000Z",
      updatedAt: "2025-12-13T10:00:00.000Z",
      section: "local",
      breaking: true,
    });
  });

  it("keeps the AI-facing article body empty and caps the summary at 100 words", async () => {
    state.rows = [row({ excerpt: `<p>${Array.from({ length: 140 }, (_, i) => `كلمة${i}`).join(" ")}</p>` })];
    const article = await getArticle({ lang: "en", slug: "canonical-slug" });

    expect(article?.body).toBeNull();
    expect(article?.author).toBe("Ahmad Editor");
    expect(article?.markdownUrl).toBe("https://api.sabq.org/api/newsroom/v1/article.md?lang=en&slug=canonical-slug");
    expect(article?.summary.split(/\s+/)).toHaveLength(100);
    expect(article?.summary).not.toContain("<p>");
  });

  it("does not read an empty or withdrawn article key", async () => {
    state.selectCalls = 0;
    await expect(getArticle({ lang: "ar", slug: "" })).resolves.toBeNull();
    expect(state.selectCalls).toBe(0);
    state.rows = [];
    await expect(getArticle({ lang: "ar", slug: "withdrawn" })).resolves.toBeNull();
    state.rows = [row({ status: "archived" })];
    await expect(getArticle({ lang: "ar", slug: "withdrawn" })).resolves.toBeNull();
    state.rows = [row({ publishedAt: "2099-01-01T00:00:00.000Z" })];
    await expect(getArticle({ lang: "ar", slug: "future" })).resolves.toBeNull();
  });

  it("returns active section names with canonical Arabic slugs", async () => {
    state.rows = [
      { slug: "محليات", englishSlug: "local", name: "محليات" },
      { slug: "", englishSlug: null, name: "" },
    ];
    await expect(listSections({ lang: "ar" })).resolves.toEqual([{ slug: "local", name: "محليات" }]);
  });
});
