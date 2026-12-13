-- مكتب دليل سبق: فجوات التغطية وإشارات الرصد.
-- يُشغّل بعد 20261213_service_guides.sql ومن مالك الجداول، مع نسخة استعادة مؤكدة.
-- الجداول والصلاحيات إضافية فقط؛ لا ينشئ حسابًا أو توكنًا ولا يمنح Muse صلاحيات جديدة.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $$
BEGIN
  IF to_regclass('service_guide_drafts') IS NULL THEN
    RAISE EXCEPTION 'service_guide_drafts is required before service desk migration';
  END IF;
END $$;

CREATE TABLE service_desk_items (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  topic text NOT NULL CHECK (topic IN ('salaries','citizen','security','pensions','education','housing','government','bills')),
  intent text NOT NULL CHECK (intent ~ '^[a-z][a-z0-9-]{2,63}$'),
  cycle text NOT NULL CHECK (cycle = 'evergreen' OR cycle ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  question text NOT NULL,
  state text NOT NULL DEFAULT 'new' CHECK (state IN ('new','assigned','draft','review','covered','linked')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  owner_id varchar,
  proposal text,
  reason text,
  target_path text,
  draft_id varchar UNIQUE REFERENCES service_guide_drafts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_desk_items_topic_intent_cycle_uq UNIQUE (topic, intent, cycle)
);

CREATE TABLE service_desk_signals (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id varchar NOT NULL REFERENCES service_desk_items(id),
  actor_id varchar NOT NULL,
  post_id text NOT NULL UNIQUE,
  handle text NOT NULL,
  summary text NOT NULL,
  posted_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE service_desk_events (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id varchar NOT NULL REFERENCES service_desk_items(id),
  actor_id varchar NOT NULL,
  action text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE service_desk_runs (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  actor_id varchar NOT NULL,
  run_key text NOT NULL,
  handle text NOT NULL,
  status text NOT NULL CHECK (status IN ('ok','empty','failed')),
  count integer NOT NULL CHECK (count >= 0),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_desk_runs_actor_key_handle_uq UNIQUE (actor_id, run_key, handle)
);

CREATE INDEX service_desk_items_state_updated_idx ON service_desk_items (state, updated_at);
CREATE INDEX service_desk_signals_item_posted_idx ON service_desk_signals (item_id, posted_at);
CREATE INDEX service_desk_events_item_created_idx ON service_desk_events (item_id, created_at);
CREATE INDEX service_desk_runs_created_idx ON service_desk_runs (created_at);

-- إنشاء دور الرصد فقط. عند وجود اسم الدور أو رمز صلاحية بتعريف مختلف تتوقف العملية.
DO $desk_rbac$
DECLARE
  v_role_id varchar;
  v_codes constant text[] := ARRAY['service_desk.submit', 'service_desk.report'];
  v_existing text[];
BEGIN
  SELECT id INTO v_role_id FROM roles WHERE name = 'service_guide_scout' FOR UPDATE;
  IF v_role_id IS NULL THEN
    INSERT INTO roles (name, name_ar, description, is_system)
    VALUES ('service_guide_scout', 'راصد دليل سبق', 'دور رصد إشارات دليل سبق ورفع تقارير التشغيل فقط', false)
    RETURNING id INTO v_role_id;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM roles
      WHERE id = v_role_id AND name_ar = 'راصد دليل سبق'
        AND description = 'دور رصد إشارات دليل سبق ورفع تقارير التشغيل فقط'
        AND is_system = false
    ) THEN
      RAISE EXCEPTION 'Role service_guide_scout already exists with unexpected metadata';
    END IF;
  END IF;

  INSERT INTO permissions (code, label, label_ar, module, description)
  VALUES
    ('service_desk.submit', 'Submit service desk signals', 'رفع إشارات مكتب الدليل', 'service_desk', 'Submit validated source signals'),
    ('service_desk.report', 'Report service desk runs', 'رفع تقارير تشغيل مكتب الدليل', 'service_desk', 'Report scout run status')
  ON CONFLICT (code) DO NOTHING;

  IF EXISTS (
    SELECT 1 FROM permissions
    WHERE code = ANY(v_codes) AND (module <> 'service_desk' OR label_ar NOT IN ('رفع إشارات مكتب الدليل', 'رفع تقارير تشغيل مكتب الدليل'))
  ) THEN
    RAISE EXCEPTION 'Service desk permission code collision';
  END IF;

  INSERT INTO role_permissions (role_id, permission_id)
  SELECT v_role_id, p.id FROM permissions p
  WHERE p.code = ANY(v_codes)
  ON CONFLICT (role_id, permission_id) DO NOTHING;

  SELECT array_agg(p.code ORDER BY p.code) INTO v_existing
  FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
  WHERE rp.role_id = v_role_id;
  IF v_existing IS DISTINCT FROM ARRAY(SELECT unnest(v_codes) ORDER BY 1) THEN
    RAISE EXCEPTION 'Role service_guide_scout has unexpected permission set';
  END IF;
END
$desk_rbac$;

-- الحساب التشغيلي يقرأ ويضيف السجلات اللازمة لسير العمل، ولا يملك حذفًا أو صلاحيات Muse.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    REVOKE ALL ON service_desk_items, service_desk_signals, service_desk_events, service_desk_runs FROM sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON service_desk_items TO sabq_runtime;
    GRANT SELECT, INSERT ON service_desk_signals, service_desk_events, service_desk_runs TO sabq_runtime;
  END IF;
END $$;

-- D1: schema, role, exact permissions, and runtime least-privilege checks.
DO $$
DECLARE
  v_role_id varchar;
  v_permission_count integer;
BEGIN
  IF to_regclass('service_desk_items') IS NULL OR to_regclass('service_desk_signals') IS NULL
     OR to_regclass('service_desk_events') IS NULL OR to_regclass('service_desk_runs') IS NULL THEN
    RAISE EXCEPTION 'Service desk table postcheck failed';
  END IF;
  SELECT id INTO v_role_id FROM roles WHERE name = 'service_guide_scout';
  SELECT count(*) INTO v_permission_count
  FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
  WHERE rp.role_id = v_role_id;
  IF v_role_id IS NULL OR v_permission_count <> 2 THEN
    RAISE EXCEPTION 'Service guide scout role postcheck failed';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') AND EXISTS (
    SELECT 1 FROM (VALUES ('service_desk_items'),('service_desk_signals'),('service_desk_events'),('service_desk_runs')) t(tbl)
    WHERE NOT has_table_privilege('sabq_runtime', tbl, 'SELECT')
       OR NOT has_table_privilege('sabq_runtime', tbl, 'INSERT')
       OR has_table_privilege('sabq_runtime', tbl, 'DELETE,TRUNCATE')
       OR has_table_privilege('sabq_runtime', tbl, 'UPDATE') <> (tbl = 'service_desk_items')
  ) THEN
    RAISE EXCEPTION 'Service desk runtime grants postcheck failed';
  END IF;
END $$;
COMMIT;

SELECT name, name_ar, module, code
FROM roles r
JOIN role_permissions rp ON rp.role_id = r.id
JOIN permissions p ON p.id = rp.permission_id
WHERE r.name = 'service_guide_scout'
ORDER BY code;

-- Read-only D1 evidence, also usable independently after deployment.
SELECT t.tbl, has_table_privilege(r.oid, t.tbl, 'SELECT') AS can_read,
       has_table_privilege(r.oid, t.tbl, 'INSERT') AS can_append,
       has_table_privilege(r.oid, t.tbl, 'UPDATE') AS can_rewrite,
       has_table_privilege(r.oid, t.tbl, 'DELETE') AS can_remove
FROM (VALUES ('service_desk_items'),('service_desk_signals'),('service_desk_events'),('service_desk_runs')) t(tbl)
LEFT JOIN pg_roles r ON r.rolname = 'sabq_runtime';
