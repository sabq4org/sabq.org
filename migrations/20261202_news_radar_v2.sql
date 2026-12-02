-- رادار سبق للأخبار v2 — 4 جداول جديدة مطابقة لـ shared/schema.ts (news_radar_*).
-- إضافي فقط: لا يلمس أي جدول موجود (جداول radar_* القديمة تبقى كما هي).
-- آمن للتكرار (IF NOT EXISTS + ON CONFLICT DO NOTHING).
-- يُنفَّذ بمالك الجداول (neondb_owner) في محرر Neon قبل دمج الـPR.
-- الرادار يبقى متوقفًا بعد التنفيذ: لا يوجد صف news_radar_enabled حتى تضغط «تشغيل» من اللوحة.
-- التراجع (بقرار صريح فقط): DROP TABLE IF EXISTS news_radar_items, news_radar_stories, news_radar_sources, news_radar_daily;
BEGIN;

CREATE TABLE IF NOT EXISTS news_radar_sources (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  url text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'rss',
  lane text NOT NULL DEFAULT 'world',
  fetch_interval_minutes integer NOT NULL DEFAULT 15,
  is_active boolean NOT NULL DEFAULT true,
  last_fetched_at timestamp,
  last_success_at timestamp,
  newest_item_at timestamp,
  last_item_count integer,
  last_error text,
  consecutive_failures integer NOT NULL DEFAULT 0,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS news_radar_stories (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  lane text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  title_original text NOT NULL,
  link_original text NOT NULL,
  tokens text[] NOT NULL DEFAULT '{}'::text[],
  publishers text[] NOT NULL DEFAULT '{}'::text[],
  publisher_count integer NOT NULL DEFAULT 1,
  title_ar text,
  summary_ar text,
  sentiment text,
  reason_ar text,
  importance integer,
  is_old boolean NOT NULL DEFAULT false,
  model text,
  cost_usd real,
  first_published_at timestamp NOT NULL,
  last_seen_at timestamp NOT NULL DEFAULT now(),
  analyzed_at timestamp,
  acted_by varchar,
  draft_article_id varchar,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_news_radar_stories_seen ON news_radar_stories (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_radar_stories_lane_status ON news_radar_stories (lane, status);

CREATE TABLE IF NOT EXISTS news_radar_items (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id varchar NOT NULL REFERENCES news_radar_sources(id) ON DELETE CASCADE,
  story_id varchar REFERENCES news_radar_stories(id) ON DELETE SET NULL,
  url_key text NOT NULL UNIQUE,
  link text NOT NULL,
  title text NOT NULL,
  description text,
  publisher text,
  status text NOT NULL,
  published_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_news_radar_items_story ON news_radar_items (story_id);
CREATE INDEX IF NOT EXISTS idx_news_radar_items_created ON news_radar_items (created_at);

CREATE TABLE IF NOT EXISTS news_radar_daily (
  day date PRIMARY KEY,
  fetched integer NOT NULL DEFAULT 0,
  fresh integer NOT NULL DEFAULT 0,
  stories integer NOT NULL DEFAULT 0,
  analyzed integer NOT NULL DEFAULT 0,
  cost_usd real NOT NULL DEFAULT 0,
  updated_at timestamp NOT NULL DEFAULT now()
);

-- المصادر: إعلام أجنبي فقط (لا منافذ سعودية أو مملوكة سعوديًا). السوشيال غير مضاف ومعطّل في الكود.
INSERT INTO news_radar_sources (name, url, lane, fetch_interval_minutes) VALUES
  ('Google News — Saudi (US English)', 'https://news.google.com/rss/search?q=%22Saudi%20Arabia%22%20OR%20Saudi%20OR%20Riyadh%20when%3A1d&hl=en-US&gl=US&ceid=US%3Aen', 'google_saudi', 10),
  ('Google News — Saudi (UK English)', 'https://news.google.com/rss/search?q=%22Saudi%20Arabia%22%20OR%20Saudi%20OR%20Riyadh%20when%3A1d&hl=en-GB&gl=GB&ceid=GB%3Aen', 'google_saudi', 20),
  ('BBC — World', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'world', 10),
  ('The Guardian — World', 'https://www.theguardian.com/world/rss', 'world', 15),
  ('NYT — World', 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml', 'world', 15),
  ('Washington Post — World', 'https://feeds.washingtonpost.com/rss/world', 'world', 15),
  ('CNN — World', 'http://rss.cnn.com/rss/edition_world.rss', 'world', 15),
  ('NPR — World', 'https://feeds.npr.org/1004/rss.xml', 'world', 15),
  ('DW — Top stories', 'https://rss.dw.com/rdf/rss-en-top', 'world', 15),
  ('Sky News — World', 'https://feeds.skynews.com/feeds/rss/world.xml', 'world', 15),
  ('Al Jazeera English', 'https://www.aljazeera.com/xml/rss/all.xml', 'world', 10),
  ('France 24 — English', 'https://www.france24.com/en/rss', 'world', 15),
  ('Le Monde — English', 'https://www.lemonde.fr/en/rss/une.xml', 'world', 20),
  ('Politico Europe', 'https://www.politico.eu/feed/', 'world', 20),
  ('CNBC — World', 'https://www.cnbc.com/id/100727362/device/rss/rss.html', 'world', 15),
  ('Bloomberg — Markets', 'https://feeds.bloomberg.com/markets/news.rss', 'world', 15),
  ('Financial Times — World', 'https://www.ft.com/world?format=rss', 'world', 20),
  ('BBC — Middle East', 'https://feeds.bbci.co.uk/news/world/middle_east/rss.xml', 'region', 10),
  ('The Guardian — Middle East', 'https://www.theguardian.com/world/middleeast/rss', 'region', 15),
  ('The Guardian — Saudi Arabia', 'https://www.theguardian.com/world/saudiarabia/rss', 'region', 20),
  ('NYT — Middle East', 'https://rss.nytimes.com/services/xml/rss/nyt/MiddleEast.xml', 'region', 15),
  ('CNN — Middle East', 'http://rss.cnn.com/rss/edition_meast.rss', 'region', 15),
  ('France 24 — Middle East', 'https://www.france24.com/en/middle-east/rss', 'region', 15),
  ('Al-Monitor', 'https://www.al-monitor.com/rss', 'region', 15),
  ('Middle East Eye', 'https://www.middleeasteye.net/rss', 'region', 15),
  ('Iran International', 'https://www.iranintl.com/en/feed', 'region', 15),
  ('Times of Israel', 'https://www.timesofisrael.com/feed/', 'region', 15),
  ('The National (UAE)', 'https://www.thenationalnews.com/arc/outboundfeeds/rss/?outputType=xml', 'region', 15),
  ('BBC Sport — Football', 'https://feeds.bbci.co.uk/sport/football/rss.xml', 'sport', 15),
  ('The Guardian — Football', 'https://www.theguardian.com/football/rss', 'sport', 15),
  ('ESPN — Soccer', 'https://www.espn.com/espn/rss/soccer/news', 'sport', 15),
  ('Sky Sports — Football', 'https://www.skysports.com/rss/12040', 'sport', 15),
  ('Goal — News', 'https://www.goal.com/feeds/en/news', 'sport', 20)
ON CONFLICT (url) DO NOTHING;

-- التطبيق يعمل بـ sabq_runtime. الحذف على المواد والقصص فقط لتنظيف ما مضى عليه 14 يومًا.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, UPDATE ON TABLE public.news_radar_sources TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.news_radar_stories, public.news_radar_items TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON TABLE public.news_radar_daily TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found — grants not applied';
  END IF;
END $$;

COMMIT;

-- تحقق: كل الأعمدة true ما عدا can_insert لجدول news_radar_sources (المصادر تضاف بهذا الملف فقط). عدد المصادر 33.
SELECT
  table_name,
  has_table_privilege('sabq_runtime', 'public.' || table_name, 'SELECT') AS can_read,
  has_table_privilege('sabq_runtime', 'public.' || table_name, 'UPDATE') AS can_update,
  has_table_privilege('sabq_runtime', 'public.' || table_name, 'INSERT') AS can_insert
FROM (VALUES ('news_radar_sources'), ('news_radar_stories'), ('news_radar_items'), ('news_radar_daily')) AS t(table_name);

SELECT lane, count(*) FROM news_radar_sources GROUP BY lane ORDER BY lane;
