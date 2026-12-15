-- «صفحات الكيانات» في لوحة التحكم: عدّاد مشاهدات يومي لكل صفحة كيان وصفحتي القيادة.
-- إضافة فقط: جدول جديد فارغ. لا يمس أي بيانات قائمة.
-- يُنفَّذ في Neon قبل دمج الـPR. الرجوع (عند الطلب فقط): يبقى الجدول غير مستخدم.

-- 1) الجدول
CREATE TABLE IF NOT EXISTS entity_page_views (
  slug varchar(160) NOT NULL,
  day date NOT NULL,
  views integer NOT NULL DEFAULT 0,
  from_articles integer NOT NULL DEFAULT 0,
  PRIMARY KEY (slug, day)
);
CREATE INDEX IF NOT EXISTS idx_entity_page_views_day ON entity_page_views (day);

-- 2) صلاحيات دور التشغيل (بلا DELETE)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON entity_page_views TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found';
  END IF;
END $$;

-- 3) التحقق: المتوقع t, t, t
SELECT has_table_privilege('sabq_runtime', 'entity_page_views', 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', 'entity_page_views', 'INSERT') AS can_insert,
       has_table_privilege('sabq_runtime', 'entity_page_views', 'UPDATE') AS can_update;
