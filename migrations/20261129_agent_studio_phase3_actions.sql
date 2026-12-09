-- استوديو بوتات سبق (agent-studio) — المرحلة الثالثة: طلبات التنفيذ ببطاقة «نفّذ / إلغاء».
-- إضافي فقط: جدول جديد agent_studio_actions، وعمود action_id على agent_studio_messages. لا يحذف ولا يعدّل بيانات قائمة. آمن للتكرار.
-- يُنفَّذ بمالك الجداول في محرر Neon قبل دمج الـPR.
-- قبل التنفيذ: الكود الجديد يعيد «الاستوديو غير مهيأ بعد» بدل خطأ، ولا يتأثر أي نظام آخر.
-- التراجع (لا يُنفذ إلا بقرار صريح):
--   ALTER TABLE agent_studio_messages DROP COLUMN IF EXISTS action_id;
--   DROP TABLE IF EXISTS agent_studio_actions;
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS agent_studio_actions (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id varchar NOT NULL REFERENCES agent_studio_agents(id),
  action_key varchar(48) NOT NULL,
  payload jsonb NOT NULL,
  summary_ar text NOT NULL,
  details jsonb NOT NULL,
  target_id varchar,
  target_version text,
  status varchar(16) NOT NULL DEFAULT 'pending',
  result_ar text,
  error_ar text,
  link text,
  requested_by varchar NOT NULL,
  decided_by varchar,
  created_at timestamp NOT NULL DEFAULT now(),
  expires_at timestamp NOT NULL,
  decided_at timestamp
);
-- الجدول جديد وفارغ، فالفهرس العادي هنا لا يقفل شيئًا.
CREATE INDEX IF NOT EXISTS idx_agent_studio_actions_agent ON agent_studio_actions (agent_id, status);

-- عمود بلا قيمة افتراضية على جدول قائم: لا يعيد كتابة الجدول.
ALTER TABLE agent_studio_messages ADD COLUMN IF NOT EXISTS action_id varchar;

-- صلاحيات حساب التشغيل: قراءة وإضافة وتحديث فقط (لا حذف).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.agent_studio_actions TO sabq_runtime;
  END IF;
END $$;

COMMIT;

-- التحقق بعد التنفيذ (المتوقع: صف الجدول، وعمود action_id، وصلاحيات sabq_runtime كلها true):
SELECT to_regclass('public.agent_studio_actions') AS actions_table;
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'agent_studio_messages' AND column_name = 'action_id';
SELECT has_table_privilege('sabq_runtime', 'public.agent_studio_actions', 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', 'public.agent_studio_actions', 'INSERT') AS can_insert,
       has_table_privilege('sabq_runtime', 'public.agent_studio_actions', 'UPDATE') AS can_update
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
