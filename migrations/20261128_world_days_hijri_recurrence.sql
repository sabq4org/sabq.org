-- 2026-11-28: التكرار السنوي الهجري للأيام العالمية (PR #2285)
-- نفّذه المالك على الإنتاج (Neon) قبل الدمج. إضافي فقط: لا حذف ولا تعديل لصفوف قائمة.
-- كل الصفوف الحالية تبقى «ميلادي» كما هي (القيمة الافتراضية)، ولا يتغير سلوكها.

BEGIN;

-- 1) نوع التكرار: ميلادي (الافتراضي) أو هجري بتقويم أم القرى
ALTER TABLE world_days
  ADD COLUMN IF NOT EXISTS recurrence_calendar varchar(10) NOT NULL DEFAULT 'gregorian';

-- 2) الشهر واليوم الهجريان (فارغان للمناسبات الميلادية)
ALTER TABLE world_days
  ADD COLUMN IF NOT EXISTS hijri_month smallint,
  ADD COLUMN IF NOT EXISTS hijri_day smallint;

-- 3) تاريخ معلن يدويًا لسنة هجرية بعينها عند اختلاف الرؤية عن أم القرى
--    الشكل: {"1448": "2027-03-10"}
ALTER TABLE world_days
  ADD COLUMN IF NOT EXISTS hijri_date_overrides jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 4) قيود تمنع القيم الخاطئة (الجدول صغير، فالتحقق فوري)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'world_days_recurrence_calendar_chk') THEN
    ALTER TABLE world_days ADD CONSTRAINT world_days_recurrence_calendar_chk
      CHECK (recurrence_calendar IN ('gregorian', 'hijri'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'world_days_hijri_fields_chk') THEN
    ALTER TABLE world_days ADD CONSTRAINT world_days_hijri_fields_chk
      CHECK (
        recurrence_calendar <> 'hijri'
        OR (hijri_month BETWEEN 1 AND 12 AND hijri_day BETWEEN 1 AND 30)
      );
  END IF;
END $$;

COMMIT;

-- 5) تحقق: الأعمدة موجودة، وكل الصفوف الحالية ميلادية، وصلاحيات حساب التشغيل سليمة
SELECT column_name, data_type, column_default, is_nullable
FROM information_schema.columns
WHERE table_name = 'world_days'
  AND column_name IN ('recurrence_calendar', 'hijri_month', 'hijri_day', 'hijri_date_overrides')
ORDER BY column_name;

SELECT recurrence_calendar, count(*) FROM world_days GROUP BY recurrence_calendar;

SELECT
  has_table_privilege('sabq_runtime', 'world_days', 'SELECT') AS can_select,
  has_table_privilege('sabq_runtime', 'world_days', 'INSERT') AS can_insert,
  has_table_privilege('sabq_runtime', 'world_days', 'UPDATE') AS can_update
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
