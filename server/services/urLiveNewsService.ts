// استعلامات «لمحہ بہ لمحہ» الأوردية: نظير /api/en/live/* على ur_articles + ur_categories + ur_comments.
import { and, desc, eq, inArray, isNotNull, lt, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { urArticles, urCategories, urComments } from "@shared/schema";
import {
  EN_LIVE_BREAKING_LIMIT,
  enLiveSummary,
  type EnLiveItem,
  type EnLiveRow,
  type EnLiveUpdatesPayload,
} from "./enLiveNewsFormat";

const UR_LIVE_UNCATEGORIZED = "عام";

const liveColumns = {
  id: urArticles.id,
  title: urArticles.title,
  slug: urArticles.slug,
  englishSlug: urArticles.englishSlug,
  imageUrl: urArticles.imageUrl,
  imageFocalPoint: urArticles.imageFocalPoint,
  publishedAt: urArticles.publishedAt,
  updatedAt: urArticles.updatedAt,
  newsType: urArticles.newsType,
  categoryId: urArticles.categoryId,
  categoryName: urCategories.name,
  categoryColor: urCategories.color,
  viewsCount: urArticles.views,
  excerpt: urArticles.excerpt,
  content: urArticles.content,
};

function visibleConditions(): SQL[] {
  return [
    eq(urArticles.status, "published"),
    isNotNull(urArticles.publishedAt),
    eq(urArticles.hideFromHomepage, false),
  ];
}

function toUrLiveItem(row: EnLiveRow, commentsCount: number): EnLiveItem {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    englishSlug: row.englishSlug || null,
    imageUrl: row.imageUrl || null,
    imageFocalPoint: row.imageFocalPoint || null,
    publishedAt: row.publishedAt?.toISOString() || "",
    updatedAt: row.updatedAt?.toISOString() || "",
    isBreaking: row.newsType === "breaking",
    categoryId: row.categoryId || "",
    categoryName: row.categoryName || UR_LIVE_UNCATEGORIZED,
    categoryColor: row.categoryColor || null,
    viewsCount: row.viewsCount || 0,
    commentsCount,
    summary: enLiveSummary(row.excerpt, row.content),
  };
}

async function approvedCommentCounts(articleIds: string[]): Promise<Record<string, number>> {
  if (articleIds.length === 0) return {};
  const rows = await db
    .select({ articleId: urComments.articleId, count: sql<number>`count(*)::int` })
    .from(urComments)
    .where(and(inArray(urComments.articleId, articleIds), eq(urComments.status, "approved")))
    .groupBy(urComments.articleId);
  return Object.fromEntries(rows.map((r) => [r.articleId, r.count]));
}

export async function fetchUrLiveUpdates(opts: {
  limit: number;
  cursor?: string;
  filter?: string;
  categoryId?: string;
}): Promise<EnLiveUpdatesPayload> {
  const where = visibleConditions();
  if (opts.filter === "breaking") where.push(eq(urArticles.newsType, "breaking"));
  if (opts.categoryId) where.push(eq(urArticles.categoryId, opts.categoryId));
  if (opts.cursor) where.push(lt(urArticles.publishedAt, new Date(opts.cursor)));

  const rows = (await db
    .select(liveColumns)
    .from(urArticles)
    .leftJoin(urCategories, eq(urArticles.categoryId, urCategories.id))
    .where(and(...where))
    .orderBy(desc(urArticles.publishedAt))
    .limit(opts.limit + 1)) as EnLiveRow[];

  const hasMore = rows.length > opts.limit;
  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows[pageRows.length - 1];
  const counts = await approvedCommentCounts(pageRows.map((r) => r.id));

  return {
    items: pageRows.map((r) => toUrLiveItem(r, counts[r.id] || 0)),
    nextCursor: hasMore && last?.publishedAt ? last.publishedAt.toISOString() : null,
  };
}

export async function fetchUrLiveBreaking(): Promise<{ items: EnLiveItem[] }> {
  const rows = (await db
    .select(liveColumns)
    .from(urArticles)
    .leftJoin(urCategories, eq(urArticles.categoryId, urCategories.id))
    .where(and(eq(urArticles.newsType, "breaking"), ...visibleConditions()))
    .orderBy(desc(urArticles.publishedAt))
    .limit(EN_LIVE_BREAKING_LIMIT)) as EnLiveRow[];

  const counts = await approvedCommentCounts(rows.map((r) => r.id));
  return { items: rows.map((r) => toUrLiveItem(r, counts[r.id] || 0)) };
}
