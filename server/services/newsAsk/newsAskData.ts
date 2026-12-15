// بيانات «اسأل سبق عن الخبر»: الخبر نفسه (نصه الكامل للنموذج فقط، لا يُعاد للقارئ)،
// وتغطيات القصة نفسها، وأدلة سبق المرتبطة. الأهلية هي نفسها أهلية مركز أخبار سبق العام:
// خبر منشور، ليس مدفوعًا ولا محتوى ناشر ولا وكالة ولا رأي.
import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { alias as aliasedTable } from "drizzle-orm/pg-core";
import { articles, categories, storyLinks, users } from "@shared/schema";
import { articleGuides } from "@shared/servicePages/articleGuides";
import { serviceLinkForArticle } from "@shared/servicePages/articleLink";
import { ASK_MAX_GUIDES, ASK_MAX_SIBLINGS, type NewsAskArticle, type NewsAskGuide, type NewsAskSibling } from "@shared/newsAsk";
import { db } from "../../db";
import { htmlToPlainText } from "../../utils/newsArticleSchema";
import { arabicEligibility } from "../newsroom/news";
import { loadGuideEntries } from "../serviceGuideStore";

const SITE_ORIGIN = "https://sabq.org";

export type AskableArticle = NewsAskArticle & { id: string; updatedAt: string; categorySlug: string | null };

function iso(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function articleUrl(row: { slug: string | null; englishSlug: string | null }): string {
  const slug = (row.englishSlug || row.slug || "").trim();
  return `${SITE_ORIGIN}/article/${encodeURIComponent(slug)}`;
}

function bylines(prefix: string) {
  return { author: aliasedTable(users, `${prefix}_author`), reporter: aliasedTable(users, `${prefix}_reporter`) };
}

/** الخبر بالـslug أو englishSlug إن كان مؤهلًا. */
export async function loadAskableArticle(slug: string, now = new Date()): Promise<AskableArticle | null> {
  const clean = slug.trim();
  if (!clean || clean.length > 300) return null;
  const { author, reporter } = bylines("ask");
  const rows = await db.select({
    id: articles.id, title: articles.title, slug: articles.slug, englishSlug: articles.englishSlug,
    content: articles.content, excerpt: articles.excerpt, publishedAt: articles.publishedAt,
    updatedAt: articles.updatedAt, categorySlug: categories.slug,
  }).from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(author, and(eq(articles.authorId, author.id), isNull(author.deletedAt)))
    .leftJoin(reporter, and(eq(articles.reporterId, reporter.id), isNull(reporter.deletedAt)))
    .where(and(arabicEligibility(author, reporter, now), or(eq(articles.slug, clean), eq(articles.englishSlug, clean))))
    .limit(1);
  const row = rows[0];
  if (!row?.title?.trim()) return null;
  const text = htmlToPlainText(row.content || "").replace(/\s+/g, " ").trim()
    || htmlToPlainText(row.excerpt || "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const publishedAt = iso(row.publishedAt);
  return {
    id: row.id,
    title: row.title.trim(),
    url: articleUrl(row),
    publishedAt,
    updatedAt: iso(row.updatedAt) || publishedAt,
    text,
    categorySlug: row.categorySlug ?? null,
  };
}

/** تغطيات القصة نفسها (story_links) المؤهلة، الأحدث أولًا، بلا الخبر الحالي. */
export async function loadStorySiblings(articleId: string, now = new Date()): Promise<NewsAskSibling[]> {
  const links = await db.select({ storyId: storyLinks.storyId }).from(storyLinks).where(eq(storyLinks.articleId, articleId)).limit(3);
  const storyIds = [...new Set(links.map((link) => link.storyId))];
  if (!storyIds.length) return [];
  const { author, reporter } = bylines("ask_sibling");
  const rows = await db.selectDistinctOn([articles.publishedAt, articles.id], {
    id: articles.id, title: articles.title, slug: articles.slug, englishSlug: articles.englishSlug,
    excerpt: articles.excerpt, publishedAt: articles.publishedAt,
  }).from(storyLinks)
    .innerJoin(articles, eq(storyLinks.articleId, articles.id))
    .leftJoin(author, and(eq(articles.authorId, author.id), isNull(author.deletedAt)))
    .leftJoin(reporter, and(eq(articles.reporterId, reporter.id), isNull(reporter.deletedAt)))
    .where(and(inArray(storyLinks.storyId, storyIds), ne(articles.id, articleId), arabicEligibility(author, reporter, now)))
    .orderBy(desc(articles.publishedAt), articles.id)
    .limit(ASK_MAX_SIBLINGS);
  return rows
    .filter((row) => row.title?.trim())
    .map((row) => ({
      title: row.title!.trim(),
      url: articleUrl(row),
      publishedAt: iso(row.publishedAt),
      summary: htmlToPlainText(row.excerpt || "").replace(/\s+/g, " ").trim(),
    }));
}

/** أدلة سبق المرتبطة بالخبر (نفس قاعدة رابط الخدمة داخل الخبر). */
export async function loadArticleGuides(article: Pick<AskableArticle, "title" | "categorySlug">): Promise<NewsAskGuide[]> {
  const link = serviceLinkForArticle({ title: article.title, categorySlug: article.categorySlug, articleType: "news" });
  if (!link) return [];
  const hrefs = [...articleGuides(link.id).map((guide) => guide.href)];
  if (link.guideOnly) hrefs.push(link.path);
  if (link.topicHub) hrefs.push(link.topicHub.href);
  const slugs = [...new Set(hrefs.filter((href) => href.startsWith("/services/")).map((href) => href.split("/").pop()!))];
  const entries = await loadGuideEntries();
  const picked = slugs
    .map((slug) => entries.find((entry) => entry.slug === slug))
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  // صفحة موضوع (guide-citizen…) ليست مدخلًا؛ نكمل بمدخلات الموضوع نفسه.
  const topic = link.topicHub?.href.split("/").pop()?.replace(/^guide-/, "");
  if (topic) for (const entry of entries) if (entry.group === topic && !picked.includes(entry)) picked.push(entry);
  return picked
    .slice(0, ASK_MAX_GUIDES)
    .map((entry) => ({ title: entry.title, url: `${SITE_ORIGIN}/services/${entry.slug}`, summary: entry.summary, steps: entry.steps }));
}
