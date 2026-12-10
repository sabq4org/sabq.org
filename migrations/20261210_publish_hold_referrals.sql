-- إحالة الخبر لرئيس التحرير (12-10) — مطابق لـ shared/schema.ts.
-- إضافي فقط: عمودان في publish_banned_word_holds. لا حذف ولا تعديل بيانات.
-- ADD COLUMN بقيمة افتراضية ثابتة فوري في Postgres 11+ (لا إعادة كتابة للجدول).
-- يُنفَّذ بمالك الجداول قبل دمج الكود. الصلاحيات على الجدول قائمة منذ 20261205.
-- التراجع (بقرار صريح فقط): ALTER TABLE publish_banned_word_holds DROP COLUMN IF EXISTS kind, DROP COLUMN IF EXISTS request_note;

-- الخطوة 1: العمودان.
ALTER TABLE publish_banned_word_holds ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'banned_word';
ALTER TABLE publish_banned_word_holds ADD COLUMN IF NOT EXISTS request_note text;

-- الخطوة 2: التحقق. يجب أن تكون القيم الثلاث true.
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'publish_banned_word_holds' AND column_name = 'kind') AS has_kind,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'publish_banned_word_holds' AND column_name = 'request_note') AS has_request_note,
  has_table_privilege('sabq_runtime', 'public.publish_banned_word_holds', 'UPDATE') AS runtime_update;
