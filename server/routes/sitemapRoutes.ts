import { Router } from "express";
import { getOrBuildSitemapXml } from "../services/sitemapCacheService";
import {
  buildCategoriesSitemapXml,
  buildNewsSitemapXml,
  buildSitemapIndexXml,
  formatStaticSitemapXml,
  generateArticleSitemapXml,
  getSitemapLocaleConfig,
} from "../services/sitemapBuilderService";

const router = Router();

router.get("/sitemap.xml", async (_req, res) => {
  try {
    const indexXml = await getOrBuildSitemapXml("index_archive_v4", 30 * 60 * 1000, () =>
      buildSitemapIndexXml(),
    );
    res.header("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800, s-maxage=1800");
    res.send(indexXml as string);
  } catch (error) {
    console.error("Error generating sitemap index:", error);
    res.status(500).send("Error generating sitemap");
  }
});

router.get("/sitemap-static.xml", (_req, res) => {
  res.header("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
  res.send(formatStaticSitemapXml());
});

router.get("/sitemap-categories.xml", async (_req, res) => {
  try {
    const catsXml = await getOrBuildSitemapXml("categories_v2", 30 * 60 * 1000, () =>
      buildCategoriesSitemapXml(),
    );
    res.header("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800, s-maxage=1800");
    res.send(catsXml as string);
  } catch (error) {
    console.error("Error generating categories sitemap:", error);
    res.status(500).send("Error generating sitemap");
  }
});

function registerBucketedRoute(routePath: string, lang: "ar" | "en" | "ur") {
  const { totalBuckets, cachePrefix } = getSitemapLocaleConfig(lang);
  router.get(routePath, async (req, res) => {
    try {
      const bucket = parseInt(req.params.page, 10);
      if (Number.isNaN(bucket) || bucket < 1 || bucket > totalBuckets) {
        return res.status(404).send("Not found");
      }
      const xml = await getOrBuildSitemapXml(
        `${cachePrefix}_${bucket}`,
        6 * 60 * 60 * 1000,
        () => generateArticleSitemapXml(lang, bucket),
      );
      if (xml === null) return res.status(404).send("Not found");
      res.header("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=1800, s-maxage=3600");
      res.send(xml);
    } catch (error) {
      console.error(`Error generating ${cachePrefix} sitemap:`, error);
      res.status(500).send("Error generating sitemap");
    }
  });
}

registerBucketedRoute("/sitemap-articles-:page.xml", "ar");
registerBucketedRoute("/sitemap-en-articles-:page.xml", "en");
registerBucketedRoute("/sitemap-ur-articles-:page.xml", "ur");

router.get("/sitemap-news.xml", async (_req, res) => {
  try {
    const xml = await buildNewsSitemapXml();
    res.header("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=180, s-maxage=180");
    res.send(xml);
  } catch (error) {
    console.error("Error generating news sitemap:", error);
    res.status(500).send("Error generating news sitemap");
  }
});

export default router;
