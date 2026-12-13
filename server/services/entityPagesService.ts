/**
 * صفحات الشخصيات والمدن والجهات (/entity/:slug و /entities).
 * المصدر: smart_entities ذات metadata.page صالح (shared/entityPages.ts).
 * أخبار الصفحة تُجلب من عناوين أخبار سبق المنشورة (فهرس trigram على العنوان).
 */
import { and, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import { articles, categories, smartEntities } from "@shared/schema";
import {
  buildEntityLinkRules,
  entityNewsTerms,
  entityPath,
  readEntityPageMeta,
  titleMatchesEntity,
  type EntityLinkRuleInput,
  type EntityPageMeta,
} from "@shared/entityPages";
import { db } from "../db";

export type EntityRecord = {
  id: string;
  slug: string;
  name: string;
  aliases: string[];
  imageUrl: string | null;
  updatedAt: string;
  page: EntityPageMeta;
};

export type EntityArticle = {
  id: string;
  title: string;
  href: string;
  imageUrl: string | null;
  publishedAt: string | null;
  category: string | null;
  articleType: string;
};

// ===== ذاكرة قصيرة لكل نسخة (القائمة صغيرة وتتغير نادرًا) =====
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
  return value;
}

const LIST_TTL = 10 * 60 * 1000;

export function listPageEntities(): Promise<EntityRecord[]> {
  return cached("entities", LIST_TTL, async () => {
    const rows = await db
      .select({
        id: smartEntities.id,
        slug: smartEntities.slug,
        name: smartEntities.name,
        aliases: smartEntities.aliases,
        imageUrl: smartEntities.imageUrl,
        metadata: smartEntities.metadata,
        updatedAt: smartEntities.updatedAt,
        importance: smartEntities.importanceScore,
      })
      .from(smartEntities)
      .where(eq(smartEntities.status, "active"))
      .orderBy(desc(smartEntities.importanceScore), smartEntities.name);
    const out: EntityRecord[] = [];
    for (const row of rows) {
      const page = readEntityPageMeta(row.metadata);
      if (!page) continue;
      out.push({
        id: row.id,
        slug: row.slug,
        name: row.name,
        aliases: row.aliases || [],
        imageUrl: row.imageUrl,
        updatedAt: (row.updatedAt instanceof Date ? row.updatedAt : new Date(row.updatedAt)).toISOString(),
        page,
      });
    }
    return out;
  });
}

/** تنويعات إملائية بسيطة للبحث بـ ILIKE: «عبدالعزيز» و«عبد العزيز». */
function termVariants(terms: string[]): string[] {
  const out = new Set<string>();
  for (const t of terms) {
    out.add(t);
    out.add(t.replace(/عبد\s+ال/g, "عبدال"));
    out.add(t.replace(/عبدال/g, "عبد ال"));
  }
  return [...out];
}

function likeAny(column: typeof articles.title, words: string[]): SQL {
  const parts = words.map((w) => sql`${column} ILIKE ${"%" + w.replace(/[%_\\]/g, "\\$&") + "%"}`);
  return sql`(${sql.join(parts, sql` OR `)})`;
}

function entityArticleWhere(entity: EntityRecord, since?: Date): SQL {
  const terms = termVariants(entityNewsTerms(entity.name, entity.aliases, entity.page));
  const conds: SQL[] = [eq(articles.status, "published"), likeAny(articles.title, terms)];
  const exclude = entity.page.excludeWords || [];
  if (exclude.length) conds.push(sql`NOT ${likeAny(articles.title, exclude)}`);
  if (since) conds.push(gte(articles.publishedAt, since));
  return and(...conds) as SQL;
}

export async function getEntityArticles(entity: EntityRecord, limit: number, offset: number): Promise<{ articles: EntityArticle[]; hasMore: boolean; nextOffset: number }> {
  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      englishSlug: articles.englishSlug,
      imageUrl: articles.imageUrl,
      thumbnailUrl: articles.thumbnailUrl,
      publishedAt: articles.publishedAt,
      articleType: articles.articleType,
      category: categories.nameAr,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .where(entityArticleWhere(entity))
    .orderBy(desc(articles.publishedAt))
    .limit(limit + 1)
    .offset(offset);
  // نسخ مكررة بالعنوان نفسه موجودة في الأرشيف: تُعرض مرة واحدة.
  const seen = new Set<string>();
  const list: EntityArticle[] = [];
  for (const r of rows.slice(0, limit)) {
    const key = (r.title || "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push({
      id: r.id,
      title: key,
      href: `/article/${r.englishSlug || r.slug}`,
      imageUrl: r.thumbnailUrl || r.imageUrl || null,
      publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
      category: r.category || null,
      articleType: r.articleType,
    });
  }
  // الموضع التالي بعدد الصفوف المقروءة لا بعدد ما بقي بعد إزالة المكرر.
  return { articles: list, hasMore: rows.length > limit, nextOffset: offset + Math.min(rows.length, limit) };
}

/** عدد أخبار سبق عن الكيان (حتى 1000)، لشريط الحقائق ولقرار الفهرسة. */
export function countEntityArticles(entity: EntityRecord): Promise<number> {
  return cached(`count:${entity.id}`, 60 * 60 * 1000, async () => {
    const [row] = await db
      .select({ n: sql<number>`count(*)` })
      .from(sql`(SELECT 1 FROM ${articles} WHERE ${entityArticleWhere(entity)} LIMIT 1000) AS t`);
    return Number(row?.n || 0);
  });
}

export type EntityPageView = {
  entity: {
    slug: string;
    name: string;
    imageUrl: string | null;
    updatedAt: string;
    page: Omit<EntityPageMeta, "newsTerms" | "excludeWords" | "linkPhrases" | "linkSkipWords" | "autoLink">;
  };
  articleCount: number;
  related: { slug: string; name: string; kind: string; note: string | null; href: string }[];
  regionName: string | null;
  articles: EntityArticle[];
  hasMore: boolean;
  nextOffset: number;
};

export async function getEntityBySlug(slug: string): Promise<EntityRecord | null> {
  const all = await listPageEntities();
  return all.find((e) => e.slug === slug) || null;
}

export async function getEntityPage(slug: string): Promise<EntityPageView | null> {
  const all = await listPageEntities();
  const entity = all.find((e) => e.slug === slug);
  if (!entity) return null;
  const bySlug = new Map(all.map((e) => [e.slug, e]));
  const [{ articles: list, hasMore, nextOffset }, articleCount] = await Promise.all([
    getEntityArticles(entity, 20, 0),
    countEntityArticles(entity),
  ]);
  const related = (entity.page.related || [])
    .map((r) => {
      const target = bySlug.get(r.slug);
      return target ? { slug: target.slug, name: target.name, kind: target.page.kind, note: r.note || null, href: entityPath(target.slug) } : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  const { newsTerms: _n, excludeWords: _x, linkPhrases: _l, linkSkipWords: _s, autoLink: _a, ...publicPage } = entity.page;
  return {
    entity: { slug: entity.slug, name: entity.name, imageUrl: entity.imageUrl, updatedAt: entity.updatedAt, page: publicPage },
    articleCount,
    related,
    regionName: entity.page.region ? bySlug.get(entity.page.region)?.name || null : null,
    articles: list,
    hasMore,
    nextOffset,
  };
}

export type EntityIndexItem = { slug: string; name: string; kind: string; group: string | null; role: string | null; region: string | null; weekCount: number };

/** الصفحة الجامعة: كل الكيانات التي لها أخبار، مع عدد ذكرها هذا الأسبوع. */
export function getEntityIndex(): Promise<{ items: EntityIndexItem[]; regions: { slug: string; name: string }[] }> {
  return cached("index", 30 * 60 * 1000, async () => {
    const all = await listPageEntities();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const recent = await db
      .select({ title: articles.title })
      .from(articles)
      .where(and(eq(articles.status, "published"), gte(articles.publishedAt, weekAgo)))
      .limit(5000);
    const titles = recent.map((r) => r.title || "");
    const counts = await Promise.all(all.map((e) => countEntityArticles(e)));
    const items: EntityIndexItem[] = [];
    all.forEach((e, i) => {
      if (!counts[i]) return; // لا صفحة لكيان بلا أخبار في سبق.
      const terms = entityNewsTerms(e.name, e.aliases, e.page);
      const weekCount = titles.filter((t) => titleMatchesEntity(t, terms, e.page.excludeWords)).length;
      items.push({ slug: e.slug, name: e.name, kind: e.page.kind, group: e.page.group || null, role: e.page.role || null, region: e.page.region || null, weekCount });
    });
    const regions = all.filter((e) => e.page.kind === "region").map((e) => ({ slug: e.slug, name: e.name }));
    return { items, regions };
  });
}

/** قواعد الربط التلقائي لكل الكيانات التي لها صفحة وأخبار. */
export function getEntityLinkRuleInputs(): Promise<EntityLinkRuleInput[]> {
  return cached("link-rules", LIST_TTL, async () => {
    const { items } = await getEntityIndex();
    const live = new Set(items.map((i) => i.slug));
    const all = await listPageEntities();
    return all
      .filter((e) => live.has(e.slug) && e.page.autoLink !== false)
      .map((e) => ({
        slug: e.slug,
        phrases: e.page.linkPhrases?.length ? e.page.linkPhrases : [e.name, ...e.aliases],
        skipWords: e.page.linkSkipWords,
        name: e.name,
        role: e.page.role || null,
      }));
  });
}

export async function getEntityLinkRules() {
  return buildEntityLinkRules(await getEntityLinkRuleInputs());
}

export async function listEntitySitemapEntries(): Promise<{ loc: string; lastmod: string }[]> {
  const { items } = await getEntityIndex();
  const all = new Map((await listPageEntities()).map((e) => [e.slug, e]));
  const out = [{ loc: "https://sabq.org/entities", lastmod: new Date().toISOString().slice(0, 10) }];
  for (const item of items) {
    const e = all.get(item.slug);
    out.push({ loc: `https://sabq.org${entityPath(item.slug)}`, lastmod: (e?.updatedAt || new Date().toISOString()).slice(0, 10) });
  }
  return out;
}

/** يمسح الذاكرة القصيرة (بعد تعديل كيان من اللوحة). */
export function clearEntityPagesCache() {
  cache.clear();
}
