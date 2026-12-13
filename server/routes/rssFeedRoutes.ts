import express from 'express';
import { db } from '../db';
import { eq, desc, and, isNotNull, sql } from 'drizzle-orm';
import { audioNewsletters, audioNewsletterArticles, articles, categories, enArticles, enCategories, urArticles } from '@shared/schema';
import { cacheControl, CACHE_DURATIONS } from '../cacheMiddleware';
import { paginationOrReject } from '../utils/pagination';
import { articleCanonicalUrl, cdata, escapeXmlAttribute, escapeXmlText } from '../utils/rssXml';
import { findFeedCategory, listArabicFeedItems, listFeedCategories, type ArabicFeedItem, type ArabicFeedKind } from '../services/rssFeedService';
import { WEBSUB_HUB_URL, websubAdvertised } from '../services/websubPing';

const router = express.Router();

// Podcast RSS feed for audio newsletters
// RSS feeds should be cached for 5 minutes (edge) with 10 min stale-while-revalidate
router.get('/audio-newsletters', cacheControl({ maxAge: 300, staleWhileRevalidate: 600 }), async (req, res) => {
  try {
    // Get published newsletters with audio
    const newsletters = await db.query.audioNewsletters.findMany({
      where: and(
        eq(audioNewsletters.status, 'published'),
        isNotNull(audioNewsletters.audioUrl)
      ),
      with: {
        articles: {
          with: {
            article: {
              columns: {
                id: true,
                title: true,
                slug: true,
                englishSlug: true,
                excerpt: true,
                imageUrl: true,
                thumbnailUrl: true,
                publishedAt: true,
                categoryId: true,
                seo: true,
              }
            }
          },
          orderBy: (articles, { asc }) => [asc(articles.order)]
        }
      },
      orderBy: [desc(audioNewsletters.createdAt)],
      limit: 50
    });

    // Build RSS feed
    const baseUrl = process.env.APP_URL || 'https://sabq.org';
    const currentDate = new Date().toUTCString();
    
    const rssItems = newsletters.map(newsletter => {
      const pubDate = newsletter.publishedAt
        ? new Date(newsletter.publishedAt).toUTCString()
        : new Date(newsletter.createdAt || Date.now()).toUTCString();
      
      // Build description from articles
      const articleList = newsletter.articles
        .slice(0, 5)
        .map((na, index) => `${index + 1}. ${na.article.title}`)
        .join('\n');
      
      const description = newsletter.description || 
        `النشرة الصوتية من سبق - ${newsletter.title}\n\nالأخبار المتضمنة:\n${articleList}`;
      
      // Duration in iTunes format (HH:MM:SS)
      const duration = newsletter.duration || 0;
      const hours = Math.floor(duration / 3600);
      const minutes = Math.floor((duration % 3600) / 60);
      const seconds = Math.floor(duration % 60);
      const itunesDuration = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
      
      return `
    <item>
      <title><![CDATA[${newsletter.title}]]></title>
      <description><![CDATA[${description}]]></description>
      <link>${baseUrl}/audio/${newsletter.id}</link>
      <guid isPermaLink="true">${baseUrl}/audio/${newsletter.id}</guid>
      <pubDate>${pubDate}</pubDate>
      <enclosure url="${newsletter.audioUrl}" type="audio/mpeg" length="${newsletter.fileSize || 0}"/>
      <itunes:author>سبق الإلكترونية</itunes:author>
      <itunes:subtitle><![CDATA[${newsletter.description || newsletter.title}]]></itunes:subtitle>
      <itunes:summary><![CDATA[${description}]]></itunes:summary>
      <itunes:duration>${itunesDuration}</itunes:duration>
      <itunes:explicit>no</itunes:explicit>
      <itunes:episode>${newsletters.indexOf(newsletter) + 1}</itunes:episode>
      <itunes:episodeType>full</itunes:episodeType>
    </item>`;
    }).join('\n');

    const rssFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" 
     xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" 
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>نشرات سبق الصوتية</title>
    <link>${baseUrl}</link>
    <atom:link href="${baseUrl}/api/rss/audio-newsletters" rel="self" type="application/rss+xml"/>
    <description>النشرات الإخبارية الصوتية اليومية والأسبوعية من صحيفة سبق الإلكترونية - أبرز الأخبار والتحليلات</description>
    <language>ar-SA</language>
    <copyright>© ${new Date().getFullYear()} صحيفة سبق الإلكترونية</copyright>
    <lastBuildDate>${currentDate}</lastBuildDate>
    <pubDate>${currentDate}</pubDate>
    <webMaster>podcasts@sabq.sa (سبق الإلكترونية)</webMaster>
    <managingEditor>editor@sabq.sa (فريق التحرير)</managingEditor>
    <category>News</category>
    <category>Arabic</category>
    <category>Saudi Arabia</category>
    <ttl>60</ttl>
    <image>
      <url>${baseUrl}/images/podcast-cover.jpg</url>
      <title>نشرات سبق الصوتية</title>
      <link>${baseUrl}</link>
    </image>
    
    <!-- iTunes Podcast Tags -->
    <itunes:author>سبق الإلكترونية</itunes:author>
    <itunes:summary>النشرات الإخبارية الصوتية من سبق - تغطية شاملة لأهم الأخبار المحلية والعالمية، مع تحليلات معمقة ونشرات يومية وأسبوعية</itunes:summary>
    <itunes:owner>
      <itunes:name>صحيفة سبق الإلكترونية</itunes:name>
      <itunes:email>podcasts@sabq.sa</itunes:email>
    </itunes:owner>
    <itunes:explicit>no</itunes:explicit>
    <itunes:category text="News">
      <itunes:category text="Daily News"/>
    </itunes:category>
    <itunes:category text="Government"/>
    <itunes:category text="Society &amp; Culture"/>
    <itunes:image href="${baseUrl}/images/podcast-cover-1400.jpg"/>
    <itunes:type>episodic</itunes:type>
    <itunes:complete>no</itunes:complete>
    
    ${rssItems}
  </channel>
</rss>`;

    res.set('Content-Type', 'application/rss+xml; charset=utf-8');
    res.send(rssFeed);
  } catch (error) {
    console.error('Error generating RSS feed:', error);
    res.status(500).send('Error generating RSS feed');
  }
});

// JSON feed for modern podcast apps
router.get('/audio-newsletters.json', cacheControl({ maxAge: 300, staleWhileRevalidate: 600 }), async (req, res) => {
  try {
    const newsletters = await db.query.audioNewsletters.findMany({
      where: and(
        eq(audioNewsletters.status, 'published'),
        isNotNull(audioNewsletters.audioUrl)
      ),
      with: {
        articles: {
          with: {
            article: {
              columns: {
                id: true,
                title: true,
                slug: true,
                englishSlug: true,
                excerpt: true,
                imageUrl: true,
                thumbnailUrl: true,
                publishedAt: true,
                categoryId: true,
                seo: true,
              }
            }
          },
          orderBy: (articles, { asc }) => [asc(articles.order)]
        }
      },
      orderBy: [desc(audioNewsletters.createdAt)],
      limit: 50
    });

    const baseUrl = process.env.APP_URL || 'https://sabq.sa';
    
    const jsonFeed = {
      version: 'https://jsonfeed.org/version/1.1',
      title: 'نشرات سبق الصوتية',
      home_page_url: baseUrl,
      feed_url: `${baseUrl}/api/rss/audio-newsletters.json`,
      description: 'النشرات الإخبارية الصوتية اليومية والأسبوعية من صحيفة سبق الإلكترونية',
      icon: `${baseUrl}/images/icon-512.png`,
      favicon: `${baseUrl}/favicon.ico`,
      language: 'ar-SA',
      authors: [{
        name: 'سبق الإلكترونية',
        url: baseUrl,
        avatar: `${baseUrl}/images/sabq-logo.png`
      }],
      _itunes: {
        author: 'سبق الإلكترونية',
        categories: ['News', 'Society & Culture'],
        explicit: false,
        type: 'episodic',
        owner: {
          name: 'صحيفة سبق الإلكترونية',
          email: 'podcasts@sabq.sa'
        }
      },
      items: newsletters.map((newsletter, index) => ({
        id: newsletter.id,
        url: `${baseUrl}/audio/${newsletter.id}`,
        title: newsletter.title,
        summary: newsletter.description,
        content_text: newsletter.articles
          .slice(0, 5)
          .map((na, i) => `${i + 1}. ${na.article.title}`)
          .join('\n'),
        date_published: newsletter.publishedAt || newsletter.createdAt,
        date_modified: newsletter.updatedAt,
        attachments: [{
          url: newsletter.audioUrl,
          mime_type: 'audio/mpeg',
          size_in_bytes: newsletter.fileSize || 0,
          duration_in_seconds: newsletter.duration || 0
        }],
        _itunes: {
          episode: newsletters.length - index,
          duration: newsletter.duration || 0,
          explicit: false,
          episode_type: 'full'
        }
      }))
    };

    res.json(jsonFeed);
  } catch (error) {
    console.error('Error generating JSON feed:', error);
    res.status(500).json({ error: 'Error generating JSON feed' });
  }
});

// OPML file for podcast directories
router.get('/audio-newsletters.opml', cacheControl({ maxAge: 300, staleWhileRevalidate: 600 }), async (req, res) => {
  try {
    const baseUrl = process.env.APP_URL || 'https://sabq.sa';
    const currentDate = new Date().toISOString();
    
    const opml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>نشرات سبق الصوتية</title>
    <dateCreated>${currentDate}</dateCreated>
    <dateModified>${currentDate}</dateModified>
    <ownerName>صحيفة سبق الإلكترونية</ownerName>
    <ownerEmail>podcasts@sabq.sa</ownerEmail>
  </head>
  <body>
    <outline text="نشرات سبق الصوتية" type="rss" xmlUrl="${baseUrl}/api/rss/audio-newsletters" htmlUrl="${baseUrl}/audio"/>
  </body>
</opml>`;

    res.set('Content-Type', 'text/x-opml; charset=utf-8');
    res.send(opml);
  } catch (error) {
    console.error('Error generating OPML file:', error);
    res.status(500).send('Error generating OPML file');
  }
});

// ==================== ARTICLE RSS FEEDS ====================

// خلاصة النسخة الإنجليزية: نظير /api/rss/articles. تُعلن في صفحات /en
// ليكتشف Google News وقارئات الخلاصات الأخبار الإنجليزية فور نشرها.
router.get('/en/articles', cacheControl({ maxAge: 300, staleWhileRevalidate: 600 }), async (req, res) => {
  try {
    const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: 50, maxLimit: 100 });
    if (!pg) return;
    const baseUrl = process.env.APP_URL || 'https://sabq.org';
    const currentDate = new Date().toUTCString();

    const rows = await db
      .select({
        title: enArticles.title,
        slug: enArticles.slug,
        englishSlug: enArticles.englishSlug,
        excerpt: enArticles.excerpt,
        imageUrl: enArticles.imageUrl,
        publishedAt: enArticles.publishedAt,
        categoryName: enCategories.name,
      })
      .from(enArticles)
      .leftJoin(enCategories, eq(enArticles.categoryId, enCategories.id))
      .where(and(eq(enArticles.status, 'published'), isNotNull(enArticles.publishedAt)))
      .orderBy(desc(enArticles.publishedAt))
      .limit(pg.limit);

    const rssItems = rows.map((article) => {
      const url = `${baseUrl}/en/article/${encodeURIComponent(article.englishSlug || article.slug)}`;
      const pubDate = article.publishedAt ? new Date(article.publishedAt).toUTCString() : currentDate;
      const imageUrl = article.imageUrl || '';
      return `
    <item>
      <title>${cdata(article.title)}</title>
      <description>${cdata(article.excerpt || '')}</description>
      <link>${escapeXmlText(url)}</link>
      <guid isPermaLink="true">${escapeXmlText(url)}</guid>
      <pubDate>${pubDate}</pubDate>
      ${article.categoryName ? `<category>${cdata(article.categoryName)}</category>` : ''}
      ${imageUrl ? `<media:content url="${escapeXmlAttribute(imageUrl)}" medium="image"/>` : ''}
    </item>`;
    }).join('\n');

    const rssFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Sabq News - Latest</title>
    <link>${escapeXmlText(baseUrl)}/en</link>
    <atom:link href="${escapeXmlAttribute(baseUrl)}/api/rss/en/articles" rel="self" type="application/rss+xml"/>
    <description>The latest news from Sabq, Saudi Arabia's leading digital newspaper, in English.</description>
    <language>en</language>
    <copyright>© ${new Date().getFullYear()} Sabq</copyright>
    <lastBuildDate>${currentDate}</lastBuildDate>
    <ttl>15</ttl>
    ${rssItems}
  </channel>
</rss>`;

    res.set('Content-Type', 'application/rss+xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.send(rssFeed);
  } catch (error) {
    console.error('Error generating English articles RSS feed:', error);
    res.status(500).send('Error generating RSS feed');
  }
});

// ── Public Arabic feeds ───────────────────────────────────────────────────
// Sabq's own news only (same rule as /ai/news): no opinion, agency, paid or
// publisher items. Opinion has its own feed. Excerpt only, never full text.

const FEED_CACHE = cacheControl({ maxAge: 300, sMaxAge: 300, staleWhileRevalidate: 600 });
const FEED_CREDIT = 'المصدر: سبق';

type ArabicFeedSpec = {
  kind: ArabicFeedKind;
  path: string;
  title: string;
  description: string;
  homePath: string;
  defaultLimit: number;
};

const ARABIC_FEEDS: ArabicFeedSpec[] = [
  { kind: 'latest', path: '/articles', title: 'سبق - آخر الأخبار', description: 'آخر أخبار صحيفة سبق الإلكترونية', homePath: '', defaultLimit: 50 },
  { kind: 'breaking', path: '/breaking', title: 'سبق - عاجل', description: 'الأخبار العاجلة من صحيفة سبق فور نشرها', homePath: '/news', defaultLimit: 30 },
  { kind: 'mostRead', path: '/most-read', title: 'سبق - الأكثر قراءة', description: 'أكثر أخبار سبق قراءة خلال آخر 24 ساعة', homePath: '/news', defaultLimit: 20 },
  { kind: 'opinion', path: '/opinion', title: 'سبق - مقالات الرأي', description: 'أحدث مقالات كتّاب الرأي في سبق', homePath: '/opinion', defaultLimit: 30 },
];

function feedBaseUrl(): string {
  return process.env.APP_URL || 'https://sabq.org';
}

function rssDate(value: Date | string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toUTCString();
}

function isoDate(value: Date | string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function renderArabicRss(input: {
  baseUrl: string;
  title: string;
  description: string;
  link: string;
  selfUrl: string;
  items: ArabicFeedItem[];
  now?: Date;
}): string {
  const now = (input.now ?? new Date()).toUTCString();
  const items = input.items.map((article) => {
    const imageUrl = article.imageUrl || '';
    return `
    <item>
      <title>${cdata(article.title)}</title>
      <description>${cdata(article.excerpt || '')}</description>
      <link>${escapeXmlText(articleCanonicalUrl(input.baseUrl, article))}</link>
      <guid isPermaLink="true">${escapeXmlText(input.baseUrl)}/article/${escapeXmlText(article.slug)}</guid>
      <pubDate>${rssDate(article.publishedAt, now)}</pubDate>
      ${article.updatedAt ? `<atom:updated>${escapeXmlText(isoDate(article.updatedAt) || '')}</atom:updated>` : ''}
      <dc:creator>${cdata(article.byline || 'سبق')}</dc:creator>
      ${article.categoryName ? `<category>${cdata(article.categoryName)}</category>` : ''}
      <source url="${escapeXmlAttribute(input.selfUrl)}">${escapeXmlText(FEED_CREDIT)}</source>
      ${imageUrl ? `<enclosure url="${escapeXmlAttribute(imageUrl)}" type="image/jpeg" length="0"/>` : ''}
      ${imageUrl ? `<media:content url="${escapeXmlAttribute(imageUrl)}" medium="image"/>` : ''}
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXmlText(input.title)}</title>
    <link>${escapeXmlText(input.link)}</link>
    <atom:link href="${escapeXmlAttribute(input.selfUrl)}" rel="self" type="application/rss+xml"/>
    ${websubAdvertised(input.selfUrl) ? `<atom:link href="${escapeXmlAttribute(WEBSUB_HUB_URL)}" rel="hub"/>` : ''}
    <description>${escapeXmlText(input.description)}</description>
    <language>ar-SA</language>
    <copyright>${escapeXmlText(`© ${new Date().getFullYear()} سبق. يُسمح بعرض العنوان والمقتطف مع رابط الخبر وذكر «${FEED_CREDIT}».`)}</copyright>
    <lastBuildDate>${now}</lastBuildDate>
    <ttl>5</ttl>
    <image>
      <url>${escapeXmlText(input.baseUrl)}/logo.png</url>
      <title>${escapeXmlText(input.title)}</title>
      <link>${escapeXmlText(input.link)}</link>
    </image>
    ${items}
  </channel>
</rss>`;
}

export function renderArabicJsonFeed(input: {
  baseUrl: string;
  title: string;
  description: string;
  homeUrl: string;
  feedUrl: string;
  items: ArabicFeedItem[];
}) {
  return {
    version: 'https://jsonfeed.org/version/1.1',
    title: input.title,
    home_page_url: input.homeUrl,
    feed_url: input.feedUrl,
    description: input.description,
    icon: `${input.baseUrl}/logo.png`,
    favicon: `${input.baseUrl}/favicon.ico`,
    language: 'ar-SA',
    hubs: websubAdvertised(input.feedUrl) ? [{ type: 'WebSub', url: WEBSUB_HUB_URL }] : undefined,
    authors: [{ name: 'سبق', url: input.baseUrl }],
    _sabq: { credit: FEED_CREDIT, usage: `${input.baseUrl}/developers` },
    items: input.items.map((article) => ({
      id: article.id.toString(),
      url: articleCanonicalUrl(input.baseUrl, article),
      title: article.title,
      summary: article.excerpt || '',
      // Excerpt feed: the public excerpt, with the title as fallback.
      content_text: article.excerpt || article.title,
      image: article.imageUrl || undefined,
      date_published: isoDate(article.publishedAt),
      date_modified: isoDate(article.updatedAt),
      tags: article.categoryName ? [article.categoryName] : undefined,
      authors: [{ name: article.byline || 'سبق' }],
    })),
  };
}

function sendFeedError(res: express.Response, json: boolean, label: string, error: unknown) {
  console.error(`Error generating ${label} feed:`, error);
  if (json) res.status(500).json({ error: 'Error generating JSON feed' });
  else res.status(500).send('Error generating RSS feed');
}

for (const spec of ARABIC_FEEDS) {
  router.get(spec.path, FEED_CACHE, async (req, res) => {
    try {
      const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: spec.defaultLimit, maxLimit: 100 });
      if (!pg) return;
      const baseUrl = feedBaseUrl();
      const items = await listArabicFeedItems({ kind: spec.kind, limit: pg.limit });
      res.set('Content-Type', 'application/rss+xml; charset=utf-8');
      res.send(renderArabicRss({
        baseUrl,
        title: spec.title,
        description: spec.description,
        link: `${baseUrl}${spec.homePath}`,
        selfUrl: `${baseUrl}/api/rss${spec.path}`,
        items,
      }));
    } catch (error) {
      sendFeedError(res, false, spec.path, error);
    }
  });

  router.get(`${spec.path}.json`, FEED_CACHE, async (req, res) => {
    try {
      const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: spec.defaultLimit, maxLimit: 100 });
      if (!pg) return;
      const baseUrl = feedBaseUrl();
      const items = await listArabicFeedItems({ kind: spec.kind, limit: pg.limit });
      res.json(renderArabicJsonFeed({
        baseUrl,
        title: spec.title,
        description: spec.description,
        homeUrl: `${baseUrl}${spec.homePath}`,
        feedUrl: `${baseUrl}/api/rss${spec.path}.json`,
        items,
      }));
    } catch (error) {
      sendFeedError(res, true, `${spec.path}.json`, error);
    }
  });
}

// Category feeds (RSS and JSON). Accepts the slug or the English slug.
router.get('/articles/category/:slug', FEED_CACHE, async (req, res) => {
  const wantsJson = req.params.slug.endsWith('.json');
  const slug = wantsJson ? req.params.slug.slice(0, -'.json'.length) : req.params.slug;
  try {
    const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: 50, maxLimit: 100 });
    if (!pg) return;
    const baseUrl = feedBaseUrl();
    const category = await findFeedCategory(slug);
    if (!category) {
      if (wantsJson) return res.status(404).json({ error: 'Category not found' });
      return res.status(404).send('Category not found');
    }
    const items = await listArabicFeedItems({ kind: 'latest', categoryId: category.id, limit: pg.limit });
    const title = `سبق - ${category.nameAr}`;
    const description = `آخر أخبار ${category.nameAr} من صحيفة سبق`;
    const homeUrl = `${baseUrl}/category/${category.slug}`;
    if (wantsJson) {
      return res.json(renderArabicJsonFeed({
        baseUrl, title, description, homeUrl,
        feedUrl: `${baseUrl}/api/rss/articles/category/${category.slug}.json`,
        items,
      }));
    }
    res.set('Content-Type', 'application/rss+xml; charset=utf-8');
    res.send(renderArabicRss({
      baseUrl, title, description, link: homeUrl,
      selfUrl: `${baseUrl}/api/rss/articles/category/${category.slug}`,
      items,
    }));
  } catch (error) {
    sendFeedError(res, wantsJson, 'category', error);
  }
});

// Feed catalogue used by the /developers page.
router.get('/feeds', FEED_CACHE, async (_req, res) => {
  try {
    const baseUrl = feedBaseUrl();
    const feedCategories = await listFeedCategories();
    const feed = (path: string) => ({ rss: `${baseUrl}/api/rss${path}`, json: `${baseUrl}/api/rss${path}.json` });
    res.json({
      main: { title: 'كل الأخبار', description: 'آخر 50 خبرًا من كل الأقسام', ...feed('/articles'), icon: 'newspaper' },
      audio: { title: 'النشرات الصوتية', description: 'نشرة سبق الصوتية للبودكاست', ...feed('/audio-newsletters'), icon: 'headphones' },
      featured: [
        { id: 'breaking', title: 'العاجل', description: 'الأخبار العاجلة فور نشرها', ...feed('/breaking') },
        { id: 'most-read', title: 'الأكثر قراءة', description: 'أكثر 20 خبرًا قراءة اليوم', ...feed('/most-read') },
        { id: 'opinion', title: 'مقالات الرأي', description: 'خلاصة مستقلة لكتّاب الرأي', ...feed('/opinion') },
      ],
      languages: [
        { id: 'en', title: 'English', description: 'Sabq News in English', ...feed('/en/articles') },
        { id: 'ur', title: 'اردو', description: 'سبق نیوز اردو', ...feed('/ur/articles') },
      ],
      categories: feedCategories.map((cat) => ({
        id: cat.id,
        title: cat.nameAr,
        titleEn: cat.nameEn,
        description: cat.description || `أخبار ${cat.nameAr}`,
        slug: cat.slug,
        rss: `${baseUrl}/api/rss/articles/category/${cat.slug}`,
        json: `${baseUrl}/api/rss/articles/category/${cat.slug}.json`,
        icon: cat.icon || 'folder',
        color: cat.color,
      })),
      limits: { refreshMinutes: 5, maxItems: 100, excerptOnly: true },
      credit: FEED_CREDIT,
    });
  } catch (error) {
    console.error('Error fetching feeds metadata:', error);
    res.status(500).json({ error: 'Error fetching feeds' });
  }
});

// OPML export for all feeds
router.get('/feeds.opml', FEED_CACHE, async (_req, res) => {
  try {
    const baseUrl = feedBaseUrl();
    const currentDate = new Date().toISOString();
    const feedCategories = await listFeedCategories();
    const outline = (text: string, xmlUrl: string, htmlUrl: string) =>
      `      <outline text="${escapeXmlAttribute(text)}" title="${escapeXmlAttribute(text)}" type="rss" xmlUrl="${escapeXmlAttribute(xmlUrl)}" htmlUrl="${escapeXmlAttribute(htmlUrl)}"/>`;
    const main = [
      outline('كل الأخبار', `${baseUrl}/api/rss/articles`, baseUrl),
      outline('العاجل', `${baseUrl}/api/rss/breaking`, `${baseUrl}/news`),
      outline('الأكثر قراءة', `${baseUrl}/api/rss/most-read`, `${baseUrl}/news`),
      outline('مقالات الرأي', `${baseUrl}/api/rss/opinion`, `${baseUrl}/opinion`),
      outline('النشرات الصوتية', `${baseUrl}/api/rss/audio-newsletters`, `${baseUrl}/audio`),
    ].join('\n');
    const cats = feedCategories
      .map((cat) => outline(cat.nameAr, `${baseUrl}/api/rss/articles/category/${cat.slug}`, `${baseUrl}/category/${cat.slug}`))
      .join('\n');

    res.set('Content-Type', 'text/x-opml; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>خلاصات سبق</title>
    <dateCreated>${currentDate}</dateCreated>
    <dateModified>${currentDate}</dateModified>
    <ownerName>سبق</ownerName>
  </head>
  <body>
    <outline text="سبق" title="سبق">
${main}
    </outline>
    <outline text="أقسام سبق" title="أقسام سبق">
${cats}
    </outline>
  </body>
</opml>`);
  } catch (error) {
    console.error('Error generating OPML file:', error);
    res.status(500).send('Error generating OPML file');
  }
});

router.get('/ur/articles', cacheControl({ maxAge: 300, staleWhileRevalidate: 600 }), async (req, res) => {
  try {
    const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: 50, maxLimit: 100 });
    if (!pg) return;
    const baseUrl = process.env.APP_URL || 'https://sabq.org';
    const currentDate = new Date().toUTCString();
    const publishedArticles = await db
      .select({
        id: urArticles.id,
        title: urArticles.title,
        slug: urArticles.slug,
        englishSlug: urArticles.englishSlug,
        excerpt: urArticles.excerpt,
        imageUrl: urArticles.imageUrl,
        publishedAt: urArticles.publishedAt,
      })
      .from(urArticles)
      .where(eq(urArticles.status, 'published'))
      .orderBy(desc(urArticles.publishedAt))
      .limit(pg.limit);

    const rssItems = publishedArticles.map((article) => {
      const pubDate = article.publishedAt ? new Date(article.publishedAt).toUTCString() : currentDate;
      const canonicalUrl = `${baseUrl}/ur/article/${encodeURIComponent(article.englishSlug || article.slug)}`;
      const imageUrl = article.imageUrl || '';
      return `
    <item>
      <title>${cdata(article.title)}</title>
      <description>${cdata(article.excerpt || '')}</description>
      <link>${escapeXmlText(canonicalUrl)}</link>
      <guid isPermaLink="true">${escapeXmlText(canonicalUrl)}</guid>
      <pubDate>${pubDate}</pubDate>
      <author>سبق نیوز</author>
      ${imageUrl ? `<enclosure url="${escapeXmlAttribute(imageUrl)}" type="image/jpeg"/>` : ''}
      ${imageUrl ? `<media:content url="${escapeXmlAttribute(imageUrl)}" medium="image"/>` : ''}
    </item>`;
    }).join('\n');

    const rssFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>سبق نیوز — تازہ ترین خبریں</title>
    <link>${escapeXmlText(baseUrl)}/ur</link>
    <atom:link href="${escapeXmlAttribute(baseUrl)}/api/rss/ur/articles" rel="self" type="application/rss+xml"/>
    <description>سبق نیوز سے سعودی عرب اور دنیا بھر کی تازہ ترین خبریں۔</description>
    <language>ur-PK</language>
    <copyright>© ${new Date().getFullYear()} سبق نیوز</copyright>
    <lastBuildDate>${currentDate}</lastBuildDate>
    <pubDate>${currentDate}</pubDate>
    <category>News</category>
    <category>Urdu</category>
    <ttl>15</ttl>
    ${rssItems}
  </channel>
</rss>`;

    res.set('Content-Type', 'application/rss+xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.send(rssFeed);
  } catch (error) {
    console.error('Error generating ur articles RSS feed:', error);
    res.status(500).send('Error generating RSS feed');
  }
});

function registerLocalizedJsonFeed(
  path: string,
  table: typeof enArticles | typeof urArticles,
  opts: { prefix: string; homePath: string; title: string; description: string; language: string },
) {
  router.get(path, cacheControl({ maxAge: 300, staleWhileRevalidate: 600 }), async (req, res) => {
    try {
      const pg = paginationOrReject({ query: req.query as Record<string, unknown>, path: req.path }, res, { defaultLimit: 50, maxLimit: 100 });
      if (!pg) return;
      const baseUrl = process.env.APP_URL || 'https://sabq.org';
      const rows = await db
        .select({
          title: table.title,
          slug: table.slug,
          englishSlug: table.englishSlug,
          excerpt: table.excerpt,
          imageUrl: table.imageUrl,
          publishedAt: table.publishedAt,
        })
        .from(table)
        .where(eq(table.status, 'published'))
        .orderBy(desc(table.publishedAt))
        .limit(pg.limit);

      res.set('Content-Type', 'application/feed+json; charset=utf-8');
      res.set('Cache-Control', 'public, max-age=300');
      res.json({
        version: 'https://jsonfeed.org/version/1.1',
        title: opts.title,
        home_page_url: `${baseUrl}${opts.homePath}`,
        feed_url: `${baseUrl}/api/rss${path}`,
        description: opts.description,
        language: opts.language,
        items: rows.map((article) => {
          const url = `${baseUrl}${opts.prefix}/${encodeURIComponent(article.englishSlug || article.slug)}`;
          return {
            id: url,
            url,
            title: article.title,
            summary: article.excerpt || '',
            content_text: article.excerpt || article.title,
            image: article.imageUrl || undefined,
            date_published: article.publishedAt ? new Date(article.publishedAt).toISOString() : undefined,
          };
        }),
      });
    } catch (error) {
      console.error(`Error generating ${path} JSON feed:`, error);
      res.status(500).json({ error: 'Error generating JSON feed' });
    }
  });
}

registerLocalizedJsonFeed('/en/articles.json', enArticles, {
  prefix: '/en/article',
  homePath: '/en',
  title: 'Sabq News — Latest News',
  description: 'Latest news and coverage from Sabq News in English.',
  language: 'en-US',
});

registerLocalizedJsonFeed('/ur/articles.json', urArticles, {
  prefix: '/ur/article',
  homePath: '/ur',
  title: 'سبق نیوز — تازہ ترین خبریں',
  description: 'سبق نیوز سے سعودی عرب اور دنیا بھر کی تازہ ترین خبریں۔',
  language: 'ur-PK',
});

export default router;
