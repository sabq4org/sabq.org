// مراجعة مادة الوكالة: النسخة السابقة والحضور المؤقت للمراجعين.
//
// لا توجد كتابة قاعدة بيانات هنا. المادة تُثبت أولًا عبر join مع publishers،
// والحضور لكل مستخدم في مفتاح Redis مستقل ذي TTL، مع ذاكرة محلية احتياطية
// للتطوير أو انقطاع Redis. لا يوجد قفل؛ فكل مستخدم يملك مفتاحًا مستقلًا.

import { and, desc, eq } from "drizzle-orm";
import { db } from "../db";
import { getRedisClient } from "../redis";
import { articleVersions, articles, publishers, users } from "@shared/schema";
import {
  selectPreviousPublisherReviewVersion,
  type StaffPublisherReview,
  type StaffPublisherReviewPrevious,
  type StaffPublisherReviewer,
  type StaffPublisherReviewVersionRow,
} from "@shared/staffPublisherReview";
import { StaffPublishersError } from "./staffPublishersService";

export const PUBLISHER_REVIEW_PRESENCE_TTL_MS = 110_000;
export const PUBLISHER_REVIEW_PRESENCE_TTL_SECONDS = Math.ceil(PUBLISHER_REVIEW_PRESENCE_TTL_MS / 1000);
const PRESENCE_KEY_PREFIX = "staff-publisher-review:presence:v1:";
const PRESENCE_INDEX_PREFIX = "staff-publisher-review:index:v1:";
const MAX_PRESENCE_ROWS = 100;

interface StoredPresence {
  articleId: string;
  userId: string;
  name: string;
  updatedAt: number;
}

const memoryPresence = new Map<string, StoredPresence>();
let warnedRedisFallback = false;

function reviewError(message = "المادة غير موجودة أو ليست لوكالة"): StaffPublishersError {
  return new StaffPublishersError(404, "not_found", message);
}

function presenceKey(articleId: string, userId: string): string {
  return `${PRESENCE_KEY_PREFIX}${encodeURIComponent(articleId)}:${encodeURIComponent(userId)}`;
}

function presenceIndexKey(articleId: string): string {
  return `${PRESENCE_INDEX_PREFIX}${encodeURIComponent(articleId)}`;
}

function displayName(firstName: string | null, lastName: string | null): string {
  return [firstName, lastName].filter((part): part is string => typeof part === "string" && part.trim().length > 0).join(" ").trim() || "عضو فريق";
}

function pruneMemory(now = Date.now()): void {
  for (const [key, entry] of memoryPresence) {
    if (entry.updatedAt + PUBLISHER_REVIEW_PRESENCE_TTL_MS <= now) memoryPresence.delete(key);
  }
  while (memoryPresence.size > MAX_PRESENCE_ROWS * 20) {
    const oldest = memoryPresence.keys().next().value;
    if (!oldest) break;
    memoryPresence.delete(oldest);
  }
}

function remember(entry: StoredPresence): void {
  pruneMemory();
  memoryPresence.set(presenceKey(entry.articleId, entry.userId), entry);
}

function listMemory(articleId: string): StoredPresence[] {
  pruneMemory();
  return [...memoryPresence.values()]
    .filter((entry) => entry.articleId === articleId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_PRESENCE_ROWS);
}

function parsedRedisPresence(raw: string | null, articleId: string): StoredPresence | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredPresence>;
    if (
      value.articleId !== articleId
      || typeof value.userId !== "string"
      || typeof value.name !== "string"
      || typeof value.updatedAt !== "number"
      || value.updatedAt + PUBLISHER_REVIEW_PRESENCE_TTL_MS <= Date.now()
    ) return null;
    return value as StoredPresence;
  } catch {
    return null;
  }
}

async function listPresence(articleId: string): Promise<StoredPresence[]> {
  const redis = getRedisClient();
  if (!redis) return listMemory(articleId);

  try {
    // الفهرس معروف لكل مادة؛ لا نعمل SCAN عامًا أو حتى SCAN بنمط لكل طلب.
    const userIds = await redis.smembers(presenceIndexKey(articleId));
    if (!userIds.length) return [];
    const keys = userIds.slice(0, MAX_PRESENCE_ROWS * 10).map((userId) => presenceKey(articleId, userId));
    const raws = await redis.mget(keys);
    return raws
      .map((raw) => parsedRedisPresence(raw, articleId))
      .filter((entry): entry is StoredPresence => entry !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_PRESENCE_ROWS);
  } catch (error) {
    if (!warnedRedisFallback) {
      warnedRedisFallback = true;
      console.warn("[StaffPublisherReview] Redis presence unavailable; using local fallback", error instanceof Error ? error.message : "unknown error");
    }
    return listMemory(articleId);
  }
}

async function writePresence(entry: StoredPresence): Promise<void> {
  remember(entry);
  const redis = getRedisClient();
  if (!redis) return;
  try {
    await redis.sadd(presenceIndexKey(entry.articleId), entry.userId);
    await redis.expire(presenceIndexKey(entry.articleId), PUBLISHER_REVIEW_PRESENCE_TTL_SECONDS);
    await redis.set(presenceKey(entry.articleId, entry.userId), JSON.stringify(entry), {
      expiration: { type: "EX", value: PUBLISHER_REVIEW_PRESENCE_TTL_SECONDS },
    });
  } catch (error) {
    if (!warnedRedisFallback) {
      warnedRedisFallback = true;
      console.warn("[StaffPublisherReview] Redis presence write failed; using local fallback", error instanceof Error ? error.message : "unknown error");
    }
  }
}

async function removePresence(articleId: string, userId: string): Promise<void> {
  memoryPresence.delete(presenceKey(articleId, userId));
  const redis = getRedisClient();
  if (!redis) return;
  try {
    await redis.del(presenceKey(articleId, userId));
  } catch (error) {
    if (!warnedRedisFallback) {
      warnedRedisFallback = true;
      console.warn("[StaffPublisherReview] Redis presence removal failed; using local fallback", error instanceof Error ? error.message : "unknown error");
    }
  }
}

async function loadPublisherReviewArticle(articleId: string): Promise<{
  id: string;
  publisherId: string;
  title: string;
  content: string;
  publisherReviewedAt: Date | null;
  publisherReviewNotes: string | null;
}> {
  const [row] = await db
    .select({
      id: articles.id,
      publisherId: articles.publisherId,
      title: articles.title,
      content: articles.content,
      publisherReviewedAt: articles.publisherReviewedAt,
      publisherReviewNotes: articles.publisherReviewNotes,
    })
    .from(articles)
    .innerJoin(publishers, eq(articles.publisherId, publishers.id))
    .where(eq(articles.id, articleId))
    .limit(1);
  if (!row?.publisherId) throw reviewError();
  return {
    id: row.id,
    publisherId: row.publisherId,
    title: row.title ?? "",
    content: row.content ?? "",
    publisherReviewedAt: row.publisherReviewedAt,
    publisherReviewNotes: row.publisherReviewNotes,
  };
}

async function loadReviewers(articleId: string): Promise<StaffPublisherReviewer[]> {
  const rows = await listPresence(articleId);
  if (!rows.length) return [];
  return rows.map(({ userId, name }) => ({ id: userId, name }));
}

export async function getPublisherReview(articleId: string): Promise<StaffPublisherReview> {
  const article = await loadPublisherReviewArticle(articleId);
  const versions = await db
    .select({
      snapshot: articleVersions.snapshot,
      createdAt: articleVersions.createdAt,
      versionNumber: articleVersions.versionNumber,
    })
    .from(articleVersions)
    .where(eq(articleVersions.articleId, article.id))
    .orderBy(desc(articleVersions.versionNumber))
    .limit(12);

  const previous: StaffPublisherReviewPrevious | null = selectPreviousPublisherReviewVersion(
    versions as StaffPublisherReviewVersionRow[],
    { title: article.title, content: article.content },
    { reviewedAt: article.publisherReviewedAt, notes: article.publisherReviewNotes },
  );
  return { previous, reviewers: await loadReviewers(article.id) };
}

export async function setPublisherPresence(
  articleId: string,
  userId: string,
  active: boolean,
): Promise<{ reviewers: StaffPublisherReviewer[] }> {
  const article = await loadPublisherReviewArticle(articleId);

  if (active) {
    const [user] = await db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.status, "active")))
      .limit(1);
    // لا نؤكد وجود مستخدم خارج نطاق الجلسة، ولا نضع اسمه في الحضور عند غيابه.
    if (!user) throw reviewError("المستخدم غير موجود");
    await writePresence({
      articleId: article.id,
      userId: user.id,
      name: displayName(user.firstName, user.lastName),
      updatedAt: Date.now(),
    });
  } else {
    await removePresence(article.id, userId);
  }

  return { reviewers: await loadReviewers(article.id) };
}

/** للاختبارات المحلية فقط؛ لا يُستدعى من مسار HTTP. */
export function clearPublisherPresenceMemoryForTests(): void {
  memoryPresence.clear();
  warnedRedisFallback = false;
}
