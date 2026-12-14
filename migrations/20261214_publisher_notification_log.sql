-- سجل الإشعارات المرسلة للوكالات (publisher_notification_log) — مطابق لتعريفه في shared/schema.ts.
-- إضافي فقط: جدول جديد لا يلمس أي جدول موجود. آمن للتكرار (IF NOT EXISTS).
-- يُنفَّذ بمالك الجداول (neondb_owner) قبل دمج الكود، لأن حساب API (sabq_runtime) لا يملك CREATE.
-- قبل تنفيذه: الإشعارات تُرسل كما هي تمامًا، والسجل لا يُكتب، والصفحة تعرض رسالة «السجل غير مفعّل».
-- التراجع: DROP TABLE IF EXISTS publisher_notification_log;  (بقرار صريح فقط)
BEGIN;

CREATE TABLE IF NOT EXISTS publisher_notification_log (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id varchar NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  kind text NOT NULL,
  alert_key text,
  title text NOT NULL,
  body text NOT NULL,
  email_subject text,
  email_status text NOT NULL,
  email_provider text,
  email_message_id text,
  email_error text,
  email_status_at timestamp,
  inbox_ids text[],
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publisher_notification_log_publisher_idx ON publisher_notification_log (publisher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS publisher_notification_log_created_idx ON publisher_notification_log (created_at DESC);
CREATE INDEX IF NOT EXISTS publisher_notification_log_message_idx ON publisher_notification_log (email_message_id);

-- التطبيق يضيف الصفوف ويحدّث حالة البريد فقط، بلا حذف.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.publisher_notification_log TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found';
  END IF;
END $$;

COMMIT;

-- يجب أن تكون القيم الثلاث true.
SELECT
  has_table_privilege('sabq_runtime', 'public.publisher_notification_log', 'SELECT') AS log_read,
  has_table_privilege('sabq_runtime', 'public.publisher_notification_log', 'INSERT') AS log_insert,
  has_table_privilege('sabq_runtime', 'public.publisher_notification_log', 'UPDATE') AS log_update;
