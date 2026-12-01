-- النشر نيابة عن الناشرين: قائمة الناشرين المسموح لكل محرر من فريق سبق (user_publisher_access) — مطابق لتعريفه في shared/schema.ts.
-- إضافي فقط: جدول جديد واحد لا يلمس أي جدول موجود. آمن للتكرار (IF NOT EXISTS).
-- يُنفَّذ بمالك الجداول (neondb_owner) قبل دمج الكود، لأن حساب API (sabq_runtime) لا يملك CREATE.
-- قبل تنفيذه: مسار القائمة يرد 503 PUBLISHER_ACCESS_NOT_READY ولا يظهر حقل «الناشر» إلا لمسؤول النظام.
-- التراجع: DROP TABLE IF EXISTS user_publisher_access;  (بقرار صريح فقط)
BEGIN;

CREATE TABLE IF NOT EXISTS user_publisher_access (
  user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  publisher_id varchar NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  granted_by varchar REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, publisher_id)
);
CREATE INDEX IF NOT EXISTS user_publisher_access_publisher_idx ON user_publisher_access (publisher_id);

-- التطبيق يضيف ويقرأ ويحذف صف السماح فقط (إزالة زميل من القائمة). لا يمس المستخدم ولا الناشر.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, DELETE ON TABLE public.user_publisher_access TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found';
  END IF;
END $$;

COMMIT;

-- يجب أن تكون كل القيم true.
SELECT
  has_table_privilege('sabq_runtime', 'public.user_publisher_access', 'SELECT') AS access_read,
  has_table_privilege('sabq_runtime', 'public.user_publisher_access', 'INSERT') AS access_insert,
  has_table_privilege('sabq_runtime', 'public.user_publisher_access', 'DELETE') AS access_delete;
