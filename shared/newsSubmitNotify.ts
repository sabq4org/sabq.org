/**
 * متى يُبلَّغ المحررون بخبر أرسله المراسل من الويب للمراجعة (2026-12-07):
 * انتقال reviewStatus إلى pending_review لخبر غير منشور وليس مقال رأي
 * (للرأي مسار إشعار خاص).
 */
export function shouldNotifyNewsSubmitted(
  before: { articleType?: string | null; reviewStatus?: string | null },
  after: { articleType?: string | null; reviewStatus?: string | null; status?: string | null },
): boolean {
  if ((after.articleType ?? before.articleType) === "opinion") return false;
  if (after.status === "published") return false;
  return after.reviewStatus === "pending_review" && before.reviewStatus !== "pending_review";
}
