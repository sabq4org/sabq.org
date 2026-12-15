import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  selectedLimit: 0,
  selectCalls: 0,
  condition: undefined as unknown,
}));

vi.mock("../../server/db", () => ({
  get db() {
    return {
      select: () => {
        state.selectCalls += 1;
        const query = {
          from: () => query,
          leftJoin: () => query,
          where: (condition: unknown) => { state.condition = condition; return query; },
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
      section: { slug: "local", path: "local", name: "محليات", url: "https://sabq.org/category/local" },
      breaking: true,
    });
  });

  it("keeps the AI-facing article body empty and caps the summary at 100 words", async () => {
    state.rows = [row({ excerpt: `<p>${Array.from({ length: 140 }, (_, i) => `كلمة${i}`).join(" ")}</p>` })];
    const article = await getArticle({ lang: "en", slug: "canonical-slug" });

    expect(article).not.toHaveProperty("body");
    expect(article?.author).toBe("Ahmad Editor");
    expect(article?.markdownUrl).toBe("https://sabq.org/en/md/articles/2025/12/canonical-slug.md");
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
      { slug: "local", englishSlug: "CWtMvGT", name: "محليات" },
      { slug: "", englishSlug: null, name: "" },
    ];
    await expect(listSections({ lang: "ar" })).resolves.toMatchObject([{ slug: "local", path: "local", name: "محليات", nameEn: "محليات", url: "https://sabq.org/category/local" }]);
  });
  it("resolves category metadata for search and escapes literal wildcards", async () => {
    state.rows = [row({ id: "story-id", categorySlug: "saudi", categoryEnglishSlug: "CWtMvGT", categoryName: "محليات", categoryNameEn: "Saudi" })];
    const items = await listNews({ lang: "ar", limit: 10, q: "%%%" });
    expect(items[0]).toMatchObject({ id: "story-id", section: { slug: "saudi", name: "محليات", nameEn: "Saudi" } });
    const query = new PgDialect().sqlToQuery(state.condition as Parameters<PgDialect["sqlToQuery"]>[0]);
    expect(query.sql).toContain('"articles"."excerpt"');
    expect(query.params).toContain("%\\%\\%\\%%");
  });

  it("includes a cleaned body by default and drops it only for include_body=false or the kill switch", async () => {
    const original = process.env.PUBLIC_MCP_FULL_BODY;
    try {
      state.rows = [row({ content: '<p>خبر منشور</p><script>alert(1)<\/script><p>اقرأ أيضاً: إعلان</p><h2>عنوان فرعي</h2><p>تفاصيل الخبر</p>' })];
      delete process.env.PUBLIC_MCP_FULL_BODY;
      const result = await getArticle({ lang: "ar", slug: "canonical-slug" });
      expect(result?.body).toContain("تفاصيل الخبر");
      expect(result?.body).toContain("## عنوان فرعي");
      expect(result?.body).not.toMatch(/script|alert|اقرأ/);
      expect(result?.wordCount).toBeGreaterThan(0);
      expect(await getArticle({ lang: "ar", slug: "canonical-slug", include_body: false })).not.toHaveProperty("body");
      process.env.PUBLIC_MCP_FULL_BODY = "true";
      expect(await getArticle({ lang: "ar", slug: "canonical-slug" })).toHaveProperty("body");
      process.env.PUBLIC_MCP_FULL_BODY = "false";
      expect(await getArticle({ lang: "ar", slug: "canonical-slug" })).not.toHaveProperty("body");
    } finally {
      if (original === undefined) delete process.env.PUBLIC_MCP_FULL_BODY; else process.env.PUBLIC_MCP_FULL_BODY = original;
    }
  });

  it("never adds the body to list or search results", async () => {
    delete process.env.PUBLIC_MCP_FULL_BODY;
    state.rows = [row({ content: "<p>متن كامل</p>" })];
    const items = await listNews({ lang: "ar", limit: 5 });
    expect(items[0]).not.toHaveProperty("body");
  });

  it("lists every active English section once, even when the category join fans out", async () => {
    state.rows = [
      { slug: "saudi", name: "saudi", nameAr: "محليات", nameEn: "Saudi" },
      { slug: "saudi", name: "saudi", nameAr: "محليات", nameEn: "Saudi" },
      { slug: "world", name: "world", nameAr: "العالم", nameEn: "World" },
      { slug: "business", name: "business", nameAr: null, nameEn: null },
      { slug: "sports", name: "sports", nameAr: "رياضة", nameEn: "Sports" },
      { slug: "tourism", name: "tourism", nameAr: "سياحة", nameEn: "Tourism" },
    ];
    const sections = await listSections({ lang: "en" });
    expect(sections.map(item => item.slug)).toEqual(["saudi", "world", "business", "sports", "tourism"]);
    expect(sections[0]).toMatchObject({ path: "saudi", name: "محليات", nameEn: "Saudi", url: "https://sabq.org/en/category/saudi" });
    expect(sections[2]).toMatchObject({ name: "business", nameEn: "business" });
  });

});
