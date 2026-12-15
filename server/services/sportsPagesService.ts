/**
 * صفحات البطولات والأندية العامة: أخبار النادي من قسم الرياضة فقط، وبيانات
 * خريطة الموقع. البيانات الرياضية نفسها تُقرأ من كاش saudiLeagueService القائم
 * (لا نداء جديد للمزوّد لكل زائر).
 */
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { articles, categories } from "@shared/schema";
import {
  CLUB_NEWS_EXCLUDE,
  SPORTS_CLUB_SLUGS,
  SPORTS_LEAGUE_PAGES,
  clubPath,
  leaguePath,
} from "@shared/sportsPages";
import { db } from "../db";

export type SportsPageArticle = {
  id: string;
  title: string;
  href: string;
  imageUrl: string | null;
  publishedAt: string | null;
};

type Entry<T> = { at: number; value: Promise<T> };
const cache = new Map<string, Entry<unknown>>();
function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined;
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = load().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 300) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return value;
}

const NEWS_TTL = 5 * 60 * 1000;

function escapeLike(w: string): string {
  return "%" + w.replace(/[%_\\]/g, "\\$&") + "%";
}

/**
 * أحدث أخبار سبق المنشورة في قسم الرياضة التي يذكر عنوانها العبارة.
 * clubId (اختياري) يضيف كلمات استبعاد النادي («الهلال الأحمر»…).
 */
export function getSportsNews(term: string, limit: number, clubId?: number | null): Promise<SportsPageArticle[]> {
  const q = term.trim().slice(0, 60);
  if (q.length < 2) return Promise.resolve([]);
  const n = Math.max(1, Math.min(12, limit));
  return cached(`news:${q}:${clubId || 0}:${n}`, NEWS_TTL, async () => {
    const conds: SQL[] = [
      eq(articles.status, "published"),
      eq(categories.slug, "sports"),
      sql`${articles.title} ILIKE ${escapeLike(q)}`,
    ];
    for (const w of (clubId && CLUB_NEWS_EXCLUDE[clubId]) || []) {
      conds.push(sql`${articles.title} NOT ILIKE ${escapeLike(w)}`);
    }
    const rows = await db
      .select({
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        englishSlug: articles.englishSlug,
        imageUrl: articles.imageUrl,
        thumbnailUrl: articles.thumbnailUrl,
        publishedAt: articles.publishedAt,
      })
      .from(articles)
      .innerJoin(categories, eq(articles.categoryId, categories.id))
      .where(and(...conds))
      .orderBy(desc(articles.publishedAt))
      .limit(n * 2);
    const seen = new Set<string>();
    const out: SportsPageArticle[] = [];
    for (const r of rows) {
      const title = (r.title || "").trim();
      if (!title || seen.has(title)) continue;
      seen.add(title);
      out.push({
        id: r.id,
        title,
        href: `/article/${r.englishSlug || r.slug}`,
        imageUrl: r.thumbnailUrl || r.imageUrl || null,
        publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
      });
      if (out.length >= n) break;
    }
    return out;
  });
}

/** روابط خريطة الموقع: صفحات البطولات ثم الأندية ذات الروابط المقروءة. */
export function listSportsSitemapPaths(): string[] {
  return [
    ...SPORTS_LEAGUE_PAGES.map((l) => leaguePath(l.slug)),
    ...SPORTS_CLUB_SLUGS.map((c) => clubPath(c.id)),
  ];
}
