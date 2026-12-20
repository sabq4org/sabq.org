import { describe, expect, it } from "vitest";
import { summarizeReporterDailyStats } from "../../server/services/reporterAnalyticsMath";

describe("summarizeReporterDailyStats", () => {
  it("derives the 30-day series and current/previous month totals from one read", () => {
    const result = summarizeReporterDailyStats(
      [
        { date: "2026-10-31", views: 99, likes: 9, comments: 1 },
        { date: "2026-11-01", views: 10, likes: 1, comments: 2 },
        { date: "2026-11-19", views: 20, likes: 2, comments: 3 },
        { date: "2026-11-20", views: 30, likes: 3, comments: 4 },
        { date: "2026-12-01", views: 40, likes: 4, comments: 5 },
        { date: "2026-12-20", views: 50, likes: 5, comments: 6 },
      ],
      new Date("2026-12-20T12:00:00.000Z"),
    );

    expect(result.dailyStats).toEqual([
      { date: "2026-11-20", views: 30, likes: 3, comments: 4 },
      { date: "2026-12-01", views: 40, likes: 4, comments: 5 },
      { date: "2026-12-20", views: 50, likes: 5, comments: 6 },
    ]);
    expect(result.comparison).toEqual({
      viewsThisMonth: 90,
      viewsLastMonth: 60,
      likesThisMonth: 9,
      likesLastMonth: 6,
    });
  });

  it("normalizes nullable aggregate values to zero", () => {
    const result = summarizeReporterDailyStats(
      [{ date: "2026-12-20", views: 0, likes: 0, comments: 0 }],
      new Date("2026-12-20T12:00:00.000Z"),
    );

    expect(result.dailyStats[0]).toEqual({ date: "2026-12-20", views: 0, likes: 0, comments: 0 });
    expect(result.comparison.viewsThisMonth).toBe(0);
  });
});
