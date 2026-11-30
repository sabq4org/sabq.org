import { and, desc, eq, gte, isNotNull, lte, ne, sql } from "drizzle-orm";
import { articles, enArticles, urArticles } from "@shared/schema";
import { db } from "../db";
import {
  AR_SITEMAP_BUCKETS,
  archiveSitemapBucketCondition,
  isCanonicalArchiveArticle,
} from "./archiveSeo";
import {
  readNewsSitemapMemoryCache,
  writeNewsSitemapMemoryCache,
} from "./newsSitemapMemoryCache";
import { getPublicEditorialModifiedAt } from "../utils/editorialDates";

export const SITEMAP_BASE_URL = "https://sabq.org";
export const SITEMAP_AR_BUCKETS = AR_SITEMAP_BUCKETS;
export const SITEMAP_EN_BUCKETS = 10;
export const SITEMAP_UR_BUCKETS = 10;

export function escapeSitemapXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function absSitemapImage(u: string | null | undefined, baseUrl: string): string | null {
  if (!u) return null;
  return /^https?:\/\//i.test(u) ? u : `${baseUrl}${u.startsWith("/") ? "" : "/"}${u}`;
}

export interface SitemapIndexLastmods {
  categories?: string | null;
  news?: string | null;
  arBuckets?: Map<number, string>;
  enBuckets?: Map<number, string>;
  urBuckets?: Map<number, string>;
}

/**
 * Pure XML formatter for /sitemap.xml. Each article bucket gets its OWN
 * <lastmod> from its own locale/bucket instead of stamping the latest Arabic
 * publish timestamp across all 520 buckets (which wasted crawl budget).
 */
export function formatSitemapIndexXml(
  lastmods: SitemapIndexLastmods = {},
  baseUrl = SITEMAP_BASE_URL,
  counts = {
    ar: SITEMAP_AR_BUCKETS,
    en: SITEMAP_EN_BUCKETS,
    ur: SITEMAP_UR_BUCKETS,
  },
): string {
  const tag = (iso?: string | null) => (iso ? `<lastmod>${escapeSitemapXml(iso)}</lastmod>` : "");
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  xml += `  <sitemap><loc>${baseUrl}/sitemap-static.xml</loc></sitemap>\n`;
  xml += `  <sitemap><loc>${baseUrl}/sitemap-mawaeed.xml</loc></sitemap>\n`;
  xml += `  <sitemap><loc>${baseUrl}/sitemap-categories.xml</loc>${tag(lastmods.categories)}</sitemap>\n`;
  xml += `  <sitemap><loc>${baseUrl}/sitemap-news.xml</loc>${tag(lastmods.news)}</sitemap>\n`;
  for (let i = 1; i <= counts.ar; i++) {
    xml += `  <sitemap><loc>${baseUrl}/sitemap-articles-${i}.xml</loc>${tag(lastmods.arBuckets?.get(i))}</sitemap>\n`;
  }
  for (let i = 1; i <= counts.en; i++) {
    xml += `  <sitemap><loc>${baseUrl}/sitemap-en-articles-${i}.xml</loc>${tag(lastmods.enBuckets?.get(i))}</sitemap>\n`;
  }
  for (let i = 1; i <= counts.ur; i++) {
    xml += `  <sitemap><loc>${baseUrl}/sitemap-ur-articles-${i}.xml</loc>${tag(lastmods.urBuckets?.get(i))}</sitemap>\n`;
  }
  xml += "</sitemapindex>";
  return xml;
}

async function queryBucketLastmods(
  tableName: "articles" | "en_articles" | "ur_articles",
  totalBuckets: number,
): Promise<{ buckets: Map<number, string>; latestIso: string | null }> {
  const buckets = new Map<number, string>();
  let latestMs = 0;
  try {
    const r = await db.execute(sql`
      SELECT
        (abs(hashtext(id::text)) % ${sql.raw(String(totalBuckets))}) + 1 AS bucket,
        MAX(published_at) AS lastmod
      FROM ${sql.raw(tableName)}
      WHERE status = 'published'
        AND published_at IS NOT NULL
        AND published_at <= NOW()
      GROUP BY 1
    `);
    const rows: Array<{ bucket?: number | string; lastmod?: Date | string | null }> =
      (r as any).rows || (r as any) || [];
    for (const row of rows) {
      const b = Number(row.bucket);
      if (!Number.isInteger(b) || b < 1 || b > totalBuckets || !row.lastmod) continue;
      const d = new Date(row.lastmod);
      if (Number.isNaN(d.getTime())) continue;
      const iso = d.toISOString();
      buckets.set(b, iso);
      if (d.getTime() > latestMs) latestMs = d.getTime();
    }
  } catch {
    // lastmod is best-effort — never break /sitemap.xml
  }
  return { buckets, latestIso: latestMs > 0 ? new Date(latestMs).toISOString() : null };
}

export async function buildSitemapIndexXml(baseUrl = SITEMAP_BASE_URL): Promise<string> {
  const [ar, en, ur] = await Promise.all([
    queryBucketLastmods("articles", SITEMAP_AR_BUCKETS),
    queryBucketLastmods("en_articles", SITEMAP_EN_BUCKETS),
    queryBucketLastmods("ur_articles", SITEMAP_UR_BUCKETS),
  ]);
  const latestAny = [ar.latestIso, en.latestIso, ur.latestIso]
    .filter((v): v is string => Boolean(v))
    .sort()
    .pop() || null;

  return formatSitemapIndexXml(
    {
      categories: latestAny,
      news: latestAny,
      arBuckets: ar.buckets,
      enBuckets: en.buckets,
      urBuckets: ur.buckets,
    },
    baseUrl,
  );
}

export function formatStaticSitemapXml(baseUrl = SITEMAP_BASE_URL): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  xml += `  <url><loc>${baseUrl}</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>\n`;
  xml += `  <url><loc>${baseUrl}/en</loc><changefreq>hourly</changefreq><priority>0.9</priority></url>\n`;
  xml += `  <url><loc>${baseUrl}/ur</loc><changefreq>hourly</changefreq><priority>0.8</priority></url>\n`;
  xml += `  <url><loc>${baseUrl}/world-cup</loc><changefreq>hourly</changefreq><priority>0.8</priority></url>\n`;
  xml += `  <url><loc>${baseUrl}/roshn</loc><changefreq>hourly</changefreq><priority>0.8</priority></url>\n`;
  xml += `  <url><loc>${baseUrl}/sports</loc><changefreq>hourly</changefreq><priority>0.8</priority></url>\n`;
  xml += `  <url><loc>${baseUrl}/moment-by-moment</loc><changefreq>hourly</changefreq><priority>0.7</priority></url>\n`;
  for (const page of ["/gulf-live", "/world-days", "/predictions", "/en/news", "/ur/news"]) {
    xml += `  <url><loc>${baseUrl}${page}</loc><changefreq>daily</changefreq><priority>0.5</priority></url>\n`;
  }
  for (const page of [
    "/about",
    "/ai-policy",
    "/newsletter",
    "/privacy",
    "/terms",
    "/contact",
    "/rss",
    "/categories",
    "/opinion",
    "/shorts",
    "/daily-brief",
    "/en/categories",
    "/en/about",
  ]) {
    xml += `  <url><loc>${baseUrl}${page}</loc><changefreq>monthly</changefreq><priority>0.3</priority></url>\n`;
  }
  xml += "</urlset>";
  return xml;
}

export function formatCategoriesSitemapXml(
  entries: { ar: string[]; en: string[]; ur: string[] },
  baseUrl = SITEMAP_BASE_URL,
): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const slug of entries.ar) {
    if (!slug) continue;
    xml += `  <url><loc>${baseUrl}/category/${encodeURIComponent(slug)}</loc><changefreq>hourly</changefreq><priority>0.6</priority></url>\n`;
  }
  for (const slug of entries.en) {
    if (!slug) continue;
    xml += `  <url><loc>${baseUrl}/en/category/${encodeURIComponent(slug)}</loc><changefreq>hourly</changefreq><priority>0.6</priority></url>\n`;
  }
  for (const slug of entries.ur) {
    if (!slug) continue;
    xml += `  <url><loc>${baseUrl}/ur/category/${encodeURIComponent(slug)}</loc><changefreq>hourly</changefreq><priority>0.6</priority></url>\n`;
  }
  xml += "</urlset>";
  return xml;
}

export async function buildCategoriesSitemapXml(baseUrl = SITEMAP_BASE_URL): Promise<string> {
  const [arRes, enRes, urRes] = await Promise.all([
    db.execute(sql`
      SELECT c.slug, c.english_slug FROM categories c
      WHERE c.status = 'visible'
      AND EXISTS (SELECT 1 FROM articles a WHERE a.category_id = c.id AND a.status = 'published' LIMIT 1)
      ORDER BY c.display_order
    `),
    db.execute(sql`
      SELECT c.slug FROM en_categories c
      WHERE c.status = 'active'
      AND EXISTS (SELECT 1 FROM en_articles a WHERE a.category_id = c.id AND a.status = 'published' LIMIT 1)
      ORDER BY c.display_order
    `),
    db.execute(sql`
      SELECT c.slug FROM ur_categories c
      WHERE c.status = 'active'
      AND EXISTS (SELECT 1 FROM ur_articles a WHERE a.category_id = c.id AND a.status = 'published' LIMIT 1)
      ORDER BY c.display_order
    `),
  ]);

  const arRows: Array<{ slug?: string; english_slug?: string }> = (arRes as any).rows || arRes || [];
  const enRows: Array<{ slug?: string }> = (enRes as any).rows || enRes || [];
  const urRows: Array<{ slug?: string }> = (urRes as any).rows || urRes || [];

  return formatCategoriesSitemapXml(
    {
      ar: arRows.map((c) => c.english_slug || c.slug || "").filter(Boolean),
      en: enRows.map((c) => c.slug || "").filter(Boolean),
      ur: urRows.map((c) => c.slug || "").filter(Boolean),
    },
    baseUrl,
  );
}

type SitemapTableSpec = {
  table: typeof articles | typeof enArticles | typeof urArticles;
  id: typeof articles.id;
  slug: typeof articles.slug;
  englishSlug: typeof articles.englishSlug;
  title: typeof articles.title;
  publishedAt: typeof articles.publishedAt;
  updatedAt: typeof articles.updatedAt;
  status: typeof articles.status;
  imageUrl: typeof articles.imageUrl;
};

const SITEMAP_SPECS: Record<
  "ar" | "en" | "ur",
  { spec: SitemapTableSpec; pathPrefix: string; totalBuckets: number; cachePrefix: string }
> = {
  ar: {
    spec: {
      table: articles,
      id: articles.id,
      slug: articles.slug,
      englishSlug: articles.englishSlug,
      title: articles.title,
      publishedAt: articles.publishedAt,
      updatedAt: articles.updatedAt,
      status: articles.status,
      imageUrl: articles.imageUrl,
    },
    pathPrefix: "/article",
    totalBuckets: SITEMAP_AR_BUCKETS,
    cachePrefix: "__sitemapArticlesCanonicalV3",
  },
  en: {
    spec: {
      table: enArticles,
      id: enArticles.id,
      slug: enArticles.slug,
      englishSlug: enArticles.englishSlug,
      title: enArticles.title,
      publishedAt: enArticles.publishedAt,
      updatedAt: enArticles.updatedAt,
      status: enArticles.status,
      imageUrl: enArticles.imageUrl,
    } as any,
    pathPrefix: "/en/article",
    totalBuckets: SITEMAP_EN_BUCKETS,
    cachePrefix: "__sitemapEnArticles",
  },
  ur: {
    spec: {
      table: urArticles,
      id: urArticles.id,
      slug: urArticles.slug,
      englishSlug: urArticles.englishSlug,
      title: urArticles.title,
      publishedAt: urArticles.publishedAt,
      updatedAt: urArticles.updatedAt,
      status: urArticles.status,
      imageUrl: urArticles.imageUrl,
    } as any,
    pathPrefix: "/ur/article",
    totalBuckets: SITEMAP_UR_BUCKETS,
    cachePrefix: "__sitemapUrArticles",
  },
};

export function getSitemapLocaleConfig(lang: "ar" | "en" | "ur") {
  return SITEMAP_SPECS[lang];
}

export async function generateArticleSitemapXml(
  lang: "ar" | "en" | "ur",
  bucket: number,
  baseUrl = SITEMAP_BASE_URL,
): Promise<string | null> {
  const { spec, pathPrefix, totalBuckets } = SITEMAP_SPECS[lang];
  if (Number.isNaN(bucket) || bucket < 1 || bucket > totalBuckets) return null;
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const rows = await db
    .select({
      slug: spec.slug,
      englishSlug: spec.englishSlug,
      title: spec.title,
      publishedAt: spec.publishedAt,
      updatedAt: spec.updatedAt,
      editorialModifiedAt:
        spec.table === articles
          ? sql<string | null>`${articles.seoMetadata}->>'editorialModifiedAt'`
          : sql<string | null>`NULL`,
      imageUrl: spec.imageUrl,
    })
    .from(spec.table)
    .where(
      and(
        eq(spec.status, "published"),
        spec.table === articles ? isCanonicalArchiveArticle() : undefined,
        isNotNull(spec.publishedAt),
        isNotNull(spec.title),
        ne(spec.title, ""),
        lte(spec.publishedAt, new Date()),
        // المقسوم حرفي (raw) لا باراميتر — شرط مطابقة فهرس التعبير idx_articles_sitemap_bucket
        spec.table === articles
          ? archiveSitemapBucketCondition(bucket)
          : sql`abs(hashtext(${spec.id}::text)) % ${sql.raw(String(totalBuckets))} = ${bucket - 1}`,
      ),
    )
    .orderBy(desc(spec.publishedAt))
    .limit(50000);

  if (rows.length === 0) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>';
  }

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n';
  xml += '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n';
  for (const row of rows) {
    const canonicalSlug = row.englishSlug || row.slug;
    if (!canonicalSlug) continue;
    const lastmodSource =
      (spec.table === articles
        ? getPublicEditorialModifiedAt(row.publishedAt, {
            editorialModifiedAt: row.editorialModifiedAt,
          })
        : row.updatedAt) || row.publishedAt;
    if (!lastmodSource) continue;
    const lastmod = new Date(lastmodSource).toISOString();
    const pubDate = row.publishedAt ? new Date(row.publishedAt) : new Date(0);
    let priority = "0.3";
    let changefreq = "yearly";
    if (pubDate > sevenDaysAgo) {
      priority = "0.9";
      changefreq = "hourly";
    } else if (pubDate > thirtyDaysAgo) {
      priority = "0.7";
      changefreq = "daily";
    }
    const img = absSitemapImage(row.imageUrl, baseUrl);
    xml += "  <url>\n";
    xml += `    <loc>${baseUrl}${pathPrefix}/${encodeURIComponent(canonicalSlug)}</loc>\n`;
    xml += `    <lastmod>${lastmod}</lastmod>\n`;
    xml += `    <changefreq>${changefreq}</changefreq>\n`;
    xml += `    <priority>${priority}</priority>\n`;
    if (img) {
      xml += `    <image:image><image:loc>${escapeSitemapXml(img)}</image:loc></image:image>\n`;
    }
    xml += "  </url>\n";
  }
  xml += "</urlset>";
  return xml;
}

export async function buildNewsSitemapXml(baseUrl = SITEMAP_BASE_URL): Promise<string> {
  const now = Date.now();
  const cache = readNewsSitemapMemoryCache();
  if (cache && now - cache.ts < 3 * 60 * 1000) {
    return cache.xml;
  }

  const cutoff = new Date(now - 48 * 60 * 60 * 1000);
  const now2 = new Date(now);
  type NewsTable = typeof articles | typeof enArticles | typeof urArticles;
  const baseFilter = (table: NewsTable) =>
    and(
      eq(table.status, "published"),
      isNotNull(table.publishedAt),
      isNotNull(table.title),
      ne(table.title, ""),
      gte(table.publishedAt, cutoff),
      lte(table.publishedAt, now2),
    );

  const NEWS_SITEMAP_TOTAL_LIMIT = 1000;
  const NEWS_AR_LIMIT = 800;
  const NEWS_EN_LIMIT = 100;
  const NEWS_UR_LIMIT = 100;

  const [arRecent, enRecent, urRecent] = await Promise.all([
    db
      .select({
        slug: articles.slug,
        englishSlug: articles.englishSlug,
        title: articles.title,
        publishedAt: articles.publishedAt,
      })
      .from(articles)
      .where(baseFilter(articles))
      .orderBy(desc(articles.publishedAt))
      .limit(NEWS_AR_LIMIT),
    db
      .select({
        slug: enArticles.slug,
        englishSlug: enArticles.englishSlug,
        title: enArticles.title,
        publishedAt: enArticles.publishedAt,
      })
      .from(enArticles)
      .where(baseFilter(enArticles))
      .orderBy(desc(enArticles.publishedAt))
      .limit(NEWS_EN_LIMIT),
    db
      .select({
        slug: urArticles.slug,
        englishSlug: urArticles.englishSlug,
        title: urArticles.title,
        publishedAt: urArticles.publishedAt,
      })
      .from(urArticles)
      .where(baseFilter(urArticles))
      .orderBy(desc(urArticles.publishedAt))
      .limit(NEWS_UR_LIMIT),
  ]);

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n';
  xml += '        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n';

  let written = 0;
  const writeNewsEntry = (
    canonicalSlug: string,
    pathPrefix: string,
    title: string,
    publishedAt: Date | null,
    publicationName: string,
    language: string,
  ) => {
    if (written >= NEWS_SITEMAP_TOTAL_LIMIT || !canonicalSlug || !title) return;
    written++;
    const pubDate = (publishedAt ? new Date(publishedAt) : new Date()).toISOString();
    xml += "  <url>\n";
    xml += `    <loc>${baseUrl}${pathPrefix}/${encodeURIComponent(canonicalSlug)}</loc>\n`;
    xml += "    <news:news>\n";
    xml += "      <news:publication>\n";
    xml += `        <news:name>${escapeSitemapXml(publicationName)}</news:name>\n`;
    xml += `        <news:language>${language}</news:language>\n`;
    xml += "      </news:publication>\n";
    xml += `      <news:publication_date>${pubDate}</news:publication_date>\n`;
    xml += `      <news:title>${escapeSitemapXml(title)}</news:title>\n`;
    xml += "    </news:news>\n";
    xml += "  </url>\n";
  };

  for (const a of arRecent) {
    writeNewsEntry(a.englishSlug || a.slug, "/article", a.title || "", a.publishedAt, "صحيفة سبق الإلكترونية", "ar");
  }
  for (const a of enRecent) {
    writeNewsEntry(a.englishSlug || a.slug, "/en/article", a.title || "", a.publishedAt, "Sabq News", "en");
  }
  for (const a of urRecent) {
    writeNewsEntry(a.englishSlug || a.slug, "/ur/article", a.title || "", a.publishedAt, "سبق نیوز", "ur");
  }

  xml += "</urlset>";
  writeNewsSitemapMemoryCache({ xml, ts: now });
  return xml;
}
