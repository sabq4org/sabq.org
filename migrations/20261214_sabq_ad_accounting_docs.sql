-- مستندات «محاسب سبق» لطلبات الإعلانات (2026-12-14)
-- إضافة فقط: جدول جديد فارغ + فهارس + صلاحيات sabq_runtime. لا تعديل ولا حذف لأي بيانات.
-- شغّله في محرر Neon قبل دمج الـPR، خطوة خطوة.

-- الخطوة 1: الجدول
CREATE TABLE IF NOT EXISTS sabq_ad_accounting_docs (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id varchar NOT NULL REFERENCES native_ads(id) ON DELETE CASCADE,
  transaction_id varchar,
  kind text NOT NULL,
  doc_number text NOT NULL,
  total_halalas integer NOT NULL,
  vat_halalas integer,
  storage_key text NOT NULL,
  status text NOT NULL DEFAULT 'ready',
  external_ref text,
  uploaded_by varchar,
  sent_at timestamp,
  sent_by varchar,
  sent_auto boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now()
);

-- الخطوة 2: الفهارس (الجدول جديد وفارغ، فلا حاجة لـ CONCURRENTLY)
CREATE UNIQUE INDEX IF NOT EXISTS uq_sabq_ad_accounting_docs_number ON sabq_ad_accounting_docs (ad_id, kind, doc_number);
CREATE INDEX IF NOT EXISTS idx_sabq_ad_accounting_docs_ad ON sabq_ad_accounting_docs (ad_id);

-- الخطوة 3: صلاحيات الخادم (قراءة وإضافة وتحديث، بلا حذف)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON sabq_ad_accounting_docs TO sabq_runtime;
  END IF;
END $$;

-- الخطوة 4: التحقق (المتوقع: true, true, true)
SELECT has_table_privilege('sabq_runtime', 'sabq_ad_accounting_docs', 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', 'sabq_ad_accounting_docs', 'INSERT') AS can_insert,
       has_table_privilege('sabq_runtime', 'sabq_ad_accounting_docs', 'UPDATE') AS can_update;
