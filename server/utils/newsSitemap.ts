// خرائط أخبار Google: منطق نقي بلا قاعدة بيانات (يُختبر في tests/unit/newsSitemap.test.ts).
// خريطة لكل لغة: /sitemap-news.xml للعربي (الرابط المسجّل في Search Console منذ البداية)،
// و/sitemap-news-en.xml و/sitemap-news-ur.xml. آخر 48 ساعة فقط، وحتى 1000 خبر في الخريطة.
// المواصفة: https://developers.google.com/search/docs/crawling-indexing/sitemaps/news-sitemap

export type NewsSitemapLang = "ar" | "en" | "ur";

export const NEWS_SITEMAP_LANGS: readonly NewsSitemapLang[] = ["ar", "en", "ur"];

export const NEWS_SITEMAP_PATHS: Record<NewsSitemapLang, string> = {
  ar: "/sitemap-news.xml",
  en: "/sitemap-news-en.xml",
  ur: "/sitemap-news-ur.xml",
};

export const NEWS_ARTICLE_PATH_PREFIX: Record<NewsSitemapLang, string> = {
  ar: "/article",
  en: "/en/article",
  ur: "/ur/article",
};

// اسم واحد للغات الثلاث. Google يشترط أن يطابق <news:name> اسم المطبوعة كما يظهر
// على أخبارها في news.google.com. في 2026-12-12 كانت أخبار sabq.org/en تظهر هناك
// باسم «صحيفة سبق الإلكترونية» لا «Sabq News»، والأردية لا تظهر بأي اسم. لا تغيّره
// لاسم مترجم قبل أن يظهر الاسم الجديد في news.google.com.
export const NEWS_PUBLICATION_NAME = "صحيفة سبق الإلكترونية";

export const NEWS_SITEMAP_WINDOW_MS = 48 * 60 * 60 * 1000;
export const NEWS_SITEMAP_MAX_URLS = 1000;

export interface NewsSitemapEntry {
  slug: string | null;
  englishSlug: string | null;
  title: string | null;
  publishedAt: Date | string | null;
}

export function newsSitemapLangForPath(path: string): NewsSitemapLang | null {
  for (const lang of NEWS_SITEMAP_LANGS) {
    if (NEWS_SITEMAP_PATHS[lang] === path) return lang;
  }
  return null;
}

export function escapeNewsSitemapXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildNewsSitemapXml(
  lang: NewsSitemapLang,
  entries: readonly NewsSitemapEntry[],
  baseUrl = "https://sabq.org",
): string {
  const prefix = NEWS_ARTICLE_PATH_PREFIX[lang];
  const name = escapeNewsSitemapXml(NEWS_PUBLICATION_NAME);
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n';
  xml += '        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n';
  let written = 0;
  for (const entry of entries) {
    if (written >= NEWS_SITEMAP_MAX_URLS) break;
    const canonicalSlug = entry.englishSlug || entry.slug;
    const title = entry.title || "";
    if (!canonicalSlug || !title) continue;
    const pubDate = (entry.publishedAt ? new Date(entry.publishedAt) : new Date()).toISOString();
    xml += `  <url>\n`;
    xml += `    <loc>${baseUrl}${prefix}/${encodeURIComponent(canonicalSlug)}</loc>\n`;
    xml += `    <news:news>\n`;
    xml += `      <news:publication>\n`;
    xml += `        <news:name>${name}</news:name>\n`;
    xml += `        <news:language>${lang}</news:language>\n`;
    xml += `      </news:publication>\n`;
    xml += `      <news:publication_date>${pubDate}</news:publication_date>\n`;
    xml += `      <news:title>${escapeNewsSitemapXml(title)}</news:title>\n`;
    xml += `    </news:news>\n`;
    xml += `  </url>\n`;
    written++;
  }
  return xml + "</urlset>";
}
