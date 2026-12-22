-- تقارير المناوبة (dutyMetricsService) تمسح جدول articles كاملًا (~961 ألف صف)
-- لأن reviewed_at بلا فهرس، مع أن نحو 100 صف فقط يحمل قيمة.
-- خارج أي transaction: كل أمر يُشغَّل وحده في محرر Neon. لا يوقف القراءة ولا الكتابة.

-- 1) الإنشاء
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_articles_reviewed_at
  ON public.articles (reviewed_at)
  WHERE reviewed_at IS NOT NULL;

-- 2) التحقق: صف واحد، و indisvalid = true
SELECT c.relname, i.indisvalid, pg_size_pretty(pg_relation_size(c.oid)) AS size
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
WHERE c.relname = 'idx_articles_reviewed_at';

-- التراجع (عند الحاجة فقط): DROP INDEX CONCURRENTLY public.idx_articles_reviewed_at;
