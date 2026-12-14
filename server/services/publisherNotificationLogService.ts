// سجل الإشعارات المرسلة للوكالات (2026-12-14) — الكتابة عند كل إرسال، وتحديث
// حالة البريد من Webhook ‏MailerSend، والقراءة لصفحة مسؤول النظام.
// قبل تنفيذ migrations/20261214_publisher_notification_log.sql لا يُكتب شيء
// والإشعارات تُرسل كما كانت؛ القراءة تعيد logReady=false.

import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import {
  notificationsInbox,
  publisherNotificationLog,
  publishers,
  systemSettings,
  users,
  type Publisher,
} from "@shared/schema";
import {
  EMAIL_STATUS_FILTERS,
  PUBLISHER_NOTIFICATION_GROUPS,
  countDueWithin,
  emailStatusFromWebhookEvent,
  expectedPublisherNotifications,
  isPublisherNotificationKind,
  kindFromAlertKey,
  mailerSendMessageIdFromWebhook,
  shouldApplyWebhookStatus,
  type EmailStatusFilter,
  type ExpectedItem,
  type PublisherEmailStatus,
  type PublisherNotificationGroup,
  type PublisherNotificationKind,
} from "@shared/publisherNotificationLog";
import { db } from "../db";
import { sendEmailWithReceipt } from "./email";
import { getRenewalContext, liveRenewalRequest, renewalRemindersEnabled } from "./publisherRenewalService";

const LOG_PREFIX = "[PublisherNotificationLog]";
const LAST_RUN_KEY = "publisher_alerts.last_run";
const INBOX_TYPES = ["publisher_alert", "publisher_monthly_report"] as const;
const DAY = 86_400_000;

function isMissingTable(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "42P01" || e?.cause?.code === "42P01";
}

let warnedMissing = false;
function warnOnce(err: unknown) {
  if (isMissingTable(err)) {
    if (!warnedMissing) console.warn(`${LOG_PREFIX} table missing — run migrations/20261214_publisher_notification_log.sql`);
    warnedMissing = true;
    return;
  }
  console.error(`${LOG_PREFIX} write failed:`, err instanceof Error ? err.message : err);
}

// ─── الإرسال والكتابة ─────────────────────────────────────────────────────

export type EmailOutcome = {
  emailStatus: PublisherEmailStatus;
  emailProvider: string | null;
  emailMessageId: string | null;
  emailError: string | null;
};

/**
 * يرسل بريد الوكالة ويعيد نتيجته للسجل. لا يرمي أبدًا.
 * email=null يعني أن هذا الإشعار بلا بريد أصلًا (جرس فقط).
 */
export async function sendPublisherEmail(
  to: string | null | undefined,
  email: { subject: string; html: string } | null,
): Promise<EmailOutcome> {
  if (!email) return { emailStatus: "not_applicable", emailProvider: null, emailMessageId: null, emailError: null };
  if (!to?.trim()) return { emailStatus: "no_email", emailProvider: null, emailMessageId: null, emailError: null };
  const result = await sendEmailWithReceipt({ to: to.trim(), ...email });
  if (result.ok) {
    return { emailStatus: "accepted", emailProvider: result.provider, emailMessageId: result.messageId, emailError: null };
  }
  return {
    emailStatus: result.suppressed ? "suppressed" : "failed",
    emailProvider: null,
    emailMessageId: null,
    emailError: result.suppressed ? null : result.error,
  };
}

export type PublisherNotificationRecord = {
  publisherId: string;
  /** نوع معروف، أو بادئة مفتاح تنبيه جديد لم يُضف لقائمة الأنواع بعد (يُعرض بعنوانه) */
  kind: PublisherNotificationKind | string;
  alertKey?: string | null;
  title: string;
  body: string;
  emailSubject?: string | null;
  inboxIds?: string[];
} & EmailOutcome;

/** يكتب صف السجل. لا يرمي أبدًا: فشل السجل لا يوقف الإشعار. */
export async function recordPublisherNotification(record: PublisherNotificationRecord): Promise<void> {
  try {
    await db.insert(publisherNotificationLog).values({
      publisherId: record.publisherId,
      kind: record.kind,
      alertKey: record.alertKey ?? null,
      title: record.title,
      body: record.body,
      emailSubject: record.emailSubject ?? null,
      emailStatus: record.emailStatus,
      emailProvider: record.emailProvider,
      emailMessageId: record.emailMessageId,
      emailError: record.emailError,
      emailStatusAt: record.emailStatus === "not_applicable" ? null : new Date(),
      inboxIds: record.inboxIds && record.inboxIds.length ? record.inboxIds : null,
    });
  } catch (err) {
    warnOnce(err);
  }
}

/** Webhook ‏MailerSend: يحدّث حالة بريد سُجّل بمعرف رسالته. يعيد true إن تغيّر صف. */
export async function applyMailerSendEventToLog(eventType: string, body: unknown): Promise<boolean> {
  const next = emailStatusFromWebhookEvent(eventType);
  const messageId = mailerSendMessageIdFromWebhook(body);
  if (!next || !messageId) return false;
  try {
    const rows = await db
      .select({ id: publisherNotificationLog.id, emailStatus: publisherNotificationLog.emailStatus })
      .from(publisherNotificationLog)
      .where(eq(publisherNotificationLog.emailMessageId, messageId))
      .limit(5);
    let changed = false;
    for (const row of rows) {
      if (!shouldApplyWebhookStatus(row.emailStatus, next)) continue;
      await db
        .update(publisherNotificationLog)
        .set({ emailStatus: next, emailStatusAt: new Date() })
        .where(eq(publisherNotificationLog.id, row.id));
      changed = true;
    }
    return changed;
  } catch (err) {
    warnOnce(err);
    return false;
  }
}

// ─── آخر فحص يومي ─────────────────────────────────────────────────────────

export type AlertsRunSummary = {
  at: string;
  publishersChecked: number;
  alertsSent: number;
  emailFailures: number;
  renewalRemindersEnabled: boolean;
};

export async function recordAlertsRun(summary: Omit<AlertsRunSummary, "at">, now = new Date()): Promise<void> {
  const value: AlertsRunSummary = { at: now.toISOString(), ...summary };
  try {
    await db
      .insert(systemSettings)
      .values({ key: LAST_RUN_KEY, value, category: "publishers", isPublic: false })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: now } });
  } catch (err) {
    console.error(`${LOG_PREFIX} last-run write failed:`, err instanceof Error ? err.message : err);
  }
}

async function getLastAlertsRun(): Promise<AlertsRunSummary | null> {
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, LAST_RUN_KEY))
    .limit(1);
  const v = row?.value as AlertsRunSummary | undefined;
  return v && typeof v.at === "string" ? v : null;
}

// ─── القراءة ─────────────────────────────────────────────────────────────

export type LogEntry = {
  id: string;
  publisherId: string;
  agencyName: string;
  kind: PublisherNotificationKind | null;
  title: string;
  body: string;
  emailSubject: string | null;
  /** «legacy» = قبل السجل، من الجرس فقط */
  emailStatus: PublisherEmailStatus | "legacy";
  emailProvider: string | null;
  emailError: string | null;
  emailStatusAt: string | null;
  bellTotal: number;
  bellRead: number;
  createdAt: string;
  legacy: boolean;
};

export type LogFilters = {
  publisherId?: string;
  status?: EmailStatusFilter;
  group?: PublisherNotificationGroup;
  q?: string;
  limit: number;
  offset: number;
};

const WINDOW_DAYS = 180;
const MAX_ROWS = 1000;

async function agencyNames(): Promise<Map<string, { name: string; hasEmail: boolean; userId: string | null }>> {
  const rows = await db
    .select({ id: publishers.id, name: publishers.agencyName, email: publishers.email, userId: publishers.userId })
    .from(publishers);
  return new Map(rows.map((r) => [r.id, { name: r.name, hasEmail: !!r.email?.trim(), userId: r.userId }]));
}

/** أعضاء كل الوكالات (المالك + المرتبطون) — لقراءة الجرس القديم بفهرس user_id. */
async function allPublisherMemberIds(): Promise<string[]> {
  const [owners, linked] = await Promise.all([
    db.select({ id: publishers.userId }).from(publishers),
    db.select({ id: users.id }).from(users).where(sql`${users.linkedPublisherId} IS NOT NULL`),
  ]);
  return Array.from(new Set([...owners, ...linked].map((r) => r.id).filter((id): id is string => !!id)));
}

async function logStartedAt(): Promise<Date | null> {
  const [row] = await db
    .select({ first: sql<Date | null>`min(${publisherNotificationLog.createdAt})` })
    .from(publisherNotificationLog);
  return row?.first ? new Date(row.first) : null;
}

type LogQuery = Pick<LogFilters, "status" | "group"> & { publisherIds: string[] | null };

/** شروط SQL للسجل: النافذة والوكالات (بعد البحث بالاسم) والحالة والنوع. */
function logConditions(filters: LogQuery, since: Date) {
  const conds = [gte(publisherNotificationLog.createdAt, since)];
  if (filters.publisherIds) conds.push(inArray(publisherNotificationLog.publisherId, filters.publisherIds));
  if (filters.status) conds.push(inArray(publisherNotificationLog.emailStatus, [...EMAIL_STATUS_FILTERS[filters.status]]));
  if (filters.group) conds.push(inArray(publisherNotificationLog.kind, [...PUBLISHER_NOTIFICATION_GROUPS[filters.group].kinds]));
  return and(...conds);
}

async function countLogRows(filters: LogQuery, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(publisherNotificationLog)
    .where(logConditions(filters, since));
  return Number(row?.n) || 0;
}

/** صفحة من السجل مرتبة بالأحدث، والعدّ والترقيم في الاستعلام نفسه. */
async function loadLogRows(filters: LogQuery, since: Date, limit: number, offset: number) {
  if (limit <= 0) return [];
  return db
    .select()
    .from(publisherNotificationLog)
    .where(logConditions(filters, since))
    .orderBy(desc(publisherNotificationLog.createdAt))
    .limit(limit)
    .offset(offset);
}

async function bellCounts(ids: string[]): Promise<Map<string, boolean>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: notificationsInbox.id, read: notificationsInbox.read })
    .from(notificationsInbox)
    .where(inArray(notificationsInbox.id, ids));
  return new Map(rows.map((r) => [r.id, r.read]));
}

/**
 * الإشعارات قبل بدء السجل، من جرس البوابة: تنبيهات الفحص اليومي والتقرير
 * الشهري فقط (الوحيدة التي تحمل publisherId). حالة البريد غير معروفة.
 */
async function loadLegacyRows(
  filters: Pick<LogQuery, "publisherIds" | "group">,
  since: Date,
  before: Date,
  logReady: boolean,
): Promise<Array<Omit<LogEntry, "agencyName">>> {
  const memberIds = await allPublisherMemberIds();
  if (memberIds.length === 0) return [];
  const conds = [
    inArray(notificationsInbox.userId, memberIds),
    inArray(notificationsInbox.type, [...INBOX_TYPES]),
    gte(notificationsInbox.createdAt, since),
    lt(notificationsInbox.createdAt, before),
    sql`${notificationsInbox.metadata} ->> 'publisherId' IS NOT NULL`,
  ];
  // أجراس أول فحص بعد بدء السجل تُكتب قبل صفه بأجزاء من الثانية: لا تُعرض مرتين
  if (logReady) {
    conds.push(
      sql`NOT EXISTS (SELECT 1 FROM ${publisherNotificationLog} WHERE ${notificationsInbox.id} = ANY(${publisherNotificationLog.inboxIds}))`,
    );
  }
  if (filters.publisherIds) {
    if (filters.publisherIds.length === 0) return [];
    conds.push(inArray(sql<string>`${notificationsInbox.metadata} ->> 'publisherId'`, filters.publisherIds));
  }
  const groupKey = sql`coalesce(${notificationsInbox.metadata} ->> 'alertKey', 'monthly_report:' || (${notificationsInbox.metadata} ->> 'month'))`;
  const rows = await db
    .select({
      publisherId: sql<string>`${notificationsInbox.metadata} ->> 'publisherId'`,
      key: sql<string>`${groupKey}`,
      createdAt: sql<Date>`min(${notificationsInbox.createdAt})`,
      title: sql<string>`max(${notificationsInbox.title})`,
      body: sql<string>`max(${notificationsInbox.body})`,
      total: sql<number>`count(*)::int`,
      read: sql<number>`count(*) filter (where ${notificationsInbox.read})::int`,
    })
    .from(notificationsInbox)
    .where(and(...conds))
    .groupBy(
      sql`${notificationsInbox.metadata} ->> 'publisherId'`,
      groupKey,
      sql`date_trunc('day', ${notificationsInbox.createdAt})`,
    )
    .orderBy(desc(sql`min(${notificationsInbox.createdAt})`))
    .limit(MAX_ROWS);

  const kinds = filters.group ? new Set<string>(PUBLISHER_NOTIFICATION_GROUPS[filters.group].kinds) : null;
  return rows
    .map((r) => {
      const kind: PublisherNotificationKind | null = r.key?.startsWith("monthly_report:") ? "monthly_report" : kindFromAlertKey(r.key);
      return {
        id: `legacy:${r.publisherId}:${r.key}:${new Date(r.createdAt).toISOString()}`,
        publisherId: r.publisherId,
        kind,
        title: r.title,
        body: r.body,
        emailSubject: null,
        emailStatus: "legacy" as const,
        emailProvider: null,
        emailError: null,
        emailStatusAt: null,
        bellTotal: Number(r.total) || 0,
        bellRead: Number(r.read) || 0,
        createdAt: new Date(r.createdAt).toISOString(),
        legacy: true,
      };
    })
    .filter((r) => !kinds || (r.kind !== null && kinds.has(r.kind)));
}

export type LogPage = { logReady: boolean; logStartedAt: string | null; entries: LogEntry[]; total: number };

export async function listPublisherNotificationLog(filters: LogFilters, now = new Date()): Promise<LogPage> {
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY);
  const names = await agencyNames();

  // البحث بالاسم يتحول إلى قائمة وكالات تُمرَّر للاستعلام، فلا يُقتطع قبل الفلترة
  const q = filters.q?.trim().toLowerCase();
  let publisherIds: string[] | null = filters.publisherId ? [filters.publisherId] : null;
  if (q) {
    const matched = Array.from(names.entries())
      .filter(([, v]) => v.name.toLowerCase().includes(q))
      .map(([id]) => id);
    publisherIds = publisherIds ? publisherIds.filter((id) => matched.includes(id)) : matched;
  }
  const query: LogQuery = { status: filters.status, group: filters.group, publisherIds };
  const empty = publisherIds !== null && publisherIds.length === 0;

  let logReady = true;
  let started: Date | null = null;
  let logTotal = 0;
  let logRows: Awaited<ReturnType<typeof loadLogRows>> = [];
  try {
    started = await logStartedAt();
    if (!empty) {
      logTotal = await countLogRows(query, since);
      const take = Math.max(0, Math.min(filters.limit, logTotal - filters.offset));
      logRows = await loadLogRows(query, since, take, filters.offset);
    }
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    logReady = false;
  }

  const read = await bellCounts(logRows.flatMap((r) => r.inboxIds ?? []));
  const entries: Array<Omit<LogEntry, "agencyName">> = logRows.map((r) => {
    const ids = r.inboxIds ?? [];
    return {
      id: r.id,
      publisherId: r.publisherId,
      kind: isPublisherNotificationKind(r.kind) ? r.kind : null,
      title: r.title,
      body: r.body,
      emailSubject: r.emailSubject,
      emailStatus: r.emailStatus as PublisherEmailStatus,
      emailProvider: r.emailProvider,
      emailError: r.emailError,
      emailStatusAt: r.emailStatusAt ? r.emailStatusAt.toISOString() : null,
      bellTotal: ids.length,
      bellRead: ids.filter((id) => read.get(id) === true).length,
      createdAt: r.createdAt.toISOString(),
      legacy: false,
    };
  });

  // القديم (قبل بدء السجل) أقدم من كل صفوف السجل، فيأتي بعدها في الترتيب.
  // يظهر فقط بلا فلتر حالة (لا حالة بريد له).
  let legacyTotal = 0;
  if (!filters.status && !empty) {
    const legacy = await loadLegacyRows(query, since, started ?? now, logReady);
    legacyTotal = legacy.length;
    const legacyOffset = Math.max(0, filters.offset - logTotal);
    entries.push(...legacy.slice(legacyOffset, legacyOffset + (filters.limit - entries.length)));
  }

  return {
    logReady,
    logStartedAt: started ? started.toISOString() : null,
    entries: entries.map((e) => ({ ...e, agencyName: names.get(e.publisherId)?.name ?? "وكالة محذوفة" })),
    total: logTotal + legacyTotal,
  };
}

// ─── النظرة العامة ───────────────────────────────────────────────────────

async function sentRenewalKeys(publisherId: string): Promise<Set<string>> {
  try {
    const rows = await db
      .select({ key: publisherNotificationLog.alertKey })
      .from(publisherNotificationLog)
      .where(and(eq(publisherNotificationLog.publisherId, publisherId), eq(publisherNotificationLog.kind, "renewal_due")));
    return new Set(rows.map((r) => r.key).filter((k): k is string => !!k));
  } catch (err) {
    if (isMissingTable(err)) return new Set();
    throw err;
  }
}

async function expectedFor(publisher: Pick<Publisher, "id" | "email">, now: Date): Promise<ExpectedItem[]> {
  const [{ current, upcoming }, live, sent] = await Promise.all([
    getRenewalContext(publisher.id, now),
    liveRenewalRequest(publisher.id),
    sentRenewalKeys(publisher.id),
  ]);
  return expectedPublisherNotifications({
    now,
    remindersEnabled: renewalRemindersEnabled(),
    hasEmail: !!publisher.email?.trim(),
    current: current
      ? { id: current.id, isUnlimited: current.isUnlimited, startDate: current.startDate, expiryDate: current.expiryDate }
      : null,
    renewalHandled: !!live || !!upcoming,
    sentAlertKeys: sent,
  });
}

export type AffectedAgency = { publisherId: string; agencyName: string; title: string; date: string; state: ExpectedItem["state"] };

export type NotificationOverview = {
  logReady: boolean;
  lastRun: AlertsRunSummary | null;
  renewalRemindersEnabled: boolean;
  dueWithin7: number;
  /** تذكيرات تجديد موقوفة أو فائتة خلال 30 يومًا قبل وبعد اليوم */
  affected: AffectedAgency[];
  last30: { total: number; agencies: number; delivered: number; accepted: number; failed: number; notSent: number };
};

export async function getPublisherNotificationOverview(now = new Date()): Promise<NotificationOverview> {
  const active = await db
    .select({ id: publishers.id, email: publishers.email, name: publishers.agencyName })
    .from(publishers)
    .where(eq(publishers.isActive, true));

  let dueWithin7 = 0;
  const affected: AffectedAgency[] = [];
  for (const p of active) {
    const items = await expectedFor(p, now);
    dueWithin7 += countDueWithin(items, now, 7);
    for (const item of items) {
      if (!item.key.startsWith("renewal_due:")) continue;
      const t = new Date(item.date).getTime();
      if (Math.abs(t - now.getTime()) > 30 * DAY) continue;
      if (item.state === "paused" || item.state === "missed" || item.state === "missed_paused") {
        affected.push({ publisherId: p.id, agencyName: p.name, title: item.title, date: item.date, state: item.state });
      }
    }
  }
  affected.sort((a, b) => a.date.localeCompare(b.date));

  let logReady = true;
  const last30 = { total: 0, agencies: 0, delivered: 0, accepted: 0, failed: 0, notSent: 0 };
  try {
    const rows = await db
      .select({ publisherId: publisherNotificationLog.publisherId, status: publisherNotificationLog.emailStatus })
      .from(publisherNotificationLog)
      .where(gte(publisherNotificationLog.createdAt, new Date(now.getTime() - 30 * DAY)));
    last30.total = rows.length;
    last30.agencies = new Set(rows.map((r) => r.publisherId)).size;
    for (const r of rows) {
      const s = r.status as PublisherEmailStatus;
      if ((EMAIL_STATUS_FILTERS.delivered as readonly string[]).includes(s)) last30.delivered++;
      else if ((EMAIL_STATUS_FILTERS.accepted as readonly string[]).includes(s)) last30.accepted++;
      else if ((EMAIL_STATUS_FILTERS.failed as readonly string[]).includes(s)) last30.failed++;
      else if ((EMAIL_STATUS_FILTERS.not_sent as readonly string[]).includes(s)) last30.notSent++;
    }
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    logReady = false;
  }

  return {
    logReady,
    lastRun: await getLastAlertsRun(),
    renewalRemindersEnabled: renewalRemindersEnabled(),
    dueWithin7,
    affected,
    last30,
  };
}

// ─── ملف وكالة ───────────────────────────────────────────────────────────

export type PublisherNotificationFile = {
  publisher: {
    id: string;
    agencyName: string;
    hasEmail: boolean;
    membersCount: number;
    isActive: boolean;
    package: { name: string; isUnlimited: boolean; expiryDate: string | null } | null;
  };
  renewalRemindersEnabled: boolean;
  expected: ExpectedItem[];
  log: LogPage;
};

export async function getPublisherNotificationFile(publisherId: string, now = new Date()): Promise<PublisherNotificationFile | null> {
  const [publisher] = await db.select().from(publishers).where(eq(publishers.id, publisherId)).limit(1);
  if (!publisher) return null;
  const [{ current }, linked, expected, log] = await Promise.all([
    getRenewalContext(publisher.id, now),
    db.select({ id: users.id }).from(users).where(eq(users.linkedPublisherId, publisher.id)),
    expectedFor(publisher, now),
    listPublisherNotificationLog({ publisherId, limit: 200, offset: 0 }, now),
  ]);
  const memberIds = new Set(linked.map((r) => r.id));
  if (publisher.userId) memberIds.add(publisher.userId);
  return {
    publisher: {
      id: publisher.id,
      agencyName: publisher.agencyName,
      hasEmail: !!publisher.email?.trim(),
      membersCount: memberIds.size,
      isActive: publisher.isActive,
      package: current
        ? { name: current.packageName, isUnlimited: current.isUnlimited, expiryDate: current.expiryDate ? current.expiryDate.toISOString() : null }
        : null,
    },
    renewalRemindersEnabled: renewalRemindersEnabled(),
    expected,
    log,
  };
}
