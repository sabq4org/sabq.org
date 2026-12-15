-- دليل سبق للخدمات. ينفذه المالك بعد تأكيد نسخة احتياطية، قبل نشر الخادم.
-- لا يمنح عمليات للبوت ولا يفعّل مصادر. تنفيذ واحد، والتعارض مع جدول سابق يوقف الملف.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE service_guide_sources (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80 AND slug <> 'guide'),
  group_key text NOT NULL CHECK (group_key IN ('salaries','citizen','security','pensions','education','housing','government','bills')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 180 AND title !~ '[<>]'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 120 AND label !~ '[<>]'),
  url text NOT NULL CHECK (url LIKE 'https://%' AND char_length(url) <= 1500),
  kind text NOT NULL CHECK (kind IN ('guide','news')),
  enabled boolean NOT NULL DEFAULT false,
  category_id varchar,
  event_key text,
  valid_from timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  CHECK (expires_at IS NULL OR expires_at > valid_from),
  CHECK ((kind = 'guide' AND event_key IS NULL AND category_id IS NULL)
      OR (kind = 'news' AND event_key IS NOT NULL AND length(btrim(event_key)) BETWEEN 1 AND 150
          AND category_id IS NOT NULL AND expires_at IS NOT NULL))
);
CREATE UNIQUE INDEX service_guide_source_slug ON service_guide_sources(slug) WHERE kind = 'guide';
CREATE UNIQUE INDEX service_guide_event ON service_guide_sources(event_key);

CREATE TABLE service_guide_drafts (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  actor_id varchar NOT NULL,
  source_id text NOT NULL REFERENCES service_guide_sources(id),
  source_hash text NOT NULL,
  fingerprint text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('news','answer','revision')),
  base_version integer NOT NULL CHECK (base_version >= 0),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX service_guide_draft_key ON service_guide_drafts(actor_id, fingerprint);
CREATE INDEX service_guide_actor_history ON service_guide_drafts(actor_id, created_at);

CREATE TABLE service_guide_publications (
  draft_id varchar PRIMARY KEY REFERENCES service_guide_drafts(id),
  slug text NOT NULL,
  version integer,
  entry jsonb,
  event_key text,
  article_id varchar,
  public_path text NOT NULL,
  source_url text NOT NULL,
  digest text NOT NULL,
  checked_at timestamptz NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((entry IS NOT NULL AND version IS NOT NULL AND version > 0 AND event_key IS NULL AND article_id IS NULL)
      OR (entry IS NULL AND version IS NULL AND event_key IS NOT NULL AND article_id IS NOT NULL))
);
CREATE UNIQUE INDEX service_guide_version ON service_guide_publications(slug, version);
CREATE UNIQUE INDEX service_guide_news_once ON service_guide_publications(event_key);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    -- Restrict any default grants on these three newly-created tables.
    REVOKE ALL ON service_guide_sources, service_guide_drafts, service_guide_publications FROM sabq_runtime;
    GRANT SELECT ON service_guide_sources TO sabq_runtime;
    GRANT SELECT, INSERT ON service_guide_drafts, service_guide_publications TO sabq_runtime;
    IF NOT has_table_privilege('sabq_runtime','service_guide_sources','SELECT')
       OR has_table_privilege('sabq_runtime','service_guide_sources','INSERT, UPDATE, DELETE')
       OR NOT has_table_privilege('sabq_runtime','service_guide_drafts','INSERT')
       OR NOT has_table_privilege('sabq_runtime','service_guide_publications','INSERT')
       OR has_table_privilege('sabq_runtime','service_guide_drafts','UPDATE, DELETE')
       OR has_table_privilege('sabq_runtime','service_guide_publications','UPDATE, DELETE')
    THEN RAISE EXCEPTION 'Unexpected guide runtime privileges. Check default grants before proceeding.'; END IF;
  END IF;
END $$;
COMMIT;

SELECT t.name, to_regclass(t.name) AS created_table,
       has_table_privilege(r.oid, t.name, 'SELECT') AS can_read,
       has_table_privilege(r.oid, t.name, 'INSERT') AS can_append,
       has_table_privilege(r.oid, t.name, 'UPDATE') AS can_rewrite,
       (SELECT count(*) FROM service_guide_sources WHERE enabled) AS enabled_sources
FROM (VALUES ('service_guide_sources'),('service_guide_drafts'),('service_guide_publications')) t(name)
LEFT JOIN pg_roles r ON r.rolname = 'sabq_runtime';
