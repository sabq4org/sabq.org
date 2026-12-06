/**
 * «وفيّ» بوت «سجل الوعود»، على النسخة القائدة فقط:
 * 1) كل 15 دقيقة: يقرأ الأخبار المنشورة خلال 36 ساعة ولم يقرأها بعد (25 خبرًا كحد أقصى في الدورة).
 * 2) يوميًا 8:00 بتوقيت الرياض: تذكير المسؤول قبل الموعد بأسبوع، ويوم الموعد، وبعد فواته بثلاثة أيام،
 *    وكل 30 يومًا للوعود المفتوحة. كل تذكير يُسجَّل في reminders_sent فلا يتكرر.
 * الإيقاف الطارئ: PROMISE_TRACKER_DISABLED=true.
 */
import cron from "../leaderCron";
import { isLeader } from "../leaderElection";
import { storage } from "../storage";
import { riyadhYmd } from "@shared/occasionDates";
import { dueReminder, isDuplicatePromise, PROMISE_AUTO_ACCEPT_CONFIDENCE, reminderText, type PromiseStatus } from "@shared/promiseTracker";
import { extractPromises } from "../services/promiseExtractor";
import {
  listOpenPromisesForMatching,
  listPromisesForReminders,
  listUnscannedArticles,
  markPromiseReminder,
  saveScanResult,
  type ArticleToScan,
} from "../services/promiseTrackerService";
import { SABQ_DESK_BUNDLE_ID, sendPushToUserApp } from "../services/userAppPushService";

const LOG = "[PromiseTracker]";
const NOTIFICATION_TYPE = "promise_tracker";
const RECENT_WINDOW_MS = 36 * 60 * 60 * 1000;
const BATCH = 25;

export const isPromiseTrackerDisabled = () => process.env.PROMISE_TRACKER_DISABLED === "true";

let scanning = false;

async function scanOne(article: ArticleToScan, open: Awaited<ReturnType<typeof listOpenPromisesForMatching>>, source: "auto" | "archive") {
  try {
    const refs = open.map((o) => ({ ...o, dueDate: o.dueDate ? String(o.dueDate) : null }));
    const { promises, followUps } = await extractPromises(article, refs);
    const fresh = promises.filter((p) => !isDuplicatePromise(p, open));
    const result = await saveScanResult(article, fresh, followUps, { autoAccept: PROMISE_AUTO_ACCEPT_CONFIDENCE, source });
    // ما سُجّل للتو يدخل المقارنة لبقية الدفعة: المعتمد بمعرّفه الحقيقي ليُقترح ربط أخبار لاحقة به،
    // وما ينتظر التأكيد بلا معرّف ليمنع التكرار فقط.
    for (const p of result.active) open.push({ ...p, articleId: article.id });
    for (const p of fresh) {
      if (!result.active.some((a) => a.what === p.what)) open.push({ id: "", what: p.what, entity: p.entity, dueDate: p.dueDate, articleId: article.id });
    }
    return result;
  } catch (err) {
    const msg = (err as Error)?.message || String(err);
    if (msg !== "PROMISE_EXTRACT_BAD_JSON") throw err; // عطل المزود: نوقف الدفعة ونعيد المحاولة في الدورة التالية
    console.error(`${LOG} unreadable answer for ${article.id}`);
    // ردّ غير مقروء لهذا الخبر بعينه: نسجله «فشل» حتى لا يُعاد كل دورة.
    await saveScanResult(article, [], [], { autoAccept: 101, source, outcome: "failed" }).catch(() => undefined);
    return { added: 0, pending: 0, links: 0 };
  }
}

export async function runRecentScan(now = new Date()) {
  if (scanning || isPromiseTrackerDisabled()) return;
  scanning = true;
  try {
    const list = await listUnscannedArticles(new Date(now.getTime() - RECENT_WINDOW_MS), BATCH);
    if (!list.length) return;
    const open = await listOpenPromisesForMatching();
    let added = 0;
    let pending = 0;
    let links = 0;
    for (const a of list) {
      const r = await scanOne(a, open, "auto");
      added += r.added;
      pending += r.pending;
      links += r.links;
    }
    console.log(`${LOG} scanned ${list.length} articles: +${added} promises, ${pending} pending, ${links} follow-up suggestions`);
  } catch (err) {
    console.error(`${LOG} recent scan failed`, err);
  } finally {
    scanning = false;
  }
}

// ─── مسح الأرشيف (مرة واحدة بطلب المدير) ───

export interface ArchiveScanState {
  running: boolean;
  days: number;
  scanned: number;
  added: number;
  pending: number;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
}
const archive: ArchiveScanState = { running: false, days: 0, scanned: 0, added: 0, pending: 0, startedAt: null, finishedAt: null, error: null };
export const getArchiveScanState = (): ArchiveScanState => ({ ...archive });

const ARCHIVE_MAX_ARTICLES = 4000;

/** يعمل في الخلفية على النسخة التي استقبلت الطلب، ثلاثة أخبار في آن واحد، ويتوقف عند الحد. */
export function startArchiveScan(days: number): ArchiveScanState {
  if (archive.running) return getArchiveScanState();
  Object.assign(archive, { running: true, days, scanned: 0, added: 0, pending: 0, startedAt: new Date().toISOString(), finishedAt: null, error: null });
  void (async () => {
    try {
      const since = new Date(Date.now() - days * 864e5);
      const open = await listOpenPromisesForMatching();
      while (archive.running && archive.scanned < ARCHIVE_MAX_ARTICLES) {
        const list = await listUnscannedArticles(since, 30);
        if (!list.length) break;
        for (let i = 0; i < list.length; i += 3) {
          const results = await Promise.all(list.slice(i, i + 3).map((a) => scanOne(a, open, "archive")));
          for (const r of results) {
            archive.added += r.added;
            archive.pending += r.pending;
          }
          archive.scanned += results.length;
        }
      }
    } catch (err) {
      archive.error = (err as Error)?.message || "فشل المسح";
      console.error(`${LOG} archive scan failed`, err);
    } finally {
      archive.running = false;
      archive.finishedAt = new Date().toISOString();
      console.log(`${LOG} archive scan done: ${archive.scanned} articles, +${archive.added}, ${archive.pending} pending`);
    }
  })();
  return getArchiveScanState();
}

// ─── التذكيرات ───

async function notify(userId: string, title: string, body: string, promiseId: string, key: string) {
  try {
    await storage.createNotification({ userId, type: NOTIFICATION_TYPE, title, body, deeplink: `/dashboard/promises?id=${promiseId}`, metadata: { promiseId, reminder: key } });
  } catch (err) {
    console.error(`${LOG} inbox failed`, err);
  }
  try {
    await sendPushToUserApp(userId, SABQ_DESK_BUNDLE_ID, {
      title,
      body,
      type: NOTIFICATION_TYPE,
      deeplink: "sabqdesk://notifications",
      collapseId: `promise-${promiseId}`,
    });
  } catch (err) {
    console.error(`${LOG} desk push failed`, err);
  }
}

export async function sendPromiseReminders(now = new Date()): Promise<number> {
  const today = riyadhYmd(now);
  const rows = await listPromisesForReminders();
  let sent = 0;
  for (const { p } of rows) {
    if (!p.ownerId) continue;
    const due = p.dueDate ? String(p.dueDate) : null;
    const r = dueReminder({ status: p.status as PromiseStatus, dueDate: due, createdAt: p.createdAt, remindersSent: p.remindersSent ?? {} }, today);
    if (!r) continue;
    const text = reminderText(r.kind, `${p.entity}: ${p.what}`, due, today);
    // يُسجَّل قبل الإرسال: تذكير فائت أهون من مكرر.
    await markPromiseReminder(p.id, r.key, now);
    await notify(p.ownerId, text.title, text.body, p.id, r.key);
    sent++;
  }
  return sent;
}

async function runReminders(now = new Date()) {
  if (isPromiseTrackerDisabled()) return;
  try {
    const n = await sendPromiseReminders(now);
    console.log(`${LOG} reminders sent: ${n}`);
  } catch (err) {
    console.error(`${LOG} reminders failed`, err);
  }
}

export function startPromiseTrackerJob() {
  if (isPromiseTrackerDisabled()) {
    console.log(`${LOG} disabled (PROMISE_TRACKER_DISABLED=true)`);
    return;
  }
  cron.schedule("*/15 * * * *", () => runRecentScan());
  cron.schedule("0 8 * * *", () => runReminders(), { timezone: "Asia/Riyadh" });
  setTimeout(() => {
    if (!isLeader()) return;
    void runRecentScan();
    const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Riyadh" }).format(new Date()));
    if (hour >= 8 && hour < 22) void runReminders();
  }, 120_000);
  console.log(`${LOG} scheduled: scan every 15 min, reminders daily 08:00 Asia/Riyadh`);
}
