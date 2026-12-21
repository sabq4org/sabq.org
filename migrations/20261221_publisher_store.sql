-- متجر الناشرين (shared/publisherStore.ts): أربعة جداول جديدة فارغة، إضافية فقط.
-- لا يغيّر أي جدول قائم. يُنفَّذ بمالك الجداول (neondb_owner) في محرر Neon قبل دمج الـPR.
-- التراجع (قبل أي طلب حقيقي فقط): حذف الجداول الأربعة يدويًا بعد اعتماد منفصل.

CREATE TABLE IF NOT EXISTS publisher_store_items (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'product',
  name text NOT NULL,
  description text,
  news_credits integer NOT NULL DEFAULT 0,
  news_unlimited boolean NOT NULL DEFAULT false,
  tweet_credits integer NOT NULL DEFAULT 0,
  validity_months integer NOT NULL DEFAULT 12,
  price_halalas integer NOT NULL,
  compare_at_halalas integer,
  audience text NOT NULL DEFAULT 'all',
  badge text,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_by varchar,
  updated_by varchar,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publisher_store_items_active_idx ON publisher_store_items (is_active, display_order);

CREATE TABLE IF NOT EXISTS publisher_store_orders (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  publisher_id varchar NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  requested_by varchar,
  status text NOT NULL DEFAULT 'pending_review',
  buyer_kind text NOT NULL DEFAULT 'organization',
  lines jsonb NOT NULL,
  subtotal_halalas integer NOT NULL,
  vat_halalas integer NOT NULL,
  total_halalas integer NOT NULL,
  note text,
  reject_reason text,
  receipt_key text,
  receipt_type text,
  receipt_at timestamp,
  quote_doc jsonb,
  invoice_doc jsonb,
  accounting_notified_at timestamp,
  approved_by varchar,
  approved_at timestamp,
  paid_confirmed_by varchar,
  paid_confirmed_at timestamp,
  closed_by varchar,
  closed_at timestamp,
  news_credit_id varchar,
  tweet_credit_id varchar,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publisher_store_orders_publisher_idx ON publisher_store_orders (publisher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS publisher_store_orders_status_idx ON publisher_store_orders (status);

CREATE TABLE IF NOT EXISTS publisher_tweet_credits (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id varchar NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  order_id varchar,
  total_credits integer NOT NULL,
  used_credits integer NOT NULL DEFAULT 0,
  remaining_credits integer NOT NULL,
  start_date timestamp NOT NULL DEFAULT now(),
  expiry_date timestamp,
  is_active boolean NOT NULL DEFAULT true,
  created_by varchar,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publisher_tweet_credits_publisher_idx ON publisher_tweet_credits (publisher_id, is_active);

CREATE TABLE IF NOT EXISTS publisher_tweet_credit_logs (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id varchar NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  credit_id varchar NOT NULL REFERENCES publisher_tweet_credits(id) ON DELETE CASCADE,
  post_id varchar,
  action_type text NOT NULL,
  credits_changed integer NOT NULL,
  credits_after integer NOT NULL,
  performed_by varchar,
  notes text,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publisher_tweet_credit_logs_publisher_idx ON publisher_tweet_credit_logs (publisher_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_publisher_tweet_credit_logs_post_action ON publisher_tweet_credit_logs (post_id, action_type) WHERE post_id IS NOT NULL;

-- صلاحيات حساب التشغيل (بلا DELETE).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sabq_runtime') THEN
    RAISE EXCEPTION 'role sabq_runtime does not exist';
  END IF;
END $$;
GRANT SELECT, INSERT, UPDATE ON TABLE public.publisher_store_items TO sabq_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE public.publisher_store_orders TO sabq_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE public.publisher_tweet_credits TO sabq_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE public.publisher_tweet_credit_logs TO sabq_runtime;

-- يجب أن تكون كل القيم true.
SELECT
  has_table_privilege('sabq_runtime', 'public.publisher_store_items', 'SELECT,INSERT,UPDATE') AS items_ok,
  has_table_privilege('sabq_runtime', 'public.publisher_store_orders', 'SELECT,INSERT,UPDATE') AS orders_ok,
  has_table_privilege('sabq_runtime', 'public.publisher_tweet_credits', 'SELECT,INSERT,UPDATE') AS tweet_credits_ok,
  has_table_privilege('sabq_runtime', 'public.publisher_tweet_credit_logs', 'SELECT,INSERT,UPDATE') AS tweet_logs_ok;
