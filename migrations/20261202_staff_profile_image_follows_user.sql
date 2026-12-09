-- صورة الكاتب/المراسل العامة تتبع صورته الشخصية.
--
-- المشكلة: صفحة المقال (OpinionDetailPage وArticleDetail) وصفحة /reporter/:slug
-- وبطاقات OG تقدّم staff.profile_image على users.profile_image_url. لكن
-- staff.profile_image نسخة تُلتقط مرة واحدة عند إنشاء سجل staff
-- (ensurePublicStaffRecord، وملف 20261124_opinion_authors_public_profile.sql)،
-- وكل مسارات تغيير الصورة (رفع الويب، /dashboard/profile، تطبيقات الجوال،
-- نافذة المسؤول) تكتب users.profile_image_url فقط. فإذا غيّر الكاتب صورته
-- ظهرت الجديدة في ملفه وبقيت القديمة أمام مقالاته.
--
-- الحل: مُشغِّل على users ينسخ الصورة الجديدة إلى staff.profile_image عند
-- تغيّرها، فيغطي كل مسارات الكتابة (ويب، iOS، أندرويد، لوحة التحكم) دون
-- تعديل الملفات الموقوفة (storage.ts، mobileApiRoutes.ts). إضافي فقط:
-- لا أعمدة ولا حذف. لا يغيّر الصفوف القائمة؛ تصحيح الصور القديمة ملف بيانات
-- منفصل يشغّله المالك بعد المعاينة.
--
-- يُنفَّذ بمالك الجداول في Neon SQL Editor. آمن للتكرار. الدمج قبله أو بعده
-- لا يكسر شيئًا (لا كود يعتمد عليه).
--
-- التنفيذ على خطوتين منفصلتين (شغّل كل خطوة وحدها):
--   1) الدالة + المُشغِّل (داخل transaction، قفل لحظي على users)
--   2) التحقق
--
-- التراجع (لا يحذف بيانات):
--   DROP TRIGGER IF EXISTS trg_users_sync_staff_profile_image ON users;
--   DROP FUNCTION IF EXISTS users_sync_staff_profile_image();

-- ───────────── الخطوة 1 ─────────────
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION users_sync_staff_profile_image() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE staff
     SET profile_image = NEW.profile_image_url,
         updated_at = now()
   WHERE user_id = NEW.id
     AND profile_image IS DISTINCT FROM NEW.profile_image_url;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_sync_staff_profile_image ON users;
CREATE TRIGGER trg_users_sync_staff_profile_image
  AFTER UPDATE OF profile_image_url ON users
  FOR EACH ROW
  WHEN (OLD.profile_image_url IS DISTINCT FROM NEW.profile_image_url)
  EXECUTE FUNCTION users_sync_staff_profile_image();

-- المُشغِّل يعمل بصلاحيات من حدّث users (sabq_runtime في الإنتاج)، فيلزمه
-- تحديث عمودين في staff. منحة على الأعمدة لا تضر إن كانت منحة الجدول قائمة.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT (id, user_id, profile_image) ON TABLE public.staff TO sabq_runtime;
    GRANT UPDATE (profile_image, updated_at) ON TABLE public.staff TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found — grant manually before relying on the trigger';
  END IF;
END $$;
COMMIT;

-- ───────────── الخطوة 2: تحقق — كل القيم true ─────────────
SELECT
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_users_sync_staff_profile_image' AND NOT tgisinternal) AS trigger_ready,
  has_column_privilege('sabq_runtime', 'public.staff', 'profile_image', 'UPDATE') AS can_update_image,
  has_column_privilege('sabq_runtime', 'public.staff', 'updated_at', 'UPDATE') AS can_update_ts;
