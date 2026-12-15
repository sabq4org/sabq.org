import { type SQLWrapper, and, desc, eq, exists, ilike, inArray, isNotNull, isNull, lte, ne, not, or, sql } from "drizzle-orm";
import { alias as aliasedTable } from "drizzle-orm/pg-core";
import { articles, categories, enArticles, enCategories, urArticles, urCategories, users } from "@shared/schema";
import { isPubliclyVisible } from "@shared/articleVisibility";
import { normalizeBylineName, isInstitutionalByline } from "@shared/publicByline";
import { htmlToPlainText } from "../../utils/newsArticleSchema";
import { db } from "../../db";
import { fullBodyEnabled } from "./flags";

export type Language = "ar" | "en" | "ur";

export type NewsSummary = {
  title: string;
  slug: string;
  url: string;
  lang: Language;
  publishedAt: string;
  updatedAt: string;
  summary: string;
  section: { slug: string; path: string; name: string; nameEn: string; url: string } | null;
  id: string;
  language: Language;
  dateModified: string;
  markdownUrl: string;
  image: { url: string; alt: string | null } | null;
  author: string | null;
  breaking: boolean;
};

export type NewsArticle = NewsSummary & {
  body?: string | null;
  wordCount?: number;
  author: string | null;
  markdownUrl: string;
};

type NewsInput = { lang: Language; limit: number; q?: string; section?: string; breaking?: boolean };

const MAX_LIMIT = 100;
const MAX_QUERY_LENGTH = 100;
const MIN_QUERY_LENGTH = 3;
const SITE_ORIGIN = "https://sabq.org";

type NewsRow = {
  id?: string;
  content?: string | null;
  imageUrl?: string | null;
  categoryNameEn?: string | null;
  title: string | null;
  slug: string | null;
  englishSlug: string | null;
  excerpt: string | null;
  publishedAt: Date | string | null;
  updatedAt: Date | string | null;
  status: string | null;
  newsType: string | null;
  articleType: string | null;
  categorySlug: string | null;
  categoryEnglishSlug?: string | null;
  categoryName: string | null;
  authorFirstName: string | null;
  authorLastName: string | null;
  authorFirstNameEn: string | null;
  authorLastNameEn: string | null;
  reporterFirstName: string | null;
  reporterLastName: string | null;
  reporterFirstNameEn: string | null;
  reporterLastNameEn: string | null;
};

function boundedLimit(value: number): number {
  if (!Number.isFinite(value)) return 20;
  return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(value)));
}

function cleanQuery(value: string | undefined): string {
  const query = (value ?? "").trim();
  return query.length >= MIN_QUERY_LENGTH && query.length <= MAX_QUERY_LENGTH ? query : "";
}

function iso(value: Date | string | null | undefined, fallback = ""): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function canonicalSlug(row: Pick<NewsRow, "slug" | "englishSlug">): string | null {
  const slug = (row.englishSlug || row.slug || "").trim();
  return slug || null;
}

function publicUrl(lang: Language, slug: string): string {
  const prefix = lang === "ar" ? "/article" : `/${lang}/article`;
  return `${SITE_ORIGIN}${prefix}/${encodeURIComponent(slug)}`;
}

function markdownUrl(lang: Language, slug: string, date: string): string {
  const prefix = lang === "ar" ? "" : `/${lang}`;
  return `${SITE_ORIGIN}${prefix}/md/articles/${date.slice(0, 4)}/${date.slice(5, 7)}/${encodeURIComponent(slug)}.md`;
}

function publicAuthor(row: NewsRow, lang: Language): string | null {
  const names = (isReporter: boolean) => {
    if (lang === "en") {
      return normalizeBylineName(
        isReporter
          ? (row.reporterFirstNameEn || row.reporterFirstName)
          : (row.authorFirstNameEn || row.authorFirstName),
        isReporter
          ? (row.reporterLastNameEn || row.reporterLastName)
          : (row.authorLastNameEn || row.authorLastName),
      );
    }
    return normalizeBylineName(
      isReporter ? row.reporterFirstName : row.authorFirstName,
      isReporter ? row.reporterLastName : row.authorLastName,
    );
  };
  const name = names(true) || names(false);
  return name && !isInstitutionalByline(name) ? name : null;
}

function shortSummary(value: string): string {
  const words = htmlToPlainText(value).replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  return words.slice(0, 100).join(" ");
}

function absoluteImage(value: string | null | undefined): { url: string; alt: null } | null {
  if (!value) return null;
  try {
    const url = new URL(value, SITE_ORIGIN);
    return ["http:", "https:"].includes(url.protocol) ? { url: url.href, alt: null } : null;
  } catch { return null; }
}

function rowToSummary(row: NewsRow, lang: Language): NewsSummary | null {
  const slug = canonicalSlug(row);
  const publishedAt = iso(row.publishedAt);
  if (!isPubliclyVisible(row) || !slug || !publishedAt || !row.title?.trim()) return null;
  if (new Date(publishedAt).getTime() > Date.now()) return null;
  // Arabic categories carry an opaque short id in englishSlug (e.g. "CWtMvGT"
  // for saudi); the public section path is always the category slug.
  const sectionSlug = row.categorySlug;
  // Summaries stay capped at 100 words. The article body is added only by
  // rowToArticle (get_article), never in list or search results.
  const plainExcerpt = shortSummary(row.excerpt || "");
  return {
    id: row.id || "",
    language: lang,
    title: row.title.trim(),
    slug,
    url: publicUrl(lang, slug),
    lang,
    publishedAt,
    updatedAt: iso(row.updatedAt, publishedAt),
    summary: plainExcerpt,
    section: sectionSlug?.trim() ? { slug: sectionSlug.trim(), path: sectionSlug.trim(),
      name: row.categoryName || sectionSlug.trim(), nameEn: row.categoryNameEn || row.categoryName || sectionSlug.trim(),
      url: `${SITE_ORIGIN}${lang === "ar" ? "" : `/${lang}`}/category/${encodeURIComponent(sectionSlug.trim())}` } : null,
    dateModified: iso(row.updatedAt, publishedAt),
    markdownUrl: markdownUrl(lang, slug, publishedAt),
    image: absoluteImage(row.imageUrl),
    author: publicAuthor(row, lang),
    breaking: row.newsType === "breaking",
  };
}

function rowToArticle(row: NewsRow, lang: Language): NewsArticle | null {
  const summary = rowToSummary(row, lang);
  if (!summary) return null;
  if (!fullBodyEnabled() || !row.content) return summary;
  const content = row.content.replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(?:div|aside|p)\b[^>]*(?:class|id)=["'][^"']*(?:advert|ads|read-also)[^"']*["'][^>]*>[\s\S]*?<\/(?:div|aside|p)>/gi, "")
    .replace(/<h([1-6])\b[^>]*>/gi, (_match, level: string) => `\n\n${"#".repeat(Number(level))} `)
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/(?:p|div|h[1-6]|li)>|<br\s*\/?>/gi, "\n");
  const body = content.split(/\n+/).map(line => htmlToPlainText(line)
    .replace(/<[^>]*>/g, "").replace(/javascript\s*:/gi, ""))
    .filter(line => line && !/اقرأ أيضاً|اقرأ أيضا|read also/i.test(line)).join("\n\n");
  return { ...summary, body, wordCount: body.split(/\s+/).filter(Boolean).length };
}

function searchCondition(title: Parameters<typeof ilike>[0], excerpt: Parameters<typeof ilike>[0], value: string | undefined) {
  const q = cleanQuery(value);
  if (!q) return null;
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return or(ilike(title, pattern), ilike(excerpt, pattern));
}

type QueryInput = { q?: string; section?: string; breaking?: boolean; slug?: string; now: Date; limit: number; withBody?: boolean };

type Byline = Record<"firstName" | "lastName" | "firstNameEn" | "lastNameEn", SQLWrapper>;
function eligibleByline(author: Byline, reporter: Byline) {
  return sql`concat_ws(' ', ${author.firstName}, ${author.lastName}, ${author.firstNameEn}, ${author.lastNameEn}, ${reporter.firstName}, ${reporter.lastName}, ${reporter.firstNameEn}, ${reporter.lastNameEn}) !~* '(^|[^[:alnum:]ء-ي])(واس|رويترز|reuters|agency|وكالة|أ ف ب|AFP)($|[^[:alnum:]ء-ي])'`;
}

export function arabicEligibility(author: Byline, reporter: Byline, now: Date) {
  return and(
    eq(articles.status, "published"), isNotNull(articles.publishedAt), lte(articles.publishedAt, now),
    ne(articles.title, ""), eq(articles.articleType, "news"),
    or(isNull(articles.isPaid), eq(articles.isPaid, false)),
    or(isNull(articles.isPublisherContent), eq(articles.isPublisherContent, false)),
    or(isNull(articles.isPublisherNews), eq(articles.isPublisherNews, false)),
    not(inArray(articles.source, ["syndicated", "agency", "advertising", "sponsored"])),
    isNull(articles.publisherId),
    eligibleByline(author, reporter),
  );
}

// Translations store the source ID, not the source's publication rights.
// A withdrawn or missing original must also close the translated projection.
function translationEligibility(meta: typeof enArticles.seoMetadata | typeof urArticles.seoMetadata, now: Date) {
  const author = aliasedTable(users, "original_author");
  const reporter = aliasedTable(users, "original_reporter");
  const sourceId = sql`${meta}->>'sourceArticleId'`;
  return and(
    sql`coalesce(${meta}->>'source', '') not in ('agency', 'advertising', 'sponsored', 'syndicated')`,
    sql`coalesce(${meta}->>'publisherId', ${meta}->>'onBehalfPublisherId', ${meta}->>'publisherUserId', ${meta}->>'publisherOwnerUserId') is null`,
    sql`coalesce(${meta}->>'isPaid', 'false') = 'false'`,
    or(isNull(sourceId), exists(db.select({ id: articles.id }).from(articles)
      .leftJoin(author, eq(articles.authorId, author.id))
      .leftJoin(reporter, eq(articles.reporterId, reporter.id))
      .where(and(eq(articles.id, sourceId), arabicEligibility(author, reporter, now))))),
  );
}

async function queryArabic(input: QueryInput): Promise<NewsRow[]> {
  const author = aliasedTable(users, "ar_news_author");
  const reporter = aliasedTable(users, "ar_news_reporter");
  const conditions = [arabicEligibility(author, reporter, input.now)];
  const search = searchCondition(articles.title, articles.excerpt, input.q);
  if (search) conditions.push(search);
  if (input.breaking !== undefined) conditions.push(input.breaking ? eq(articles.newsType, "breaking") : ne(articles.newsType, "breaking"));
  if (input.slug) conditions.push(or(eq(articles.slug, input.slug), eq(articles.englishSlug, input.slug)));
  if (input.section?.trim()) conditions.push(or(eq(categories.slug, input.section.trim()), eq(categories.englishSlug, input.section.trim())));
  return db.select({
    id: articles.id, imageUrl: articles.imageUrl, ...(input.slug && input.withBody !== false && fullBodyEnabled() ? { content: articles.content } : {}), status: articles.status, title: articles.title, slug: articles.slug, englishSlug: articles.englishSlug, excerpt: articles.excerpt,
    publishedAt: articles.publishedAt, updatedAt: articles.updatedAt, newsType: articles.newsType,
    articleType: articles.articleType, categorySlug: categories.slug, categoryEnglishSlug: categories.englishSlug,
    categoryName: categories.nameAr, categoryNameEn: categories.nameEn, authorFirstName: author.firstName, authorLastName: author.lastName,
    authorFirstNameEn: author.firstNameEn, authorLastNameEn: author.lastNameEn,
    reporterFirstName: reporter.firstName, reporterLastName: reporter.lastName,
    reporterFirstNameEn: reporter.firstNameEn, reporterLastNameEn: reporter.lastNameEn,
  }).from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(author, and(eq(articles.authorId, author.id), isNull(author.deletedAt)))
    .leftJoin(reporter, and(eq(articles.reporterId, reporter.id), isNull(reporter.deletedAt)))
    .where(and(...conditions))
    .orderBy(desc(articles.publishedAt), desc(articles.id))
    .limit(input.limit);
}

async function queryEnglish(input: QueryInput): Promise<NewsRow[]> {
  const author = aliasedTable(users, "en_news_author");
  const reporter = aliasedTable(users, "en_news_reporter");
  const conditions = [
    eq(enArticles.status, "published"), isNotNull(enArticles.publishedAt), lte(enArticles.publishedAt, input.now),
    ne(enArticles.title, ""), eq(enArticles.articleType, "news"),
    translationEligibility(enArticles.seoMetadata, input.now),
    eligibleByline(author, reporter),
  ];
  const search = searchCondition(enArticles.title, enArticles.excerpt, input.q);
  if (search) conditions.push(search);
  if (input.breaking !== undefined) conditions.push(input.breaking ? eq(enArticles.newsType, "breaking") : ne(enArticles.newsType, "breaking"));
  if (input.slug) conditions.push(or(eq(enArticles.slug, input.slug), eq(enArticles.englishSlug, input.slug))!);
  if (input.section?.trim()) conditions.push(eq(enCategories.slug, input.section.trim()));
  return db.select({
    id: enArticles.id, imageUrl: enArticles.imageUrl, ...(input.slug && input.withBody !== false && fullBodyEnabled() ? { content: enArticles.content } : {}), status: enArticles.status, title: enArticles.title, slug: enArticles.slug, englishSlug: enArticles.englishSlug, excerpt: enArticles.excerpt,
    publishedAt: enArticles.publishedAt, updatedAt: enArticles.updatedAt, newsType: enArticles.newsType,
    articleType: enArticles.articleType, categorySlug: enCategories.slug, categoryName: categories.nameAr, categoryNameEn: enCategories.name,
    authorFirstName: author.firstName, authorLastName: author.lastName, authorFirstNameEn: author.firstNameEn,
    authorLastNameEn: author.lastNameEn, reporterFirstName: reporter.firstName, reporterLastName: reporter.lastName,
    reporterFirstNameEn: reporter.firstNameEn, reporterLastNameEn: reporter.lastNameEn,
  }).from(enArticles)
    .leftJoin(enCategories, eq(enArticles.categoryId, enCategories.id))
    .leftJoin(categories, or(eq(categories.englishSlug, enCategories.slug), eq(categories.slug, enCategories.slug)))
    .leftJoin(author, and(eq(enArticles.authorId, author.id), isNull(author.deletedAt)))
    .leftJoin(reporter, and(eq(enArticles.reporterId, reporter.id), isNull(reporter.deletedAt)))
    .where(and(...conditions))
    .orderBy(desc(enArticles.publishedAt), desc(enArticles.id))
    .limit(input.limit);
}

async function queryUrdu(input: QueryInput): Promise<NewsRow[]> {
  const author = aliasedTable(users, "ur_news_author");
  const reporter = aliasedTable(users, "ur_news_reporter");
  const conditions = [
    eq(urArticles.status, "published"), isNotNull(urArticles.publishedAt), lte(urArticles.publishedAt, input.now),
    ne(urArticles.title, ""), eq(urArticles.articleType, "news"),
    translationEligibility(urArticles.seoMetadata, input.now),
    eligibleByline(author, reporter),
  ];
  const search = searchCondition(urArticles.title, urArticles.excerpt, input.q);
  if (search) conditions.push(search);
  if (input.breaking !== undefined) conditions.push(input.breaking ? eq(urArticles.newsType, "breaking") : ne(urArticles.newsType, "breaking"));
  if (input.slug) conditions.push(or(eq(urArticles.slug, input.slug), eq(urArticles.englishSlug, input.slug))!);
  if (input.section?.trim()) conditions.push(eq(urCategories.slug, input.section.trim()));
  return db.select({
    id: urArticles.id, imageUrl: urArticles.imageUrl, ...(input.slug && input.withBody !== false && fullBodyEnabled() ? { content: urArticles.content } : {}), status: urArticles.status, title: urArticles.title, slug: urArticles.slug, englishSlug: urArticles.englishSlug, excerpt: urArticles.excerpt,
    publishedAt: urArticles.publishedAt, updatedAt: urArticles.updatedAt, newsType: urArticles.newsType,
    articleType: urArticles.articleType, categorySlug: urCategories.slug, categoryName: categories.nameAr, categoryNameEn: categories.nameEn,
    authorFirstName: author.firstName, authorLastName: author.lastName, authorFirstNameEn: author.firstNameEn,
    authorLastNameEn: author.lastNameEn, reporterFirstName: reporter.firstName, reporterLastName: reporter.lastName,
    reporterFirstNameEn: reporter.firstNameEn, reporterLastNameEn: reporter.lastNameEn,
  }).from(urArticles)
    .leftJoin(urCategories, eq(urArticles.categoryId, urCategories.id))
    .leftJoin(categories, or(eq(categories.englishSlug, urCategories.slug), eq(categories.slug, urCategories.slug)))
    .leftJoin(author, and(eq(urArticles.authorId, author.id), isNull(author.deletedAt)))
    .leftJoin(reporter, and(eq(urArticles.reporterId, reporter.id), isNull(reporter.deletedAt)))
    .where(and(...conditions))
    .orderBy(desc(urArticles.publishedAt), desc(urArticles.id))
    .limit(input.limit);
}

export async function listNews(input: NewsInput): Promise<NewsSummary[]> {
  const lang = input.lang;
  if (lang !== "ar" && lang !== "en" && lang !== "ur") throw new RangeError("Unsupported language");
  if (input.q !== undefined && !cleanQuery(input.q)) throw new RangeError("Invalid search phrase");
  const now = new Date();
  const queryInput = { ...input, section: input.section?.replace(/^\/?(?:(?:en|ur)\/)?category\//, ""), now, limit: boundedLimit(input.limit) };
  const rows = lang === "ar" ? await queryArabic(queryInput) : lang === "en" ? await queryEnglish(queryInput) : await queryUrdu(queryInput);
  return rows.map((row) => rowToSummary(row, lang)).filter((row): row is NewsSummary => Boolean(row));
}

export async function getArticle(input: { lang: Language; slug: string; include_body?: boolean }): Promise<NewsArticle | null> {
  const lang = input.lang;
  if (lang !== "ar" && lang !== "en" && lang !== "ur") throw new RangeError("Unsupported language");
  const slug = input.slug.trim();
  if (!slug || slug.length > 300) return null;
  const queryInput = { now: new Date(), slug, limit: 1, withBody: input.include_body !== false };
  const rows = lang === "ar" ? await queryArabic(queryInput) : lang === "en" ? await queryEnglish(queryInput) : await queryUrdu(queryInput);
  return rows.length ? rowToArticle(input.include_body === false ? { ...rows[0], content: null } : rows[0], lang) : null;
}

type Section = { slug: string; path: string; name: string; nameEn: string; url: string };

// The category join matches either slug or englishSlug, so one translated
// category can fan out into several rows. Keep the first row per slug.
function uniqueSections(items: Section[]): Section[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.slug) && seen.add(item.slug));
}

export async function listSections(input: { lang: Language }): Promise<{ slug: string; path: string; name: string; nameEn: string; url: string }[]> {
  const lang = input.lang;
  if (lang !== "ar" && lang !== "en" && lang !== "ur") throw new RangeError("Unsupported language");
  if (lang === "ar") {
    const rows = await db.select({ slug: categories.slug, englishSlug: categories.englishSlug, name: categories.nameAr, nameEn: categories.nameEn })
      .from(categories).where(and(inArray(categories.status, ["visible", "active"]), eq(categories.isIfoxCategory, false)))
      .orderBy(desc(categories.displayOrder), categories.slug).limit(MAX_LIMIT);
    return rows.flatMap((row) => row.name.trim() && row.slug.trim() ? [{ slug: row.slug.trim(), path: row.slug.trim(), name: row.name.trim(), nameEn: row.nameEn || row.name.trim(), url: `${SITE_ORIGIN}/category/${encodeURIComponent(row.slug.trim())}` }] : []);
  }
  if (lang === "en") {
    const rows = await db.select({ slug: enCategories.slug, name: enCategories.name, nameAr: categories.nameAr, nameEn: categories.nameEn }).from(enCategories)
      .leftJoin(categories, or(eq(categories.englishSlug, enCategories.slug), eq(categories.slug, enCategories.slug)))
      .where(eq(enCategories.status, "active")).orderBy(desc(enCategories.displayOrder), enCategories.slug).limit(MAX_LIMIT);
    return uniqueSections(rows.flatMap((row) => row.name.trim() ? [{ slug: row.slug, path: row.slug, name: row.nameAr || row.name.trim(), nameEn: row.nameEn || row.name.trim(), url: `${SITE_ORIGIN}/${lang}/category/${encodeURIComponent(row.slug)}` }] : []));
  }
  const rows = await db.select({ slug: urCategories.slug, name: urCategories.name, nameAr: categories.nameAr, nameEn: categories.nameEn }).from(urCategories)
      .leftJoin(categories, or(eq(categories.englishSlug, urCategories.slug), eq(categories.slug, urCategories.slug)))
    .where(eq(urCategories.status, "active")).orderBy(desc(urCategories.displayOrder), urCategories.slug).limit(MAX_LIMIT);
  return uniqueSections(rows.flatMap((row) => row.name.trim() ? [{ slug: row.slug, path: row.slug, name: row.nameAr || row.name.trim(), nameEn: row.nameEn || row.name.trim(), url: `${SITE_ORIGIN}/${lang}/category/${encodeURIComponent(row.slug)}` }] : []));
}
