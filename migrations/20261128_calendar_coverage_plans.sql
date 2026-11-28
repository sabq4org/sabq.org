-- المرحلة 3 من «تقويم سبق»: خطط التغطية، ومهامها، وروابط الاشتراك في التقويم.
-- يُنفَّذ في Neon (الإنتاج) قبل دمج PR المرحلة 3. إضافي فقط: ثلاثة جداول جديدة، ولا تعديل على أي جدول قائم.
--
-- coverage_plans: خطة واحدة لكل «موعد» مناسبة (يوم عالمي أو مناسبة في التقويم) في تاريخ بعينه،
--                 فخطة اليوم العالمي للغة العربية 2026 مستقلة عن خطة 2027.
-- coverage_tasks: مهام الخطة (مسؤول، موعد تسليم، حالة)، وسجل التذكيرات المرسلة قبل 7 و3 أيام ويوم.
-- calendar_feed_tokens: رابط الاشتراك في تقويم Google/Apple. تُحفظ بصمة sha256 للرابط فقط، لا الرابط.

BEGIN;

CREATE TABLE IF NOT EXISTS coverage_plans (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  occasion_kind varchar(20) NOT NULL,           -- world_day | calendar_event
  occasion_id varchar NOT NULL,                 -- world_days.id أو calendar_events.id
  occurrence_date date NOT NULL,                -- يوم المناسبة بتوقيت الرياض
  occasion_title text NOT NULL,                 -- نسخة من الاسم وقت إنشاء الخطة (للإشعارات والسجل)
  skipped boolean NOT NULL DEFAULT false,       -- «لا تغطية هذا العام»
  no_plan_alerted_at timestamp,                 -- متى نُبّه مدير المحتوى بأنها بلا خطة (مرة واحدة)
  created_by varchar REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT coverage_plans_kind_chk CHECK (occasion_kind IN ('world_day', 'calendar_event')),
  CONSTRAINT coverage_plans_occurrence_uniq UNIQUE (occasion_kind, occasion_id, occurrence_date)
);
CREATE INDEX IF NOT EXISTS idx_coverage_plans_date ON coverage_plans (occurrence_date);

CREATE TABLE IF NOT EXISTS coverage_tasks (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id varchar NOT NULL REFERENCES coverage_plans(id) ON DELETE CASCADE,
  title text NOT NULL,
  task_type varchar(20) NOT NULL DEFAULT 'report',    -- report | infographic | opinion | social | feature | video | other
  assignee_id varchar REFERENCES users(id) ON DELETE SET NULL,
  due_date date NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'planned',      -- planned | in_progress | done | cancelled
  article_id varchar REFERENCES articles(id) ON DELETE SET NULL,
  notes text,
  reminders_sent jsonb NOT NULL DEFAULT '{}'::jsonb,  -- {"7": "2026-11-26T05:00:00Z", "3": ..., "1": ...}
  created_by varchar REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  completed_at timestamp,
  CONSTRAINT coverage_tasks_type_chk CHECK (task_type IN ('report', 'infographic', 'opinion', 'social', 'feature', 'video', 'other')),
  CONSTRAINT coverage_tasks_status_chk CHECK (status IN ('planned', 'in_progress', 'done', 'cancelled'))
);
CREATE INDEX IF NOT EXISTS idx_coverage_tasks_plan ON coverage_tasks (plan_id);
CREATE INDEX IF NOT EXISTS idx_coverage_tasks_assignee_due ON coverage_tasks (assignee_id, due_date);
CREATE INDEX IF NOT EXISTS idx_coverage_tasks_due ON coverage_tasks (due_date);

CREATE TABLE IF NOT EXISTS calendar_feed_tokens (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(64) NOT NULL UNIQUE,             -- sha256 بالست عشري
  include_world_days boolean NOT NULL DEFAULT true,
  include_events boolean NOT NULL DEFAULT true,
  include_my_tasks boolean NOT NULL DEFAULT false,
  last_used_at timestamp,
  revoked_at timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_calendar_feed_tokens_user ON calendar_feed_tokens (user_id);

-- صلاحيات حساب التشغيل (لا DELETE إلا حيث يحذف المحرر مهمة)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON coverage_plans TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON coverage_tasks TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON calendar_feed_tokens TO sabq_runtime;
  END IF;
END $$;

COMMIT;

-- تحقق: الجداول موجودة وفارغة، وصلاحيات حساب التشغيل سليمة
SELECT table_name FROM information_schema.tables
WHERE table_name IN ('coverage_plans', 'coverage_tasks', 'calendar_feed_tokens')
ORDER BY table_name;

SELECT
  has_table_privilege('sabq_runtime', 'coverage_plans', 'SELECT,INSERT,UPDATE') AS plans_ok,
  has_table_privilege('sabq_runtime', 'coverage_tasks', 'SELECT,INSERT,UPDATE,DELETE') AS tasks_ok,
  has_table_privilege('sabq_runtime', 'calendar_feed_tokens', 'SELECT,INSERT,UPDATE') AS feed_ok
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
