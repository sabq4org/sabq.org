-- After a verified backup. No connector grants or activation of existing rows.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE service_guide_actions (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  source_id text REFERENCES service_guide_sources(id),
  actor_id varchar NOT NULL,
  action text NOT NULL CHECK (action IN ('create','edit','check','approve','disable','pause','resume')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((source_id IS NULL) = (action IN ('pause','resume')))
);
CREATE INDEX service_guide_action_source ON service_guide_actions (source_id, created_at);
CREATE INDEX service_guide_action_time ON service_guide_actions (created_at);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    REVOKE ALL ON service_guide_actions FROM sabq_runtime;
    GRANT SELECT, INSERT ON service_guide_actions TO sabq_runtime;
    GRANT INSERT (id, slug, group_key, title, label, url, kind, category_id, event_key, expires_at),
          UPDATE (label, url, enabled) ON service_guide_sources TO sabq_runtime;
    IF NOT has_column_privilege('sabq_runtime','service_guide_sources','enabled','UPDATE')
       OR NOT has_column_privilege('sabq_runtime','service_guide_sources','id','INSERT')
       OR has_column_privilege('sabq_runtime','service_guide_sources','enabled','INSERT')
       OR has_column_privilege('sabq_runtime','service_guide_sources','slug','UPDATE')
       OR has_table_privilege('sabq_runtime','service_guide_sources','DELETE')
       OR NOT has_table_privilege('sabq_runtime','service_guide_actions','SELECT')
       OR NOT has_table_privilege('sabq_runtime','service_guide_actions','INSERT')
       OR has_table_privilege('sabq_runtime','service_guide_actions','UPDATE,DELETE')
    THEN RAISE EXCEPTION 'Unexpected guide management grants'; END IF;
  END IF;
END $$;
COMMIT;

SELECT has_table_privilege(oid, 'service_guide_actions', 'SELECT') AS can_read,
       has_table_privilege(oid, 'service_guide_actions', 'INSERT') AS can_append,
       has_table_privilege(oid, 'service_guide_actions', 'UPDATE,DELETE') AS can_rewrite,
       has_column_privilege(oid, 'service_guide_sources', 'enabled', 'UPDATE') AS can_toggle,
       (SELECT count(*) FROM service_guide_sources WHERE enabled) AS enabled_sources
FROM pg_roles WHERE rolname = 'sabq_runtime';
