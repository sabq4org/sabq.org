-- رموز الدخول المؤقتة في مكان مشترك بين نسختي الخادم (auth_codes).
-- السبب: الرمز كان محفوظًا في ذاكرة نسخة واحدة، فيُرفض الرمز الصحيح إذا وصل التحقق إلى النسخة الأخرى.
-- إضافي فقط: جدول واحد جديد وفارغ، لا يلمس أي جدول أو صف موجود. آمن للتكرار.
-- يُنفَّذ بمالك الجداول في محرر Neon قبل دمج الـPR.
-- قبل التنفيذ: الخادم يكمل بالسلوك القديم (ذاكرة كل نسخة) مع تحذير في السجل.
-- صلاحية DELETE لازمة: الرمز يُحذف فور استخدامه، والمنتهي يُنظَّف كل 5 دقائق.
-- التراجع: إعادة الكود السابق تكفي، والجدول يبقى بلا أثر.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS auth_codes (
  key_hash varchar(64) PRIMARY KEY,
  value text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_codes_expires ON auth_codes (expires_at);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON auth_codes TO sabq_runtime;
  END IF;
END $$;

COMMIT;

-- التحقق بعد التنفيذ (المتوقع: صف واحد، كل القيم true):
SELECT has_table_privilege('sabq_runtime', 'public.auth_codes', 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', 'public.auth_codes', 'INSERT') AS can_insert,
       has_table_privilege('sabq_runtime', 'public.auth_codes', 'UPDATE') AS can_update,
       has_table_privilege('sabq_runtime', 'public.auth_codes', 'DELETE') AS can_delete
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
