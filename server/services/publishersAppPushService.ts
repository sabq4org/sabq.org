// إشعارات تطبيق «ناشرو سبق» (com.sabq.publishers) — 2026-12-05.
// كل دقيقة على القائد: أخبار الوكالات المنشورة حديثًا (بتعميد سبق أو مباشرة)
// وما دخل طابور قرارات سبق (خبر، تغريدة، طلب، تجديد، انضمام). يصل كل حدث مرة
// واحدة لكل عضو لديه جهاز «ناشرو سبق» وصلاحية القراءة، حسب مفاتيحه في «حسابي».
// لا تغيير في المخطط: حالة منع التكرار ومفاتيح الأعضاء صفوف في system_settings.
// الإيقاف: PUBLISHERS_APP_PUSH=off.

import { and, desc, eq, gte, inArray, isNotNull, or } from "drizzle-orm";
import { articles, publisherCreditLogs, publishers, pushDevices, systemSettings, users } from "@shared/schema";
import {
  PUBLISHERS_PUSH_BURST_LIMIT,
  PUBLISHERS_PUSH_TYPE,
  SABQ_PUBLISHERS_BUNDLE_ID,
  buildPublishersPushEvents,
  PUBLISHERS_PUSH_MAX_AGE_MS,
  diffPublishersPushEvents,
  filterPublishersPushEvents,
  normalizePublishersPushPrefs,
  riyadhDayStart,
  type PublishedAgencyArticle,
  type PublishersPushEvent,
  type PublishersPushState,
  type StaffPublishersPushPrefs,
} from "@shared/staffPublishers";
import {
  buildPublishersDailyDigest,
  canAttemptPublisherPush,
  recordPublisherAttempt,
  isPublishersDailyDigestDue,
  isPublishersDailyDigestSentToday,
  publishersRiyadhDayKey,
} from "./publisherPushDigest";
import { db } from "../db";
import { waitingForNotifications } from "./staffPublisherQueue";
import { notMovedAwayFrom } from "./staffPublishersService";
import { resolveStaffCapabilitiesAndRoles } from "./staffAppService";
import { sendPushToUserApp, type UserAppPushMessage } from "./userAppPushService";

const LOG_PREFIX = "[PublishersAppPush]";
const SETTINGS_CATEGORY = "publishers_app";
export const PUBLISHERS_PUSH_STATE_KEY = "publishers_app.push_state";
export const PUBLISHERS_PUSH_PREFS_KEY_PREFIX = "publishers_app.prefs:";
/** نافذة الأخبار المنشورة في كل دورة: تكفي لتجاوز دورة فائتة أو تبدّل القائد. */
const PUBLISHED_WINDOW_MS = 30 * 60 * 1000;

export function isPublishersAppPushEnabled(): boolean {
  return (process.env.PUBLISHERS_APP_PUSH || "").trim().toLowerCase() !== "off";
}

export function publishersPushPrefsKey(userId: string): string {
  return `${PUBLISHERS_PUSH_PREFS_KEY_PREFIX}${userId}`;
}

// ─── مفاتيح العضو ────────────────────────────────────────────────────────────

export async function getPublishersPushPrefs(userId: string): Promise<StaffPublishersPushPrefs> {
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, publishersPushPrefsKey(userId)))
    .limit(1);
  return normalizePublishersPushPrefs(row?.value);
}

export async function savePublishersPushPrefs(
  userId: string,
  patch: Partial<StaffPublishersPushPrefs>,
): Promise<StaffPublishersPushPrefs> {
  const next = normalizePublishersPushPrefs({ ...(await getPublishersPushPrefs(userId)), ...patch });
  await db
    .insert(systemSettings)
    .values({ key: publishersPushPrefsKey(userId), value: next, category: SETTINGS_CATEGORY, isPublic: false })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value: next, updatedAt: new Date() } });
  return next;
}

async function loadPrefs(userIds: string[]): Promise<Map<string, StaffPublishersPushPrefs>> {
  const out = new Map<string, StaffPublishersPushPrefs>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, userIds.map(publishersPushPrefsKey)));
  for (const row of rows) {
    out.set(row.key.slice(PUBLISHERS_PUSH_PREFS_KEY_PREFIX.length), normalizePublishersPushPrefs(row.value));
  }
  return out;
}

// ─── المستلمون والأحداث ──────────────────────────────────────────────────────

/** الأعضاء النشطون الذين لديهم جهاز «ناشرو سبق» وصلاحية قراءة قسم الناشرين الآن. */
async function listRecipients(): Promise<string[]> {
  const deviceUserIds = db
    .select({ userId: pushDevices.userId })
    .from(pushDevices)
    .where(and(eq(pushDevices.bundleId, SABQ_PUBLISHERS_BUNDLE_ID), eq(pushDevices.isActive, true)));
  const members = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(and(eq(users.status, "active"), inArray(users.id, deviceUserIds)));
  const allowed: string[] = [];
  for (const member of members) {
    try {
      const { capabilities } = await resolveStaffCapabilitiesAndRoles(member.id, member.role);
      if (capabilities.canPublishers?.view) allowed.push(member.id);
    } catch (error) {
      console.warn(`${LOG_PREFIX} capability check failed:`, error instanceof Error ? error.message : error);
    }
  }
  return allowed;
}

/**
 * أخبار الوكالات المنشورة حديثًا. ليس كل خبر وكالة يحمل `publisher_id`: النشر
 * من اللوحة أو البوت قد يتركه فارغًا ويُخصم من الوكالة عبر الكاتب (مالكها أو
 * عضو مرتبط بها، كما في resolveChargeablePublisher). لذلك ثلاثة مصادر:
 * الختم، وسجل الخصم `credit_used`، وكاتب ينتمي لوكالة.
 */
async function loadPublishedAgencyArticles(
  now: Date,
  since: Date,
): Promise<PublishedAgencyArticle[]> {
  const base = and(eq(articles.status, "published"), gte(articles.publishedAt, since));
  const stampedQuery = db
      .select({ id: articles.id, title: articles.title, publishedAt: articles.publishedAt, agencyName: publishers.agencyName, agencyId: publishers.id })
      .from(articles)
      .innerJoin(publishers, eq(articles.publisherId, publishers.id))
      .where(and(base, isNotNull(articles.publisherId)))
      .orderBy(desc(articles.publishedAt));
  const chargedQuery = db
      .select({ id: articles.id, title: articles.title, publishedAt: articles.publishedAt, agencyName: publishers.agencyName, agencyId: publishers.id })
      .from(publisherCreditLogs)
      .innerJoin(articles, eq(publisherCreditLogs.articleId, articles.id))
      .innerJoin(publishers, eq(publisherCreditLogs.publisherId, publishers.id))
      .where(
        and(
          eq(publisherCreditLogs.actionType, "credit_used"),
          gte(publisherCreditLogs.createdAt, since),
          eq(articles.status, "published"),
          notMovedAwayFrom(publishers.id),
        ),
      );
  const byAuthorQuery = db
      .select({ id: articles.id, title: articles.title, publishedAt: articles.publishedAt, agencyName: publishers.agencyName, agencyId: publishers.id })
      .from(articles)
      .innerJoin(users, eq(articles.authorId, users.id))
      .innerJoin(publishers, or(eq(publishers.userId, users.id), eq(publishers.id, users.linkedPublisherId)))
      .where(and(base, notMovedAwayFrom(publishers.id)))
      .orderBy(desc(articles.publishedAt));
  const [stamped, charged, byAuthor] = await Promise.all([
    stampedQuery, chargedQuery, byAuthorQuery,
  ]);
  const byId = new Map<string, PublishedAgencyArticle>();
  for (const r of [...stamped, ...charged, ...byAuthor]) {
    if (byId.has(r.id)) continue;
    byId.set(r.id, {
      id: r.id,
      title: r.title,
      agencyName: r.agencyName,
      publishedAt: (r.publishedAt ?? now).toISOString(),
      agencyId: r.agencyId,
    });
  }
  return [...byId.values()];
}

async function loadEvents(
  now: Date,
  since = new Date(now.getTime() - PUBLISHED_WINDOW_MS),
  options: { fullDay?: boolean } = {},
): Promise<PublishersPushEvent[]> {
  const [published, queue] = await Promise.all([
    loadPublishedAgencyArticles(now, since),
    waitingForNotifications(options.fullDay ? since : new Date(now.getTime() - PUBLISHERS_PUSH_MAX_AGE_MS), now),
  ]);
  return buildPublishersPushEvents({ published, queue });
}

async function loadState(): Promise<PublishersPushState | null> {
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, PUBLISHERS_PUSH_STATE_KEY))
    .limit(1);
  const value = row?.value as PublishersPushState | undefined;
  return value && typeof value === "object" && value.seen && typeof value.seen === "object" ? value : null;
}

async function saveState(state: PublishersPushState): Promise<void> {
  await db
    .insert(systemSettings)
    .values({ key: PUBLISHERS_PUSH_STATE_KEY, value: state, category: SETTINGS_CATEGORY, isPublic: false })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value: state, updatedAt: new Date() } });
}

function toMessage(event: PublishersPushEvent): UserAppPushMessage {
  return {
    title: event.title,
    body: event.body,
    type: PUBLISHERS_PUSH_TYPE,
    deeplink: event.articleId ? `sabqpublishers://article/${event.articleId}` : "sabqpublishers://today",
    data: { kind: event.kind, entityId: event.entityId },
    articleId: event.articleId ?? undefined,
    collapseId: event.key.slice(0, 64),
  };
}

function summaryMessage(count: number, entityId: string): UserAppPushMessage {
  return {
    title: "ناشرو سبق",
    body: `${count} تحديثات جديدة من الوكالات`,
    type: PUBLISHERS_PUSH_TYPE,
    deeplink: "sabqpublishers://today",
    data: { kind: "summary", entityId },
  };
}

function dailyDigestMessage(digest: ReturnType<typeof buildPublishersDailyDigest>): UserAppPushMessage | null {
  if (!digest) return null;
  return {
    title: digest.title,
    body: digest.body,
    type: PUBLISHERS_PUSH_TYPE,
    deeplink: "sabqpublishers://today",
    data: { kind: "summary", entityId: digest.dayKey },
    collapseId: `publishers:digest:${digest.dayKey}`,
  };
}

export interface PublishersPushRunResult {
  recipients: number;
  events: number;
  sent: number;
  failed: number;
  initialized: boolean;
}

let running = false;

export async function runPublishersAppPush(now: Date = new Date()): Promise<PublishersPushRunResult> {
  const result: PublishersPushRunResult = { recipients: 0, events: 0, sent: 0, failed: 0, initialized: false };
  if (running) return result;
  running = true;
  try {
    const recipients = await listRecipients();
    result.recipients = recipients.length;
    // لا أحد يستقبل: لا نقرأ الطابور. أول جهاز يُسجَّل لاحقًا يحصل على ملخص واحد
    // على الأكثر لما انتظر خلال 24 ساعة (حد السيل أدناه).
    if (recipients.length === 0) return result;

    const prefs = await loadPrefs(recipients);
    const state = await loadState();
    const events = await loadEvents(now);
    const { fresh, next } = diffPublishersPushEvents(events, state, now);
    result.initialized = state === null;
    result.events = fresh.length;
    const dayKey = publishersRiyadhDayKey(now);
    const dailyDigestSent = Object.fromEntries(
      Object.entries(state?.dailyDigestSent ?? {}).filter(([, sentDay]) => sentDay === dayKey),
    );
    const retryAttempts: Record<string, Record<string, number>> = {};
    const nextState = {
      retryAttempts,
      ...next,
      dailyDigestSent,
    };
    // Keep the existing first-run baseline. Failed recipients are retried individually.
    await saveState(nextState);
    const digestDue = isPublishersDailyDigestDue(now);
    const digestKey = "digest:" + dayKey;
    const digestRecipients = digestDue
      ? recipients.filter((userId) => {
          const mine = normalizePublishersPushPrefs(prefs.get(userId));
          return mine.dailyDigest && canAttemptPublisherPush(state?.retryAttempts?.[userId], digestKey) && !isPublishersDailyDigestSentToday(nextState.dailyDigestSent[userId], now);
        })
      : [];
    // لا نعيد تحميل اليوم بعد إرسال الملخص لكل المستلمين. الاستعلام الكامل
    // يحدث فقط عند وجود مستلم فعلي لم يُرسل له ملخص هذا اليوم.
    const digestEvents = digestRecipients.length > 0
      ? await loadEvents(now, riyadhDayStart(now), { fullDay: true })
      : [];
    for (const userId of recipients) {
      const mine = normalizePublishersPushPrefs(prefs.get(userId));
      const prior = state?.retryAttempts?.[userId] ?? {};
      const failed: Record<string, number> = {};
      const deliver = async (message: UserAppPushMessage, keys: string[]) => {
        let accepted = false;
        try {
          const r = await sendPushToUserApp(userId, SABQ_PUBLISHERS_BUNDLE_ID, message);
          result.sent += r.sent;
          result.failed += r.failed;
          // A user with multiple devices should not see a second copy when one device succeeded.
          accepted = r.sent > 0;
        } catch {
          result.failed++;
        }
        recordPublisherAttempt(failed, prior, keys, accepted);
        return accepted;
      };
      if (mine.dailyDigest) {
        if (!canAttemptPublisherPush(prior, digestKey)) {
          failed[digestKey] = prior[digestKey];
        } else if (digestRecipients.includes(userId)) {
          const digest = buildPublishersDailyDigest(filterPublishersPushEvents(digestEvents, mine), now);
          const message = dailyDigestMessage(digest);
          if (message && await deliver(message, [digestKey])) dailyDigestSent[userId] = dayKey;
        }
      } else {
        // Only still-visible events are eligible. Re-evaluate mutes before every retry.
        const retry = events.filter(event => prior[event.key] && canAttemptPublisherPush(prior, event.key));
        const wanted = filterPublishersPushEvents([...fresh, ...retry], mine);
        if (wanted.length > PUBLISHERS_PUSH_BURST_LIMIT) {
          await deliver(summaryMessage(wanted.length, dayKey), wanted.map(event => event.key));
        } else {
          for (const event of wanted) await deliver(toMessage(event), [event.key]);
        }
      }
      if (Object.keys(failed).length) retryAttempts[userId] = failed;
    }
    if (digestRecipients.length || Object.keys(retryAttempts).length) await saveState(nextState);
    if (result.sent + result.failed > 0) {
      console.log(`${LOG_PREFIX} events=${result.events} recipients=${result.recipients} sent=${result.sent} failed=${result.failed}`);
    }
    return result;
  } finally {
    running = false;
  }
}
