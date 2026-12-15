-- «إعدادات القراءة» saved on the reader's account (PR: accessibility reading panel).
-- Additive only: one nullable jsonb column on an existing table. No data is changed.
-- sabq_runtime already has SELECT/INSERT/UPDATE on user_preferences; a new column inherits them.
-- Rollback (only if asked): the column can stay unused; nothing reads it when the code is reverted.

-- 1) Add the column (instant on Postgres: nullable, no default)
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS reading_settings jsonb;

-- 2) Verify: expect one row, data_type = jsonb, is_nullable = YES
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'user_preferences' AND column_name = 'reading_settings';

-- 3) Verify the runtime role can still write the table: expect t, t
SELECT has_table_privilege('sabq_runtime', 'user_preferences', 'INSERT') AS can_insert,
       has_table_privilege('sabq_runtime', 'user_preferences', 'UPDATE') AS can_update;
