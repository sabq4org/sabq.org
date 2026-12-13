/**
 * صفحات الشخصيات والمدن والجهات: JSON عام للصفحة والصفحة الجامعة وقواعد
 * الربط التلقائي، وخريطة موقع. القراءة فقط؛ التحرير من لوحة الروابط الذكية.
 * العقد: docs/systems/seo-ssr/SYSTEM.md
 */
import { Router, type Response } from "express";
import * as Sentry from "@sentry/node";
import {
  getEntityArticles,
  getEntityBySlug,
  getEntityIndex,
  getEntityLinkRuleInputs,
  getEntityPage,
  listEntitySitemapEntries,
} from "../services/entityPagesService";

const router = Router();
const PUBLIC_CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

function fail(res: Response, error: unknown, label: string) {
  console.error(`[entity-pages] ${label}`, error);
  Sentry.captureException(error, { tags: { subsystem: "entity-pages" } });
  res.status(500).json({ message: "تعذر تحميل الصفحة" });
}

router.get("/api/entity-pages", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    res.json(await getEntityIndex());
  } catch (error) {
    fail(res, error, "index");
  }
});

router.get("/api/entity-pages/link-rules", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=600");
    res.json({ rules: await getEntityLinkRuleInputs() });
  } catch (error) {
    fail(res, error, "link-rules");
  }
});

router.get("/api/entity-pages/:slug", async (req, res) => {
  try {
    const view = await getEntityPage(req.params.slug);
    if (!view) return res.status(404).json({ message: "الصفحة غير موجودة" });
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    res.json(view);
  } catch (error) {
    fail(res, error, "page");
  }
});

const MAX_OFFSET = 2000;

router.get("/api/entity-pages/:slug/articles", async (req, res) => {
  try {
    const entity = await getEntityBySlug(req.params.slug);
    if (!entity) return res.status(404).json({ message: "الصفحة غير موجودة" });
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 20));
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    // نهاية صريحة للتصفح بعد MAX_OFFSET بدل تكرار الصفحة نفسها.
    if (offset > MAX_OFFSET) return res.json({ articles: [], hasMore: false, nextOffset: offset });
    const page = await getEntityArticles(entity, limit, offset);
    res.json({ ...page, hasMore: page.hasMore && page.nextOffset <= MAX_OFFSET });
  } catch (error) {
    fail(res, error, "articles");
  }
});

router.get("/sitemap-entities.xml", async (_req, res) => {
  try {
    const entries = await listEntitySitemapEntries();
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
    for (const e of entries) xml += `  <url><loc>${e.loc}</loc><lastmod>${e.lastmod}</lastmod><changefreq>daily</changefreq><priority>0.6</priority></url>\n`;
    xml += "</urlset>";
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800, s-maxage=1800");
    res.send(xml);
  } catch (error) {
    console.error("[entity-pages] sitemap", error);
    res.status(500).send("Error generating sitemap");
  }
});

export default router;
