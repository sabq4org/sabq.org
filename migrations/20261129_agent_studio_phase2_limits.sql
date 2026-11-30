-- استوديو بوتات سبق (agent-studio) — المرحلة الثانية: الميزانية والحد اليومي وسبب الإيقاف.
-- إضافي فقط: ثلاثة أعمدة جديدة على agent_studio_agents، لا يحذف ولا يعدّل بيانات قائمة. آمن للتكرار.
-- يُنفَّذ بمالك الجداول في محرر Neon قبل دمج الـPR.
-- القيم الافتراضية تُطبق على البوتات الموجودة أيضًا: سقف 5$ شهريًا و100 تشغيل يوميًا لكل بوت.
-- (إضافة عمود بقيمة افتراضية ثابتة في Postgres 11+ لا تعيد كتابة الجدول.)
-- قبل التنفيذ: الكود الجديد يعيد «الاستوديو غير مهيأ بعد» بدل خطأ، ولا يتأثر أي نظام آخر.
-- التراجع (لا يُنفذ إلا بقرار صريح):
--   ALTER TABLE agent_studio_agents DROP COLUMN IF EXISTS monthly_budget_usd, DROP COLUMN IF EXISTS daily_run_limit, DROP COLUMN IF EXISTS paused_reason;
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE agent_studio_agents ADD COLUMN IF NOT EXISTS monthly_budget_usd real DEFAULT 5;
ALTER TABLE agent_studio_agents ADD COLUMN IF NOT EXISTS daily_run_limit integer DEFAULT 100;
ALTER TABLE agent_studio_agents ADD COLUMN IF NOT EXISTS paused_reason varchar(16);

-- البوتات الموقوفة اليوم: من أوقف نفسه بعد 3 إخفاقات يُعلَّم بسببه، والباقي إيقاف يدوي.
UPDATE agent_studio_agents SET paused_reason = CASE WHEN consecutive_failures >= 3 THEN 'failures' ELSE 'manual' END
WHERE status = 'paused' AND paused_reason IS NULL AND deleted_at IS NULL;

-- صلاحيات sabq_runtime على الجدول قائمة من المرحلة الأولى (SELECT, INSERT, UPDATE) وتشمل الأعمدة الجديدة.

COMMIT;

-- التحقق بعد التنفيذ (المتوقع: ثلاثة أعمدة، وصلاحيات sabq_runtime true):
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'agent_studio_agents' AND column_name IN ('monthly_budget_usd', 'daily_run_limit', 'paused_reason')
ORDER BY column_name;
SELECT has_table_privilege('sabq_runtime', 'public.agent_studio_agents', 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', 'public.agent_studio_agents', 'UPDATE') AS can_update
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
SELECT name, status, paused_reason, monthly_budget_usd, daily_run_limit FROM agent_studio_agents WHERE deleted_at IS NULL ORDER BY created_at;
