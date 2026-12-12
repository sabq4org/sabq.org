/**
 * Arabic → Urdu article translation: the pipeline behind the dashboard
 * «ترجمة» dialog (POST /api/admin/articles/:id/translate-to-urdu) and the
 * Urdu leg of the two-hourly auto-translate cycle. Mirrors the English
 * pipeline in enArticleTranslationService.ts: the Urdu row stores
 * seoMetadata.sourceArticleId, which links it to the Arabic original for
 * duplicate checks and hreflang.
 */
import { nanoid } from "nanoid";
import { and, eq, or, sql } from "drizzle-orm";
import { db } from "../db";
import { articles, categories, urArticles, urCategories, users } from "@shared/schema";
import {
  buildUrTranslationPrompt,
  parseUrTranslation,
  UR_TRANSLATION_SYSTEM,
  urCategorySlugCandidates,
  urduTitleSlug,
  type UrTranslatedFields,
} from "@shared/urTranslation";
import { aiGateway } from "../ai/gateway";
import { notifySearchEngines } from "../indexNow";
import { generateEnglishSlug } from "../utils/slugTransliterator";
import { clearOtherUrBreakingArticles, isBreakingNewsType } from "./breakingNewsService";
import { invalidatePublishedContent } from "./contentInvalidation";
import { invalidateSitemapXmlCache } from "./sitemapCacheService";
import { clearNewsSitemapMemoryCache } from "./newsSitemapMemoryCache";
import { resolveUniqueArticleSlug } from "./articleSlugService";

export class UrTranslationError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "NOT_PUBLISHED" | "ALREADY_TRANSLATED" | "AI_FAILED",
    readonly existing?: { id: string; title: string },
  ) {
    super(message);
    this.name = "UrTranslationError";
  }
}

/** The Urdu article translated from this Arabic id (seoMetadata.sourceArticleId), if any. */
export async function findUrTranslation(
  arArticleId: string,
): Promise<{ id: string; title: string; slug: string; englishSlug: string | null; status: string } | null> {
  const [row] = await db
    .select({
      id: urArticles.id,
      title: urArticles.title,
      slug: urArticles.slug,
      englishSlug: urArticles.englishSlug,
      status: urArticles.status,
    })
    .from(urArticles)
    .where(sql`${urArticles.seoMetadata}->>'sourceArticleId' = ${arArticleId}`)
    .limit(1);
  return row ?? null;
}

/** Map an Arabic category to ur_categories by slug / englishSlug (the Urdu desk has few sections). */
async function resolveUrCategoryId(
  arCategoryId: string | null | undefined,
): Promise<{ urCategoryId: string | null; categoryNameAr: string }> {
  if (!arCategoryId) return { urCategoryId: null, categoryNameAr: "" };
  const [cat] = await db
    .select({ nameAr: categories.nameAr, slug: categories.slug, englishSlug: categories.englishSlug })
    .from(categories)
    .where(eq(categories.id, arCategoryId))
    .limit(1);
  if (!cat) return { urCategoryId: null, categoryNameAr: "" };

  const slugCandidates = urCategorySlugCandidates(cat);
  if (slugCandidates.length > 0) {
    const matchingCategories = await db
      .select({ id: urCategories.id, slug: urCategories.slug })
      .from(urCategories)
      .where(
        and(
          eq(urCategories.status, "active"),
          or(...slugCandidates.map((s) => sql`LOWER(TRIM(${urCategories.slug})) = ${s}`)),
        ),
      );
    // Keep every match so the ambiguity guard sees duplicate normalized slugs.
    const matchingBySlug = new Map<string, { id: string } | null>();
    // The query is intentionally unordered; apply the helper's exact-first
    // order in memory so an alias can never displace a direct assignment. If
    // the database contains case-folded duplicate slugs, treat that slug as
    // ambiguous instead of choosing a row arbitrarily.
    for (const row of matchingCategories) {
      const key = row.slug.trim().toLowerCase();
      matchingBySlug.set(key, matchingBySlug.has(key) ? null : { id: row.id });
    }
    for (const candidate of slugCandidates) {
      const exact = matchingBySlug.get(candidate);
      if (exact) return { urCategoryId: exact.id, categoryNameAr: cat.nameAr || "" };
    }
  }
  return { urCategoryId: null, categoryNameAr: cat.nameAr || "" };
}

/** Short code for /ur/article/:code: reuse the Arabic code when free (same link shape across editions). */
async function pickUrEnglishSlug(arEnglishSlug: string | null | undefined): Promise<string> {
  const candidates = [(arEnglishSlug || "").trim(), generateEnglishSlug(), generateEnglishSlug()].filter(Boolean);
  for (const candidate of candidates) {
    const [taken] = await db
      .select({ id: urArticles.id })
      .from(urArticles)
      .where(or(eq(urArticles.slug, candidate), eq(urArticles.englishSlug, candidate)))
      .limit(1);
    if (!taken) return candidate;
  }
  return `${generateEnglishSlug()}${nanoid(3).toLowerCase()}`;
}

/**
 * Translate a published Arabic article into Urdu and create its Urdu twin.
 * `status: "published"` matches the dashboard button; "draft" leaves it for an editor.
 * The duplicate check runs again under an advisory lock right before insert, so the
 * button and the job never create two Urdu translations of the same story.
 */
export async function translateArticleToUrdu(opts: {
  articleId: string;
  actorUserId: string;
  status?: "published" | "draft";
  trigger?: "manual" | "auto";
}) {
  const { articleId, actorUserId } = opts;
  const status = opts.status ?? "published";
  const trigger = opts.trigger ?? "manual";

  const existing = await findUrTranslation(articleId);
  if (existing) {
    throw new UrTranslationError(
      `هذا الخبر مترجم بالفعل في النسخة الأوردية: "${existing.title}"`,
      "ALREADY_TRANSLATED",
      existing,
    );
  }

  const [article] = await db
    .select({
      id: articles.id,
      title: articles.title,
      subtitle: articles.subtitle,
      content: articles.content,
      excerpt: articles.excerpt,
      imageUrl: articles.imageUrl,
      imageFocalPoint: articles.imageFocalPoint,
      categoryId: articles.categoryId,
      reporterId: articles.reporterId,
      articleType: articles.articleType,
      newsType: articles.newsType,
      isFeatured: articles.isFeatured,
      englishSlug: articles.englishSlug,
      status: articles.status,
    })
    .from(articles)
    .where(eq(articles.id, articleId))
    .limit(1);

  if (!article) throw new UrTranslationError("المقال غير موجود", "NOT_FOUND");
  if (article.status !== "published") {
    throw new UrTranslationError("يجب أن يكون المقال منشوراً قبل الترجمة", "NOT_PUBLISHED");
  }

  const { urCategoryId, categoryNameAr } = await resolveUrCategoryId(article.categoryId);

  let translated: UrTranslatedFields;
  let provider: string;
  let model: string;
  try {
    const res = await aiGateway.complete({
      feature: "ur-translate",
      userId: actorUserId,
      messages: [
        { role: "system", content: UR_TRANSLATION_SYSTEM },
        {
          role: "user",
          content: buildUrTranslationPrompt({
            title: article.title,
            subtitle: article.subtitle,
            excerpt: article.excerpt,
            content: article.content || "",
            categoryNameAr,
          }),
        },
      ],
      options: { jsonMode: true, temperature: 0.3, maxTokens: 12000, cacheSystemPrompt: true },
    });
    if (res.truncated) throw new Error("translation was truncated");
    translated = parseUrTranslation(res.content);
    provider = res.provider;
    model = res.modelId;
  } catch (error) {
    console.error(`[Translate UR] AI translation failed for ${articleId}:`, error instanceof Error ? error.message : error);
    throw new UrTranslationError("فشل الحصول على الترجمة الأوردية من الذكاء الاصطناعي", "AI_FAILED");
  }

  const englishSlug = await pickUrEnglishSlug(article.englishSlug);
  const slug = await resolveUniqueArticleSlug(urduTitleSlug(translated.title) || englishSlug, undefined, urArticles);

  // Always under the «صحيفة سبق» account, like the English translations.
  const [sabqNewspaperUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "admin@sabq.org"))
    .limit(1);
  const sabqAuthorId = sabqNewspaperUser?.id || actorUserId;

  const isPublished = status === "published";
  const newUrArticle = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`ur-translate:${articleId}`}))`);
    const [dupe] = await tx
      .select({ id: urArticles.id, title: urArticles.title })
      .from(urArticles)
      .where(sql`${urArticles.seoMetadata}->>'sourceArticleId' = ${articleId}`)
      .limit(1);
    if (dupe) {
      throw new UrTranslationError(
        `هذا الخبر مترجم بالفعل في النسخة الأوردية: "${dupe.title}"`,
        "ALREADY_TRANSLATED",
        dupe,
      );
    }
    const [maxOrderRow] = await tx
      .select({ maxOrder: sql<number>`COALESCE(MAX(${urArticles.displayOrder}), 0)::int` })
      .from(urArticles);
    const [row] = await tx
      .insert(urArticles)
      .values([{
        title: translated.title,
        subtitle: translated.subtitle || null,
        slug,
        englishSlug,
        content: translated.content,
        excerpt: translated.excerpt || null,
        imageUrl: article.imageUrl,
        imageFocalPoint: article.imageFocalPoint || null,
        categoryId: urCategoryId,
        authorId: sabqAuthorId,
        reporterId: article.reporterId || null,
        articleType: article.articleType,
        newsType: article.newsType,
        isFeatured: article.isFeatured ?? false,
        status,
        publishedAt: isPublished ? new Date() : null,
        displayOrder: (maxOrderRow?.maxOrder || 0) + 1,
        hideFromHomepage: false,
        aiGenerated: true,
        aiSummary: translated.excerpt || null,
        seo: {
          metaTitle: translated.title,
          metaDescription: translated.excerpt || "",
          keywords: translated.seoKeywords || [],
        },
        seoMetadata: {
          sourceArticleId: articleId,
          provider,
          model,
          generatedAt: new Date().toISOString(),
          generatedBy: actorUserId,
          status: "generated" as const,
          trigger,
        },
      } as any])
      .returning();
    return row;
  });

  console.log(`[Translate UR] Article ${articleId} → UR ${newUrArticle.id} (${status}, ${trigger}) by ${actorUserId}`);

  if (isPublished) {
    if (isBreakingNewsType(newUrArticle.newsType)) {
      await clearOtherUrBreakingArticles(newUrArticle.id).catch((err) =>
        console.warn("[Translate UR] Failed to clear other UR breaking articles:", err),
      );
    }
    notifySearchEngines(newUrArticle.englishSlug || newUrArticle.slug, "ur").catch(() => {});
    if (article.englishSlug) notifySearchEngines(article.englishSlug, "ar").catch(() => {});
    // إبطال محصور في هذا الخبر (الأوردي ومصدره العربي لتحديث hreflang) بدل المسح الشامل.
    invalidatePublishedContent({
      reason: "ur-translate",
      articleTokens: [
        newUrArticle.id,
        newUrArticle.slug,
        newUrArticle.englishSlug,
        articleId,
        article.englishSlug,
      ],
    });
    invalidateSitemapXmlCache(["__sitemapUrArticles", "index"]).catch(() => {});
    try {
      clearNewsSitemapMemoryCache();
    } catch {
      /* best-effort */
    }
  }

  return { urArticle: newUrArticle, urCategoryId, hadArCategory: Boolean(article.categoryId) };
}
