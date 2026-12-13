// «يومك في سبق» (/daily-brief): موجز يوم واحد لكل الزوار، من بيانات مخزنة فقط.
// لا يستدعي أي نموذج: الملخص هو ai_summary المحفوظ مع الخبر (أو المقتطف).
import { and, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { articles, categories, stories, storyLinks } from "@shared/schema";
import {
  type BriefArticle,
  type BriefStory,
  type DailyBriefPayload,
  clipSummary,
  hourlyCounts,
  pickBriefDay,
  rankTop,
  riyadhDayStart,
} from "@shared/dailyBrief";
import { htmlToPlainText } from "../utils/newsArticleSchema";
import { db } from "../db";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ROWS = 400;

function articlePath(row: { slug: string | null; englishSlug: string | null }): string {
  return `/article/${encodeURIComponent((row.englishSlug || row.slug || "").trim())}`;
}

async function loadWindow(now: Date): Promise<BriefArticle[]> {
  const from = new Date(riyadhDayStart(now).getTime() - DAY_MS);
  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      englishSlug: articles.englishSlug,
      imageUrl: articles.imageUrl,
      thumbnailUrl: articles.thumbnailUrl,
      aiSummary: articles.aiSummary,
      excerpt: articles.excerpt,
      publishedAt: articles.publishedAt,
      isFeatured: articles.isFeatured,
      newsType: articles.newsType,
      views: articles.views,
      categoryName: categories.nameAr,
      categorySlug: categories.slug,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .where(and(
      eq(articles.status, "published"),
      eq(articles.articleType, "news"),
      gte(articles.publishedAt, from),
      lte(articles.publishedAt, now),
      eq(articles.hideFromHomepage, false),
      eq(articles.isPaid, false),
      eq(articles.isPublisherNews, false),
      or(isNull(articles.isPublisherContent), eq(articles.isPublisherContent, false)),
    ))
    .orderBy(desc(articles.publishedAt))
    .limit(MAX_ROWS);

  const out: BriefArticle[] = [];
  for (const row of rows) {
    const title = row.title?.trim();
    if (!title || !row.publishedAt || !(row.englishSlug || row.slug)) continue;
    const raw = row.aiSummary?.trim() || row.excerpt?.trim() || "";
    out.push({
      id: row.id,
      title,
      url: articlePath(row),
      imageUrl: row.thumbnailUrl || row.imageUrl || null,
      summary: raw ? clipSummary(htmlToPlainText(raw)) : "",
      section: row.categoryName && row.categorySlug ? { name: row.categoryName, slug: row.categorySlug } : null,
      publishedAt: new Date(row.publishedAt).toISOString(),
      featured: row.isFeatured === true || row.newsType === "featured",
      breaking: row.newsType === "breaking",
      views: row.views ?? 0,
    });
  }
  return out;
}

/** القصة التي حصلت على أكثر تحديثات اليوم (اثنان على الأقل)، أو null. */
async function loadStory(items: BriefArticle[]): Promise<BriefStory | null> {
  if (items.length === 0) return null;
  const byId = new Map(items.map((a) => [a.id, a]));
  const links = await db
    .select({ storyId: storyLinks.storyId, articleId: storyLinks.articleId, title: stories.title })
    .from(storyLinks)
    .innerJoin(stories, eq(storyLinks.storyId, stories.id))
    .where(and(inArray(storyLinks.articleId, [...byId.keys()]), eq(stories.status, "active")));
  const groups = new Map<string, { title: string; ids: Set<string> }>();
  for (const link of links) {
    const g = groups.get(link.storyId) ?? { title: link.title, ids: new Set<string>() };
    g.ids.add(link.articleId);
    groups.set(link.storyId, g);
  }
  const best = [...groups.values()].filter((g) => g.ids.size >= 2).sort((a, b) => b.ids.size - a.ids.size)[0];
  if (!best) return null;
  const updates = [...best.ids]
    .map((id) => byId.get(id)!)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 6)
    .map((a) => ({ id: a.id, title: a.title, url: a.url, publishedAt: a.publishedAt }));
  // لا توجد صفحة عامة للقصة؛ الرابط إلى آخر تحديث فيها.
  return { title: best.title, url: updates[0].url, updates };
}

export async function buildDailyBrief(now = new Date()): Promise<DailyBriefPayload> {
  const windowItems = await loadWindow(now);
  const day = pickBriefDay(windowItems, now);
  let story: BriefStory | null = null;
  try {
    story = await loadStory(day.items);
  } catch (error) {
    // القصة إضافة؛ فشلها لا يُسقط الموجز.
    console.warn("[DailyBrief] story lookup failed:", error instanceof Error ? error.message : error);
  }
  return {
    date: day.date,
    mode: day.mode,
    generatedAt: now.toISOString(),
    total: day.items.length,
    hourly: hourlyCounts(day.items),
    top: rankTop(day.items),
    articles: day.items,
    story,
    todaySoFar: day.todaySoFar,
  };
}
