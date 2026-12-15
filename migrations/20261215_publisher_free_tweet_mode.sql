-- التغريدة المفردة للوكالات: تغريدة على حساب سبق لا ترتبط بخبر.
-- إضافي فقط: عمود جديد بقيمة افتراضية 'off'، فكل الوكالات الحالية تبقى مغلقة
-- حتى يفتحها مسؤول النظام من ملف الوكالة. لا يتغير أي صف آخر.
-- يُطبَّق على الإنتاج قبل دمج الكود الذي يقرأ العمود.
-- القيم: off (مغلقة) | approval (بموافقة سبق) | direct (فورية).
-- التراجع (بقرار صريح فقط): ALTER TABLE publishers DROP COLUMN IF EXISTS free_tweet_mode;
SET lock_timeout = '5s';
ALTER TABLE publishers ADD COLUMN IF NOT EXISTS free_tweet_mode text NOT NULL DEFAULT 'off';

-- تحقق: يجب أن يعيد صفًا واحدًا (text, NO, 'off'::text)، وعدد الوكالات كلها بقيمة off.
SELECT data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'publishers' AND column_name = 'free_tweet_mode';
SELECT free_tweet_mode, count(*) FROM publishers GROUP BY 1;
SELECT has_column_privilege('sabq_runtime', 'publishers', 'free_tweet_mode', 'SELECT') AS runtime_select,
       has_column_privilege('sabq_runtime', 'publishers', 'free_tweet_mode', 'UPDATE') AS runtime_update
WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime');
