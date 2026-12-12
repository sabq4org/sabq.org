-- تصحيح أقسام النسخة الأوردية — 2026-12-12
--
-- هذا ملف يدوي لمالك القاعدة فقط. لا يُشغّل تلقائيًا ولا يحتوي أسرارًا.
-- شغّله بعد أخذ نسخة Neon/نسخة احتياطية معتادة، ثم راجع نتائج SELECT قبل COMMIT.
-- يضيف أقسامًا ناقصة فقط، ويربط الأخبار المنشورة التي لا قسم لها عبر
-- seo_metadata.sourceArticleId المطابق حرفيًا لخبر عربي منشور. لا يغيّر قسمًا
-- موجودًا ولا يلمس مسودة أو خبرًا بلا مصدر عربي منشور.

BEGIN;

-- نسخة قابلة للاستعادة تحفظ القيمة السابقة قبل أي كتابة. وجودها الدائم مقصود
-- حتى تبقى إرشادات التراجع صالحة بعد انتهاء هذه المعاملة. لا تُمنح صلاحيات
-- للتطبيق؛ يراجعها مالك القاعدة فقط.
CREATE TABLE IF NOT EXISTS ur_category_backfill_backup_20261212 (
  ur_article_id varchar PRIMARY KEY,
  source_article_id varchar NOT NULL,
  previous_category_id varchar,
  applied_category_id varchar,
  backed_up_at timestamp NOT NULL DEFAULT now()
);

-- هذه الأقسام تضاف فقط إن لم يوجد slug مطابق. ON CONFLICT DO NOTHING يحافظ
-- على أي تعريف أو تخصيص قائم في لوحة الأوردو، بما في ذلك الأقسام غير النشطة.
WITH desired(name, slug, description, display_order, status, type) AS (
  VALUES
    ('سعودی عرب', 'saudi', 'سعودی عرب کی خبریں', 10, 'active', 'core'),
    ('دنیا', 'world', 'دنیا بھر کی اہم خبریں', 20, 'active', 'core'),
    ('سیاحت', 'tourism', 'سفر اور سیاحت کی خبریں', 30, 'active', 'core'),
    ('علاقے', 'regions', 'سعودی علاقوں کی خبریں', 40, 'active', 'core')
)
INSERT INTO ur_categories (name, slug, description, display_order, status, type)
SELECT d.name, d.slug, d.description, d.display_order, d.status, d.type
FROM desired d
WHERE NOT EXISTS (
  SELECT 1
  FROM ur_categories existing
  WHERE lower(trim(existing.slug)) = d.slug
)
ON CONFLICT (slug) DO NOTHING;

-- exact source slug / english_slug has priority 0. The aliases are fallback
-- only (business → economy and saudia → saudi), so an exact Urdu section wins
-- whenever it exists. Duplicate active slugs differing only by case are
-- excluded rather than chosen arbitrarily.
WITH source_rows AS (
  SELECT
    u.id AS ur_article_id,
    a.id AS source_article_id,
    c.slug AS source_slug,
    c.english_slug AS source_english_slug
  FROM ur_articles u
  JOIN articles a ON a.id = u.seo_metadata->>'sourceArticleId'
  JOIN categories c ON c.id = a.category_id
  WHERE u.status = 'published'
    AND u.category_id IS NULL
    AND a.status = 'published'
), candidates AS (
  SELECT
    s.ur_article_id,
    s.source_article_id,
    candidate.candidate_slug,
    candidate.priority,
    candidate.ordinal
  FROM source_rows s
  CROSS JOIN LATERAL (
    VALUES
      (NULLIF(lower(trim(s.source_english_slug)), ''), 0, 1),
      (NULLIF(lower(trim(s.source_slug)), ''), 0, 2),
      (CASE WHEN lower(trim(s.source_english_slug)) IN ('business', 'business-news') THEN 'economy'
            WHEN lower(trim(s.source_english_slug)) IN ('saudia', 'saudi-arabia') THEN 'saudi'
       END, 1, 3),
      (CASE WHEN lower(trim(s.source_slug)) IN ('business', 'business-news') THEN 'economy'
            WHEN lower(trim(s.source_slug)) IN ('saudia', 'saudi-arabia') THEN 'saudi'
       END, 1, 4)
  ) AS candidate(candidate_slug, priority, ordinal)
  WHERE candidate.candidate_slug IS NOT NULL
), active_ur_categories AS (
  SELECT lower(trim(slug)) AS category_slug, min(id) AS ur_category_id
  FROM ur_categories
  WHERE status = 'active'
  GROUP BY lower(trim(slug))
  HAVING count(*) = 1
), ranked AS (
  SELECT
    c.ur_article_id,
    c.source_article_id,
    uc.ur_category_id,
    row_number() OVER (
      PARTITION BY c.ur_article_id
      ORDER BY c.priority, c.ordinal
    ) AS rn
  FROM candidates c
  JOIN active_ur_categories uc
    ON uc.category_slug = c.candidate_slug
), chosen AS (
  SELECT ur_article_id, source_article_id, ur_category_id
  FROM ranked
  WHERE rn = 1
), locked AS MATERIALIZED (
  SELECT u.id AS ur_article_id, chosen.source_article_id, chosen.ur_category_id
  FROM ur_articles u
  JOIN chosen ON chosen.ur_article_id = u.id
  WHERE u.status = 'published'
    AND u.category_id IS NULL
    AND u.seo_metadata->>'sourceArticleId' = chosen.source_article_id
  FOR UPDATE OF u
), backed_up AS (
  INSERT INTO ur_category_backfill_backup_20261212 (
    ur_article_id,
    source_article_id,
    previous_category_id,
    applied_category_id
  )
  SELECT ur_article_id, source_article_id, NULL, ur_category_id
  FROM locked
  ON CONFLICT (ur_article_id) DO NOTHING
  RETURNING ur_article_id
)
UPDATE ur_articles u
SET category_id = locked.ur_category_id
FROM locked
JOIN backed_up ON backed_up.ur_article_id = locked.ur_article_id
WHERE u.id = locked.ur_article_id
  AND u.status = 'published'
  AND u.category_id IS NULL;

-- Expected review queries: categories added/kept and rows backfilled.
SELECT slug, name, status
FROM ur_categories
WHERE slug IN ('saudi', 'world', 'tourism', 'regions', 'economy')
ORDER BY display_order, slug;

SELECT
  count(*) AS assigned_rows
FROM ur_category_backfill_backup_20261212;

COMMIT;

-- التراجع الآمن (قرار المالك فقط): يعيد فقط الصفوف التي ما زال قسمها هو القسم
-- الذي عيّنته هذه الهجرة؛ لا يحذف النسخة الاحتياطية ولا يطغى على تغيير لاحق.
-- BEGIN;
-- UPDATE ur_articles u
-- SET category_id = b.previous_category_id
-- FROM ur_category_backfill_backup_20261212 b
-- WHERE b.ur_article_id = u.id
--   AND b.applied_category_id IS NOT NULL
--   AND u.category_id = b.applied_category_id;
-- COMMIT;
