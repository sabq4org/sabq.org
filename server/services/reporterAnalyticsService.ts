import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import {
  articleDailyStats,
  articles,
  bookmarks,
  comments,
  reactions,
  socialFollows,
  users,
} from "@shared/schema";
import { db } from "../db";
import {
  reporterAnalyticsDateKey,
  summarizeReporterDailyStats,
  type ReporterDailyStatRow,
} from "./reporterAnalyticsMath";

const DAY_MS = 24 * 60 * 60 * 1000;

type ReporterArticle = {
  id: string;
  title: string;
  status: string;
  reviewStatus: string | null;
  reviewNotes: string | null;
  reviewedAt: Date | null;
  views: number | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
};

function reporterOwnership(userId: string) {
  return or(
    eq(articles.authorId, userId),
    eq(articles.reporterId, userId),
    eq(articles.submitterId, userId),
  );
}

function emptyReporterAnalytics(followerCount: number) {
  return {
    totalArticles: 0,
    publishedArticles: 0,
    draftArticles: 0,
    pendingArticles: 0,
    needsChangesArticles: 0,
    rejectedArticles: 0,
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
    totalBookmarks: 0,
    dailyStats: [],
    bestArticleThisWeek: null,
    comparison: { viewsThisMonth: 0, viewsLastMonth: 0, likesThisMonth: 0, likesLastMonth: 0 },
    followers: { count: followerCount, dailyGrowth: [] },
    topArticles: [],
    featuredComment: null,
    publishingActivity: {
      lastPublishedAt: null,
      daysSinceLastPublished: null,
      thisWeekCount: 0,
      thisMonthCount: 0,
    },
    articles: [],
  };
}

async function listReporterAnalyticsArticles(userId: string): Promise<ReporterArticle[]> {
  return db
    .select({
      id: articles.id,
      title: articles.title,
      status: articles.status,
      reviewStatus: articles.reviewStatus,
      reviewNotes: articles.reviewNotes,
      reviewedAt: articles.reviewedAt,
      views: articles.views,
      publishedAt: articles.publishedAt,
      createdAt: articles.createdAt,
      updatedAt: articles.updatedAt,
    })
    .from(articles)
    .where(reporterOwnership(userId));
}

async function loadDailyStats(articleIds: string[], now: Date): Promise<ReporterDailyStatRow[]> {
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
  const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const statsStart = reporterAnalyticsDateKey(thirtyDaysAgo < lastMonthStart ? thirtyDaysAgo : lastMonthStart);

  try {
    return await db
      .select({
        date: articleDailyStats.date,
        views: sql<number>`sum(${articleDailyStats.views})::int`,
        likes: sql<number>`sum(${articleDailyStats.likes})::int`,
        comments: sql<number>`sum(${articleDailyStats.comments})::int`,
      })
      .from(articleDailyStats)
      .where(and(
        inArray(articleDailyStats.articleId, articleIds),
        gte(articleDailyStats.date, statsStart),
      ))
      .groupBy(articleDailyStats.date)
      .orderBy(articleDailyStats.date);
  } catch (error) {
    console.warn("[reporter/analytics] articleDailyStats query failed:", (error as Error).message);
    return [];
  }
}

async function loadFeaturedComment(articleIds: string[], sevenDaysAgo: Date) {
  try {
    return await db
      .select({
        content: comments.content,
        userName: sql<string>`coalesce(${users.firstName} || ' ' || ${users.lastName}, ${users.email}, 'قارئ')`,
        articleTitle: articles.title,
        articleId: comments.articleId,
      })
      .from(comments)
      .innerJoin(articles, eq(comments.articleId, articles.id))
      .innerJoin(users, eq(comments.userId, users.id))
      .where(and(
        inArray(comments.articleId, articleIds),
        eq(comments.status, "approved"),
        gte(comments.createdAt, sevenDaysAgo),
      ))
      .orderBy(desc(comments.createdAt))
      .limit(1);
  } catch (error) {
    console.warn("[reporter/analytics] featured comment query failed:", (error as Error).message);
    return [];
  }
}

/**
 * يبني عقد /api/reporter/analytics. يُعاد استخدام التجميع حسب المقالة لحساب
 * الإجماليات، وتغطي قراءة يومية واحدة السلسلة ومقارنة الشهرين؛ بذلك تنخفض
 * القراءات بعد قائمة المقالات من 12 إلى 7 وتعمل القراءات المستقلة بالتوازي.
 */
export async function getReporterAnalytics(userId: string, now = new Date()) {
  const myArticles = await listReporterAnalyticsArticles(userId);

  if (myArticles.length === 0) {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(socialFollows)
      .where(eq(socialFollows.followingId, userId));
    return emptyReporterAnalytics(row?.count || 0);
  }

  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const articleIds = myArticles.map((article) => article.id);

  const [
    articleLikeCounts,
    articleCommentCounts,
    articleBookmarkCounts,
    dailyRows,
    followerCountRows,
    followerGrowth,
    featuredCommentRows,
  ] = await Promise.all([
    db
      .select({ articleId: reactions.articleId, count: sql<number>`count(*)::int` })
      .from(reactions)
      .where(and(inArray(reactions.articleId, articleIds), eq(reactions.type, "like")))
      .groupBy(reactions.articleId),
    db
      .select({ articleId: comments.articleId, count: sql<number>`count(*)::int` })
      .from(comments)
      .where(inArray(comments.articleId, articleIds))
      .groupBy(comments.articleId),
    db
      .select({ articleId: bookmarks.articleId, count: sql<number>`count(*)::int` })
      .from(bookmarks)
      .where(inArray(bookmarks.articleId, articleIds))
      .groupBy(bookmarks.articleId),
    loadDailyStats(articleIds, now),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(socialFollows)
      .where(eq(socialFollows.followingId, userId)),
    db
      .select({
        date: sql<string>`date(${socialFollows.createdAt})`,
        count: sql<number>`count(*)::int`,
      })
      .from(socialFollows)
      .where(and(
        eq(socialFollows.followingId, userId),
        gte(socialFollows.createdAt, thirtyDaysAgo),
      ))
      .groupBy(sql`date(${socialFollows.createdAt})`)
      .orderBy(sql`date(${socialFollows.createdAt})`),
    loadFeaturedComment(articleIds, sevenDaysAgo),
  ]);

  const likesMap = Object.fromEntries(articleLikeCounts.map((row) => [row.articleId, row.count]));
  const commentsMap = Object.fromEntries(articleCommentCounts.map((row) => [row.articleId, row.count]));
  const bookmarksMap = Object.fromEntries(articleBookmarkCounts.map((row) => [row.articleId, row.count]));
  const totalLikes = articleLikeCounts.reduce((sum, row) => sum + row.count, 0);
  const totalComments = articleCommentCounts.reduce((sum, row) => sum + row.count, 0);
  const totalBookmarks = articleBookmarkCounts.reduce((sum, row) => sum + row.count, 0);
  const dailySummary = summarizeReporterDailyStats(dailyRows, now);

  const publishedArticles = myArticles.filter((article) => article.status === "published");
  const bestThisWeek = [...publishedArticles].sort((a, b) => (b.views || 0) - (a.views || 0))[0] || null;
  const publishedOnes = publishedArticles
    .filter((article) => article.publishedAt)
    .sort((a, b) => new Date(b.publishedAt!).getTime() - new Date(a.publishedAt!).getTime());
  const lastPublished = publishedOnes[0]?.publishedAt || null;
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const topArticles = publishedArticles
    .map((article) => ({
      id: article.id,
      title: article.title,
      views: article.views || 0,
      likes: likesMap[article.id] || 0,
      comments: commentsMap[article.id] || 0,
      bookmarks: bookmarksMap[article.id] || 0,
      publishedAt: article.publishedAt,
      engagement: (article.views || 0) + (likesMap[article.id] || 0) * 5 + (commentsMap[article.id] || 0) * 3,
    }))
    .sort((a, b) => b.engagement - a.engagement)
    .slice(0, 10)
    .map(({ engagement: _engagement, ...article }) => article);

  const sortedArticles = [...myArticles].sort((a, b) => {
    const aNeedsChanges = a.reviewStatus === "needs_changes" ? 0 : 1;
    const bNeedsChanges = b.reviewStatus === "needs_changes" ? 0 : 1;
    if (aNeedsChanges !== bNeedsChanges) return aNeedsChanges - bNeedsChanges;
    return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
  });

  return {
    totalArticles: myArticles.length,
    publishedArticles: publishedArticles.length,
    draftArticles: myArticles.filter((article) => article.status === "draft").length,
    pendingArticles: myArticles.filter(
      (article) => article.reviewStatus === "pending_review" || article.status === "pending",
    ).length,
    needsChangesArticles: myArticles.filter((article) => article.reviewStatus === "needs_changes").length,
    rejectedArticles: myArticles.filter((article) => article.status === "rejected").length,
    totalViews: myArticles.reduce((sum, article) => sum + (article.views || 0), 0),
    totalLikes,
    totalComments,
    totalBookmarks,
    dailyStats: dailySummary.dailyStats,
    bestArticleThisWeek: bestThisWeek
      ? { id: bestThisWeek.id, title: bestThisWeek.title, views: bestThisWeek.views || 0 }
      : null,
    comparison: dailySummary.comparison,
    followers: {
      count: followerCountRows[0]?.count || 0,
      dailyGrowth: followerGrowth.map((row) => ({ date: row.date, count: row.count })),
    },
    topArticles,
    featuredComment: featuredCommentRows[0]
      ? {
          content: featuredCommentRows[0].content,
          userName: featuredCommentRows[0].userName,
          articleTitle: featuredCommentRows[0].articleTitle,
          articleId: featuredCommentRows[0].articleId,
        }
      : null,
    publishingActivity: {
      lastPublishedAt: lastPublished,
      daysSinceLastPublished: lastPublished
        ? Math.floor((now.getTime() - new Date(lastPublished).getTime()) / DAY_MS)
        : null,
      thisWeekCount: publishedOnes.filter((article) => new Date(article.publishedAt!) >= weekStart).length,
      thisMonthCount: publishedOnes.filter((article) => new Date(article.publishedAt!) >= monthStart).length,
    },
    articles: sortedArticles.map((article) => ({
      id: article.id,
      title: article.title,
      status: article.status,
      reviewStatus: article.reviewStatus,
      reviewNotes: article.reviewNotes,
      reviewedAt: article.reviewedAt,
      views: article.views,
      likes: likesMap[article.id] || 0,
      comments: commentsMap[article.id] || 0,
      bookmarks: bookmarksMap[article.id] || 0,
      publishedAt: article.publishedAt,
      createdAt: article.createdAt,
      updatedAt: article.updatedAt,
    })),
  };
}
