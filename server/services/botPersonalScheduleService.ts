import { articles, botPublisherTokens } from "@shared/schema";
import { SABQ_NEWSPAPER_ACCOUNT_ID } from "@shared/sabqNewspaper";
import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { authenticateScheduledPublisherTokenId } from "./botPublisherTokenService";
import { assertCanChoosePublisher } from "./publisherOnBehalfService";
import { chargePublishInTx, deductPublisherCreditSafely, PUBLISHER_NO_CREDITS_MESSAGE, type CreditTx } from "./publisherCreditService";
import { logArticleEvent } from "./articleEventsService";
import { logActivity } from "../rbac";

type ScheduledArticle = Pick<
  typeof articles.$inferSelect,
  "id" | "title" | "sourceMetadata" | "publisherId" | "articleType" | "authorId" | "reporterId"
>;

/** Revocation, account suspension and permission changes also stop pending schedules. */
export async function personalBotScheduledReleaseAllowed(article: ScheduledArticle): Promise<boolean> {
  const owner = article.sourceMetadata?.publisherUserId;
  const tokenId = article.sourceMetadata?.publisherTokenId;
  if (!owner || !tokenId) return false;
  const principal = await authenticateScheduledPublisherTokenId(tokenId, "ar");
  if (!principal || principal.userId !== owner || !principal.capabilities.includes("publish")) return false;
  if ((principal.publisherId ?? null) !== article.publisherId) {
    // محرر سبق ختم الخبر لناشر اختاره: يبقى مسموحًا له وصالحًا عند الموعد.
    if (principal.publisherId || !article.publisherId) return false;
    if (article.sourceMetadata?.onBehalfPublisherId !== article.publisherId) return false;
    if (!(await assertCanChoosePublisher(principal.userId, article.publisherId)).ok) return false;
  }
  if (article.articleType !== "news") return false;
  if ((article.reporterId || article.authorId) !== SABQ_NEWSPAPER_ACCOUNT_ID) return false;
  // Personal bot news uses the server-owned newspaper byline. Its execution
  // gate remains token/permission/ownership based; professional media-license
  // enforcement stays on human/editorial channels.
  return true;
}

/** Called only after the atomic scheduled -> published transition succeeds. */
export async function recordPersonalBotScheduledPublish(article: ScheduledArticle): Promise<void> {
  const actorId = article.sourceMetadata!.publisherUserId!;
  const metadata = { channel: "bot-drafts-api", scheduled: true, tokenId: article.sourceMetadata!.publisherTokenId };
  await Promise.allSettled([
    logArticleEvent({ articleId: article.id, eventType: "published", actorId, summary: "نشر مجدول عبر تطبيق نشر سبق", metadata }),
    logActivity({ userId: actorId, action: "published", entityType: "article", entityId: article.id, newValue: { title: article.title, status: "published" }, metadata }),
    ...(article.sourceMetadata?.publisherOwnerUserId ? [deductPublisherCreditSafely({
      authorUserId: article.sourceMetadata.publisherOwnerUserId, articleId: article.id, actorId,
    })] : []),
  ]).then((results) => {
    for (const result of results) if (result.status === "rejected") console.error("[BotDrafts] scheduled publication side effect failed");
  });
}


/** Check revocation/expiry again in the very SQL statement that publishes. */
export function personalBotScheduledWriteCondition(article: ScheduledArticle): SQL | undefined {
  const metadata = article.sourceMetadata;
  const owner = metadata?.publisherUserId;
  if (!owner) return undefined;

  // Keep the final UPDATE scoped to the same personal-news contract checked
  // above. This closes the race where ownership, byline, or article type
  // changes after authorization but before the scheduled -> published write.
  const publisherCondition = article.publisherId === null
    ? isNull(articles.publisherId)
    : eq(articles.publisherId, article.publisherId);
  const newspaperBylineCondition = or(
    eq(articles.reporterId, SABQ_NEWSPAPER_ACCOUNT_ID),
    and(isNull(articles.reporterId), eq(articles.authorId, SABQ_NEWSPAPER_ACCOUNT_ID)),
  );
  return and(
    eq(articles.source, "bot"),
    sql`${articles.sourceMetadata}->>'publisherUserId' = ${owner}`,
    sql`${articles.sourceMetadata}->>'publisherTokenId' = ${metadata.publisherTokenId ?? ""}`,
    publisherCondition,
    eq(articles.articleType, "news"),
    newspaperBylineCondition,
    sql`exists (
      select 1 from ${botPublisherTokens}
      where ${botPublisherTokens.id} = ${metadata.publisherTokenId ?? ""}
        and ${botPublisherTokens.userId} = ${owner}
        and ${botPublisherTokens.revokedAt} is null
        and ${botPublisherTokens.expiresAt} > now()
    )`,
  );
}

/** A permanently rejected schedule returns to draft, preventing worker starvation. */
export async function stopUnauthorizedPersonalSchedule(
  article: typeof articles.$inferSelect,
  cause: "authorization" | "no_credits" = "authorization",
): Promise<void> {
  const now = new Date();
  const reason = cause === "no_credits"
    ? `أوقفت الجدولة وأعيدت المادة مسودة: ${PUBLISHER_NO_CREDITS_MESSAGE}`
    : "أوقفت الجدولة وأعيدت المادة مسودة لأن اعتماد المستخدم أو صلاحية النشر لم تعد صالحة. أعد الربط واعتماد الموعد بعد تصحيح الصلاحية.";
  const [changed] = await db.update(articles).set({
    status: "draft", scheduledAt: null, updatedAt: now,
    sourceMetadata: { ...article.sourceMetadata!, scheduleFailure: { at: now.toISOString(), reason } },
  }).where(and(eq(articles.id, article.id), eq(articles.status, "scheduled"), eq(articles.updatedAt, article.updatedAt))).returning({ id: articles.id });
  if (!changed) return;
  await Promise.allSettled([
    logArticleEvent({ articleId: article.id, eventType: "unpublished", actorId: article.sourceMetadata!.publisherUserId!, summary: reason, metadata: { channel: "bot-drafts-api", reason: cause === "no_credits" ? "schedule_no_credits" : "schedule_authorization_lost" } }),
    logActivity({ userId: article.sourceMetadata!.publisherUserId!, action: "bot_schedule_stopped", entityType: "article", entityId: article.id, newValue: { status: "draft", reason } }),
  ]);
}

/** Thrown inside the scheduled-publish transaction so the release rolls back. */
export class ScheduledPublishNoCreditsError extends Error {
  constructor() {
    super("NO_CREDITS");
    this.name = "ScheduledPublishNoCreditsError";
  }
}

/**
 * Agency news scheduled from «نشر سبق»: charge inside the transaction that
 * releases it, exactly like an immediate publish. No usable package → throw so
 * the article stays unpublished; the caller then returns it to draft.
 */
export async function chargePersonalBotScheduledPublish(
  tx: CreditTx,
  article: Pick<ScheduledArticle, "id" | "title" | "sourceMetadata" | "publisherId">,
): Promise<void> {
  if (!article.publisherId || !article.sourceMetadata?.publisherUserId) return;
  const charge = await chargePublishInTx(tx, {
    publisherId: article.publisherId,
    articleId: article.id,
    performedBy: article.sourceMetadata.publisherUserId,
    note: article.title,
  });
  if (charge === "no_credits") throw new ScheduledPublishNoCreditsError();
}
