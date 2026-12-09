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
  buildStaffQueue,
  diffPublishersPushEvents,
  normalizePublishersPushPrefs,
  type PublishedAgencyArticle,
  type PublishersPushEvent,
  type PublishersPushState,
  type StaffPublishersPushPrefs,
} from "@shared/staffPublishers";
import { db } from "../db";
import { getAdminActionQueue } from "./publisherCampaignService";
import { notMovedAwayFrom } from "./staffPublishersService";
import { listPublisherApplications } from "./publisherApplicationService";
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
  const next = { ...(await getPublishersPushPrefs(userId)), ...patch };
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
async function loadPublishedAgencyArticles(now: Date, since: Date): Promise<PublishedAgencyArticle[]> {
  const base = and(eq(articles.status, "published"), gte(articles.publishedAt, since));
  const [stamped, charged, byAuthor] = await Promise.all([
    db
      .select({ id: articles.id, title: articles.title, publishedAt: articles.publishedAt, agencyName: publishers.agencyName })
      .from(articles)
      .innerJoin(publishers, eq(articles.publisherId, publishers.id))
      .where(and(base, isNotNull(articles.publisherId)))
      .orderBy(desc(articles.publishedAt))
      .limit(50),
    db
      .select({ id: articles.id, title: articles.title, publishedAt: articles.publishedAt, agencyName: publishers.agencyName })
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
      )
      .limit(50),
    db
      .select({ id: articles.id, title: articles.title, publishedAt: articles.publishedAt, agencyName: publishers.agencyName })
      .from(articles)
      .innerJoin(users, eq(articles.authorId, users.id))
      .innerJoin(publishers, or(eq(publishers.userId, users.id), eq(publishers.id, users.linkedPublisherId)))
      .where(and(base, notMovedAwayFrom(publishers.id)))
      .orderBy(desc(articles.publishedAt))
      .limit(50),
  ]);
  const byId = new Map<string, PublishedAgencyArticle>();
  for (const r of [...stamped, ...charged, ...byAuthor]) {
    if (byId.has(r.id)) continue;
    byId.set(r.id, {
      id: r.id,
      title: r.title,
      agencyName: r.agencyName,
      publishedAt: (r.publishedAt ?? now).toISOString(),
    });
  }
  return [...byId.values()];
}

async function loadEvents(now: Date): Promise<PublishersPushEvent[]> {
  const since = new Date(now.getTime() - PUBLISHED_WINDOW_MS);
  const [published, queue, apps] = await Promise.all([
    loadPublishedAgencyArticles(now, since),
    getAdminActionQueue(),
    listPublisherApplications("pending"),
  ]);
  return buildPublishersPushEvents({
    published,
    // أثر الباقة لا يلزم في نص الإشعار.
    queue: buildStaffQueue({ sabq: queue.sabq, applications: apps.applications, creditByPublisher: new Map() }),
  });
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

function summaryMessage(count: number): UserAppPushMessage {
  return {
    title: "ناشرو سبق",
    body: `${count} تحديثات جديدة من الوكالات`,
    type: PUBLISHERS_PUSH_TYPE,
    deeplink: "sabqpublishers://today",
    data: { kind: "summary" },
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

    const state = await loadState();
    const { fresh, next } = diffPublishersPushEvents(await loadEvents(now), state, now);
    result.initialized = state === null;
    result.events = fresh.length;
    // الحفظ قبل الإرسال: «مرة على الأكثر»، فلا يتكرر حدث بعد إعادة تشغيل.
    await saveState(next);
    if (fresh.length === 0) return result;

    const prefs = await loadPrefs(recipients);
    for (const userId of recipients) {
      const mine = normalizePublishersPushPrefs(prefs.get(userId));
      const wanted = fresh.filter((event) => mine[event.pref]);
      if (wanted.length === 0) continue;
      const messages = wanted.length > PUBLISHERS_PUSH_BURST_LIMIT ? [summaryMessage(wanted.length)] : wanted.map(toMessage);
      for (const message of messages) {
        try {
          const r = await sendPushToUserApp(userId, SABQ_PUBLISHERS_BUNDLE_ID, message);
          result.sent += r.sent;
          result.failed += r.failed;
        } catch (error) {
          result.failed++;
          console.warn(`${LOG_PREFIX} send failed:`, error instanceof Error ? error.message : error);
        }
      }
    }
    if (result.sent + result.failed > 0) {
      console.log(`${LOG_PREFIX} events=${result.events} recipients=${result.recipients} sent=${result.sent} failed=${result.failed}`);
    }
    return result;
  } finally {
    running = false;
  }
}
