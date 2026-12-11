-- سرعة الأرشفة في Google (seo_index_checks) — مطابق لتعريفه في shared/schema.ts.
-- إضافي فقط: جدول جديد فارغ لا يلمس أي جدول موجود. آمن للتكرار (IF NOT EXISTS).
-- يُنفَّذ بمالك الجداول (neondb_owner) قبل دمج الكود أو معه. حساب API هو sabq_runtime.
-- فهارس الجدول الجديد الفارغ داخل الملف نفسه (استثناء القاعدة 4 في AGENTS.md).
-- التراجع: DROP TABLE IF EXISTS seo_index_checks;  (لا يُنفذ إلا بقرار صريح)
-- الكود يتحقق من وجود الجدول قبل أي كتابة، فدمجه قبل هذا الملف لا يسبب أخطاء: المهمة تنتظر فقط.
BEGIN;

CREATE TABLE IF NOT EXISTS seo_index_checks (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  language text NOT NULL,
  article_id varchar NOT NULL,
  url text NOT NULL,
  published_at timestamp NOT NULL,
  slot text NOT NULL,
  status text NOT NULL,
  verdict text,
  coverage_state text,
  indexing_state text,
  page_fetch_state text,
  robots_txt_state text,
  last_crawl_time timestamp,
  google_canonical text,
  error_code text,
  error_message text,
  checked_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_seo_index_checks_article_slot ON seo_index_checks (language, article_id, slot);
CREATE INDEX IF NOT EXISTS idx_seo_index_checks_published ON seo_index_checks (published_at);
CREATE INDEX IF NOT EXISTS idx_seo_index_checks_checked ON seo_index_checks (checked_at);

-- قراءة وإضافة فقط. لا تحديث ولا حذف.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT ON TABLE public.seo_index_checks TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'role sabq_runtime not found — grant manually to the API role';
  END IF;
END $$;

COMMIT;

-- يجب أن يكون العمودان true.
SELECT
  has_table_privilege('sabq_runtime', 'public.seo_index_checks', 'SELECT') AS can_read,
  has_table_privilege('sabq_runtime', 'public.seo_index_checks', 'INSERT') AS can_insert;
