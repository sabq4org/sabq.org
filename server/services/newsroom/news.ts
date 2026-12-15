import { type SQLWrapper, and, desc, eq, exists, gte, ilike, inArray, isNotNull, isNull, lte, ne, not, or, sql } from "drizzle-orm";
import { alias as aliasedTable } from "drizzle-orm/pg-core";
import { articles, categories, enArticles, enCategories, urArticles, urCategories, users } from "@shared/schema";
import { normalizeBylineName, isInstitutionalByline } from "@shared/publicByline";
import { htmlToPlainText } from "../../utils/newsArticleSchema";
import { db } from "../../db";

export type Language = "ar" | "en" | "ur";

export type NewsSummary = {
  title: string;
  slug: string;
  url: string;
  lang: Language;
  publishedAt: string;
  updatedAt: string;
  summary: string;
  section: string | null;
  breaking: boolean;
};

export type NewsArticle = NewsSummary & {
  body: string | null;
  author: string | null;
  markdownUrl: string;
};

type NewsInput = { lang: Language; limit: number; q?: string; section?: string; breaking?: boolean };

const MAX_LIMIT = 100;
const MAX_QUERY_LENGTH = 80;
const MIN_QUERY_LENGTH = 3;
const SEARCH_LOOKBACK_MS = 180 * 24 * 60 * 60 * 1000;
const SITE_ORIGIN = "https://sabq.org";
const API_ORIGIN = "https://api.sabq.org";

type NewsRow = {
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
  // Do not allow user supplied LIKE wildcards to alter the query. The title
  // predicate is deliberately bounded by the caller's limit; slugs use
  // equality below.
  const query = (value ?? "").replace(/[\\%_]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH);
  return query.length >= MIN_QUERY_LENGTH ? query : "";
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

function markdownUrl(lang: Language, slug: string): string {
  return `${API_ORIGIN}/api/newsroom/v1/article.md?lang=${lang}&slug=${encodeURIComponent(slug)}`;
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

function rowToSummary(row: NewsRow, lang: Language): NewsSummary | null {
  const slug = canonicalSlug(row);
  const publishedAt = iso(row.publishedAt);
  if (row.status !== "published" || !slug || !publishedAt || !row.title?.trim()) return null;
  if (new Date(publishedAt).getTime() > Date.now()) return null;
  const sectionSlug = row.categoryEnglishSlug || row.categorySlug;
  // The AI-use policy permits short summaries with attribution, not article
  // bodies. Keep this projection metadata-only and cap it at 100 words.
  const plainExcerpt = shortSummary(row.excerpt || "");
  return {
    title: row.title.trim(),
    slug,
    url: publicUrl(lang, slug),
    lang,
    publishedAt,
    updatedAt: iso(row.updatedAt, publishedAt),
    summary: plainExcerpt,
    section: sectionSlug ? sectionSlug.trim() || null : null,
    breaking: row.newsType === "breaking",
  };
}

function rowToArticle(row: NewsRow, lang: Language): NewsArticle | null {
  const summary = rowToSummary(row, lang);
  if (!summary) return null;
  const slug = summary.slug;
  return {
    ...summary,
    body: null,
    author: publicAuthor(row, lang),
    markdownUrl: markdownUrl(lang, slug),
  };
}

function searchCondition(column: Parameters<typeof ilike>[0], value: string | undefined) {
  const q = cleanQuery(value);
  return q ? ilike(column, `%${q}%`) : null;
}

function searchFrom(input: QueryInput): Date | null {
  return cleanQuery(input.q) ? new Date(input.now.getTime() - SEARCH_LOOKBACK_MS) : null;
}

type QueryInput = { q?: string; section?: string; breaking?: boolean; slug?: string; now: Date; limit: number };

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
  const search = searchCondition(articles.title, input.q);
  if (search) conditions.push(search);
  const searchDate = searchFrom(input);
  if (searchDate) conditions.push(gte(articles.publishedAt, searchDate));
  if (input.breaking !== undefined) conditions.push(input.breaking ? eq(articles.newsType, "breaking") : ne(articles.newsType, "breaking"));
  if (input.slug) conditions.push(or(eq(articles.slug, input.slug), eq(articles.englishSlug, input.slug)));
  if (input.section?.trim()) conditions.push(or(eq(categories.slug, input.section.trim()), eq(categories.englishSlug, input.section.trim())));
  return db.select({
    status: articles.status, title: articles.title, slug: articles.slug, englishSlug: articles.englishSlug, excerpt: articles.excerpt,
    publishedAt: articles.publishedAt, updatedAt: articles.updatedAt, newsType: articles.newsType,
    articleType: articles.articleType, categorySlug: categories.slug, categoryEnglishSlug: categories.englishSlug,
    categoryName: categories.nameAr, authorFirstName: author.firstName, authorLastName: author.lastName,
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
  const search = searchCondition(enArticles.title, input.q);
  if (search) conditions.push(search);
  const searchDate = searchFrom(input);
  if (searchDate) conditions.push(gte(enArticles.publishedAt, searchDate));
  if (input.breaking !== undefined) conditions.push(input.breaking ? eq(enArticles.newsType, "breaking") : ne(enArticles.newsType, "breaking"));
  if (input.slug) conditions.push(or(eq(enArticles.slug, input.slug), eq(enArticles.englishSlug, input.slug))!);
  if (input.section?.trim()) conditions.push(eq(enCategories.slug, input.section.trim()));
  return db.select({
    status: enArticles.status, title: enArticles.title, slug: enArticles.slug, englishSlug: enArticles.englishSlug, excerpt: enArticles.excerpt,
    publishedAt: enArticles.publishedAt, updatedAt: enArticles.updatedAt, newsType: enArticles.newsType,
    articleType: enArticles.articleType, categorySlug: enCategories.slug, categoryName: enCategories.name,
    authorFirstName: author.firstName, authorLastName: author.lastName, authorFirstNameEn: author.firstNameEn,
    authorLastNameEn: author.lastNameEn, reporterFirstName: reporter.firstName, reporterLastName: reporter.lastName,
    reporterFirstNameEn: reporter.firstNameEn, reporterLastNameEn: reporter.lastNameEn,
  }).from(enArticles)
    .leftJoin(enCategories, eq(enArticles.categoryId, enCategories.id))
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
  const search = searchCondition(urArticles.title, input.q);
  if (search) conditions.push(search);
  const searchDate = searchFrom(input);
  if (searchDate) conditions.push(gte(urArticles.publishedAt, searchDate));
  if (input.breaking !== undefined) conditions.push(input.breaking ? eq(urArticles.newsType, "breaking") : ne(urArticles.newsType, "breaking"));
  if (input.slug) conditions.push(or(eq(urArticles.slug, input.slug), eq(urArticles.englishSlug, input.slug))!);
  if (input.section?.trim()) conditions.push(eq(urCategories.slug, input.section.trim()));
  return db.select({
    status: urArticles.status, title: urArticles.title, slug: urArticles.slug, englishSlug: urArticles.englishSlug, excerpt: urArticles.excerpt,
    publishedAt: urArticles.publishedAt, updatedAt: urArticles.updatedAt, newsType: urArticles.newsType,
    articleType: urArticles.articleType, categorySlug: urCategories.slug, categoryName: urCategories.name,
    authorFirstName: author.firstName, authorLastName: author.lastName, authorFirstNameEn: author.firstNameEn,
    authorLastNameEn: author.lastNameEn, reporterFirstName: reporter.firstName, reporterLastName: reporter.lastName,
    reporterFirstNameEn: reporter.firstNameEn, reporterLastNameEn: reporter.lastNameEn,
  }).from(urArticles)
    .leftJoin(urCategories, eq(urArticles.categoryId, urCategories.id))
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
  const queryInput = { ...input, now, limit: boundedLimit(input.limit) };
  const rows = lang === "ar" ? await queryArabic(queryInput) : lang === "en" ? await queryEnglish(queryInput) : await queryUrdu(queryInput);
  return rows.map((row) => rowToSummary(row, lang)).filter((row): row is NewsSummary => Boolean(row));
}

export async function getArticle(input: { lang: Language; slug: string }): Promise<NewsArticle | null> {
  const lang = input.lang;
  if (lang !== "ar" && lang !== "en" && lang !== "ur") throw new RangeError("Unsupported language");
  const slug = input.slug.trim();
  if (!slug || slug.length > 300) return null;
  const queryInput = { now: new Date(), slug, limit: 1 };
  const rows = lang === "ar" ? await queryArabic(queryInput) : lang === "en" ? await queryEnglish(queryInput) : await queryUrdu(queryInput);
  return rows.length ? rowToArticle(rows[0], lang) : null;
}

export async function listSections(input: { lang: Language }): Promise<{ slug: string; name: string }[]> {
  const lang = input.lang;
  if (lang !== "ar" && lang !== "en" && lang !== "ur") throw new RangeError("Unsupported language");
  if (lang === "ar") {
    const rows = await db.select({ slug: categories.slug, englishSlug: categories.englishSlug, name: categories.nameAr })
      .from(categories).where(and(inArray(categories.status, ["visible", "active"]), eq(categories.isIfoxCategory, false)))
      .orderBy(desc(categories.displayOrder), categories.slug).limit(MAX_LIMIT);
    return rows.flatMap((row) => row.name.trim() && (row.englishSlug || row.slug).trim() ? [{ slug: (row.englishSlug || row.slug).trim(), name: row.name.trim() }] : []);
  }
  if (lang === "en") {
    const rows = await db.select({ slug: enCategories.slug, name: enCategories.name }).from(enCategories)
      .where(eq(enCategories.status, "active")).orderBy(desc(enCategories.displayOrder), enCategories.slug).limit(MAX_LIMIT);
    return rows.flatMap((row) => row.name.trim() ? [{ slug: row.slug, name: row.name.trim() }] : []);
  }
  const rows = await db.select({ slug: urCategories.slug, name: urCategories.name }).from(urCategories)
    .where(eq(urCategories.status, "active")).orderBy(desc(urCategories.displayOrder), urCategories.slug).limit(MAX_LIMIT);
  return rows.flatMap((row) => row.name.trim() ? [{ slug: row.slug, name: row.name.trim() }] : []);
}
