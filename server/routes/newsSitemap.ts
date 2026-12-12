import type { Express, RequestHandler } from "express";
import { fetchNewsSitemapEntries } from "../services/newsSitemapService";
import {
  readNewsSitemapMemoryCache,
  writeNewsSitemapMemoryCache,
} from "../services/newsSitemapMemoryCache";
import {
  buildNewsSitemapXml,
  NEWS_SITEMAP_LANGS,
  NEWS_SITEMAP_PATHS,
  type NewsSitemapEntry,
  type NewsSitemapLang,
} from "../utils/newsSitemap";

const NEWS_SITEMAP_MEMORY_TTL_MS = 3 * 60 * 1000;
// s-maxage 180: الحافة (Pages ونسخة api.sabq.org المركزية) لا تحفظها أكثر من 3 دقائق.
const NEWS_SITEMAP_CACHE_CONTROL = "public, max-age=180, s-maxage=180";

type FetchEntries = (lang: NewsSitemapLang) => Promise<NewsSitemapEntry[]>;

export function createNewsSitemapHandler(
  lang: NewsSitemapLang,
  fetchEntries: FetchEntries = fetchNewsSitemapEntries,
): RequestHandler {
  return async (_req, res) => {
    try {
      const now = Date.now();
      const cached = readNewsSitemapMemoryCache(lang);
      let xml: string;
      if (cached && now - cached.ts < NEWS_SITEMAP_MEMORY_TTL_MS) {
        xml = cached.xml;
      } else {
        xml = buildNewsSitemapXml(lang, await fetchEntries(lang));
        writeNewsSitemapMemoryCache(lang, { xml, ts: now });
      }
      res.header("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", NEWS_SITEMAP_CACHE_CONTROL);
      res.send(xml);
    } catch (error) {
      console.error(`Error generating news sitemap (${lang}):`, error);
      res.status(500).send("Error generating news sitemap");
    }
  };
}

/** خريطة أخبار Google لكل لغة: /sitemap-news.xml (عربي)، /sitemap-news-en.xml، /sitemap-news-ur.xml. */
export function registerNewsSitemapRoutes(app: Express): void {
  for (const lang of NEWS_SITEMAP_LANGS) {
    app.get(NEWS_SITEMAP_PATHS[lang], createNewsSitemapHandler(lang));
  }
}
