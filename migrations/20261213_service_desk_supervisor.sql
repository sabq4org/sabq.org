-- مشرف مكتب مُعين: دور بشري لمراجعة عناصر مكتب دليل سبق.
-- إضافة RBAC فقط: لا حسابات، ولا user_roles، ولا منح MCP أو مصدر أو نشر.
-- يُشغّل بمالك الجداول بعد نسخة استعادة مؤكدة. آمن لإعادة التشغيل، ويتوقف عند أي تعارض.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $service_desk_supervisor$
DECLARE
  v_role_id varchar;
  v_permission_id varchar;
  v_existing text[];
BEGIN
  -- لا نعيد تنشيط دور أو نعدّل تعريفًا أنشأه أحد سابقًا.
  SELECT id INTO v_role_id
  FROM roles
  WHERE name = 'service_desk_supervisor'
  FOR UPDATE;

  IF v_role_id IS NULL THEN
    INSERT INTO roles (name, name_ar, description, is_system)
    VALUES (
      'service_desk_supervisor',
      'مشرف مكتب مُعين',
      'مراجعة عناصر مكتب مُعين دون صلاحيات الإرسال أو النشر',
      false
    )
    RETURNING id INTO v_role_id;
  ELSIF NOT EXISTS (
    SELECT 1
    FROM roles
    WHERE id = v_role_id
      AND name_ar = 'مشرف مكتب مُعين'
      AND description = 'مراجعة عناصر مكتب مُعين دون صلاحيات الإرسال أو النشر'
      AND status = 'active' AND is_system = false
  ) THEN
    RAISE EXCEPTION 'service_desk_supervisor exists with unexpected metadata; no changes applied';
  END IF;

  INSERT INTO permissions (code, label, label_ar, module, description)
  VALUES (
    'service_desk.review',
    'Review service desk items',
    'مراجعة عناصر مكتب مُعين',
    'service_desk',
    'Review and resolve service desk items through the human supervisor workflow'
  )
  ON CONFLICT (code) DO NOTHING;

  SELECT id INTO v_permission_id FROM permissions WHERE code = 'service_desk.review';
  IF v_permission_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM permissions
    WHERE id = v_permission_id
      AND label = 'Review service desk items'
      AND label_ar = 'مراجعة عناصر مكتب مُعين'
      AND module = 'service_desk'
      AND description = 'Review and resolve service desk items through the human supervisor workflow'
  ) THEN
    RAISE EXCEPTION 'service_desk.review exists with unexpected metadata; no changes applied';
  END IF;

  INSERT INTO role_permissions (role_id, permission_id)
  VALUES (v_role_id, v_permission_id)
  ON CONFLICT (role_id, permission_id) DO NOTHING;

  SELECT array_agg(p.code ORDER BY p.code) INTO v_existing
  FROM role_permissions rp
  JOIN permissions p ON p.id = rp.permission_id
  WHERE rp.role_id = v_role_id;
  IF v_existing IS DISTINCT FROM ARRAY['service_desk.review']::text[] THEN
    RAISE EXCEPTION 'service_desk_supervisor has unexpected permissions; no changes applied';
  END IF;

  -- لا يُسمح بأن تكون صلاحية المراجعة في دور آخر ضمن هذه الإضافة.
  IF EXISTS (
    SELECT 1
    FROM role_permissions rp
    JOIN permissions p ON p.id = rp.permission_id
    JOIN roles r ON r.id = rp.role_id
    WHERE p.code = 'service_desk.review'
      AND r.id <> v_role_id
  ) THEN
    RAISE EXCEPTION 'service_desk.review is already granted to another role; no changes applied';
  END IF;
END
$service_desk_supervisor$;

-- D1: الدور ظاهر في سجل الأدوار البشرية، بصلاحية واحدة، بلا مستخدمين أو منح إضافية.
DO $$
DECLARE
  v_role_id varchar;
BEGIN
  SELECT id INTO v_role_id FROM roles WHERE name = 'service_desk_supervisor';
  IF v_role_id IS NULL
     OR EXISTS (SELECT 1 FROM roles WHERE id = v_role_id AND (is_system OR status <> 'active'))
     OR (SELECT count(*) FROM role_permissions WHERE role_id = v_role_id) <> 1
     OR (SELECT count(*) FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
         WHERE rp.role_id = v_role_id AND p.code = 'service_desk.review') <> 1
     OR EXISTS (SELECT 1 FROM user_roles WHERE role_id = v_role_id) THEN
    RAISE EXCEPTION 'service_desk_supervisor D1 postcheck failed';
  END IF;
END $$;

COMMIT;

SELECT r.name, r.name_ar, r.is_system, p.code
FROM roles r
JOIN role_permissions rp ON rp.role_id = r.id
JOIN permissions p ON p.id = rp.permission_id
WHERE r.name = 'service_desk_supervisor';
