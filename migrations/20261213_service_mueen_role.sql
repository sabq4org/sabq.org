-- مُعين: دور محرر دليل سبق الآلي.
-- إضافة RBAC فقط؛ لا ينشئ حساباً أو توكناً أو user_roles ولا يمنح صلاحيات قاعدة بيانات.
-- يُنفّذ بمالك الجداول بعد وجود نسخة استعادة مؤكدة، وقابل لإعادة التشغيل.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $mueen_rbac$
DECLARE
  v_role_id varchar;
  v_codes constant text[] := ARRAY[
    'service_guides.read',
    'service_guides.prepare',
    'service_guides.publish_news',
    'service_guides.publish_answer',
    'service_guides.update_answer'
  ];
  v_existing text[];
BEGIN
  -- لا نعيد تنشيط دور موجود ولا نعدّل تعريفه بصمت.
  SELECT id INTO v_role_id
  FROM public.roles
  WHERE name = 'service_guides_bot'
  FOR UPDATE;

  IF v_role_id IS NULL THEN
    INSERT INTO public.roles (name, name_ar, description, is_system, status)
    VALUES (
      'service_guides_bot',
      'محرر دليل سبق الآلي',
      'دور مُعين المخصص لدليل سبق والأخبار الخدمية الموثقة',
      false,
      'active'
    )
    RETURNING id INTO v_role_id;
  ELSIF NOT EXISTS (
    SELECT 1
    FROM public.roles
    WHERE id = v_role_id
      AND name = 'service_guides_bot'
      AND name_ar = 'محرر دليل سبق الآلي'
      AND description = 'دور مُعين المخصص لدليل سبق والأخبار الخدمية الموثقة'
      AND is_system = false
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'service_guides_bot exists with unexpected metadata; no changes applied';
  END IF;

  -- الإدراج لا يستبدل تعريف صلاحية قائمة؛ الفحص التالي يوقف التعارض صراحةً.
  INSERT INTO public.permissions (code, label, label_ar, module)
  VALUES
    ('service_guides.read', 'Read service briefs', 'قراءة مهام الدليل ومصادره المعتمدة', 'service_guides'),
    ('service_guides.prepare', 'Prepare service content', 'إعداد مسودة خدمية وأدلتها', 'service_guides'),
    ('service_guides.publish_news', 'Publish verified service news', 'نشر أخبار الخدمات الموثقة', 'service_guides'),
    ('service_guides.publish_answer', 'Publish new service answers', 'نشر إجابة جديدة في دليل معتمد', 'service_guides'),
    ('service_guides.update_answer', 'Publish service answer revisions', 'تحديث إجابة منشورة في دليل معتمد', 'service_guides')
  ON CONFLICT (code) DO NOTHING;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('service_guides.read', 'Read service briefs', 'قراءة مهام الدليل ومصادره المعتمدة', 'service_guides'),
      ('service_guides.prepare', 'Prepare service content', 'إعداد مسودة خدمية وأدلتها', 'service_guides'),
      ('service_guides.publish_news', 'Publish verified service news', 'نشر أخبار الخدمات الموثقة', 'service_guides'),
      ('service_guides.publish_answer', 'Publish new service answers', 'نشر إجابة جديدة في دليل معتمد', 'service_guides'),
      ('service_guides.update_answer', 'Publish service answer revisions', 'تحديث إجابة منشورة في دليل معتمد', 'service_guides')
    ) AS expected(code, label, label_ar, module)
    LEFT JOIN public.permissions p ON p.code = expected.code
    WHERE p.id IS NULL
       OR p.label <> expected.label
       OR p.label_ar <> expected.label_ar
       OR p.module <> expected.module
  ) THEN
    RAISE EXCEPTION 'service_guides permission code collision; no changes applied';
  END IF;

  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT v_role_id, p.id
  FROM public.permissions p
  WHERE p.code = ANY(v_codes)
  ON CONFLICT (role_id, permission_id) DO NOTHING;

  SELECT array_agg(p.code ORDER BY p.code) INTO v_existing
  FROM public.role_permissions rp
  JOIN public.permissions p ON p.id = rp.permission_id
  WHERE rp.role_id = v_role_id;

  IF v_existing IS DISTINCT FROM ARRAY(SELECT unnest(v_codes) ORDER BY 1) THEN
    RAISE EXCEPTION 'service_guides_bot has unexpected permissions; no changes applied';
  END IF;

  -- هذا الملف لا ينشئ ولا يتبنى أي حساب أو بوت.
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role_id = v_role_id) THEN
    RAISE EXCEPTION 'service_guides_bot is already assigned to a user; no changes applied';
  END IF;
END
$mueen_rbac$;

-- D1: الدور نشط، وله الصلاحيات الخمس فقط، ولا يحمل أي إسناد مستخدم.
DO $mueen_postcheck$
DECLARE
  v_role_id varchar;
BEGIN
  SELECT id INTO v_role_id FROM public.roles WHERE name = 'service_guides_bot';
  IF v_role_id IS NULL
     OR EXISTS (
       SELECT 1 FROM public.roles
       WHERE id = v_role_id
         AND (name_ar <> 'محرر دليل سبق الآلي'
              OR description <> 'دور مُعين المخصص لدليل سبق والأخبار الخدمية الموثقة'
              OR is_system OR status <> 'active')
     )
     OR (SELECT count(*) FROM public.role_permissions WHERE role_id = v_role_id) <> 5
     OR EXISTS (SELECT 1 FROM public.user_roles WHERE role_id = v_role_id)
  THEN
    RAISE EXCEPTION 'service_guides_bot postcheck failed';
  END IF;
END
$mueen_postcheck$;

COMMIT;

SELECT r.name, r.name_ar, r.status, p.code, p.label_ar
FROM public.roles r
JOIN public.role_permissions rp ON rp.role_id = r.id
JOIN public.permissions p ON p.id = rp.permission_id
WHERE r.name = 'service_guides_bot'
ORDER BY p.code;
