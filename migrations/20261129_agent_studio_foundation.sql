-- استوديو بوتات سبق (agent-studio) — المرحلة الأولى.
-- إضافي فقط: أربعة جداول جديدة، لا يلمس أي جدول أو صف موجود. آمن للتكرار.
-- يُنفَّذ بمالك الجداول في محرر Neon قبل دمج الـPR.
-- قبل التنفيذ: مسارات /api/admin/agent-studio/* تعيد 503 والصفحة تعرض «الاستوديو غير مهيأ بعد»، ولا يتأثر شيء آخر.
-- التراجع (لا يُنفذ إلا بقرار صريح):
--   DROP TABLE IF EXISTS agent_studio_messages, agent_studio_runs, agent_studio_assignments, agent_studio_agents;
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS agent_studio_agents (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  slug varchar(64) NOT NULL CONSTRAINT agent_studio_agents_slug_unique UNIQUE,
  name varchar(80) NOT NULL,
  avatar_key varchar(24) NOT NULL DEFAULT 'star',
  role_description text NOT NULL DEFAULT '',
  model_provider varchar(24) NOT NULL DEFAULT 'anthropic',
  model_id varchar(80) NOT NULL DEFAULT 'claude-haiku-5-5',
  status varchar(16) NOT NULL DEFAULT 'active',
  consecutive_failures integer NOT NULL DEFAULT 0,
  created_by varchar,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  deleted_at timestamp,
  deleted_by varchar
);

CREATE TABLE IF NOT EXISTS agent_studio_assignments (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id varchar NOT NULL REFERENCES agent_studio_agents(id),
  capability_key varchar(64) NOT NULL,
  schedule varchar(16) NOT NULL DEFAULT 'manual',
  is_enabled boolean NOT NULL DEFAULT true,
  next_run_at timestamp,
  last_run_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_studio_assignments_agent_cap ON agent_studio_assignments (agent_id, capability_key);
CREATE INDEX IF NOT EXISTS idx_agent_studio_assignments_due ON agent_studio_assignments (is_enabled, next_run_at);

CREATE TABLE IF NOT EXISTS agent_studio_runs (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id varchar NOT NULL REFERENCES agent_studio_agents(id),
  capability_key varchar(64) NOT NULL,
  trigger varchar(16) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'running',
  card jsonb,
  error_ar text,
  model_id varchar(80),
  tokens_in integer NOT NULL DEFAULT 0,
  tokens_out integer NOT NULL DEFAULT 0,
  cost_usd real NOT NULL DEFAULT 0,
  requested_by varchar,
  started_at timestamp NOT NULL DEFAULT now(),
  finished_at timestamp
);
CREATE INDEX IF NOT EXISTS idx_agent_studio_runs_agent ON agent_studio_runs (agent_id, started_at);

CREATE TABLE IF NOT EXISTS agent_studio_messages (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id varchar NOT NULL REFERENCES agent_studio_agents(id),
  author_type varchar(16) NOT NULL,
  author_id varchar,
  kind varchar(16) NOT NULL DEFAULT 'text',
  content text NOT NULL DEFAULT '',
  run_id varchar,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agent_studio_messages_agent ON agent_studio_messages (agent_id, created_at);

-- صلاحيات الاستوديو (المشرفون يمرون بالـwildcard؛ هذه لمنحها لغيرهم من صفحة الأدوار).
INSERT INTO permissions (code, label, label_ar, module) VALUES
  ('agent_studio.view', 'View agent studio', 'مشاهدة استوديو البوتات', 'agent_studio'),
  ('agent_studio.chat', 'Chat with bots and run tasks', 'محادثة البوتات وتشغيل مهامها', 'agent_studio'),
  ('agent_studio.manage', 'Create, edit and delete bots', 'إنشاء البوتات وتعديلها وحذفها', 'agent_studio')
ON CONFLICT (code) DO NOTHING;

-- حساب التطبيق: قراءة وإضافة وتحديث فقط (لا حذف).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON agent_studio_agents TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON agent_studio_assignments TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON agent_studio_runs TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON agent_studio_messages TO sabq_runtime;
  END IF;
END $$;

COMMIT;

-- التحقق بعد التنفيذ (المتوقع: أربعة جداول، ثلاث صلاحيات، وصلاحيات sabq_runtime كلها true):
SELECT to_regclass('public.agent_studio_agents') AS agents,
       to_regclass('public.agent_studio_assignments') AS assignments,
       to_regclass('public.agent_studio_runs') AS runs,
       to_regclass('public.agent_studio_messages') AS messages,
       (SELECT count(*) FROM permissions WHERE module = 'agent_studio') AS permissions_seeded;
SELECT t AS table_name,
       has_table_privilege('sabq_runtime', 'public.' || t, 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', 'public.' || t, 'INSERT') AS can_insert,
       has_table_privilege('sabq_runtime', 'public.' || t, 'UPDATE') AS can_update
FROM unnest(ARRAY['agent_studio_agents','agent_studio_assignments','agent_studio_runs','agent_studio_messages']) AS t
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
