import {
  chargePersonalBotScheduledPublish,
  personalBotScheduledWriteCondition,
  ScheduledPublishNoCreditsError,
  stopUnauthorizedPersonalSchedule,
} from "./services/botPersonalScheduleService";
import { isLeader } from "./leaderElection";
import type { ScheduledTask } from "node-cron";
import cron from "./leaderCron";
import { db } from "./db";
import { eq, and, lte, isNull, sql } from "drizzle-orm";
import { notificationQueue, notificationsInbox, notificationMetrics, articles } from "@shared/schema";
import { storage } from "./storage";
import { invalidatePublishedContent } from "./services/contentInvalidation";
import {
  clearOtherBreakingArticles,
  invalidateClearedBreakingArticles,
  isBreakingNewsType,
  type ClearedBreakingArticle,
} from "./services/breakingNewsService";
import { broadcastArticlePublished } from "./routes/editorPresence";
import { 
  notificationMemoryService, 
  behaviorSignalService, 
  notificationAnalyticsService,
  runNotificationSystemCleanup 
} from "./notificationMemoryService";

import { retryWithBackoff } from "./utils/retryWithBackoff";
import { scheduleTitleConsistencyCheck } from "./services/titleConsistencyService";

function withRetry<T>(
  fn: () => Promise<T>,
  label: string,
  maxRetries: number = 3
): Promise<T> {
  return retryWithBackoff(fn, label, { maxRetries });
}

async function withTimeout<T>(
  fn: () => Promise<T>,
  label: string,
  timeoutMs: number
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`[${label}] Exceeded max runtime of ${timeoutMs}ms`));
    }, timeoutMs);
    
    fn().then(
      (result) => { clearTimeout(timer); resolve(result); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

function alertCriticalFailure(jobName: string, error: Error): void {
  console.error(`[CRITICAL] Job "${jobName}" failed after all retries: ${error.message}`);
  console.error(`[CRITICAL] Stack: ${error.stack}`);
}

async function runWithConcurrency<T>(
  items: T[],
  fn: (item: T) => Promise<void>,
  concurrency: number
): Promise<void> {
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    await Promise.allSettled(batch.map(fn));
  }
}

let isProcessingQueue = false;
let isPublishing = false;
let isProcessingAnnouncements = false;
let isProcessingDigests = false;
let isProcessingRecommendations = false;

async function processNotificationQueue() {
  if (!isLeader()) return;
  if (isProcessingQueue) {
    console.log("[NotificationWorker] Skipping - already processing");
    return;
  }
  
  isProcessingQueue = true;
  try {
    console.log("[NotificationWorker] Starting queue processing...");

    const pendingNotifications = await withRetry(
      () => db
        .select()
        .from(notificationQueue)
        .where(
          and(
            eq(notificationQueue.status, "queued"),
            isNull(notificationQueue.sentAt),
            lte(
              sql`COALESCE(${notificationQueue.scheduledAt}, ${notificationQueue.createdAt})`,
              new Date()
            )
          )
        )
        .orderBy(notificationQueue.priority, notificationQueue.createdAt)
        .limit(100),
      "NotificationQueue:FetchPending"
    );

    console.log(`[NotificationWorker] Found ${pendingNotifications.length} notifications to process`);

    await runWithConcurrency(pendingNotifications, async (queueItem) => {
      if (!isLeader()) return;
      const [claimed] = await db.update(notificationQueue).set({ status: "processing" })
        .where(and(eq(notificationQueue.id, queueItem.id), eq(notificationQueue.status, "queued")))
        .returning({ id: notificationQueue.id });
      if (!claimed) return;
      try {
        const payload = queueItem.payload as any;
        const articleId = payload.articleId;
        
        const memoryType = queueItem.type === 'BreakingNews' ? 'breaking' :
                          queueItem.type === 'InterestMatch' ? 'interest' :
                          queueItem.type === 'BehaviorMatch' ? 'behavior' : 'general';
        
        if (articleId) {
          const wasSent = await notificationMemoryService.wasNotificationSent(
            queueItem.userId,
            articleId,
            memoryType
          );
          
          if (wasSent) {
            console.log(`[NotificationWorker] Skipping duplicate: ${queueItem.type} for user ${queueItem.userId.slice(0, 8)}...`);
            
            await db
              .update(notificationQueue)
              .set({
                sentAt: new Date(),
                status: "skipped",
                errorMessage: "Duplicate notification (memory layer)",
              })
              .where(eq(notificationQueue.id, queueItem.id));
            
            return;
          }
        }
        
        let title = "";
        let body = "";
        let deeplink = payload.deeplink || null;
        let recommendationReason: string | null = null;
        
        if (queueItem.type === "BreakingNews") {
          title = "عاجل";
          body = payload.articleTitle || "خبر عاجل جديد";
          deeplink = `/article/${payload.articleSlug || payload.articleId}`;
          recommendationReason = "breaking_news";
        } else if (queueItem.type === "InterestMatch") {
          title = "مقال جديد";
          body = payload.articleTitle || "مقال جديد في اهتماماتك";
          deeplink = `/article/${payload.articleSlug || payload.articleId}`;
          recommendationReason = payload.matchReason || "interest_match";
        } else if (queueItem.type === "BehaviorMatch") {
          title = "قد يعجبك";
          body = payload.articleTitle || "مقال مقترح بناءً على تفضيلاتك";
          deeplink = `/article/${payload.articleSlug || payload.articleId}`;
          recommendationReason = payload.matchReason || "behavior_match";
        } else if (queueItem.type === "LikedStoryUpdate") {
          title = "تحديث";
          body = payload.articleTitle || "تحديث على مقال أعجبك";
          deeplink = `/article/${payload.articleSlug || payload.articleId}`;
          recommendationReason = "story_update";
        } else if (queueItem.type === "MostReadTodayForYou") {
          title = "الأكثر قراءة";
          body = payload.articleTitle || "الأكثر قراءة اليوم في اهتماماتك";
          deeplink = `/article/${payload.articleSlug || payload.articleId}`;
          recommendationReason = "most_read";
        } else if (
          queueItem.type === "ReporterArticlePublished" ||
          queueItem.type === "ReporterArticleScheduled" ||
          queueItem.type === "OpinionAuthorArticleScheduled"
        ) {
          // إشعارات تحريرية يصوغ notificationEngine عنوانها/نصها مسبقًا
          // ويمرّرهما عبر الـ payload — نثق بهما بدل إعادة التركيب.
          title = payload.notificationTitle || "تحديث على مقالك";
          body = payload.notificationBody || payload.articleTitle || "";
          deeplink = payload.deeplink || (payload.articleId ? `/article/${payload.articleSlug || payload.articleId}` : "/");
          recommendationReason = null;
        } else if (payload.notificationTitle) {
          // أي نوع آخر يحمل عنوانًا منسّقًا مسبقًا — استخدمه بدل اعتباره مجهولًا.
          title = payload.notificationTitle;
          body = payload.notificationBody || payload.articleTitle || "";
          deeplink = payload.deeplink || "/";
        } else {
          title = "إشعار جديد";
          body = payload.articleTitle || "لديك إشعار جديد";
          deeplink = payload.deeplink || "/";
          console.warn(`[NotificationWorker] Unknown notification type: ${queueItem.type}`);
        }

        const [inboxNotification] = await db
          .insert(notificationsInbox)
          .values({
            userId: queueItem.userId,
            type: queueItem.type,
            title,
            body,
            deeplink,
            read: false,
            metadata: {
              articleId: payload.articleId,
              imageUrl: payload.imageUrl,
              categorySlug: payload.categorySlug,
              recommendationReason,
              scoreAtSend: payload.score,
            },
          })
          .returning();

        await db
          .update(notificationQueue)
          .set({
            sentAt: new Date(),
            status: "sent",
          })
          .where(eq(notificationQueue.id, queueItem.id));

        await db.insert(notificationMetrics).values({
          notificationId: inboxNotification.id,
          userId: queueItem.userId,
          type: queueItem.type,
          opened: false,
          clicked: false,
          dismissed: false,
        });
        
        if (articleId) {
          await notificationMemoryService.recordNotificationSent(
            queueItem.userId,
            articleId,
            memoryType
          );
        }
        
        await notificationAnalyticsService.recordNotificationSend(
          queueItem.userId,
          inboxNotification.id,
          queueItem.type,
          articleId || null,
          payload.score || null,
          recommendationReason
        );

        console.log(`[NotificationWorker] Delivered ${queueItem.type} to user ${queueItem.userId.slice(0, 8)}...`);
      } catch (error) {
        console.error(`[NotificationWorker] Error processing notification ${queueItem.id}:`, error);

        await db
          .update(notificationQueue)
          .set({
            sentAt: new Date(),
            status: "error",
            errorMessage: error instanceof Error ? error.message : "Unknown error",
          })
          .where(eq(notificationQueue.id, queueItem.id));
      }
    }, 5);

    console.log("[NotificationWorker] Queue processing completed");
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    alertCriticalFailure("processNotificationQueue", err);
  } finally {
    isProcessingQueue = false;
  }
}

async function cleanupOldNotifications() {
  if (!isLeader()) return;
  try {
    console.log("[NotificationWorker] Starting cleanup of old notifications...");

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const deletedQueue = await withRetry(
      () => db
        .delete(notificationQueue)
        .where(
          and(
            lte(notificationQueue.createdAt, thirtyDaysAgo),
            eq(notificationQueue.status, "sent")
          )
        ),
      "Cleanup:DeleteQueue"
    );

    const deletedInbox = await withRetry(
      () => db
        .delete(notificationsInbox)
        .where(
          and(
            lte(notificationsInbox.createdAt, thirtyDaysAgo),
            eq(notificationsInbox.read, true)
          )
        ),
      "Cleanup:DeleteInbox"
    );

    console.log(`[NotificationWorker] Cleanup completed. Deleted ${deletedQueue.rowCount || 0} queue items and ${deletedInbox.rowCount || 0} inbox items`);
    
    await runNotificationSystemCleanup();
    
  } catch (error) {
    console.error("[NotificationWorker] Error in cleanup:", error);
  }
}

async function publishScheduledArticles() {
  if (!isLeader()) return;
  if (isPublishing) {
    console.log("[ScheduledPublisher] Skipping - already publishing");
    return;
  }
  
  isPublishing = true;
  try {
    console.log("[ScheduledPublisher] Checking for scheduled articles...");

    const now = new Date();

    const scheduledArticles = await withRetry(
      () => db
        .select()
        .from(articles)
        .where(
          and(
            eq(articles.status, "scheduled"),
            lte(articles.scheduledAt, now)
          )
        )
        .limit(5),
      "ScheduledPublisher:FetchScheduled"
    );

    console.log(`[ScheduledPublisher] Found ${scheduledArticles.length} articles ready to publish`);

    for (const article of scheduledArticles) {
      await new Promise(resolve => setImmediate(resolve));
      if (!isLeader()) break;
      try {
        // A scheduled personal-bot operation must still be authorized at execution time.
        if (article.source === "bot" && article.sourceMetadata?.publisherUserId) {
          const { personalBotScheduledReleaseAllowed } = await import("./services/botPersonalScheduleService");
          if (!await personalBotScheduledReleaseAllowed(article)) {
            console.warn(`[ScheduledPublisher] personal authorization no longer valid for ${article.id}`);
            await stopUnauthorizedPersonalSchedule(article);
            continue;
          }
        }

        // كلمة محظورة أُضيفت بعد جدولة الخبر: يعود مسودة بانتظار رئيس التحرير.
        const { holdScheduledArticleIfBanned } = await import("./services/publishBannedWordsService");
        if (await holdScheduledArticleIfBanned(article)) continue;

        const publishTime = new Date();
        let clearedBreaking: ClearedBreakingArticle[] = [];
        const [published] = await db.transaction(async (tx) => {
          const rows = await tx
            .update(articles)
            .set({
              status: "published",
              publishedAt: publishTime,
              updatedAt: publishTime,
            })
            .where(and(eq(articles.id, article.id), eq(articles.status, "scheduled"),
              lte(articles.scheduledAt, publishTime), personalBotScheduledWriteCondition(article)))
            .returning({ id: articles.id });
          if (rows[0] && isBreakingNewsType(article.newsType)) {
            clearedBreaking = await clearOtherBreakingArticles(article.id, tx);
          }
          // خبر وكالة مجدول من «نشر سبق»: الخصم داخل المعاملة؛ بلا رصيد لا يُنشر.
          if (rows[0] && article.source === "bot") {
            await chargePersonalBotScheduledPublish(tx, article);
          }
          return rows;
        }).catch(async (error) => {
          if (!(error instanceof ScheduledPublishNoCreditsError)) throw error;
          console.warn(`[ScheduledPublisher] agency has no credits, schedule stopped for ${article.id}`);
          await stopUnauthorizedPersonalSchedule(article, "no_credits");
          return [];
        });
        if (!published) continue;
        if (clearedBreaking.length > 0) {
          invalidateClearedBreakingArticles(clearedBreaking, `scheduled-publish-breaking-clear:${article.id}`);
        }

        if (article.source === "bot" && article.sourceMetadata?.publisherUserId) {
          const { recordPersonalBotScheduledPublish } = await import("./services/botPersonalScheduleService");
          await recordPersonalBotScheduledPublish(article);
        }

        // Agency news: the scheduled publisher used to release it without
        // charging the package. The shared rule never charges an article twice,
        // so the personal-bot charge above can't double up. Never throws.
        if (article.publisherId) {
          const { deductPublisherCreditSafely } = await import("./services/publisherCreditService");
          await deductPublisherCreditSafely({
            authorUserId: article.authorId,
            articleId: article.id,
            actorId: article.submitterId ?? article.authorId,
          });
        }

        console.log(`[ScheduledPublisher] Published article: ${article.id} - ${article.title}`);
        scheduleTitleConsistencyCheck({ ...article, status: "published" });

        // Make the freshly-published article visible immediately on every pod + edge.
        try {
          invalidatePublishedContent({
            articleSlug: article.slug,
            isBreaking: article.newsType === 'breaking',
            reason: `scheduled-publish:${article.id}`,
          });
        } catch (err) {
          console.error(`[ScheduledPublisher] cache invalidation failed for ${article.id}:`, err);
        }

        // Live-toast for editors who happen to be online.
        try {
          broadcastArticlePublished({
            articleId: article.id,
            articleTitle: article.title,
            articleSlug: article.slug || null,
            publisherName: 'جدولة تلقائية',
            publishedAt: publishTime.toISOString(),
          });
        } catch (err) {
          console.error(`[ScheduledPublisher] broadcast failed for ${article.id}:`, err);
        }

        if (article.imageUrl && !article.thumbnailUrl) {
          (async () => {
            try {
              const { generateArticleThumbnail } = await import("./services/thumbnailService");
              const thumbnailUrl = await generateArticleThumbnail(article.id, article.imageUrl!);
              console.log(`[ScheduledPublisher] Thumbnail generated for article: ${article.id} - ${thumbnailUrl}`);
            } catch (err) {
              console.error(`[ScheduledPublisher] Failed to generate thumbnail for article ${article.id}:`, err);
            }
          })();
        }

        (async () => {
          const { matchAndLinkArticle } = await import("./storyMatcher");
          await matchAndLinkArticle(article.id);
          console.log(`[ScheduledPublisher] Linked article to story: ${article.id}`);
        })().catch(error => console.error(`[ScheduledPublisher] Error linking article to story ${article.id}:`, error));

        (async () => {
          const { sendArticleNotification } = await import("./notificationService");
          const notificationType = article.newsType === 'breaking' ? 'breaking' : 
                                   article.isFeatured ? 'featured' : 'published';
          await sendArticleNotification(article, notificationType);
          console.log(`[ScheduledPublisher] Sent ${notificationType} notifications for article: ${article.id}`);
        })().catch(error => console.error(`[ScheduledPublisher] Error sending notifications for article ${article.id}:`, error));

        (async () => {
          const { notifyReporterArticlePublished } = await import("./notificationEngine");
          await notifyReporterArticlePublished(article.id);
          console.log(`[ScheduledPublisher] Reporter in-app notification sent for article: ${article.id}`);
        })().catch(error => console.error(`[ScheduledPublisher] Error sending reporter notification for article ${article.id}:`, error));

        // Editorial APNs push to the author/reporter — the same pipeline
        // the PATCH endpoint uses for manual publishes. Submitter (CMS
        // operator) is not a recipient. Without this, scheduled articles
        // publish silently from the writer's perspective: their iOS
        // device never gets the "published" event (only the reader
        // broadcast + reporter email fire here).
        (async () => {
          const { notifyArticleStakeholders } = await import("./services/editorialNotifications");
          await notifyArticleStakeholders(
            {
              id: article.id,
              title: article.title,
              slug: article.slug,
              englishSlug: article.englishSlug || undefined,
              articleType: article.articleType,
              scheduledAt: article.scheduledAt,
              publishedAt: publishTime,
              authorId: article.authorId,
              reporterId: article.reporterId,
              submitterId: article.submitterId,
            },
            "published",
          );
          console.log(`[ScheduledPublisher] Editorial APNs push dispatched for article: ${article.id}`);
        })().catch(error => console.error(`[ScheduledPublisher] Error dispatching editorial push for article ${article.id}:`, error));

        (async () => {
          const { sendReporterPublishEmail } = await import("./services/editorAlerts");
          await sendReporterPublishEmail(article.id);
          console.log(`[ScheduledPublisher] Reporter email sent for article: ${article.id}`);
        })().catch(error => console.error(`[ScheduledPublisher] Error sending reporter email for article ${article.id}:`, error));

        // Opinion authors get their own "your column is now live" email
        // — the PATCH publish path sends this for opinion articles, but
        // the scheduled-publish cron used to skip it, so writers whose
        // opinion went out via auto-publish received nothing.
        if (article.articleType === "opinion" && article.authorId) {
          (async () => {
            const { sendOpinionAuthorPublishEmail } = await import("./services/editorAlerts");
            await sendOpinionAuthorPublishEmail(article.id);
            console.log(`[ScheduledPublisher] Opinion author email sent for article: ${article.id}`);
          })().catch(error => console.error(`[ScheduledPublisher] Error sending opinion-author email for article ${article.id}:`, error));
        }

        (async () => {
          const { sendEditorPublishAlert, getPublisherName } = await import("./services/editorAlerts");
          const publisherName = article.authorId 
            ? await getPublisherName(article.authorId) 
            : null;
          await sendEditorPublishAlert({
            id: article.id,
            title: article.title,
            slug: article.slug,
            englishSlug: article.englishSlug || undefined,
            authorName: publisherName || "جدولة تلقائية",
            publishedAt: new Date(),
          });
          console.log(`[ScheduledPublisher] Admin WhatsApp notification sent for article: ${article.id}`);
        })().catch(error => console.error(`[ScheduledPublisher] Error sending WhatsApp notification for article ${article.id}:`, error));

        try {
          const { logActivity } = await import("./rbac");
          await logActivity({
            userId: article.source === "bot" ? article.sourceMetadata?.publisherUserId ?? article.authorId : article.authorId,
            action: 'ArticlePublished',
            entityType: 'Article',
            entityId: article.id,
          });
        } catch (error) {
          console.error(`[ScheduledPublisher] Error logging activity for article ${article.id}:`, error);
        }

      } catch (error) {
        console.error(`[ScheduledPublisher] Error publishing article ${article.id}:`, error);
      }
    }

    if (scheduledArticles.length > 0) {
      console.log(`[ScheduledPublisher] Successfully published ${scheduledArticles.length} scheduled articles`);
    }

    // مواد الإنجليزية المجدولة عبر البوت فقط. استعلام articles أعلاه لا يتغير.
    try {
      const { publishDueScheduledEnBotArticles } = await import("./services/enBotDraftsService");
      const publishedEn = await publishDueScheduledEnBotArticles(now);
      if (publishedEn > 0) {
        console.log(`[ScheduledPublisher] Published ${publishedEn} scheduled English bot articles`);
      }
    } catch (error) {
      console.error("[ScheduledPublisher] English bot schedule failed:", error);
    }
    // مواد الإنجليزية المجدولة من لوحة /en/dashboard (غير البوت).
    try {
      const { publishDueScheduledEnDashboardArticles } = await import("./services/enScheduledPublishService");
      const publishedEnDashboard = await publishDueScheduledEnDashboardArticles(now);
      if (publishedEnDashboard > 0) {
        console.log(`[ScheduledPublisher] Published ${publishedEnDashboard} scheduled English dashboard articles`);
      }
    } catch (error) {
      console.error("[ScheduledPublisher] English dashboard schedule failed:", error);
    }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    alertCriticalFailure("publishScheduledArticles", err);
  } finally {
    isPublishing = false;
  }
}

async function processDailyDigestsWorker() {
  if (!isLeader()) return;
  if (isProcessingDigests) {
    console.log("[DigestWorker] Skipping - already processing");
    return;
  }
  
  isProcessingDigests = true;
  try {
    const { processDailyDigests } = await import('./digestService');
    await processDailyDigests();
  } catch (error) {
    console.error("[DigestWorker] Error processing daily digests:", error);
  } finally {
    isProcessingDigests = false;
  }
}

async function processRecommendationsWorker() {
  if (!isLeader()) return;
  if (isProcessingRecommendations) {
    console.log("[REC WORKER] Skipping - already processing");
    return;
  }
  
  isProcessingRecommendations = true;
  try {
    console.log("[REC WORKER] Starting recommendation processing...");
    
    const { userEvents } = await import('@shared/schema');
    const { processUserRecommendations } = await import('./recommendationNotificationService');
    
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    
    const activeUsers = await db
      .selectDistinct({ userId: userEvents.userId })
      .from(userEvents)
      .where(sql`${userEvents.createdAt} > ${oneDayAgo}`)
      .limit(50);
    
    console.log(`[REC WORKER] Found ${activeUsers.length} active users`);
    
    let processed = 0;
    let successful = 0;
    
    await runWithConcurrency(activeUsers, async ({ userId }) => {
      try {
        await processUserRecommendations(userId);
        successful++;
      } catch (error) {
        console.error(`[REC WORKER] Error for user ${userId}:`, error);
      }
      processed++;
    }, 5);
    
    console.log(`[REC WORKER] Processed ${processed} users, ${successful} successful`);
  } catch (error) {
    console.error("[REC WORKER] Error in recommendation processing:", error);
  } finally {
    isProcessingRecommendations = false;
  }
}

async function processScheduledAnnouncements() {
  if (!isLeader()) return;
  if (isProcessingAnnouncements) {
    console.log("[AnnouncementScheduler] Skipping - already processing");
    return;
  }
  
  isProcessingAnnouncements = true;
  try {
    await storage.processScheduledAnnouncements();
  } catch (error) {
    console.error("[AnnouncementScheduler] Error processing scheduled announcements:", error);
  } finally {
    isProcessingAnnouncements = false;
  }
}

let notificationWorkerStarted = false;
export function startNotificationWorker() {
  if (notificationWorkerStarted) return;
  notificationWorkerStarted = true;
  try {
    console.log("[NotificationWorker] Starting notification worker...");

    const scheduledTasks: ScheduledTask[] = [];

    scheduledTasks.push(
      cron.schedule("0,5,10,15,20,25,30,35,40,45,50,55 * * * *", () => {
        return withTimeout(() => processNotificationQueue(), "NotificationQueue", 120000).catch(error => {
          console.error("[NotificationWorker] Cron job error:", error);
        });
      })
    );

    scheduledTasks.push(
      cron.schedule("0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,48,50,52,54,56,58 * * * *", () => {
        return withTimeout(() => publishScheduledArticles(), "ScheduledPublisher", 180000).catch(error => {
          console.error("[ScheduledPublisher] Cron job error:", error);
        });
      })
    );

    scheduledTasks.push(
      cron.schedule("0 3 * * *", () => {
        return withTimeout(() => cleanupOldNotifications(), "Cleanup", 300000).catch(error => {
          console.error("[NotificationWorker] Cleanup cron job error:", error);
        });
      })
    );

    scheduledTasks.push(
      cron.schedule("5 * * * *", () => {
        return withTimeout(() => processDailyDigestsWorker(), "DailyDigests", 300000).catch(error => {
          console.error("[DigestWorker] Cron job error:", error);
        });
      })
    );

    scheduledTasks.push(
      cron.schedule("30 */2 * * *", () => {
        return withTimeout(() => processRecommendationsWorker(), "Recommendations", 300000).catch(error => {
          console.error("[REC WORKER] Cron job error:", error);
        });
      })
    );

    scheduledTasks.push(
      cron.schedule("2,5,8,11,14,17,20,23,26,29,32,35,38,41,44,47,50,53,56,59 * * * *", () => {
        return withTimeout(() => processScheduledAnnouncements(), "AnnouncementScheduler", 120000).catch(error => {
          console.error("[AnnouncementScheduler] Cron job error:", error);
        });
      })
    );

    console.log("[NotificationWorker] Notification worker started successfully");
    console.log("[ScheduledPublisher] Scheduled article publisher started successfully");
    console.log("[DigestWorker] Daily digest worker started successfully");
    console.log("[REC WORKER] Smart recommendation worker started successfully");
    console.log("[AnnouncementScheduler] Announcement scheduler started successfully");
    
    processNotificationQueue().catch(error => {
      console.error("[NotificationWorker] Initial processing error:", error);
    });

    publishScheduledArticles().catch(error => {
      console.error("[ScheduledPublisher] Initial publishing check error:", error);
    });

    processScheduledAnnouncements().catch(error => {
      console.error("[AnnouncementScheduler] Initial scheduling check error:", error);
    });

    function shutdownWorkers() {
      console.log("[NotificationWorker] Graceful shutdown initiated...");
      for (const task of scheduledTasks) {
        task.stop();
      }
      console.log("[NotificationWorker] All scheduled tasks stopped");
    }

    process.on("SIGTERM", shutdownWorkers);
    process.on("SIGINT", shutdownWorkers);
  } catch (error) {
    console.error("[NotificationWorker] Failed to start notification worker:", error);
    throw error;
  }
}
