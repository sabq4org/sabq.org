import { db } from "./db";
import { 
  notificationsInbox,
  userNotificationPrefs,
  userInterests,
  categories,
  articles,
  userFollowedTerms,
  articleTags,
  tags,
  users,
  userRoles,
  roles,
} from "@shared/schema";
import { eq, and, or, desc, sql, gt, inArray, isNull } from "drizzle-orm";
import { notificationBus } from "./notificationBus";

// Arabic notification templates
const templates = {
  article_published: (article: any, categoryName: string) => ({
    title: "خبر جديد",
    body: `نُشر قبل قليل في ${categoryName}: ${article.title}`,
    type: "ArticlePublished"
  }),
  breaking_news: (article: any, categoryName: string) => ({
    title: "خبر عاجل",
    body: `عاجل في ${categoryName}: ${article.title}`,
    type: "BreakingNews"
  }),
  featured_article: (article: any) => ({
    title: "خبر مميّز",
    body: `مختار لك: ${article.title}`,
    type: "FeaturedArticle"
  })
};

/**
 * Check if notification is duplicate (within 60 minutes)
 */
async function isDuplicate(userId: string, articleId: string, type: string): Promise<boolean> {
  const sixtyMinutesAgo = new Date(Date.now() - 60 * 60 * 1000);
  
  const [existing] = await db
    .select()
    .from(notificationsInbox)
    .where(
      and(
        eq(notificationsInbox.userId, userId),
        eq(sql`${notificationsInbox.metadata}->>'articleId'`, articleId),
        eq(notificationsInbox.type, type),
        gt(notificationsInbox.createdAt, sixtyMinutesAgo)
      )
    )
    .limit(1);

  return !!existing;
}

// Throttle removed - User controls notification volume via preferences
// If user wants notifications, they get them all
// If user doesn't want them, they turn them off in settings
// Deduplication (60 minutes) provides basic protection against spam

/**
 * Send article notification to interested users
 * 
 * @param article - The article object with all details
 * @param notificationType - Type: 'published' | 'breaking' | 'featured'
 */
export async function sendArticleNotification(
  article: any,
  notificationType: 'published' | 'breaking' | 'featured'
): Promise<void> {
  try {
    console.log(`📢 [NOTIFICATION] Sending ${notificationType} notification for article: ${article.title}`);
    console.log(`📢 [NOTIFICATION] Article ID: ${article.id}, Category: ${article.categoryId}`);

    // Get category name
    let categoryName = "سبق";
    if (article.categoryId) {
      const [category] = await db
        .select()
        .from(categories)
        .where(eq(categories.id, article.categoryId))
        .limit(1);
      
      if (category) {
        categoryName = category.nameAr;
        console.log(`📢 [NOTIFICATION] Category found: ${categoryName}`);
      }
    }

    // Determine template and type
    let template;
    let notifType: string;
    let eligibleUsers: Array<{ userId: string }> = [];

    if (notificationType === 'breaking') {
      // Breaking news: send to all users with breaking enabled
      template = templates.breaking_news(article, categoryName);
      notifType = "BreakingNews";
      
      eligibleUsers = await db
        .select({ userId: userNotificationPrefs.userId })
        .from(userNotificationPrefs)
        .where(eq(userNotificationPrefs.breaking, true));

    } else if (notificationType === 'featured') {
      // Featured article: send to users interested in this category
      template = templates.featured_article(article);
      notifType = "FeaturedArticle";
      
      if (article.categoryId) {
        eligibleUsers = await db
          .select({ userId: userInterests.userId })
          .from(userInterests)
          .innerJoin(
            userNotificationPrefs,
            eq(userInterests.userId, userNotificationPrefs.userId)
          )
          .where(
            and(
              eq(userInterests.categoryId, article.categoryId),
              eq(userNotificationPrefs.interest, true)
            )
          );
      }

    } else {
      // Published article: send to users interested in this category
      template = templates.article_published(article, categoryName);
      notifType = "ArticlePublished";
      
      if (article.categoryId) {
        eligibleUsers = await db
          .select({ userId: userInterests.userId })
          .from(userInterests)
          .innerJoin(
            userNotificationPrefs,
            eq(userInterests.userId, userNotificationPrefs.userId)
          )
          .where(
            and(
              eq(userInterests.categoryId, article.categoryId),
              eq(userNotificationPrefs.interest, true),
              // «وضع المباريات فقط» يكتم إشعارات المقالات الجديدة
              eq(userNotificationPrefs.matchesOnly, false)
            )
          );
      }
    }

    console.log(`📢 [NOTIFICATION] Found ${eligibleUsers.length} eligible users for ${notificationType} notification`);

    // Send notification to each eligible user
    let sentCount = 0;
    for (const { userId } of eligibleUsers) {
      try {
        // Check deduplication (60 minutes)
        const isDupe = await isDuplicate(userId, article.id, notifType);
        if (isDupe) {
          console.log(`🔁 Duplicate notification prevented for user ${userId}`);
          continue;
        }

        // Create notification in inbox
        const [notification] = await db
          .insert(notificationsInbox)
          .values({
            userId,
            type: notifType,
            title: template.title,
            body: template.body,
            deeplink: `/article/${(article as any).englishSlug || article.slug}`,
            read: false,
            metadata: {
              articleId: article.id,
              imageUrl: article.imageUrl || undefined,
              categorySlug: article.categoryId,
            },
          })
          .returning();

        // Broadcast via SSE if user is connected
        notificationBus.emit(userId, {
          id: notification.id,
          type: notification.type,
          title: notification.title,
          body: notification.body,
          deeplink: notification.deeplink,
          read: false,
          metadata: notification.metadata,
          createdAt: notification.createdAt,
        });

        sentCount++;
        // Per-user success line removed — it produced 500+ log lines per article.
        // The aggregate count below ("Successfully sent N notifications") covers it.

      } catch (error) {
        console.error(`❌ Failed to send notification to user ${userId}:`, error);
      }
    }

    console.log(`📢 Successfully sent ${sentCount} notifications for article: ${article.title}`);

    // ENHANCEMENT: Send notifications to users following article keywords
    try {
      // Get keywords (tags) for this article
      const articleKeywords = await db
        .select({
          tagId: articleTags.tagId,
          tagName: tags.nameAr,
        })
        .from(articleTags)
        .innerJoin(tags, eq(articleTags.tagId, tags.id))
        .where(eq(articleTags.articleId, article.id));

      if (articleKeywords.length > 0) {
        console.log(`📢 [KEYWORD-NOTIFY] Article has ${articleKeywords.length} keywords`);

        // Get users following any of these keywords (with notify enabled)
        const tagIds = articleKeywords.map(k => k.tagId);
        const followingUsers = await db
          .select({
            userId: userFollowedTerms.userId,
            tagId: userFollowedTerms.tagId,
          })
          .from(userFollowedTerms)
          .where(
            and(
              inArray(userFollowedTerms.tagId, tagIds),
              eq(userFollowedTerms.notify, true)
            )
          );

        console.log(`📢 [KEYWORD-NOTIFY] Found ${followingUsers.length} users following these keywords`);

        // «وضع المباريات فقط» — استبعاد من فعّلوه (نتجاهل غير المالكين لصف تفضيلات لأن الافتراضي false)
        const followerIds = Array.from(new Set(followingUsers.map(u => u.userId)));
        const mutedRows = followerIds.length
          ? await db
              .select({ userId: userNotificationPrefs.userId })
              .from(userNotificationPrefs)
              .where(and(
                inArray(userNotificationPrefs.userId, followerIds),
                eq(userNotificationPrefs.matchesOnly, true)
              ))
          : [];
        const mutedUserIds = new Set(mutedRows.map(r => r.userId));

        // Group by userId to find which keywords they follow
        const userKeywordMap = new Map<string, string[]>();
        for (const { userId, tagId } of followingUsers) {
          if (mutedUserIds.has(userId)) continue;
          if (!userKeywordMap.has(userId)) {
            userKeywordMap.set(userId, []);
          }
          const keyword = articleKeywords.find(k => k.tagId === tagId);
          if (keyword) {
            userKeywordMap.get(userId)!.push(keyword.tagName);
          }
        }

        // Send notifications
        let keywordNotifCount = 0;
        const userKeywordEntries = Array.from(userKeywordMap.entries());
        for (const [userId, keywords] of userKeywordEntries) {
          try {
            // Check deduplication
            const isDupe = await isDuplicate(userId, article.id, "KeywordFollow");
            if (isDupe) {
              console.log(`🔁 [KEYWORD-NOTIFY] Duplicate prevented for user ${userId}`);
              continue;
            }

            // Create notification
            const keywordList = keywords.join("، ");
            const [notification] = await db
              .insert(notificationsInbox)
              .values({
                userId,
                type: "KeywordFollow",
                title: "مقال جديد",
                body: `مقال جديد عن ${keywordList}: ${article.title}`,
                deeplink: `/article/${(article as any).englishSlug || article.slug}`,
                read: false,
                metadata: {
                  articleId: article.id,
                  imageUrl: article.imageUrl || undefined,
                  keywords: keywords,
                },
              })
              .returning();

            // Broadcast via SSE
            notificationBus.emit(userId, {
              id: notification.id,
              type: notification.type,
              title: notification.title,
              body: notification.body,
              deeplink: notification.deeplink,
              read: false,
              metadata: notification.metadata,
              createdAt: notification.createdAt,
            });

            keywordNotifCount++;
            console.log(`✅ [KEYWORD-NOTIFY] Sent to user ${userId} for keywords: ${keywordList}`);

          } catch (error) {
            console.error(`❌ [KEYWORD-NOTIFY] Failed for user ${userId}:`, error);
          }
        }

        console.log(`📢 [KEYWORD-NOTIFY] Sent ${keywordNotifCount} keyword-based notifications`);
      }
    } catch (error) {
      console.error("❌ [KEYWORD-NOTIFY] Error sending keyword notifications:", error);
      // Don't throw - this is an enhancement, not critical
    }

  } catch (error) {
    console.error("Error in sendArticleNotification:", error);
    throw error;
  }
}

/**
 * Send notification to editors when a reporter submits a draft
 * 
 * @param article - The draft article object
 * @param reporterName - Name of the reporter who submitted
 * @param reporterId - ID of the reporter
 */
export async function sendDraftSubmittedNotification(
  article: { id: string; title: string; slug: string },
  reporterName: string,
  reporterId: string,
  /** نص مخصص (مقالات الرأي: «مقال رأي جديد: <الكاتب>» مع الموعد الثابت). */
  override?: { title?: string; body?: string; metadata?: Record<string, unknown>; type?: string; deeplink?: string }
): Promise<void> {
  const noticeType = override?.type || "DraftSubmitted";
  const noticeTitle = override?.title || "📝 مسودة جديدة من مراسل";
  const noticeBody = override?.body || `أرسل ${reporterName} خبراً جديداً: ${article.title}`;
  try {
    console.log(`📝 [DRAFT-NOTIFY] Reporter "${reporterName}" submitted draft: ${article.title}`);

    // Get all users with editor or admin roles who should receive draft notifications
    // مدير المحتوى يعتمد أخبار المراسلين؛ كان خارج الجرس (2026-12-07).
    const editorRoleNames = ['admin', 'editor', 'senior_editor', 'editor_in_chief', 'content_manager'];
    
    const eligibleEditors = await db
      .select({
        userId: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      // نربط تفضيلات الإشعارات حتى نحترم «وضع المباريات فقط» (leftJoin: مَن لا
      // يملك صفّ تفضيلات يبقى مؤهّلاً لأن القيمة الافتراضية matchesOnly=false).
      .leftJoin(userNotificationPrefs, eq(userNotificationPrefs.userId, users.id))
      .where(
        and(
          inArray(roles.name, editorRoleNames),
          eq(users.status, 'active'),
          // «وضع المباريات فقط» يكتم إشعارات المسودات التحريرية أيضًا.
          or(
            isNull(userNotificationPrefs.matchesOnly),
            eq(userNotificationPrefs.matchesOnly, false)
          ),
          // مفتاح مستقل: «إشعارات غرفة الأخبار / المسودات». إيقافه يكتمها مباشرة.
          or(
            isNull(userNotificationPrefs.editorialDrafts),
            eq(userNotificationPrefs.editorialDrafts, true)
          )
        )
      );

    // Remove duplicates (user might have multiple roles)
    const uniqueEditors = Array.from(
      new Map(eligibleEditors.map(e => [e.userId, e])).values()
    );

    console.log(`📝 [DRAFT-NOTIFY] Found ${uniqueEditors.length} editors to notify`);

    // Create notification for each editor
    for (const editor of uniqueEditors) {
      // Don't notify the reporter themselves if they happen to be an editor
      if (editor.userId === reporterId) continue;

      try {
        await db.insert(notificationsInbox).values({
          userId: editor.userId,
          type: noticeType,
          title: noticeTitle,
          body: noticeBody,
          deeplink: override?.deeplink || `/dashboard/articles?status=draft&id=${article.id}`,
          read: false,
          metadata: {
            ...(override?.metadata ?? {}),
            articleId: article.id,
            articleSlug: article.slug,
            reporterId: reporterId,
            reporterName: reporterName,
          },
        });

        // Emit real-time notification via SSE
        notificationBus.emit('new-notification', {
          userId: editor.userId,
          type: noticeType,
          title: noticeTitle,
          body: noticeBody,
        });

      } catch (error) {
        console.error(`❌ [DRAFT-NOTIFY] Failed to notify editor ${editor.userId}:`, error);
      }
    }

    console.log(`📝 [DRAFT-NOTIFY] Sent notifications to ${uniqueEditors.length - 1} editors`);

    // تطبيق «مكتب سبق»: خبر مراسل أو طلب تعديل يصل تبويب «الأخبار» (2026-10-31).
    // مقالات الرأي لها تنبيهها الخاص (notifyStaffDeskOfOpinionDraft).
    const meta = override?.metadata ?? {};
    const deskKind = noticeType === "ArticleEditRequest"
      ? "edit_request"
      : noticeType === "DraftSubmitted" && meta.articleType !== "opinion"
        ? "draft"
        : null;
    if (deskKind) {
      // أثر في جرس «مكتب سبق» (2026-11-10): من فاته الإشعار يجده في مركز التنبيهات.
      import("./services/staffDeskEventsService")
        .then(({ recordNewsDeskItemEvent }) =>
          recordNewsDeskItemEvent({
            kind: deskKind,
            articleId: article.id,
            requestId: typeof meta.editRequestId === "string" ? meta.editRequestId : null,
            title: article.title,
            senderName: reporterName,
            senderId: reporterId,
          }))
        .catch((error) => console.error("❌ [DRAFT-NOTIFY] desk timeline event failed:", error));
      import("./services/staffAppPushService")
        .then(({ notifyStaffDeskOfNewsItem }) =>
          notifyStaffDeskOfNewsItem({
            kind: deskKind,
            articleId: article.id,
            requestId: typeof meta.editRequestId === "string" ? meta.editRequestId : null,
            title: article.title,
            senderName: reporterName,
            senderId: reporterId,
            urgent: meta.urgent === true,
            label: typeof meta.label === "string" ? meta.label : null,
          }))
        .catch((error) => console.error("❌ [DRAFT-NOTIFY] desk push failed:", error));
      // تطبيق «سبق» للمحررين بلا «مكتب سبق» (2026-12-07).
      import("./services/editorialSupervisorPush")
        .then(({ notifyEditorsInReaderApp }) =>
          notifyEditorsInReaderApp({
            kind: deskKind,
            articleId: article.id,
            requestId: typeof meta.editRequestId === "string" ? meta.editRequestId : null,
            title: article.title,
            senderName: reporterName,
            senderId: reporterId,
            urgent: meta.urgent === true,
            label: typeof meta.label === "string" ? meta.label : null,
            resubmitted: meta.resubmitted === true,
          }))
        .catch((error) => console.error("❌ [DRAFT-NOTIFY] reader-app editor push failed:", error));
    }

  } catch (error) {
    console.error("❌ [DRAFT-NOTIFY] Error sending draft notification:", error);
    // Don't throw - notifications are non-critical
  }
}
