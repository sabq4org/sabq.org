// «التغريدة المفردة» من لوحة الوكالة: تغريدة على حساب سبق في X لا ترتبط
// بخبر منشور. يفعّلها فريق سبق لكل وكالة على حدة (مغلق / بموافقة / فوري)،
// مستقلة عن إعداد تغريدات الأخبار. تمر بمسار النشر الاجتماعي نفسه
// (articleId فارغ + publisherId)، ولا تُخصم من باقة الأخبار.
// متجر الناشرين (12-21): من اشترى «تغريدات مفردة» تُفتح له بموافقة سبق، وتُخصم
// من رصيدها إلا إذا كانت باقة أخباره السارية مفتوحة. الإعداد اليدوي يبقى كما هو بلا عدّ.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db";
import { socialPosts, type Publisher, type SocialPost } from "@shared/schema";
import {
  assertValidScheduleTime,
  claimPostForImmediatePublish,
  createDraftPost,
  getConnectedAccount,
  publishClaimedPost,
  schedulePost,
  SocialPublishValidationError,
  updateEditablePost,
} from "./socialPublishing/socialPublishingService";
import { activeSocialTransport } from "./socialPublishing/publerApiClient";
import { notifyAdmins } from "./publisherPortalService";
import { chargeStoreTweet, effectiveFreeTweetAccess, isStorePaidTweet, linkTweetChargeToPost, refundStoreTweet } from "./publisherStoreService";
import { notifyStaffDeskOfSocialProposal } from "./staffAppPushService";
import { clipDeskAlertExcerpt } from "./deskBotAlerts";
import {
  allowedAgencyActions,
  riyadhTime,
  sendAgencySocialAlerts,
  type AgencySocialAction,
  type AgencySocialMode,
} from "./publisherSocialService";

export type FreeTweetMedia = "none" | "images" | "video";

/** إعداد التغريدات المفردة للوكالة. أي قيمة غير معروفة = مغلق. */
export function agencyFreeTweetMode(publisher: Pick<Publisher, "freeTweetMode">): AgencySocialMode {
  const mode = publisher.freeTweetMode;
  return mode === "approval" || mode === "direct" ? mode : "off";
}

/** رابط اختياري في التغريدة: http(s) فقط. */
export function normalizeFreeTweetLink(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SocialPublishValidationError("الرابط غير صحيح، اكتبوه كاملًا يبدأ بـ https://");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new SocialPublishValidationError("الرابط يجب أن يبدأ بـ https://");
  }
  return url.toString();
}

export function freeTweetMediaFields(media: FreeTweetMedia, urls: string[]) {
  const clean = urls.map((u) => u.trim()).filter(Boolean);
  if (media === "images") return { mediaKind: "image" as const, mediaUrls: clean };
  if (media === "video") return { mediaKind: "video" as const, mediaUrls: clean };
  return { mediaKind: "none" as const, mediaUrls: [] as string[] };
}

function toFreeTweetView(post: SocialPost) {
  return {
    id: post.id,
    status: post.status,
    text: post.text,
    linkUrl: post.linkUrl ?? null,
    mediaKind: post.mediaKind,
    mediaUrls: Array.isArray(post.mediaUrls) ? post.mediaUrls : [],
    requestedAt: post.requestedAt,
    scheduledAt: post.scheduledAt,
  };
}

/** تغريدة مفردة لهذه الوكالة ما زالت قابلة للتعديل (بانتظار الموافقة أو فشلت). */
async function loadEditableFreeTweet(publisher: Publisher, postId: string) {
  const [post] = await db
    .select()
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.id, postId),
        eq(socialPosts.publisherId, publisher.id),
        isNull(socialPosts.articleId),
        inArray(socialPosts.status, ["draft", "failed"]),
      ),
    )
    .limit(1);
  return post ?? null;
}

/** الوضع الفعلي: الإعداد اليدوي، أو رصيد المتجر (بموافقة سبق). */
/**
 * أهلية التغريدة المفردة. تعديل تغريدة دُفعت من رصيد المتجر يبقى مسموحًا
 * (بانتظار الموافقة) حتى لو نفد الرصيد بعد خصمها؛ الإنشاء الجديد يتبع الرصيد.
 */
async function freeTweetAccessFor(publisher: Publisher, postId?: string | null) {
  const access = await effectiveFreeTweetAccess(publisher);
  if (access.mode === "off" && postId && (await isStorePaidTweet(publisher.id, postId))) {
    return { ...access, mode: "approval" as const, source: "store" as const };
  }
  return access;
}

export async function agencyFreeTweetModeEffective(publisher: Publisher): Promise<AgencySocialMode> {
  return (await effectiveFreeTweetAccess(publisher)).mode;
}

export async function getAgencyFreeTweetStatus(publisher: Publisher, postId?: string | null) {
  const access = await freeTweetAccessFor(publisher, postId);
  const mode = access.mode;
  const account = await getConnectedAccount("x");
  const post = postId ? await loadEditableFreeTweet(publisher, postId) : null;
  if (postId && !post) throw new SocialPublishValidationError("التغريدة غير موجودة أو لم تعد قابلة للتعديل", 404);
  return {
    mode,
    allowedActions: allowedAgencyActions(mode),
    accountConnected: Boolean(account && account.status === "connected"),
    accountHandle: account?.handle || "sabqorg",
    agencyName: publisher.agencyName,
    videoSupported: activeSocialTransport() === "publer",
    post: post ? toFreeTweetView(post) : null,
    // رصيد المتجر: metered = تُخصم كل تغريدة جديدة، remaining = الباقي (null = لا باقة متجر)
    store: { source: access.source, metered: access.metered, remaining: access.remaining },
  };
}

export interface FreeTweetInput {
  text: string;
  linkUrl: string | null;
  media: FreeTweetMedia;
  mediaUrls: string[];
  requestedAt: Date | null;
  action: AgencySocialAction;
}

export type FreeTweetOutcome = "submitted" | "updated" | "published" | "scheduled";

/**
 * إنشاء تغريدة مفردة أو تعديل واحدة بانتظار الموافقة، ثم إرسالها للموافقة
 * أو نشرها/جدولتها حسب إعداد الوكالة.
 */
export async function saveAgencyFreeTweet(
  publisher: Publisher,
  userId: string,
  input: FreeTweetInput,
  postId: string | null = null,
  now = new Date(),
): Promise<{ outcome: FreeTweetOutcome; post: SocialPost }> {
  const access = await freeTweetAccessFor(publisher, postId);
  const mode = access.mode;
  if (mode === "off") throw new SocialPublishValidationError("التغريدات المفردة غير مفعّلة لوكالتكم. اطلبوها من «المتجر».", 403);
  if (!allowedAgencyActions(mode).includes(input.action)) {
    throw new SocialPublishValidationError(
      mode === "approval" ? "التغريدات المفردة لوكالتكم تُرسل لموافقة فريق سبق" : "إجراء غير متاح",
      403,
    );
  }
  if (input.media === "video" && activeSocialTransport() !== "publer") {
    throw new SocialPublishValidationError("نشر الفيديو غير متاح حاليًا");
  }
  if (input.media !== "none" && input.mediaUrls.every((u) => !u.trim())) {
    throw new SocialPublishValidationError(input.media === "video" ? "ارفعوا الفيديو أولًا" : "ارفعوا صورة واحدة على الأقل");
  }
  const requestedAt = input.requestedAt;
  if (input.action === "schedule" && !requestedAt) throw new SocialPublishValidationError("اختر موعد النشر");
  if (requestedAt) assertValidScheduleTime(requestedAt);

  const text = input.text.trim();
  const linkUrl = normalizeFreeTweetLink(input.linkUrl);
  const media = freeTweetMediaFields(input.media, input.mediaUrls);
  const askedAt = input.action === "submit" ? requestedAt : null;

  let post: SocialPost;
  const pending = postId ? await loadEditableFreeTweet(publisher, postId) : null;
  if (postId && !pending) throw new SocialPublishValidationError("التغريدة غير موجودة أو دخلت مرحلة النشر", 409);
  if (pending) {
    await updateEditablePost(pending.id, {
      text,
      includeLink: Boolean(linkUrl),
      linkUrl,
      imageSource: "none",
      imageUrl: null,
      ...media,
    }, ["draft", "failed"]);
    const [updated] = await db
      .update(socialPosts)
      .set({ requestedAt: askedAt, updatedAt: new Date() })
      .where(and(eq(socialPosts.id, pending.id), inArray(socialPosts.status, ["draft", "failed"])))
      .returning();
    if (!updated) throw new SocialPublishValidationError("تعذر التعديل، التغريدة دخلت مرحلة النشر", 409);
    post = updated;
  } else {
    // رصيد المتجر: نخصم قبل الإنشاء، ونعيده إن فشل الإنشاء.
    const charge = access.metered ? await chargeStoreTweet(publisher.id, userId, now) : null;
    if (access.metered && !charge) {
      throw new SocialPublishValidationError("انتهى رصيد التغريدات المفردة. اطلبوا رصيدًا من «المتجر».", 402);
    }
    try {
      post = await createDraftPost({
        articleId: null,
        text,
        textSource: "custom",
        includeLink: Boolean(linkUrl),
        linkUrl,
        imageSource: "none",
        imageUrl: null,
        ...media,
        createdByUserId: userId,
        publisherId: publisher.id,
        requestedAt: askedAt,
      });
    } catch (err) {
      if (charge) await refundStoreTweet({ logId: charge.logId }, userId).catch(() => undefined);
      throw err;
    }
    if (charge) await linkTweetChargeToPost(charge.logId, post.id);
  }

  const alert = (headline: string) =>
    sendAgencySocialAlerts({ publisher, postId: post.id, text, articleTitle: null, articleUrl: linkUrl, headline, now });

  if (input.action === "publish_now") {
    const claimed = await claimPostForImmediatePublish(post.id);
    if (!claimed) throw new SocialPublishValidationError("التغريدة قيد النشر بالفعل", 409);
    const result = await publishClaimedPost(claimed, userId);
    if (result.status !== "published") {
      throw new SocialPublishValidationError(result.lastError || "تعذر النشر، حاولوا مرة أخرى", 502);
    }
    alert("🐦 وكالة نشرت تغريدة مفردة على حساب سبق");
    return { outcome: "published", post: result };
  }
  if (input.action === "schedule") {
    const scheduled = await schedulePost(post.id, requestedAt!, { actorUserId: userId });
    alert(`🗓️ وكالة جدولت تغريدة مفردة على حساب سبق (${riyadhTime(requestedAt!)})`);
    return { outcome: "scheduled", post: scheduled };
  }

  if (!pending) {
    const when = askedAt ? `تطلب النشر ${riyadhTime(askedAt)}` : "تطلب النشر بعد الموافقة";
    await notifyAdmins({
      title: `تغريدة مفردة من ${publisher.agencyName}`,
      body: `«${clipDeskAlertExcerpt(text, 120)}» · ${when}`,
      deeplink: "/dashboard/social-publishing?filter=agency",
    });
    alert(`🐦 تغريدة مفردة من وكالة بانتظار موافقتك${askedAt ? ` (موعد مطلوب: ${riyadhTime(askedAt)})` : ""}`);
  }
  try {
    await notifyStaffDeskOfSocialProposal({
      postId: post.id,
      proposalKind: "agency",
      senderName: publisher.agencyName,
      articleTitle: "",
      text,
      isUpdate: Boolean(pending),
      excludeUserId: userId,
      titleOverride: `تغريدة مفردة من وكالة: ${publisher.agencyName}`,
    });
  } catch (pushErr) {
    console.error("[Agency Free Tweet] staff app push failed:", pushErr);
  }
  return { outcome: pending ? "updated" : "submitted", post };
}
