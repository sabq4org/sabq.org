-- «التقرير الشهري» لمدراء المحتوى (غرفة المناوبة).
-- إضافي فقط: جدول جديد واحد، لا يلمس أي جدول أو صف موجود. آمن للتكرار (IF NOT EXISTS).
-- لماذا جدول: دقائق الحضور تُحذف بعد 90 يومًا، والتقرير المعتمد يجب ألا تتغير أرقامه بعد إصداره.
-- يُنفَّذ بمالك الجداول في محرر Neon قبل دمج الـPR.
-- التراجع: DROP TABLE IF EXISTS content_duty_monthly_reports;
--          (لا يُنفذ إلا بقرار صريح؛ الكود يعيد 503 لصفحة التقارير إذا غاب الجدول)
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS content_duty_monthly_reports (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- أول يوم في الشهر بتوقيت الرياض
  month date NOT NULL,
  -- أرقام الشهر كما حُسبت وقت الإصدار (shared/contentDutyMonthlyReport.ts)
  metrics jsonb NOT NULL,
  -- draft = مسودة يراها المسؤول فقط؛ approved = اعتمدها المسؤول ويراها الزميل
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  ai_summary text,
  ai_model text,
  ai_generated_at timestamp,
  manager_note text,
  colleague_comment text,
  colleague_commented_at timestamp,
  generated_by varchar REFERENCES users(id) ON DELETE SET NULL,
  generated_at timestamp NOT NULL DEFAULT now(),
  approved_by varchar REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamp,
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT content_duty_monthly_reports_user_month_key UNIQUE (user_id, month)
);
CREATE INDEX IF NOT EXISTS idx_content_duty_monthly_reports_month ON content_duty_monthly_reports (month);

-- حساب التطبيق: قراءة وإنشاء وتحديث فقط (لا DELETE).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON content_duty_monthly_reports TO sabq_runtime;
  END IF;
END $$;

COMMIT;

-- التحقق بعد التنفيذ (سطر واحد: الجدول موجود، وصلاحيات حساب التطبيق):
SELECT to_regclass('public.content_duty_monthly_reports') AS reports_table,
       CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime')
            THEN has_table_privilege('sabq_runtime', 'public.content_duty_monthly_reports', 'INSERT')
             AND has_table_privilege('sabq_runtime', 'public.content_duty_monthly_reports', 'UPDATE')
            ELSE NULL END AS runtime_can_write;
