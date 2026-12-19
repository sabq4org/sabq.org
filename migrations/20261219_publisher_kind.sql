-- ناشر فرد بجانب الشركة أو المؤسسة.
-- إضافي فقط: عمود kind بقيمة افتراضية organization، فكل الصفوف الحالية تبقى جهات.
-- يُطبَّق على الإنتاج قبل دمج الكود الذي يقرأ العمود.
-- القيم: organization | individual.
-- التراجع (بقرار صريح فقط):
--   ALTER TABLE publishers DROP CONSTRAINT IF EXISTS publishers_kind_check;
--   ALTER TABLE publishers DROP COLUMN IF EXISTS kind;
--   ALTER TABLE publisher_applications DROP CONSTRAINT IF EXISTS publisher_applications_kind_check;
--   ALTER TABLE publisher_applications DROP COLUMN IF EXISTS kind;
SET lock_timeout = '5s';

ALTER TABLE publishers ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'organization';
ALTER TABLE publisher_applications ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'organization';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'publishers_kind_check') THEN
    ALTER TABLE publishers
      ADD CONSTRAINT publishers_kind_check CHECK (kind IN ('organization', 'individual'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'publisher_applications_kind_check') THEN
    ALTER TABLE publisher_applications
      ADD CONSTRAINT publisher_applications_kind_check CHECK (kind IN ('organization', 'individual'));
  END IF;
END $$;

-- تحقق: صف واحد لكل عمود (text, NO, 'organization'::text)، وكل الصفوف organization.
SELECT table_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE column_name = 'kind' AND table_name IN ('publishers', 'publisher_applications')
ORDER BY table_name;
SELECT 'publishers' AS tbl, kind, count(*) FROM publishers GROUP BY 2
UNION ALL
SELECT 'publisher_applications', kind, count(*) FROM publisher_applications GROUP BY 2;

SELECT 'publishers' AS tbl,
       has_column_privilege('sabq_runtime', 'publishers', 'kind', 'SELECT') AS runtime_select,
       has_column_privilege('sabq_runtime', 'publishers', 'kind', 'UPDATE') AS runtime_update
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime')
UNION ALL
SELECT 'publisher_applications',
       has_column_privilege('sabq_runtime', 'publisher_applications', 'kind', 'SELECT'),
       has_column_privilege('sabq_runtime', 'publisher_applications', 'kind', 'UPDATE')
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
