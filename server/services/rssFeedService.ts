import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import { alias as aliasedTable } from "drizzle-orm/pg-core";
import { articles, categories, users } from "@shared/schema";
import { db } from "../db";
import { arabicEligibility } from "./newsroom/news";

// Public Arabic feeds follow the same publication rule as «مركز سبق للذكاء
// الاصطناعي» (/ai/news): Sabq's own news only. Opinion has its own feed;
// agency, paid and publisher content never appear in a public feed.

export type ArabicFeedKind = "latest" | "breaking" | "mostRead" | "opinion";

export type ArabicFeedItem = {
  id: string;
  title: string;
  slug: string;
  englishSlug: string | null;
  excerpt: string | null;
  imageUrl: string | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
  categoryName: string | null;
  categorySlug: string | null;
  byline: string | null;
};

export type FeedCategory = {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  description: string | null;
  icon: string | null;
  color: string | null;
};

const MOST_READ_WINDOW_MS = 24 * 60 * 60 * 1000;

function joinName(first: string | null | undefined, last: string | null | undefined): string | null {
  const name = [first, last].map((part) => (part || "").trim()).filter(Boolean).join(" ");
  return name || null;
}

export async function listArabicFeedItems(input: {
  kind: ArabicFeedKind;
  limit: number;
  categoryId?: string;
  now?: Date;
}): Promise<ArabicFeedItem[]> {
  const now = input.now ?? new Date();
  const author = aliasedTable(users, "rss_author");
  const reporter = aliasedTable(users, "rss_reporter");

  const conditions = input.kind === "opinion"
    ? [
        eq(articles.status, "published"), isNotNull(articles.publishedAt), lte(articles.publishedAt, now),
        ne(articles.title, ""), eq(articles.articleType, "opinion"),
        or(isNull(articles.isPaid), eq(articles.isPaid, false)),
        isNull(articles.publisherId),
      ]
    : [arabicEligibility(author, reporter, now)];
  if (input.kind === "breaking") conditions.push(eq(articles.newsType, "breaking"));
  if (input.kind === "mostRead") conditions.push(gte(articles.publishedAt, new Date(now.getTime() - MOST_READ_WINDOW_MS)));
  if (input.categoryId) conditions.push(eq(articles.categoryId, input.categoryId));

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      englishSlug: articles.englishSlug,
      excerpt: articles.excerpt,
      imageUrl: articles.imageUrl,
      publishedAt: articles.publishedAt,
      updatedAt: articles.updatedAt,
      categoryName: categories.nameAr,
      categorySlug: categories.slug,
      authorFirstName: author.firstName,
      authorLastName: author.lastName,
      reporterFirstName: reporter.firstName,
      reporterLastName: reporter.lastName,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(author, and(eq(articles.authorId, author.id), isNull(author.deletedAt)))
    .leftJoin(reporter, and(eq(articles.reporterId, reporter.id), isNull(reporter.deletedAt)))
    .where(and(...conditions))
    .orderBy(
      ...(input.kind === "mostRead" ? [desc(articles.views)] : []),
      desc(articles.publishedAt),
      desc(articles.id),
    )
    .limit(input.limit);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    englishSlug: row.englishSlug,
    excerpt: row.excerpt,
    imageUrl: row.imageUrl,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    categoryName: row.categoryName,
    categorySlug: row.categorySlug,
    // Opinion is signed by its writer; news by its reporter, then its author.
    byline: input.kind === "opinion"
      ? joinName(row.authorFirstName, row.authorLastName)
      : joinName(row.reporterFirstName, row.reporterLastName) ?? joinName(row.authorFirstName, row.authorLastName),
  }));
}

const feedCategoryColumns = {
  id: categories.id,
  slug: categories.slug,
  nameAr: categories.nameAr,
  nameEn: categories.nameEn,
  description: categories.description,
  icon: categories.icon,
  color: categories.color,
};

// Production marks shown categories "visible"; older rows still say "active".
const publicCategory = and(inArray(categories.status, ["visible", "active"]), eq(categories.isIfoxCategory, false));

export async function listFeedCategories(): Promise<FeedCategory[]> {
  return db
    .select(feedCategoryColumns)
    .from(categories)
    .where(publicCategory)
    .orderBy(asc(categories.displayOrder), asc(categories.slug))
    .limit(100);
}

export async function findFeedCategory(slug: string): Promise<FeedCategory | null> {
  const [row] = await db
    .select(feedCategoryColumns)
    .from(categories)
    .where(and(publicCategory, or(eq(categories.slug, slug), eq(categories.englishSlug, slug))))
    .limit(1);
  return row ?? null;
}
