-- Minimum rows for e2e/editorial-journey.spec.ts: one editor, the newspaper
-- byline account, one category. Throwaway local/CI databases only.
-- Usage: psql "$DATABASE_URL" -v editor_email=… -v editor_password=… -f this-file
-- Run it after the schema push and BEFORE the server starts: categories are
-- cached at boot, and the boot RBAC sync attaches permissions to these roles.
\set ON_ERROR_STOP on

-- Refuse any database that already holds content.
SELECT count(*) = 0 AS is_empty FROM articles \gset
\if :is_empty
\else
  \warn 'articles is not empty: refusing to seed a database that holds content'
  SELECT 1 / 0;
\endif

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO users (id, email, password_hash, first_name, last_name, role, status, is_profile_complete, email_verified)
VALUES
  ('journey-editor', :'editor_email', crypt(:'editor_password', gen_salt('bf', 10)), 'محرر', 'الرحلة', 'editor', 'active', true, true),
  -- NEWSPAPER_ACCOUNT_ID in client/src/pages/ArticleEditor.tsx: the default byline.
  ('RnP7eDOAl5T5rGpib9_8d', 'byline@journey.invalid', NULL, 'صحيفة', 'سبق', 'reporter', 'active', true, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO roles (name, name_ar, is_system)
VALUES ('editor', 'محرر', true), ('reporter', 'مراسل', true)
ON CONFLICT (name) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u JOIN roles r ON r.name = u.role
WHERE u.id IN ('journey-editor', 'RnP7eDOAl5T5rGpib9_8d')
  AND NOT EXISTS (SELECT 1 FROM user_roles x WHERE x.user_id = u.id);

INSERT INTO categories (id, name_ar, name_en, slug, english_slug, display_order)
VALUES ('journey-category', 'محليات', 'Local', 'journey-local', 'journey-local', 1)
ON CONFLICT (id) DO NOTHING;

COMMIT;

SELECT count(*) AS seeded_roles, 1 / (count(*) / 2) AS ok
FROM user_roles WHERE user_id IN ('journey-editor', 'RnP7eDOAl5T5rGpib9_8d');
