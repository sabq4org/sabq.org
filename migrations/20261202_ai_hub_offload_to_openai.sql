-- =====================================================================
-- تخفيف حمل Claude بنقل مهام مساندة إلى OpenAI — 2026-12-02
-- يُشغَّل في محرر Neon SQL بعد دمج طلب الدمج ونشره فقط (اختياري: بدونه تبقى
-- الميزات الأربع أدناه على Claude، وبقية الميزات المنقولة تعمل من الكود).
-- يغيّر 4 ميزات لها صفوف في الإنتاج (الصفوف تتقدم على الكود):
--   article-classification : Claude Haiku 5.5  → GPT-6 Luna      (بديل: Haiku 5.5 ثم Gemini Flash)
--   comment-moderation     : Claude Haiku 5.5  → GPT-6 Luna      (بديل: Haiku 5.5 ثم Gemini Flash)
--   reply-polish           : Claude Haiku 5.5  → GPT-6 Luna      (بديل: Haiku 5.5 ثم Gemini Flash)
--   infographic-ai         : Claude Sonnet 5.5 → GPT-6.1 Terra   (بديل: Sonnet 5.5 ثم Gemini Flash)
-- ويضيف نموذجين إلى ai_models (إضافة فقط)، وجدول نسخة احتياطية للصفوف الأربعة.
-- لا يلمس: max_tokens / temperature / is_enabled / بقية الميزات.
-- شغّل كل خطوة على حدة بالترتيب.
-- =====================================================================

-- ---------- 1) نسخة احتياطية داخل القاعدة ----------
CREATE TABLE IF NOT EXISTS ai_feature_configs_backup_20261202 AS
SELECT * FROM ai_feature_configs
WHERE feature_key IN ('article-classification','comment-moderation','reply-polish','infographic-ai');

SELECT b.feature_key, m.model_id AS primary_model, b.updated_at
FROM ai_feature_configs_backup_20261202 b
LEFT JOIN ai_models m ON m.id = b.primary_model_id
ORDER BY b.feature_key;
-- المتوقع 4 صفوف (2026-12-02): ثلاثة claude-haiku-5-5 وinfographic-ai على claude-sonnet-5-5.
-- لا تكمل إن لم تظهر الصفوف الأربعة.

-- ---------- 2) إضافة النموذجين إن لم يكونا موجودين ----------
BEGIN;
INSERT INTO ai_models (provider, model_id, display_name, capabilities, pricing_unit, cost_per_1m_input, cost_per_1m_output, priority, notes)
SELECT 'openai', 'gpt-6.1-terra', 'GPT-6.1 Terra', '["complete"]'::jsonb, 'tokens', 1, 5, 5, 'أُضيف 2026-12-02 (تخفيف حمل Claude)'
WHERE NOT EXISTS (SELECT 1 FROM ai_models WHERE provider = 'openai' AND model_id = 'gpt-6.1-terra');

INSERT INTO ai_models (provider, model_id, display_name, capabilities, pricing_unit, cost_per_1m_input, cost_per_1m_output, priority, notes)
SELECT 'openai', 'gpt-6-luna', 'GPT-6 Luna', '["complete"]'::jsonb, 'tokens', 0.1, 0.5, 15, 'أُضيف 2026-12-02 (تخفيف حمل Claude)'
WHERE NOT EXISTS (SELECT 1 FROM ai_models WHERE provider = 'openai' AND model_id = 'gpt-6-luna');
COMMIT;

-- ---------- 3) معاينة (لا يكتب شيئًا) ----------
SELECT id, model_id, is_active FROM ai_models
WHERE (provider = 'openai' AND model_id IN ('gpt-6.1-terra','gpt-6-luna'))
   OR (provider = 'anthropic' AND model_id IN ('claude-haiku-5-5','claude-sonnet-5-5'));
-- المتوقع 4 صفوف.

-- ---------- 4) التحديث بالمفتاح ----------
BEGIN;
UPDATE ai_feature_configs SET
  primary_model_id = (SELECT id FROM ai_models WHERE provider='openai' AND model_id='gpt-6-luna'),
  fallback_chain = jsonb_build_array(
    (SELECT id FROM ai_models WHERE provider='anthropic' AND model_id='claude-haiku-5-5'),
    'd31260aa-64d4-48c8-90e1-1a54744d2860'),
  updated_at = now()
WHERE feature_key IN ('article-classification','comment-moderation','reply-polish');

UPDATE ai_feature_configs SET
  primary_model_id = (SELECT id FROM ai_models WHERE provider='openai' AND model_id='gpt-6.1-terra'),
  fallback_chain = jsonb_build_array(
    (SELECT id FROM ai_models WHERE provider='anthropic' AND model_id='claude-sonnet-5-5'),
    'd31260aa-64d4-48c8-90e1-1a54744d2860'),
  updated_at = now()
WHERE feature_key = 'infographic-ai';
-- المتوقع: UPDATE 3 ثم UPDATE 1. إن اختلف شيء: ROLLBACK; بدل COMMIT.
COMMIT;

-- ---------- 5) تحقق ----------
SELECT f.feature_key, m.model_id AS primary_model,
       (SELECT string_agg(mm.model_id, ' → ' ORDER BY ord) FROM jsonb_array_elements_text(f.fallback_chain) WITH ORDINALITY AS c(mid, ord) JOIN ai_models mm ON mm.id = c.mid) AS fallbacks
FROM ai_feature_configs f
LEFT JOIN ai_models m ON m.id = f.primary_model_id
WHERE f.feature_key IN ('article-classification','comment-moderation','reply-polish','infographic-ai')
ORDER BY 1;
-- الإعدادات تُقرأ من جديد خلال دقيقة تقريبًا، بلا إعادة نشر.

-- ---------- تراجع (عند الحاجة فقط) ----------
-- BEGIN;
-- UPDATE ai_feature_configs f
--    SET primary_model_id = b.primary_model_id,
--        fallback_chain   = b.fallback_chain,
--        updated_at       = now()
--   FROM ai_feature_configs_backup_20261202 b
--  WHERE f.feature_key = b.feature_key;
-- -- المتوقع: UPDATE 4
-- COMMIT;
