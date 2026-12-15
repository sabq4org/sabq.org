-- بيانات الفاتورة الضريبية للمعلنين (2026-12-13)
-- إضافات فقط: أعمدة nullable على advertiser_profiles. لا جداول جديدة، فالصلاحيات الحالية لـ sabq_runtime تكفي.
-- شغّله في محرر Neon قبل دمج الـPR.

-- الخطوة 1: الأعمدة
ALTER TABLE advertiser_profiles ADD COLUMN IF NOT EXISTS invoice_type text;
ALTER TABLE advertiser_profiles ADD COLUMN IF NOT EXISTS invoice_legal_name text;
ALTER TABLE advertiser_profiles ADD COLUMN IF NOT EXISTS vat_number text;
ALTER TABLE advertiser_profiles ADD COLUMN IF NOT EXISTS national_address jsonb;
ALTER TABLE advertiser_profiles ADD COLUMN IF NOT EXISTS vat_certificate_key text;
ALTER TABLE advertiser_profiles ADD COLUMN IF NOT EXISTS national_address_doc_key text;
ALTER TABLE advertiser_profiles ADD COLUMN IF NOT EXISTS invoice_info_updated_at timestamp;

-- الخطوة 2: التحقق (المتوقع 7 صفوف)
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'advertiser_profiles'
  AND column_name IN ('invoice_type','invoice_legal_name','vat_number','national_address','vat_certificate_key','national_address_doc_key','invoice_info_updated_at')
ORDER BY column_name;

-- الخطوة 3: صلاحية الخادم على الجدول (المتوقع: true, true)
SELECT has_table_privilege('sabq_runtime', 'advertiser_profiles', 'SELECT') AS can_select,
       has_table_privilege('sabq_runtime', 'advertiser_profiles', 'UPDATE') AS can_update;
