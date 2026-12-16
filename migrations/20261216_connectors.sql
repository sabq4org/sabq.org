-- «الموصلات» (connectors) — بوتات سبق تستخدم خدمات خارجية عبر MCP.
-- إضافي فقط: جدولان جديدان وصلاحيتان، لا يلمس أي جدول أو صف موجود. آمن للتكرار.
-- يُنفَّذ بمالك الجداول في محرر Neon قبل دمج الـPR.
-- قبل التنفيذ: /api/admin/connectors تعيد خطأ والصفحة تعرض «الموصلات غير مهيأة بعد»، ولا يتأثر شيء آخر
-- (بوتات الاستوديو تكمل بلا موصلات).
-- التراجع (لا يُنفذ إلا بقرار صريح):
--   DROP TABLE IF EXISTS connector_calls, connectors;
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS connectors (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  slug varchar(48) NOT NULL CONSTRAINT connectors_slug_unique UNIQUE,
  name varchar(80) NOT NULL,
  gallery_key varchar(40),
  url text NOT NULL,
  auth_type varchar(8) NOT NULL DEFAULT 'key',
  status varchar(16) NOT NULL DEFAULT 'draft',
  enabled boolean NOT NULL DEFAULT false,
  secret_enc text,
  secret_hint varchar(8),
  oauth_state_hash varchar(64),
  oauth_pending_enc text,
  oauth_pending_expires_at timestamp,
  tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  tool_modes jsonb NOT NULL DEFAULT '{}'::jsonb,
  allowed_agent_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  daily_limit integer NOT NULL DEFAULT 200,
  consecutive_auth_failures integer NOT NULL DEFAULT 0,
  last_error text,
  last_error_at timestamp,
  last_sync_at timestamp,
  created_by varchar,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  deleted_at timestamp
);

CREATE TABLE IF NOT EXISTS connector_calls (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  connector_id varchar NOT NULL CONSTRAINT connector_calls_connector_id_connectors_id_fk REFERENCES connectors(id),
  agent_id varchar,
  tool_name varchar(200) NOT NULL,
  kind varchar(8) NOT NULL,
  ok boolean NOT NULL,
  error_ar text,
  duration_ms integer,
  requested_by varchar,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_connector_calls_connector ON connector_calls (connector_id, created_at);

-- الصلاحيتان (المشرفون يمرون بالـwildcard؛ تُمنحان لغيرهم من «ملف المستخدم» ← «البوتات والموصل»).
INSERT INTO permissions (code, label, label_ar, module) VALUES
  ('connectors.manage', 'Manage connectors', 'إدارة الموصلات', 'connectors'),
  ('connectors.use', 'Use connectors through bots', 'استخدام الموصلات عبر البوتات', 'connectors')
ON CONFLICT (code) DO NOTHING;

-- حساب التطبيق: قراءة وإضافة وتحديث فقط (لا حذف؛ حذف الموصل = deleted_at).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON connectors TO sabq_runtime;
    GRANT SELECT, INSERT ON connector_calls TO sabq_runtime;
  END IF;
END $$;

COMMIT;

-- التحقق بعد التنفيذ (المتوقع: الجدولان موجودان، صلاحيتان، وكل الأعمدة true):
SELECT to_regclass('public.connectors') AS connectors,
       to_regclass('public.connector_calls') AS calls,
       (SELECT count(*) FROM permissions WHERE module = 'connectors') AS permissions_seeded;
SELECT has_table_privilege('sabq_runtime', 'public.connectors', 'SELECT') AS c_select,
       has_table_privilege('sabq_runtime', 'public.connectors', 'INSERT') AS c_insert,
       has_table_privilege('sabq_runtime', 'public.connectors', 'UPDATE') AS c_update,
       has_table_privilege('sabq_runtime', 'public.connector_calls', 'SELECT') AS l_select,
       has_table_privilege('sabq_runtime', 'public.connector_calls', 'INSERT') AS l_insert
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
