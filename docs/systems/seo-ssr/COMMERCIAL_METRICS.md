# قياس التسجيلات والمدفوعات

يقيس الاستعلام الأول الطلبات وحالات القبول وتأكيدات التجديد خلال فترة محددة بفوج التسجيل. تخزين سعر الباقة وحده لا يثبت استلام الدفعة الأولى. يحتاج إثبات أول دفعة إلى مطابقة مع سجل التحصيل المالي.

يقيس الثاني محاولات شراء الباقات الإعلانية والدفعات المكتملة. لا تُجمع المبالغ مع بيانات نقرات فردية.

```sql
-- قراءة تجميعية فقط. نافذة متحركة من 28 يومًا حسب وقت الإنشاء المخزن UTC.
-- طلبات الناشرين ومآلها حتى الآن. وجود سعر في publisher_credits لا يثبت السداد.
-- تأكيد السداد هنا محصور بتفعيل عرض تجديد مدفوع، وقد تسبقُه دفعة خارج النظام.
WITH cohort AS (
  SELECT status, created_publisher_id AS publisher_id
  FROM publisher_applications
  WHERE created_at >= (now() AT TIME ZONE 'UTC') - interval '28 days'
), first_confirmed AS (
  SELECT r.publisher_id, min(c.created_at) AS first_confirmed_at
  FROM publisher_requests r
  JOIN publisher_credits c ON c.publisher_id = r.publisher_id
    AND c.id = r.offer ->> 'activatedCreditId'
  WHERE r.type = 'renewal' AND r.status = 'closed' AND c.price > 0
    AND r.publisher_id IN (SELECT publisher_id FROM cohort)
  GROUP BY r.publisher_id
)
SELECT count(*) AS applications,
       count(*) FILTER (WHERE status = 'approved') AS approved_applications,
       count(DISTINCT cohort.publisher_id) FILTER (
         WHERE status = 'approved' AND first_confirmed_at IS NOT NULL
       ) AS publishers_with_confirmed_paid_renewal
FROM cohort LEFT JOIN first_confirmed USING (publisher_id);

-- تقتصر هذه الأعداد على عمليات شراء باقات المعلنين. لا تُرسل بيانات المعاملات إلى التحليلات.
SELECT count(*) AS checkout_attempts,
       count(*) FILTER (WHERE status = 'completed') AS completed_payments,
       count(DISTINCT advertiser_id) FILTER (WHERE status = 'completed') AS paying_advertisers
FROM advertiser_transactions
WHERE type = 'deposit' AND package_id IS NOT NULL AND amount_halalas > 0
  AND created_at >= (now() AT TIME ZONE 'UTC') - interval '28 days';
```
