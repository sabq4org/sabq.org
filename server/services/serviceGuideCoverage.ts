import { withCache } from "../memoryCache";
import { sql } from "drizzle-orm";
import type { GuideEntry } from "@shared/servicePages/guideEntries";
import type { GuidePage } from "@shared/servicePages/guides";
import { articleTopicHubForArticle } from "@shared/servicePages/articleLink";
import { relatedArticlesFromSearch, relatedArticleMeta } from "@shared/servicePages/related";

type GuideTopic = GuideEntry["group"];
type GuideNews = { href: string; label: string; date: string; archive: boolean };

type ArticleRow = {
  title: string | null; englishSlug?: string; slug?: string; categorySlug?: string;
  articleType?: string; publishedAt?: Date | string;
};

const CACHE_TTL_MS = 60_000;
const MAX_RECENT_ARTICLES = 5_000;
const MAX_CANDIDATES = 80;

// Coarse database filter only. Apply the same final decision as the article itself.
const TOPIC_TERMS: Record<GuideTopic, readonly string[]> = {
  citizen: ["حساب المواطن"],
  security: ["الضمان"],
  salaries: ["رواتب", "راتب", "مسير", "الحقوق المالية"],
  pensions: ["تقاعد", "معاش", "التأمينات", "التامينات"],
  education: ["دراس", "مدارس", "مدرس", "طلاب", "نظام نور", "تعليم"],
  housing: ["سكني", "الإسكان", "الاسكان"],
  government: ["تأشير", "تاشير"],
  bills: ["الكهرباء", "المياه"],
};

function rowsOf(result: unknown): ArticleRow[] {
  if (!result || typeof result !== "object") return [];
  const rows = "rows" in result ? result.rows : result;
  return Array.isArray(rows) ? rows.filter((row): row is ArticleRow => Boolean(row) && typeof row === "object") : [];
}

async function loadTopicNews(topic: GuideTopic): Promise<GuideNews[]> {
  // Per-replica caching is intentional. Only public article metadata is cached,
  // never guide versions or permission decisions. withCache bounds in-flight waits.
  return withCache("service-guide:coverage:" + topic, CACHE_TTL_MS, async () => {
    const now = new Date();
    const { db } = await import("../db");
    const titleMatches = sql.join(TOPIC_TERMS[topic].map((term) => sql`a.title ILIKE ${`%${term}%`}`), sql` OR `);
    const result = await db.execute(sql`
      WITH recent AS (
        SELECT a.title, a.slug, a.english_slug AS "englishSlug", a.published_at AS "publishedAt",
               a.category_id, a.article_type AS "articleType"
        FROM articles a
        WHERE a.status = 'published'
          AND a.article_type = 'news'
          AND a.published_at IS NOT NULL
          AND a.published_at <= CURRENT_TIMESTAMP
        ORDER BY a.published_at DESC
        LIMIT ${MAX_RECENT_ARTICLES}
      )
      SELECT a.*, c.slug AS "categorySlug"
      FROM recent a LEFT JOIN categories c ON c.id = a.category_id
      WHERE (${titleMatches})
      ORDER BY a."publishedAt" DESC
      LIMIT ${MAX_CANDIDATES}
    `);
    const results = rowsOf(result).flatMap(row => {
      if (typeof row.title !== "string" || !row.publishedAt ||
          articleTopicHubForArticle(row)?.href !== "/services/guide-" + topic) return [];
      const date = new Date(row.publishedAt);
      return Number.isFinite(date.getTime()) ? [{ ...row, publishedAt: date.toISOString() }] : [];
    });
    return relatedArticlesFromSearch({ results }).map(link => {
      const meta = relatedArticleMeta(link, now);
      return { href: link.href, label: link.title, date: meta.dateLabel ?? "", archive: meta.archived };
    });
  });
}

/** Adds best-effort published Arabic coverage without making the guide request depend on it. */
export async function withGuideCoverage(model: GuidePage | null): Promise<GuidePage | null> {
  if (!model) return null;
  const topic = model.guide.topic;
  if (!topic || !TOPIC_TERMS[topic]) return model;
  try {
    const news = await loadTopicNews(topic);
    return { ...model, guide: { ...model.guide, news } };
  } catch (error) {
    console.warn("[service-guides] coverage unavailable", error instanceof Error ? error.message : error);
    return model;
  }
}
