-- «إعلانات سبق» وبوتها «لافت»: إضافات فقط. لا حذف ولا تغيير نوع أو اسم.
-- يُنفَّذ في Neon (الإنتاج) قبل دمج الـPR. نفّذ كل خطوة وحدها بالترتيب.
--
-- native_ads: سبعة أعمدة جديدة (النوع، المكان، هدف الظهور، الظهور المرئي، رمز تقرير المعلن، من راجع ومتى).
--   القيم الافتراضية ثابتة، فالإضافة فورية ولا تعيد كتابة الجدول، والإعلانات القائمة تصير «محتوى مدفوع أسفل الخبر».
-- sabq_ad_events: جدول جديد للأحداث، بفهرس فريد يمنع تكرار الحدث للزائر نفسه في اليوم نفسه.
-- التراجع (لا يُنفَّذ إلا بقرار): الأعمدة لها قيم افتراضية ولا يقرؤها الكود القديم؛ الجدول الجديد مستقل.

-- ─── الخطوة 1: أعمدة native_ads (قفل قصير جدًا؛ إن انتظر أكثر من 5 ثوانٍ يتوقف بأمان فأعد تشغيله) ───
SET lock_timeout = '5s';
ALTER TABLE native_ads
  ADD COLUMN IF NOT EXISTS ad_kind text NOT NULL DEFAULT 'native',
  ADD COLUMN IF NOT EXISTS placement text NOT NULL DEFAULT 'article_bottom',
  ADD COLUMN IF NOT EXISTS goal_impressions integer,
  ADD COLUMN IF NOT EXISTS viewable_impressions integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS report_token text,
  ADD COLUMN IF NOT EXISTS reviewed_by varchar,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamp;

-- ─── الخطوة 2: جدول الأحداث وفهارسه (جدول جديد فارغ، فلا حاجة لـCONCURRENTLY) ───
BEGIN;
CREATE TABLE IF NOT EXISTS sabq_ad_events (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id varchar NOT NULL REFERENCES native_ads(id) ON DELETE CASCADE,
  event_type text NOT NULL,          -- loaded | viewable | click | bot
  visitor_key text NOT NULL,
  day date NOT NULL,
  placement text,
  device text,
  category_slug text,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sabq_ad_events_dedup ON sabq_ad_events (ad_id, event_type, visitor_key, day);
CREATE INDEX IF NOT EXISTS idx_sabq_ad_events_day ON sabq_ad_events (day);
CREATE INDEX IF NOT EXISTS idx_sabq_ad_events_ad_day ON sabq_ad_events (ad_id, day);
COMMIT;

-- ─── الخطوة 3: صلاحيات حساب التشغيل (بلا DELETE) ───
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    GRANT SELECT, INSERT ON sabq_ad_events TO sabq_runtime;
    GRANT SELECT, INSERT, UPDATE ON native_ads TO sabq_runtime;
  ELSE
    RAISE EXCEPTION 'sabq_runtime role not found';
  END IF;
END $$;

-- ─── الخطوة 4: تحقق (المتوقع: 7 أعمدة، ثم سطر صلاحيات كله true) ───
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'native_ads'
  AND column_name IN ('ad_kind', 'placement', 'goal_impressions', 'viewable_impressions', 'report_token', 'reviewed_by', 'reviewed_at')
ORDER BY column_name;

SELECT has_table_privilege('sabq_runtime', 'sabq_ad_events', 'SELECT') AS events_select,
       has_table_privilege('sabq_runtime', 'sabq_ad_events', 'INSERT') AS events_insert,
       has_table_privilege('sabq_runtime', 'native_ads', 'UPDATE') AS ads_update;
