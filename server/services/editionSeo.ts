import { and, desc, eq, exists, lte, ne, sql } from "drizzle-orm";
import { enArticles, enCategories, urArticles, urCategories } from "@shared/schema";
import { db } from "../db";
import { archiveHref, archivePage, SEO_ARCHIVE_MAX_PAGE } from "../utils/seoArchive";
import { boundedLimit, readPagination } from "../utils/pagination";
import { enHomepageOrder } from "./enHomepageOrder";

type Edition = "en" | "ur";
const SITE = process.env.PUBLIC_SITE_URL || "https://sabq.org";
const HOME = {
  en: {
    name: "Sabq News",
    title: "Sabq News — Smart AI-Powered News",
    description: "Sabq News — a smart, AI-powered news platform delivering the latest from Saudi Arabia and the world.",
  },
  ur: {
    name: "سبق نیوز",
    title: "سبق نیوز — اے آئی سے چلنے والا اسمارٹ نیوز پلیٹ فارم",
    description: "سبق نیوز — ایک اسمارٹ، اے آئی سے چلنے والا نیوز پلیٹ فارم جو تازہ ترین خبریں فراہم کرتا ہے۔",
  },
};

export function editionRequest(query: Record<string, unknown>) {
  const { lang, category, page } = query;
  if (lang !== "en" && lang !== "ur") return null;
  if (category !== undefined && (typeof category !== "string" || !category.trim() ||
    category.length > 200 || /[/?#\\]/.test(category) || category === "." || category === "..")) return null;
  if (page === "") return null;
  const number = archivePage(page);
  if (!number || (!category && number !== 1)) return null;
  return { lang: lang as Edition, category, page: number };
}

function tables(lang: Edition) {
  return lang === "en" ? { a: enArticles, c: enCategories } : { a: urArticles, c: urCategories };
}

function visible(a: typeof enArticles | typeof urArticles) {
  return and(eq(a.status, "published"), lte(a.publishedAt, new Date()),
    sql`btrim(${a.title}) <> ''`, sql`btrim(coalesce(nullif(${a.englishSlug}, ''), ${a.slug})) <> ''`);
}

export function editionHomeFilter(lang: Edition) {
  const { a } = tables(lang);
  return and(visible(a), eq(a.hideFromHomepage, false));
}

function articleFields(a: typeof enArticles | typeof urArticles) {
  return {
    id: a.id, slug: a.slug, englishSlug: a.englishSlug, title: a.title, views: a.views,
    excerpt: sql<string>`left(coalesce(${a.excerpt}, ''), 220)`, imageUrl: a.imageUrl,
    publishedAt: a.publishedAt, newsType: a.newsType, isFeatured: a.isFeatured,
  };
}

function articleHref(lang: Edition, row: {slug: string; englishSlug: string | null}) {
  return `/${lang}/article/${encodeURIComponent(row.englishSlug || row.slug)}`;
}

// One public projection for the SPA, Next, and the edge fallback. Never select the body.
export async function editionBundle({lang, category, page}: NonNullable<ReturnType<typeof editionRequest>>) {
  const { a, c } = tables(lang);
  const [section] = category ? await db.select({
    id: c.id, name: c.name, slug: c.slug, description: c.description, heroImageUrl: c.heroImageUrl,
  }).from(c).where(and(eq(c.slug, category), eq(c.status, "active"))).limit(1) : [];
  if (category && !section) return null;
  const limit = section ? 40 : 60;
  const pg = readPagination({ page }, { defaultLimit: limit, maxLimit: limit, allowPage: true });
  if (!pg.ok) return null;
  const [rows, sections] = await Promise.all([
    db.select(articleFields(a)).from(a)
      .where(section ? and(visible(a), eq(a.categoryId, section.id)) : editionHomeFilter(lang))
      .orderBy(...(!section && lang === "en" ? [enHomepageOrder()] : []), desc(a.publishedAt), desc(a.id))
      .offset(pg.offset).limit(boundedLimit(pg.limit + (section ? 1 : 0))),
    section ? [] : db.select({ name: c.name, slug: c.slug }).from(c)
      .where(and(eq(c.status, "active"), exists(db.select({ id: a.id }).from(a)
        .where(and(eq(a.categoryId, c.id), visible(a))))))
      .orderBy(c.displayOrder, c.id).limit(25),
  ]);
  if (page > 1 && !rows.length) return null;
  const path = section ? `/${lang}/category/${encodeURIComponent(section.slug)}` : `/${lang}`;
  const hasMore = rows.length > limit && page < SEO_ARCHIVE_MAX_PAGE;
  const suffix = page > 1 ? ` — ${lang === "en" ? "Page" : "صفحہ"} ${page}` : "";
  return {
    lang,
    ...(section ? {
      name: section.name,
      title: `${section.name}${suffix} | ${lang === "en" ? "Sabq" : "سبق"}`,
      description: (section.description || `${lang === "en" ? "Latest news in" : "تازہ ترین خبریں:"} ${section.name}`).slice(0, 220),
      heroImageUrl: section.heroImageUrl,
    } : HOME[lang]),
    canonical: SITE + archiveHref(path, page),
    articles: rows.slice(0, limit).map(row => ({ ...row, href: articleHref(lang, row) })),
    sections: sections.map(s => ({ title: s.name, href: `/${lang}/category/${encodeURIComponent(s.slug)}` })),
    pagination: section ? {
      page, limit, hasMore,
      previousHref: page > 1 ? archiveHref(path, page - 1) : null,
      nextHref: hasMore ? archiveHref(path, page + 1) : null,
    } : null,
  };
}

// Use the edition's latest stories when the section is absent or has no other news.
export async function editionRelated(lang: Edition, id: string, categoryId: string | null) {
  const { a } = tables(lang);
  const load = (sectionId: string | null) => db.select(articleFields(a)).from(a)
    .where(and(visible(a), ne(a.id, id), sectionId ? eq(a.categoryId, sectionId) : undefined))
    .orderBy(desc(a.publishedAt), desc(a.id)).limit(8);
  let rows = await load(categoryId);
  if (lang === "ur" && !rows.length && categoryId) rows = await load(null);
  return rows.map(row => ({
    href: articleHref(lang, row), title: row.title, excerpt: row.excerpt?.slice(0, 160) || "",
    publishedAt: row.publishedAt, imageUrl: row.imageUrl, newsType: row.newsType || null,
  }));
}
