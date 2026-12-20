import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: { select: vi.fn() } }));

import { db } from "../../server/db";
import { getReporterAnalytics } from "../../server/services/reporterAnalyticsService";

function queryResult<T>(value: T) {
  const query: Record<string, unknown> = {};
  for (const method of ["from", "innerJoin", "where", "groupBy", "orderBy", "limit"]) {
    query[method] = vi.fn(() => query);
  }
  query.then = (resolve: (result: T) => unknown, reject: (error: unknown) => unknown) =>
    Promise.resolve(value).then(resolve, reject);
  return query;
}

describe("getReporterAnalytics query plan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reuses per-article aggregates and reads daily stats once", async () => {
    const now = new Date("2026-12-20T12:00:00.000Z");
    const article = {
      id: "article-1",
      title: "خبر اختباري",
      status: "published",
      reviewStatus: null,
      reviewNotes: null,
      reviewedAt: null,
      views: 100,
      publishedAt: new Date("2026-12-18T10:00:00.000Z"),
      createdAt: new Date("2026-12-17T10:00:00.000Z"),
      updatedAt: new Date("2026-12-18T10:00:00.000Z"),
    };
    const results = [
      [article],
      [{ articleId: article.id, count: 2 }],
      [{ articleId: article.id, count: 3 }],
      [{ articleId: article.id, count: 1 }],
      [{ date: "2026-12-18", views: 20, likes: 2, comments: 3 }],
      [{ count: 4 }],
      [{ date: "2026-12-18", count: 1 }],
      [{ content: "تعليق", userName: "قارئ", articleTitle: article.title, articleId: article.id }],
    ];

    (db.select as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const next = results.shift();
      if (!next) throw new Error("Unexpected extra database read");
      return queryResult(next);
    });

    const response = await getReporterAnalytics("reporter-1", now);

    expect(db.select).toHaveBeenCalledTimes(8);
    expect(results).toHaveLength(0);
    expect(response).toMatchObject({
      totalArticles: 1,
      publishedArticles: 1,
      totalViews: 100,
      totalLikes: 2,
      totalComments: 3,
      totalBookmarks: 1,
      comparison: {
        viewsThisMonth: 20,
        viewsLastMonth: 0,
        likesThisMonth: 2,
        likesLastMonth: 0,
      },
      followers: { count: 4, dailyGrowth: [{ date: "2026-12-18", count: 1 }] },
      publishingActivity: { thisWeekCount: 0, thisMonthCount: 1 },
    });
    expect(response.articles[0]).toMatchObject({ likes: 2, comments: 3, bookmarks: 1 });
    expect(response.topArticles[0]).toMatchObject({ likes: 2, comments: 3, bookmarks: 1 });
  });
});
