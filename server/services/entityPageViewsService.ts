/**
 * مشاهدات صفحات الكيانات وصفحتي القيادة، ولوحة «صفحات الكيانات».
 * صف واحد لكل صفحة في كل يوم (بتوقيت الرياض) في entity_page_views.
 * العدّ يبدأ من يوم التشغيل، ويستثني الزواحف والبوتات (isLikelyBot).
 * العقد: docs/systems/seo-ssr/SYSTEM.md
 */
import { and, eq, gte, ilike, or, sql, type SQL } from "drizzle-orm";
import { articles, entityPageViews } from "@shared/schema";
import { isLikelyBot } from "@shared/sabqAds";
import {
  LEADER_VIEW_SLUGS,
  buildEntityDashboard,
  type EntityDashboard,
  type EntityDashboardInput,
  type ViewsBySlug,
} from "@shared/entityDashboard";
import { db } from "../db";
import { countEntityArticles, listPageEntities } from "./entityPagesService";

// ===== تسجيل المشاهدة =====

/** منع تكرار العدّ من الزائر نفسه للصفحة نفسها في اليوم (لكل نسخة). */
const seen = new Map<string, number>();
const SEEN_MAX = 50_000;
const SEEN_TTL = 6 * 60 * 60 * 1000;

function firstSeen(key: string): boolean {
  const now = Date.now();
  const at = seen.get(key);
  if (at && now - at < SEEN_TTL) return false;
  if (seen.size >= SEEN_MAX) {
    for (const [k, t] of seen) {
      if (now - t >= SEEN_TTL) seen.delete(k);
    }
    if (seen.size >= SEEN_MAX) seen.clear();
  }
  seen.set(key, now);
  return true;
}

async function isKnownSlug(slug: string): Promise<boolean> {
  if ((LEADER_VIEW_SLUGS as readonly string[]).includes(slug)) return true;
  const all = await listPageEntities();
  return all.some((e) => e.slug === slug);
}

export type ViewResult = "counted" | "skipped" | "unknown";

export async function recordEntityPageView(input: {
  slug: string;
  fromArticle: boolean;
  userAgent: string | undefined;
  visitorKey: string;
}): Promise<ViewResult> {
  const slug = input.slug.trim();
  if (!slug || slug.length > 160) return "unknown";
  if (isLikelyBot(input.userAgent)) return "skipped";
  if (!(await isKnownSlug(slug))) return "unknown";
  if (!firstSeen(`${input.visitorKey}|${slug}`)) return "skipped";
  const fromArticles = input.fromArticle ? 1 : 0;
  await db
    .insert(entityPageViews)
    .values({ slug, day: sql`(now() AT TIME ZONE 'Asia/Riyadh')::date`, views: 1, fromArticles })
    .onConflictDoUpdate({
      target: [entityPageViews.slug, entityPageViews.day],
      set: {
        views: sql`${entityPageViews.views} + 1`,
        fromArticles: sql`${entityPageViews.fromArticles} + ${fromArticles}`,
      },
    });
  return "counted";
}

// ===== اللوحة =====

async function loadViews(days: number): Promise<{ bySlug: ViewsBySlug; daily: { day: string; views: number }[]; total7: number; total30: number; prev30: number }> {
  const result = await db.execute(sql`
    WITH today AS (SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date AS d)
    SELECT slug,
      COALESCE(SUM(views) FILTER (WHERE day > (SELECT d FROM today) - ${days}::int), 0)::int AS cur,
      COALESCE(SUM(views) FILTER (WHERE day <= (SELECT d FROM today) - ${days}::int), 0)::int AS prev,
      COALESCE(SUM(from_articles) FILTER (WHERE day > (SELECT d FROM today) - ${days}::int), 0)::int AS links
    FROM entity_page_views
    WHERE day > (SELECT d FROM today) - ${days * 2}::int
    GROUP BY slug
  `);
  const bySlug: ViewsBySlug = {};
  for (const r of result.rows as { slug: string; cur: number; prev: number; links: number }[]) {
    bySlug[r.slug] = { views: Number(r.cur) || 0, prev: Number(r.prev) || 0, fromArticles: Number(r.links) || 0 };
  }
  const daily = await db.execute(sql`
    WITH today AS (SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date AS d)
    SELECT to_char(day, 'YYYY-MM-DD') AS day, SUM(views)::int AS views
    FROM entity_page_views
    WHERE day > (SELECT d FROM today) - 60
    GROUP BY day ORDER BY day
  `);
  const rows = (daily.rows as { day: string; views: number }[]).map((r) => ({ day: r.day, views: Number(r.views) || 0 }));
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
  const ageDays = (d: string) => Math.round((Date.parse(todayKey) - Date.parse(d)) / 86_400_000);
  let total7 = 0;
  let total30 = 0;
  let prev30 = 0;
  for (const r of rows) {
    const age = ageDays(r.day);
    if (age < 7) total7 += r.views;
    if (age < 30) total30 += r.views;
    else if (age < 60) prev30 += r.views;
  }
  return { bySlug, daily: rows.filter((r) => ageDays(r.day) < 30), total7, total30, prev30 };
}

const LEADER_TERMS: Record<(typeof LEADER_VIEW_SLUGS)[number], string[]> = {
  "king-salman": ["الملك سلمان", "خادم الحرمين الشريفين"],
  "crown-prince": ["محمد بن سلمان", "ولي العهد"],
};

const leaderCounts = new Map<string, { at: number; n: number }>();
async function countLeaderArticles(slug: (typeof LEADER_VIEW_SLUGS)[number]): Promise<number> {
  const hit = leaderCounts.get(slug);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.n;
  const terms = LEADER_TERMS[slug].map((t) => ilike(articles.title, `%${t}%`));
  const where = and(eq(articles.status, "published"), or(...terms) as SQL) as SQL;
  const [row] = await db.select({ n: sql<number>`count(*)` }).from(sql`(SELECT 1 FROM ${articles} WHERE ${where} LIMIT 1000) AS t`);
  const n = Number(row?.n || 0);
  leaderCounts.set(slug, { at: Date.now(), n });
  return n;
}

export async function getEntityDashboard(days: 7 | 30): Promise<EntityDashboard> {
  const all = await listPageEntities();
  const [views, counts, kingCount, crownCount] = await Promise.all([
    loadViews(days),
    Promise.all(all.map((e) => countEntityArticles(e))),
    countLeaderArticles("king-salman"),
    countLeaderArticles("crown-prince"),
  ]);
  const regionNames = new Map(all.filter((e) => e.page.kind === "region").map((e) => [e.slug, e.name]));
  const inputs: EntityDashboardInput[] = all.map((e, i) => ({
    slug: e.slug,
    name: e.name,
    kind: e.page.kind,
    role: e.page.role || null,
    region: e.page.region || null,
    regionName: e.page.region ? regionNames.get(e.page.region) || null : e.page.kind === "region" ? e.name : null,
    imageUrl: e.imageUrl,
    hasLead: Boolean(e.page.lead && e.page.lead.trim()),
    news: counts[i] || 0,
  }));
  return buildEntityDashboard({
    days,
    entities: inputs,
    leaderNews: { "king-salman": kingCount, "crown-prince": crownCount },
    views: views.bySlug,
    daily: views.daily,
    total7: views.total7,
    total30: views.total30,
    prev30: views.prev30,
  });
}
