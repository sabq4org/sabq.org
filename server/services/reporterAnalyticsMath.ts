export type ReporterDailyStatRow = {
  date: string;
  views: number;
  likes: number;
  comments: number;
};

export type ReporterDailySummary = {
  dailyStats: ReporterDailyStatRow[];
  comparison: {
    viewsThisMonth: number;
    viewsLastMonth: number;
    likesThisMonth: number;
    likesLastMonth: number;
  };
};

export function reporterAnalyticsDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** يحوّل قراءة زمنية واحدة إلى السلسلة اليومية ومقارنة الشهرين. */
export function summarizeReporterDailyStats(
  rows: ReporterDailyStatRow[],
  now: Date,
): ReporterDailySummary {
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
  const thirtyDaysAgoKey = reporterAnalyticsDateKey(thirtyDaysAgo);
  const thisMonthKey = reporterAnalyticsDateKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  const lastMonthKey = reporterAnalyticsDateKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));

  const comparison = {
    viewsThisMonth: 0,
    viewsLastMonth: 0,
    likesThisMonth: 0,
    likesLastMonth: 0,
  };

  for (const row of rows) {
    if (row.date >= thisMonthKey) {
      comparison.viewsThisMonth += row.views || 0;
      comparison.likesThisMonth += row.likes || 0;
    } else if (row.date >= lastMonthKey) {
      comparison.viewsLastMonth += row.views || 0;
      comparison.likesLastMonth += row.likes || 0;
    }
  }

  return {
    dailyStats: rows
      .filter((row) => row.date >= thirtyDaysAgoKey)
      .map((row) => ({
        date: row.date,
        views: row.views || 0,
        likes: row.likes || 0,
        comments: row.comments || 0,
      })),
    comparison,
  };
}
