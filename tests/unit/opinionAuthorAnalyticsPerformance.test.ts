import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const routes = readFileSync(resolve(__dirname, "../..", "server/routes.ts"), "utf8");
const routeStart = routes.indexOf('app.get("/api/opinion-author/analytics"');
const routeEnd = routes.indexOf('\n  // «ترتيبك بين المراسلين/الكتّاب»', routeStart);
const route = routes.slice(routeStart, routeEnd);

describe("opinion author analytics article read", () => {
  it("uses the minimal article projection required by the response contract", () => {
    expect(routeStart).toBeGreaterThan(-1);
    expect(routeEnd).toBeGreaterThan(routeStart);

    const projectedFields = [
      "id",
      "title",
      "status",
      "reviewStatus",
      "reviewNotes",
      "reviewedAt",
      "scheduledAt",
      "views",
      "publishedAt",
      "createdAt",
      "updatedAt",
    ];

    for (const field of projectedFields) {
      expect(route).toContain(`${field}: articles.${field}`);
    }

    expect(route).not.toMatch(/\.select\(\)\s*\.from\(articles\)/);
    expect(route).not.toContain("articles.content");
    expect(route).not.toContain("content: articles.content");
  });

  it("keeps the article response fields backed by the projection", () => {
    const responseFields = [
      "id",
      "title",
      "status",
      "reviewStatus",
      "reviewNotes",
      "reviewedAt",
      "scheduledAt",
      "views",
      "publishedAt",
      "createdAt",
      "updatedAt",
    ];

    const articleResponse = route.slice(route.indexOf("articles: sortedArticles.map"));
    for (const field of responseFields) {
      expect(articleResponse).toMatch(new RegExp(`\\b${field}: a\\.${field}\\b`));
    }
  });
});
