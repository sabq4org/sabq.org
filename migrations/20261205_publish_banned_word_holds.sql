-- حجز الأخبار لرئيس التحرير + مصدر الكلمة المحظورة (اللوحة أو Grok Bot) — مطابق لـ shared/schema.ts.
-- إضافي فقط: جدول جديد (publish_banned_word_holds) وعمودان في publish_banned_words (جدول صغير).
-- آمن للتكرار (IF NOT EXISTS). يُنفَّذ بمالك الجداول قبل دمج الكود. حساب API هو sabq_runtime.
-- التراجع (بقرار صريح فقط): DROP TABLE IF EXISTS publish_banned_word_holds;
--   ALTER TABLE publish_banned_words DROP COLUMN IF EXISTS source, DROP COLUMN IF EXISTS source_label;

-- الخطوة 1: الجدول والأعمدة والفهارس.
BEGIN;

CREATE TABLE IF NOT EXISTS publish_banned_word_holds (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id varchar NOT NULL,
  language text NOT NULL DEFAULT 'ar',
  article_title text,
  words jsonb NOT NULL DEFAULT '[]'::jsonb,
  requested_status text NOT NULL,
  requested_scheduled_at timestamp,
  actor_id varchar,
  actor_label text,
  surface text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  decided_by varchar,
  decided_at timestamp,
  return_note text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
-- الجدول جديد وفارغ: الفهارس العادية داخل المعاملة آمنة.
CREATE INDEX IF NOT EXISTS publish_banned_word_holds_article_idx ON publish_banned_word_holds (article_id);
CREATE INDEX IF NOT EXISTS publish_banned_word_holds_status_idx ON publish_banned_word_holds (status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS publish_banned_word_holds_pending_uq ON publish_banned_word_holds (article_id) WHERE status = 'pending';

ALTER TABLE publish_banned_words ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'dashboard';
ALTER TABLE publish_banned_words ADD COLUMN IF NOT EXISTS source_label text;

COMMIT;

-- الخطوة 2: صلاحيات حساب API (قراءة وإضافة وتحديث، بلا حذف).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE public.publish_banned_word_holds TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'role sabq_runtime not found — grant manually to the API role';
  END IF;
END $$;

-- الخطوة 3: التحقق. يجب أن تكون الأعمدة الخمسة true.
SELECT
  has_table_privilege('sabq_runtime', 'public.publish_banned_word_holds', 'SELECT') AS holds_read,
  has_table_privilege('sabq_runtime', 'public.publish_banned_word_holds', 'INSERT') AS holds_insert,
  has_table_privilege('sabq_runtime', 'public.publish_banned_word_holds', 'UPDATE') AS holds_update,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'publish_banned_words' AND column_name = 'source') AS words_source,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'publish_banned_words' AND column_name = 'source_label') AS words_source_label;
