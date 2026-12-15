/**
 * إشعار المحررين في تطبيق «سبق» (iOS وأندرويد) بخبر جديد من مراسل أو طلب
 * تعديل (2026-12-07). القاعدة في shared/editorialSupervisorPush.ts:
 * - المستلمون: كل من يملك articles.publish (القائمة نفسها التي تصل «مكتب سبق»).
 * - مكان الوصول اختيار كل محرر (editorialPushPrefsService): الافتراضي «مكتب سبق»
 *   إن كان مثبتًا ونشطًا، وإلا هذا التطبيق.
 * - من كتم إشعارات المسودات في تفضيلاته لا يصله شيء.
 * - فقط أجهزة النسخ التي تفهم رابط sabq://editorial/*.
 */
import { and, eq, inArray, or } from "drizzle-orm";
import { userNotificationPrefs } from "@shared/schema";
import { PERMISSION_CODES } from "@shared/rbac-constants";
import {
  readerDeviceSupportsSupervisorPush,
  resolveEditorialPushRoutes,
  supervisorPushDeepLink,
  type SupervisorPushKind,
} from "@shared/editorialSupervisorPush";
import { db } from "../db";
import { clipDeskAlertExcerpt } from "./deskBotAlerts";
import { getEditorialPushTargets, usersWithActiveDesk } from "./editorialPushPrefsService";
import { listStaffPermissionRecipientUserIds } from "./staffAppPushService";
import { sendPushToSabqReaderAppsWhere } from "./userAppPushService";

/**
 * من كتم إشعارات المسودات («إشعارات غرفة الأخبار» أو «وضع المباريات فقط»)
 * لا يصله هذا الإشعار، كما في صندوق الويب (notificationService).
 */
export async function usersWhoMutedDrafts(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ userId: userNotificationPrefs.userId })
    .from(userNotificationPrefs)
    .where(
      and(
        inArray(userNotificationPrefs.userId, userIds),
        or(eq(userNotificationPrefs.editorialDrafts, false), eq(userNotificationPrefs.matchesOnly, true)),
      ),
    );
  return new Set(rows.map((r) => r.userId));
}

export async function notifyEditorsInReaderApp(input: {
  kind: SupervisorPushKind;
  articleId: string;
  requestId?: string | null;
  title: string;
  senderName: string;
  senderId?: string | null;
  urgent?: boolean;
  label?: string | null;
  resubmitted?: boolean;
}): Promise<number> {
  try {
    const recipientIds = await listStaffPermissionRecipientUserIds(
      PERMISSION_CODES.ARTICLES_PUBLISH,
      input.senderId,
    );
    if (recipientIds.length === 0) return 0;
    const [withDesk, muted, choices] = await Promise.all([
      usersWithActiveDesk(recipientIds),
      usersWhoMutedDrafts(recipientIds),
      getEditorialPushTargets(recipientIds),
    ]);
    const targets = recipientIds.filter(
      (id) => !muted.has(id) && resolveEditorialPushRoutes(choices.get(id) ?? "auto", withDesk.has(id)).reader,
    );
    if (targets.length === 0) return 0;

    const isRequest = input.kind === "edit_request";
    const title = isRequest
      ? `${input.urgent ? "طلب تعديل عاجل" : "طلب تعديل"} من ${input.senderName}`
      : input.resubmitted
        ? `أعاد ${input.senderName} إرسال خبر`
        : `خبر جديد من ${input.senderName}`;
    const excerpt = clipDeskAlertExcerpt(input.title, 160);
    const body = isRequest && input.label ? `${input.label}: ${excerpt}` : excerpt;
    const deeplink = supervisorPushDeepLink(input);

    const results = await Promise.all(
      targets.map(async (userId) => {
        try {
          const r = await sendPushToSabqReaderAppsWhere(
            userId,
            {
              title,
              body,
              type: isRequest ? "editorial.supervisor.edit_request" : "editorial.supervisor.news_draft",
              deeplink,
              interruptionLevel: input.urgent ? "time-sensitive" : "active",
              collapseId: isRequest ? `ed-edit-request-${input.requestId}` : `ed-news-${input.articleId}`,
              data: {
                editorial_article_id: input.articleId,
                ...(isRequest && input.requestId ? { edit_request_id: input.requestId } : {}),
              },
            },
            readerDeviceSupportsSupervisorPush,
          );
          return r.sent;
        } catch (err) {
          console.error("[SupervisorPush] send failed:", err);
          return 0;
        }
      }),
    );
    return results.reduce((a, b) => a + b, 0);
  } catch (err) {
    console.error("[SupervisorPush] notifyEditorsInReaderApp failed:", err);
    return 0;
  }
}
