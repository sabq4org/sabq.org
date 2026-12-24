-- «سلاسل سبق» (/threads) — جدولان جديدان فقط. إضافي: لا يعدّل ولا يحذف أي جدول أو صف قائم.
-- آمن للتكرار (IF NOT EXISTS). المصدر البنيوي: shared/schema.ts (threadSeries, threadSeriesParts).
-- الإنتاج: يشغّله المالك في محرر Neon SQL قبل دمج الكود. المحلي: npm run db:push:local.

BEGIN;

CREATE TABLE IF NOT EXISTS thread_series (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  slug varchar(24) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'draft',
  title text NOT NULL,
  intro text,
  topic varchar(40),
  cover_part_id varchar,
  root_tweet_id varchar(25) NOT NULL,
  author_handle varchar(32) NOT NULL,
  on_home boolean NOT NULL DEFAULT true,
  in_articles boolean NOT NULL DEFAULT true,
  related_article_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  published_at timestamptz,
  created_by varchar REFERENCES users(id) ON DELETE SET NULL,
  updated_by varchar REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thread_series_status_chk CHECK (status IN ('draft', 'published', 'hidden'))
);
CREATE UNIQUE INDEX IF NOT EXISTS thread_series_slug_uidx ON thread_series (slug);
CREATE UNIQUE INDEX IF NOT EXISTS thread_series_root_tweet_uidx ON thread_series (root_tweet_id);
CREATE INDEX IF NOT EXISTS thread_series_status_published_idx ON thread_series (status, published_at);

CREATE TABLE IF NOT EXISTS thread_series_parts (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id varchar NOT NULL REFERENCES thread_series(id) ON DELETE CASCADE,
  position integer NOT NULL,
  tweet_id varchar(25) NOT NULL,
  media_index integer NOT NULL DEFAULT 0,
  tweet_url text NOT NULL,
  label varchar(40) NOT NULL,
  text text NOT NULL DEFAULT '',
  media_type varchar(8) NOT NULL,
  source_video_url text,
  source_image_url text,
  video_url text,
  image_url text,
  thumb_url text,
  duration_sec integer,
  width integer,
  height integer,
  save_status varchar(12) NOT NULL DEFAULT 'pending',
  saving_started_at timestamptz,
  save_error text,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thread_series_parts_media_chk CHECK (media_type IN ('video', 'image', 'none')),
  CONSTRAINT thread_series_parts_save_chk CHECK (save_status IN ('pending', 'saving', 'saved', 'failed'))
);
CREATE UNIQUE INDEX IF NOT EXISTS thread_series_parts_tweet_uidx ON thread_series_parts (series_id, tweet_id, media_index);
CREATE INDEX IF NOT EXISTS thread_series_parts_position_idx ON thread_series_parts (series_id, position);

-- حساب التشغيل sabq_runtime لا يرث صلاحيات الجداول الجديدة. لا DELETE: التطبيق يخفي ولا يحذف.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.thread_series, public.thread_series_parts TO sabq_runtime;
  ELSE
    RAISE NOTICE 'sabq_runtime غير موجود — تخطّي المنح (بيئة محلية)';
  END IF;
END
$$;

COMMIT;

-- تحقق: صفّان، والأعمدة الثلاثة true في كليهما.
SELECT
  table_name,
  has_table_privilege('sabq_runtime', 'public.' || table_name, 'SELECT') AS can_read,
  has_table_privilege('sabq_runtime', 'public.' || table_name, 'INSERT') AS can_insert,
  has_table_privilege('sabq_runtime', 'public.' || table_name, 'UPDATE') AS can_update
FROM (VALUES ('thread_series'), ('thread_series_parts')) AS t(table_name);
