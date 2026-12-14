/**
 * صفحات البطولات والأندية العامة: أخبار قسم الرياضة لصفحة النادي/البطولة،
 * وخريطة الموقع sitemap-sports.xml. العقد: docs/systems/sports-tournaments/SYSTEM.md
 */
import { Router } from "express";
import * as Sentry from "@sentry/node";
import { getSportsNews, listSportsSitemapPaths } from "../services/sportsPagesService";

const router = Router();
const SITE_URL = "https://sabq.org";

router.get("/api/sports-pages/news", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const limit = Number(req.query.limit) || 6;
    const clubId = Number(req.query.club) || null;
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
    res.json({ articles: await getSportsNews(q, limit, clubId) });
  } catch (error) {
    console.error("[sports-pages] news", error);
    Sentry.captureException(error, { tags: { subsystem: "sports-pages" } });
    res.status(500).json({ message: "تعذر تحميل الأخبار" });
  }
});

router.get("/sitemap-sports.xml", (_req, res) => {
  const lastmod = new Date().toISOString().slice(0, 10);
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const p of listSportsSitemapPaths()) {
    xml += `  <url><loc>${SITE_URL}${p}</loc><lastmod>${lastmod}</lastmod><changefreq>daily</changefreq><priority>0.6</priority></url>\n`;
  }
  xml += "</urlset>";
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
  res.send(xml);
});

export default router;
