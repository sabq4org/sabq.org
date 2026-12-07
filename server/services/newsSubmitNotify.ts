/**
 * إشعار المحررين حين يرسل المراسل خبره من الويب للمراجعة، أو يعيد إرساله بعد
 * «يحتاج تعديلك» (2026-12-07). كان الويب يُبلغ عن مقالات الرأي فقط، فيعرف
 * المحرر بالخبر المعاد من العدّاد وحده. التطبيقان يبلغان أصلًا عبر
 * mobileSubmissionService.
 */
import { eq } from "drizzle-orm";
import { users } from "@shared/schema";
import { db } from "../db";
import { sendDraftSubmittedNotification } from "../notificationService";

export { shouldNotifyNewsSubmitted } from "@shared/newsSubmitNotify";

export async function notifyNewsSubmittedForReview(
  article: { id: string; title: string; slug: string; reporterId?: string | null; authorId?: string | null },
  previousReviewStatus: string | null | undefined,
): Promise<void> {
  try {
    const senderId = article.reporterId || article.authorId;
    if (!senderId) return;
    const [sender] = await db
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(eq(users.id, senderId))
      .limit(1);
    const senderName = sender
      ? [sender.firstName, sender.lastName].filter(Boolean).join(" ") || "مراسل"
      : "مراسل";
    const resubmitted = previousReviewStatus === "needs_changes";
    await sendDraftSubmittedNotification(
      { id: article.id, title: article.title, slug: article.slug },
      senderName,
      senderId,
      resubmitted
        ? {
            title: "أُعيد إرسال خبر بعد التعديل",
            body: `أعاد ${senderName} إرسال خبره: ${article.title}`,
            metadata: { resubmitted: true },
          }
        : undefined,
    );
  } catch (err) {
    console.error("[news-submit] notify failed:", err);
  }
}
