/**
 * صفحة الأخبار للقارئ (/news): «شريط الزمن».
 * قائمة الأخبار بمؤشر (تحميل المزيد بلا حد الخمسين القديم)، وملخص الفترة
 * (عدد كل قسم، وأخبار اليوم، وآخر خبر، والأكثر قراءة اليوم).
 * القواعد الخالصة في shared/newsFeed.ts.
 */
import { and, desc, eq, gte, isNotNull, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { articles, categories } from "@shared/schema";
import { withSWR } from "../memoryCache";
import {
  NEWS_FEED_TOP_COUNT,
  encodeNewsFeedCursor,
  newsFeedWindow,
  riyadhStartOfDay,
  type NewsFeedCursor,
  type NewsFeedItem,
  type NewsFeedPage,
  type NewsFeedRange,
  type NewsFeedSummary,
} from "@shared/newsFeed";

const LIST_TTL_MS = 30_000;
const SUMMARY_TTL_MS = 60_000;

const itemSelect = {
  id: articles.id,
  title: articles.title,
  slug: articles.slug,
  englishSlug: articles.englishSlug,
  excerpt: articles.excerpt,
  imageUrl: articles.imageUrl,
  thumbnailUrl: articles.thumbnailUrl,
  imageFocalPoint: articles.imageFocalPoint,
  infographicBannerUrl: articles.infographicBannerUrl,
  articleType: articles.articleType,
  newsType: articles.newsType,
  isAiGeneratedImage: articles.isAiGeneratedImage,
  isAiGeneratedThumbnail: articles.isAiGeneratedThumbnail,
  isVideoTemplate: articles.isVideoTemplate,
  views: articles.views,
  publishedAt: articles.publishedAt,
  updatedAt: articles.updatedAt,
  categoryId: categories.id,
  categoryNameAr: categories.nameAr,
  categorySlug: categories.slug,
  categoryColor: categories.color,
};

type ItemRow = {
  [K in keyof typeof itemSelect]: unknown;
};

function toItem(row: ItemRow): NewsFeedItem {
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    slug: String(row.slug ?? ""),
    englishSlug: (row.englishSlug as string | null) ?? null,
    excerpt: (row.excerpt as string | null) ?? null,
    imageUrl: (row.imageUrl as string | null) ?? null,
    thumbnailUrl: (row.thumbnailUrl as string | null) ?? null,
    imageFocalPoint: row.imageFocalPoint ?? null,
    infographicBannerUrl: (row.infographicBannerUrl as string | null) ?? null,
    articleType: (row.articleType as string | null) ?? null,
    newsType: (row.newsType as string | null) ?? null,
    isAiGeneratedImage: (row.isAiGeneratedImage as boolean | null) ?? null,
    isAiGeneratedThumbnail: (row.isAiGeneratedThumbnail as boolean | null) ?? null,
    isVideoTemplate: (row.isVideoTemplate as boolean | null) ?? null,
    views: Number(row.views ?? 0),
    publishedAt: iso(row.publishedAt) ?? "",
    updatedAt: iso(row.updatedAt),
    category: row.categoryId
      ? {
          id: String(row.categoryId),
          nameAr: String(row.categoryNameAr ?? ""),
          slug: String(row.categorySlug ?? ""),
          color: (row.categoryColor as string | null) ?? null,
        }
      : null,
  };
}

/** أخبار منشورة للقراء: بلا مقالات رأي ولا أقسام آي فوكس (مثل /api/articles). */
function baseConditions(from: Date, to: Date, q: string): SQL[] {
  const conds: SQL[] = [
    eq(articles.status, "published"),
    isNotNull(articles.publishedAt),
    gte(articles.publishedAt, from),
    lt(articles.publishedAt, to),
    or(isNull(articles.articleType), ne(articles.articleType, "opinion"))!,
    or(isNull(articles.categoryId), eq(categories.isIfoxCategory, false))!,
  ];
  if (q) {
    const pattern = `%${q}%`;
    conds.push(or(sql`lower(${articles.title}) LIKE lower(${pattern})`, sql`lower(coalesce(${articles.excerpt}, '')) LIKE lower(${pattern})`)!);
  }
  return conds;
}

export async function listNewsFeed(opts: {
  range: NewsFeedRange;
  categoryId: string | null;
  q: string;
  cursor: NewsFeedCursor | null;
  limit: number;
  now?: Date;
}): Promise<NewsFeedPage> {
  const now = opts.now ?? new Date();
  const { from, to } = newsFeedWindow(opts.range, now);
  const run = async (): Promise<NewsFeedPage> => {
    const conds = baseConditions(from, to, opts.q);
    if (opts.categoryId) conds.push(eq(articles.categoryId, opts.categoryId));
    if (opts.cursor) {
      conds.push(
        or(
          lt(articles.publishedAt, opts.cursor.publishedAt),
          and(eq(articles.publishedAt, opts.cursor.publishedAt), lt(articles.id, opts.cursor.id)),
        )!,
      );
    }
    const rows = await db
      .select(itemSelect)
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .where(and(...conds))
      .orderBy(desc(articles.publishedAt), desc(articles.id))
      .limit(opts.limit + 1);
    const items = rows.slice(0, opts.limit).map((r) => toItem(r as ItemRow));
    const last = items[items.length - 1];
    const nextCursor =
      rows.length > opts.limit && last
        ? encodeNewsFeedCursor({ publishedAt: new Date(last.publishedAt), id: last.id })
        : null;
    return { items, nextCursor };
  };
  // البحث نص حر: لا نخزّنه في الكاش حتى لا تتضخم المفاتيح.
  if (opts.q) return run();
  const key = `news-feed:list:${opts.range}:${opts.categoryId ?? "all"}:${opts.cursor ? encodeNewsFeedCursor(opts.cursor) : "first"}:${opts.limit}`;
  return withSWR(key, LIST_TTL_MS, LIST_TTL_MS * 2, run);
}

export async function getNewsFeedSummary(opts: { range: NewsFeedRange; q: string; now?: Date }): Promise<NewsFeedSummary> {
  const now = opts.now ?? new Date();
  const run = async (): Promise<NewsFeedSummary> => {
    const { from, to } = newsFeedWindow(opts.range, now);
    const todayFrom = riyadhStartOfDay(now);
    const todayTo = new Date(now.getTime() + 60 * 60 * 1000);

    const [countRows, todayRows, topRows] = await Promise.all([
      db
        .select({
          id: categories.id,
          nameAr: categories.nameAr,
          slug: categories.slug,
          color: categories.color,
          count: sql<number>`count(*)::int`,
        })
        .from(articles)
        .leftJoin(categories, eq(articles.categoryId, categories.id))
        .where(and(...baseConditions(from, to, opts.q)))
        .groupBy(categories.id, categories.nameAr, categories.slug, categories.color),
      db
        .select({ count: sql<number>`count(*)::int`, last: sql<Date | null>`max(${articles.publishedAt})` })
        .from(articles)
        .leftJoin(categories, eq(articles.categoryId, categories.id))
        .where(and(...baseConditions(todayFrom, todayTo, ""))),
      db
        .select(itemSelect)
        .from(articles)
        .leftJoin(categories, eq(articles.categoryId, categories.id))
        .where(and(...baseConditions(todayFrom, todayTo, "")))
        .orderBy(desc(articles.views))
        .limit(NEWS_FEED_TOP_COUNT),
    ]);

    const total = countRows.reduce((s, r) => s + Number(r.count || 0), 0);
    const cats = countRows
      .filter((r) => r.id)
      .map((r) => ({ id: String(r.id), nameAr: String(r.nameAr ?? ""), slug: String(r.slug ?? ""), color: r.color ?? null, count: Number(r.count || 0) }))
      .sort((a, b) => b.count - a.count);
    const lastRaw = todayRows[0]?.last ?? null;
    return {
      range: opts.range,
      total,
      categories: cats,
      todayCount: Number(todayRows[0]?.count ?? 0),
      lastPublishedAt: lastRaw ? new Date(lastRaw).toISOString() : null,
      topToday: topRows.map((r) => toItem(r as ItemRow)),
    };
  };
  if (opts.q) return run();
  return withSWR(`news-feed:summary:${opts.range}`, SUMMARY_TTL_MS, SUMMARY_TTL_MS * 2, run);
}
