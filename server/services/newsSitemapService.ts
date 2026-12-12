// قراءة أخبار آخر 48 ساعة لخرائط أخبار Google (لغة واحدة لكل خريطة).
// الشروط نفسها منذ البداية: منشور، له تاريخ نشر مضى، وعنوان غير فارغ.
import { and, desc, eq, gte, isNotNull, lte, ne } from "drizzle-orm";
import { db } from "../db";
import { articles, enArticles, urArticles } from "@shared/schema";
import {
  NEWS_SITEMAP_MAX_URLS,
  NEWS_SITEMAP_WINDOW_MS,
  type NewsSitemapEntry,
  type NewsSitemapLang,
} from "../utils/newsSitemap";

type NewsTable = typeof articles | typeof enArticles | typeof urArticles;

function recentPublished(table: NewsTable, cutoff: Date, now: Date) {
  return and(
    eq(table.status, "published"),
    isNotNull(table.publishedAt),
    isNotNull(table.title),
    ne(table.title, ""),
    gte(table.publishedAt, cutoff),
    lte(table.publishedAt, now),
  );
}

export async function fetchNewsSitemapEntries(
  lang: NewsSitemapLang,
  now: Date = new Date(),
): Promise<NewsSitemapEntry[]> {
  const cutoff = new Date(now.getTime() - NEWS_SITEMAP_WINDOW_MS);
  // استعلام صريح لكل جدول (اتحاد الجداول في from() لا يمر في أنواع Drizzle).
  if (lang === "en") {
    return db
      .select({ slug: enArticles.slug, englishSlug: enArticles.englishSlug, title: enArticles.title, publishedAt: enArticles.publishedAt })
      .from(enArticles)
      .where(recentPublished(enArticles, cutoff, now))
      .orderBy(desc(enArticles.publishedAt))
      .limit(NEWS_SITEMAP_MAX_URLS);
  }
  if (lang === "ur") {
    return db
      .select({ slug: urArticles.slug, englishSlug: urArticles.englishSlug, title: urArticles.title, publishedAt: urArticles.publishedAt })
      .from(urArticles)
      .where(recentPublished(urArticles, cutoff, now))
      .orderBy(desc(urArticles.publishedAt))
      .limit(NEWS_SITEMAP_MAX_URLS);
  }
  return db
    .select({ slug: articles.slug, englishSlug: articles.englishSlug, title: articles.title, publishedAt: articles.publishedAt })
    .from(articles)
    .where(recentPublished(articles, cutoff, now))
    .orderBy(desc(articles.publishedAt))
    .limit(NEWS_SITEMAP_MAX_URLS);
}
