-- «اسأل مُعين» في دليل سبق للخدمات: سجل أسئلة الزوار مجمّعة بلا أي بيانات للزائر.
-- إضافي فقط: جدول جديد وفهارسه وصلاحيات sabq_runtime. يُشغَّل في محرر Neon قبل الدمج.
-- التراجع: الكود يتجاهل فشل التسجيل، فلا حاجة لحذف الجدول.

-- الخطوة 1: الجدول
CREATE TABLE IF NOT EXISTS service_guide_questions (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
  question_key text NOT NULL,
  sample text NOT NULL,
  asked_count integer NOT NULL DEFAULT 1,
  answered boolean NOT NULL DEFAULT false,
  helpful_yes integer NOT NULL DEFAULT 0,
  helpful_no integer NOT NULL DEFAULT 0,
  source_href text,
  topic text,
  first_asked_at timestamptz NOT NULL DEFAULT now(),
  last_asked_at timestamptz NOT NULL DEFAULT now(),
  handled_at timestamptz,
  desk_item_id varchar
);

-- الخطوة 2: الفهارس (الجدول جديد وفارغ)
CREATE UNIQUE INDEX IF NOT EXISTS service_guide_questions_key_uidx ON service_guide_questions (question_key);
CREATE INDEX IF NOT EXISTS service_guide_questions_open_idx ON service_guide_questions (answered, last_asked_at);

-- الخطوة 3: صلاحيات خادم الإنتاج
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON service_guide_questions TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found';
  END IF;
END $$;

-- الخطوة 4: التحقق (المتوقع: ثلاث قيم true)
SELECT
  has_table_privilege('sabq_runtime', 'service_guide_questions', 'SELECT') AS can_select,
  has_table_privilege('sabq_runtime', 'service_guide_questions', 'INSERT') AS can_insert,
  has_table_privilege('sabq_runtime', 'service_guide_questions', 'UPDATE') AS can_update;
