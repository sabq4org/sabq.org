-- «سجل الوعود» وبوته «وفيّ»: ثلاثة جداول جديدة. إضافي فقط، ولا تعديل على أي جدول قائم.
-- يُنفَّذ في Neon (الإنتاج) قبل دمج الـPR. الخطوات الثلاث كل واحدة منفصلة (محرر Neon ينفذ أول جملة فقط من الملف كاملًا).
--
-- news_promises: وعد ملتقط من خبر منشور (الجهة، ما وُعد به، الجملة الأصلية، التاريخ ونوعه، الحالة، المسؤول، التذكيرات المرسلة).
-- news_promise_links: خبر لاحق يقترح «وفيّ» ربطه بوعد (تحقق، تأجل، أُلغي، مرتبط) وقرار المحرر.
-- news_promise_scans: الأخبار التي قرأها «وفيّ» حتى لا يقرأ خبرًا مرتين.
-- التراجع (لا يُنفَّذ إلا بقرار): الجداول جديدة ومستقلة، وإيقاف الخدمة يكون بإخفاء الصفحة لا بالحذف.

-- ─── الخطوة 1: الجداول ───
BEGIN;

CREATE TABLE IF NOT EXISTS news_promises (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id varchar REFERENCES articles(id) ON DELETE SET NULL,
  what text NOT NULL,
  entity text NOT NULL,
  entity_kind varchar(10),                              -- gov | private
  sector text,
  quote text,
  date_type varchar(12) NOT NULL DEFAULT 'open',        -- explicit | estimated | open
  due_date date,
  date_basis text,
  previous_due_date date,
  status varchar(12) NOT NULL DEFAULT 'open',           -- open | postponed | fulfilled | cancelled
  review_state varchar(10) NOT NULL DEFAULT 'active',   -- active | pending | rejected
  confidence integer NOT NULL DEFAULT 0,
  owner_id varchar REFERENCES users(id) ON DELETE SET NULL,
  source varchar(12) NOT NULL DEFAULT 'auto',           -- auto | archive | manual
  reminders_sent jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved_at timestamp,
  resolved_by varchar REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT news_promises_date_type_chk CHECK (date_type IN ('explicit', 'estimated', 'open')),
  CONSTRAINT news_promises_status_chk CHECK (status IN ('open', 'postponed', 'fulfilled', 'cancelled')),
  CONSTRAINT news_promises_review_chk CHECK (review_state IN ('active', 'pending', 'rejected'))
);
CREATE INDEX IF NOT EXISTS idx_news_promises_review_due ON news_promises (review_state, due_date);
CREATE INDEX IF NOT EXISTS idx_news_promises_owner ON news_promises (owner_id);
CREATE INDEX IF NOT EXISTS idx_news_promises_article ON news_promises (article_id);

CREATE TABLE IF NOT EXISTS news_promise_links (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  promise_id varchar NOT NULL REFERENCES news_promises(id) ON DELETE CASCADE,
  article_id varchar NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  outcome varchar(12) NOT NULL DEFAULT 'related',       -- fulfilled | postponed | cancelled | related
  new_due_date date,
  note text,
  state varchar(12) NOT NULL DEFAULT 'suggested',       -- suggested | confirmed | dismissed
  decided_by varchar REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT news_promise_links_uniq UNIQUE (promise_id, article_id)
);
CREATE INDEX IF NOT EXISTS idx_news_promise_links_state ON news_promise_links (state);

CREATE TABLE IF NOT EXISTS news_promise_scans (
  article_id varchar PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  found integer NOT NULL DEFAULT 0,
  outcome varchar(12) NOT NULL DEFAULT 'done',          -- done | failed | skipped
  scanned_at timestamp NOT NULL DEFAULT now()
);

COMMIT;

-- ─── الخطوة 2: صلاحيات حساب التشغيل (بلا DELETE) ───
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON news_promises TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON news_promise_links TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON news_promise_scans TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found';
  END IF;
END $$;

-- ─── الخطوة 3: تحقق (المتوقع: ثلاثة أسطر، وكل الأعمدة true) ───
SELECT t AS table_name,
       has_table_privilege('sabq_runtime', t, 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', t, 'INSERT') AS can_insert,
       has_table_privilege('sabq_runtime', t, 'UPDATE') AS can_update
FROM unnest(ARRAY['news_promises', 'news_promise_links', 'news_promise_scans']) AS t;
