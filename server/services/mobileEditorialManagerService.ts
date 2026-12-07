/**
 * أدوات المدير في تطبيق «سبق» (المرحلة ٥ من لوحات الأدوار، 12-07):
 * قائمة «المنشور» الأخيرة مع ثلاثة مفاتيح (عاجل، مميز، إخفاء من الرئيسية)،
 * بنفس الخدمات ومسح الكاش الذي تستخدمه أزرار لوحة الويب.
 */
import { and, desc, eq, gte, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { articles, categories, users } from "@shared/schema";
import {
  MOBILE_PUBLISHED_ACTIONS,
  MOBILE_PUBLISHED_ACTION_PERMISSION,
  type MobilePublishedAction,
  type MobilePublishedBoard,
  type MobilePublishedItem,
} from "@shared/mobileEditorial";
import { db } from "../db";
import { memoryCache } from "../memoryCache";
import { getEffectiveUserPermissions } from "../rbac";
import { invalidateArticleWrite } from "./contentInvalidation";

export class MobileManagerError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "MobileManagerError";
  }
}

const PUBLISHED_WINDOW_MS = 48 * 60 * 60 * 1000;
const PUBLISHED_LIMIT = 60;

const reporterUsers = alias(users, "published_reporter_users");

/** الإجراءات التي يملكها المستخدم على المنشور. */
export async function publishedActionsFor(userId: string): Promise<MobilePublishedAction[]> {
  const permissions = await getEffectiveUserPermissions(userId);
  if (permissions.includes("*")) return [...MOBILE_PUBLISHED_ACTIONS];
  return MOBILE_PUBLISHED_ACTIONS.filter((action) => permissions.includes(MOBILE_PUBLISHED_ACTION_PERMISSION[action]));
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** آخر ٤٨ ساعة من الأخبار العربية المنشورة (بلا مقالات الرأي). */
export async function getPublishedBoard(userId: string, now: Date = new Date()): Promise<MobilePublishedBoard> {
  const [actions, rows] = await Promise.all([
    publishedActionsFor(userId),
    db
      .select({
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        imageUrl: articles.imageUrl,
        publishedAt: articles.publishedAt,
        newsType: articles.newsType,
        isFeatured: articles.isFeatured,
        hideFromHomepage: articles.hideFromHomepage,
        categoryName: categories.nameAr,
        reporterFirst: reporterUsers.firstName,
        reporterLast: reporterUsers.lastName,
      })
      .from(articles)
      .leftJoin(categories, eq(categories.id, articles.categoryId))
      .leftJoin(reporterUsers, eq(reporterUsers.id, articles.reporterId))
      .where(and(
        eq(articles.status, "published"),
        ne(articles.articleType, "opinion"),
        gte(articles.publishedAt, new Date(now.getTime() - PUBLISHED_WINDOW_MS)),
      ))
      .orderBy(desc(articles.publishedAt))
      .limit(PUBLISHED_LIMIT),
  ]);
  const items: MobilePublishedItem[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    imageUrl: row.imageUrl ?? null,
    publishedAt: iso(row.publishedAt),
    categoryName: row.categoryName ?? null,
    byline: [row.reporterFirst, row.reporterLast].filter(Boolean).join(" ").trim() || null,
    isBreaking: row.newsType === "breaking",
    isFeatured: Boolean(row.isFeatured),
    hideFromHomepage: Boolean(row.hideFromHomepage),
  }));
  return { actions, items };
}

function toItem(row: typeof articles.$inferSelect): Pick<MobilePublishedItem, "id" | "isBreaking" | "isFeatured" | "hideFromHomepage"> {
  return {
    id: row.id,
    isBreaking: row.newsType === "breaking",
    isFeatured: Boolean(row.isFeatured),
    hideFromHomepage: Boolean(row.hideFromHomepage),
  };
}

/**
 * ينفذ مفتاحًا على خبر منشور. يعيد الحالة الجديدة والقيم السابقة للسجل.
 * العاجل يمر بخدمة «عاجل واحد» نفسها (يُطفئ العاجل السابق ويزامن الإنجليزي).
 */
export async function applyPublishedAction(input: {
  userId: string;
  articleId: string;
  action: MobilePublishedAction;
}): Promise<{ before: ReturnType<typeof toItem>; after: ReturnType<typeof toItem> }> {
  const allowed = await publishedActionsFor(input.userId);
  if (!allowed.includes(input.action)) throw new MobileManagerError(403, "ليست لديك صلاحية هذا الإجراء");

  const [existing] = await db.select().from(articles).where(eq(articles.id, input.articleId)).limit(1);
  if (!existing || existing.articleType === "opinion") throw new MobileManagerError(404, "الخبر غير موجود");
  if (existing.status !== "published") throw new MobileManagerError(409, "الخبر لم يعد منشورًا");

  if (input.action === "toggle_breaking") {
    const { toggleArticleBreakingExclusive } = await import("./breakingNewsService");
    const toggled = await toggleArticleBreakingExclusive(input.articleId);
    if (!toggled) throw new MobileManagerError(404, "الخبر غير موجود");
    return { before: toItem(toggled.previousArticle), after: toItem(toggled.updatedArticle) };
  }

  const set = input.action === "toggle_featured"
    ? { isFeatured: !existing.isFeatured, updatedAt: new Date() }
    : { hideFromHomepage: !existing.hideFromHomepage, updatedAt: new Date() };
  const [updated] = await db
    .update(articles)
    .set(set)
    .where(and(eq(articles.id, input.articleId), eq(articles.status, "published")))
    .returning();
  if (!updated) throw new MobileManagerError(409, "الخبر لم يعد منشورًا");
  invalidateArticleWrite(updated, { reason: input.action === "toggle_featured" ? "article-feature" : "article-hide-homepage" });
  memoryCache.delete("lite-feed");
  return { before: toItem(existing), after: toItem(updated) };
}
