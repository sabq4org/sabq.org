import { serverApiFetch, serverApiUrl } from "./apiUrl";

export interface SeoBundleMeta {
  title: string;
  description: string;
  canonical: string;
  image: string;
  robots: string;
  googlebotNews?: string;
  locale: string;
  siteName: string;
  hreflang: { lang: string; href: string }[];
  publishedTime?: string;
  modifiedTime?: string;
  section?: string;
  tags?: string[];
}

export interface SeoBundle {
  slug: string;
  englishSlug: string | null;
  title: string;
  excerpt: string;
  contentHtml: string;
  imageUrl: string;
  publishedAt: string | null;
  updatedAt: string | null;
  author: string;
  articleType?: string | null;
  imageAlt?: string | null;
  imageCaption?: string | null;
  imageSource?: string | null;
  isAiGeneratedImage?: boolean;
  isAiGeneratedThumbnail?: boolean;
  reporterHref?: string | null;
  category: string | null;
  categoryHref: string | null;
  categoryLatest?: ArticleListItem[];
  articleTags?: ArticleTagLink[];
  keywords: string[];
  meta: SeoBundleMeta;
  jsonLd: Record<string, unknown>;
  updateLines?: Array<{ id: string; at: string; text: string }>;
}

export type Lang = "ar" | "en" | "ur";

export interface ArticleListItem {
  href: string;
  title: string;
  excerpt: string;
  imageUrl: string | null;
  publishedAt: string | null;
  newsType?: string | null;
  category?: string | null;
  categoryColor?: string | null;
}

export interface ArticleTagLink {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string | null;
  href: string;
}

export interface CategoryBundle {
  slug: string;
  englishSlug: string | null;
  name: string;
  description: string;
  canonical: string;
  color?: string | null;
  articles: ArticleListItem[];
  pagination?: {
    page: number;
    limit: number;
    hasMore: boolean;
    previousHref: string | null;
    nextHref: string | null;
  };
}

export interface HomeBundle {
  canonical: string;
  articles: ArticleListItem[];
  sections: { href: string; title: string; color?: string | null }[];
}

/**
 * The localized home/category contract is intentionally separate from the
 * Arabic legacy home bundle.  The API returns the same shape for both
 * English and Urdu, with `pagination: null` on the home page.
 */
export interface EditionArticleListItem extends ArticleListItem {
  id: string;
  slug: string;
  englishSlug: string | null;
  views: number;
}

export interface EditionBundle {
  lang: "en" | "ur";
  name: string;
  title: string;
  description: string;
  canonical: string;
  articles: EditionArticleListItem[];
  sections: { href: string; title: string }[];
  pagination: {
    page: number;
    limit: number;
    previousHref: string | null;
    nextHref: string | null;
    hasMore: boolean;
  } | null;
}

export interface ReporterBundle {
  slug: string;
  name: string;
  jobTitle: string;
  bio: string;
  imageUrl: string;
  canonical: string;
  articles: ArticleListItem[];
  jsonLd: Record<string, unknown>;
}

export interface MuqtarabAngleBundle {
  slug: string;
  name: string;
  description: string;
  imageUrl: string;
  writerName: string;
  writerBio: string;
  writerProfileUrl: string | null;
  canonical: string;
  topics: ArticleListItem[];
  jsonLd: Record<string, unknown>;
}

export interface MuqtarabTopicBundle {
  angleSlug: string;
  angleName: string;
  topicSlug: string;
  title: string;
  excerpt: string;
  contentHtml: string;
  imageUrl: string;
  publishedAt: string | null;
  updatedAt: string | null;
  canonical: string;
  jsonLd: Record<string, unknown>;
}

// ── Resilience: single fast retry on transient 502/503/504 + bounded stale-if-error ──
// The API's seoProjectionCacheMiddleware intentionally answers 503 whenever a
// breaking-news write bumps `seoCacheGeneration` mid-flight (~45/day for crawlers).
// A single 150ms retry lands on the new generation and succeeds with 200 OK.
// If the API is genuinely overloaded, a bounded last-good copy (300 entries,
// 10 min) avoids returning HTTP 500 to Googlebot/Bingbot. Real 404s ALWAYS
// evict the last-good copy so unpublished/archived content never resurfaces.
const ATTEMPT_TIMEOUT_MS = 2200;
const RETRY_DELAY_MS = 150;
const LAST_GOOD_MAX_ENTRIES = 300;
const LAST_GOOD_TTL_MS = 10 * 60 * 1000;

interface LastGoodEntry {
  data: unknown;
  storedAt: number;
}

const lastGoodCache = new Map<string, LastGoodEntry>();

function readLastGood<T>(key: string): T | null {
  const entry = lastGoodCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.storedAt > LAST_GOOD_TTL_MS) {
    lastGoodCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function writeLastGood(key: string, data: unknown): void {
  if (lastGoodCache.has(key)) lastGoodCache.delete(key);
  lastGoodCache.set(key, { data, storedAt: Date.now() });
  if (lastGoodCache.size > LAST_GOOD_MAX_ENTRIES) {
    const oldestKey = lastGoodCache.keys().next().value;
    if (oldestKey !== undefined) lastGoodCache.delete(oldestKey);
  }
}

export function clearSeoBundleLastGoodCache(): void {
  lastGoodCache.clear();
}

function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBundleWithResilience<T>(
  apiPath: string,
  label: string,
  allow404: boolean,
): Promise<T | null> {
  const url = serverApiUrl(apiPath);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await delay(RETRY_DELAY_MS);
    try {
      const res = await serverApiFetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      if (allow404 && res.status === 404) {
        lastGoodCache.delete(apiPath);
        return null;
      }
      if (res.ok) {
        const data = (await res.json()) as T;
        writeLastGood(apiPath, data);
        return data;
      }
      lastError = new Error(`${label} fetch failed: ${res.status} ${res.statusText}`);
      if (!isRetryableStatus(res.status)) break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  const stale = readLastGood<T>(apiPath);
  if (stale) {
    console.warn(`[web-next] serving last-good ${label} after origin error:`, lastError?.message);
    return stale;
  }
  throw lastError || new Error(`${label} fetch failed`);
}

/**
 * Fetch the aggregated SSR bundle for an article from the API.
 * Returns null on 404 (so the page can render notFound()), retries once on
 * transient 502/503/504, and falls back to a bounded last-good copy before
 * surfacing a 500.
 */
export async function getArticleSeoBundle(
  slug: string,
  lang: Lang = "ar",
  revalidate = 60,
): Promise<SeoBundle | null> {
  void revalidate;
  const apiPath = `/api/articles/${encodeURIComponent(slug)}/seo-bundle?lang=${lang}`;
  return fetchBundleWithResilience<SeoBundle>(apiPath, "seo-bundle", true);
}

export async function getCategoryBundle(
  slug: string,
  page = 1,
): Promise<CategoryBundle | null> {
  const normalizedPage = Number.isInteger(page) && page > 0 ? page : 1;
  const apiPath = `/api/categories/${encodeURIComponent(slug)}/seo-bundle?limit=30&page=${normalizedPage}`;
  return fetchBundleWithResilience<CategoryBundle>(apiPath, "category bundle", true);
}

export async function getHomeBundle(revalidate = 60): Promise<HomeBundle> {
  void revalidate;
  const result = await fetchBundleWithResilience<HomeBundle>(
    `/api/edge/home-bundle`,
    "home bundle",
    false,
  );
  if (!result) throw new Error("home bundle returned empty");
  return result;
}

function localizedEditionArticleHref(
  item: Partial<EditionArticleListItem>,
  lang: "en" | "ur",
): string | null {
  const slug = item.englishSlug || item.slug;
  if (!slug) return null;
  return `/${lang}/article/${encodeURIComponent(slug)}`;
}

function normalizeEditionBundle(
  value: unknown,
  lang: "en" | "ur",
): EditionBundle {
  if (!value || typeof value !== "object") {
    throw new Error("edition bundle returned invalid JSON");
  }
  const raw = value as Record<string, unknown>;
  if (raw.lang !== lang || typeof raw.name !== "string" || !raw.name.trim() ||
      typeof raw.title !== "string" || !raw.title.trim() ||
      typeof raw.description !== "string" || typeof raw.canonical !== "string" || !raw.canonical.trim() ||
      !Array.isArray(raw.articles) || !Array.isArray(raw.sections) ||
      (raw.pagination !== null && (typeof raw.pagination !== "object" || Array.isArray(raw.pagination)))) {
    throw new Error("edition bundle returned malformed identity");
  }
  const rawArticles = raw.articles;
  const articles = rawArticles.flatMap((entry) => {
    if (!entry || typeof entry !== "object") throw new Error("edition bundle returned malformed article");
    const item = entry as Partial<EditionArticleListItem>;
    const href = localizedEditionArticleHref(item, lang);
    if (!href || typeof item.title !== "string" || !item.title.trim() || typeof item.id !== "string" || !item.id.trim() ||
        typeof item.slug !== "string" || !item.slug.trim() ||
        (item.englishSlug !== null && typeof item.englishSlug !== "string") ||
        typeof item.views !== "number" || !Number.isFinite(item.views)) {
      throw new Error("edition bundle returned malformed article");
    }
    return [{
      href,
      title: item.title,
      excerpt: typeof item.excerpt === "string" ? item.excerpt : "",
      imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : null,
      publishedAt: typeof item.publishedAt === "string" ? item.publishedAt : null,
      newsType: typeof item.newsType === "string" ? item.newsType : null,
      category: typeof item.category === "string" ? item.category : null,
      categoryColor: typeof item.categoryColor === "string" ? item.categoryColor : null,
      id: item.id,
      slug: item.slug,
      englishSlug: item.englishSlug,
      views: item.views,
    } satisfies EditionArticleListItem];
  });
  const rawSections = raw.sections;
  const sections = rawSections.flatMap((entry) => {
    if (!entry || typeof entry !== "object") throw new Error("edition bundle returned malformed section");
    const section = entry as { href?: unknown; title?: unknown };
    if (typeof section.href !== "string" || !section.href || typeof section.title !== "string" || !section.title.trim()) {
      throw new Error("edition bundle returned malformed section");
    }
    return [{ href: section.href, title: section.title }];
  });
  const rawPagination = raw.pagination;
  let pagination: EditionBundle["pagination"] = null;
  if (rawPagination && typeof rawPagination === "object") {
    const p = rawPagination as Record<string, unknown>;
    if (typeof p.page !== "number" || !Number.isSafeInteger(p.page) || p.page < 1 ||
        typeof p.limit !== "number" || !Number.isSafeInteger(p.limit) || p.limit < 1 ||
        (p.previousHref !== null && (typeof p.previousHref !== "string" || !p.previousHref)) ||
        (p.nextHref !== null && (typeof p.nextHref !== "string" || !p.nextHref)) ||
        typeof p.hasMore !== "boolean") {
      throw new Error("edition bundle returned malformed pagination");
    }
    pagination = {
      page: p.page,
      limit: p.limit,
      previousHref: p.previousHref,
      nextHref: p.nextHref,
      hasMore: p.hasMore,
    };
  }
  return {
    lang,
    name: raw.name,
    title: raw.title,
    description: raw.description,
    canonical: raw.canonical,
    articles,
    sections,
    pagination,
  };
}

/** Fetch the aggregated English/Urdu home or category SSR bundle. */
export async function getEditionBundle(
  lang: "en" | "ur",
  options: { category?: string; page?: number } = {},
): Promise<EditionBundle | null> {
  const apiParams = new URLSearchParams({ lang });
  if (options.category) apiParams.set("category", options.category);
  if (options.category && options.page && options.page > 1) {
    apiParams.set("page", String(options.page));
  }
  const apiPath = `/api/edge/edition-bundle?${apiParams.toString()}`;
  const result = await fetchBundleWithResilience<unknown>(apiPath, "edition bundle", true);
  return result ? normalizeEditionBundle(result, lang) : null;
}

export { localizedEditionArticleHref };

export async function getReporterSeoBundle(slug: string): Promise<ReporterBundle | null> {
  const apiPath = `/api/reporters/${encodeURIComponent(slug)}/seo-bundle`;
  return fetchBundleWithResilience<ReporterBundle>(apiPath, "reporter bundle", true);
}

export async function getMuqtarabAngleSeoBundle(
  angleSlug: string,
): Promise<MuqtarabAngleBundle | null> {
  const apiPath = `/api/muqtarab/${encodeURIComponent(angleSlug)}/seo-bundle`;
  return fetchBundleWithResilience<MuqtarabAngleBundle>(apiPath, "muqtarab angle bundle", true);
}

export async function getMuqtarabTopicSeoBundle(
  angleSlug: string,
  topicSlug: string,
): Promise<MuqtarabTopicBundle | null> {
  const apiPath = `/api/muqtarab/${encodeURIComponent(angleSlug)}/topic/${encodeURIComponent(topicSlug)}/seo-bundle`;
  return fetchBundleWithResilience<MuqtarabTopicBundle>(apiPath, "muqtarab topic bundle", true);
}
