// نبض فريق التحرير الميداني: إنتاج المراسلين وكتّاب الرأي لصفحتي الإدارة
// «المراسلون» و«كتّاب الرأي». قراءة فقط من articles وusers، مع زر «ذكّره»
// الذي يرسل بريدًا واحدًا عند ضغط المسؤول (لا إرسال آلي) ويُسجَّل في activity_logs.
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { db } from "../db";
import { activityLogs, articles, users } from "@shared/schema";
import { logActivity } from "../rbac";
import { sendEmailNotification } from "./email";
import { listReporters } from "./reportersAdminService";
import { awaitingEditorialNowSql, listOpinionWriters } from "./opinionWritersService";

const DAY_MS = 24 * 60 * 60 * 1000;
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
/** لا يُرسل تذكير ثانٍ لنفس الشخص قبل مرور هذه المدة. */
export const REMINDER_COOLDOWN_MS = 20 * 60 * 60 * 1000;

const ARABIC_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** بداية يوم الرياض (منتصف الليل) لتاريخ ما، بتوقيت UTC. */
export function riyadhDayStart(d: Date): Date {
  const shifted = d.getTime() + RIYADH_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - RIYADH_OFFSET_MS);
}

/** بداية شهر الرياض الحالي والسابق. */
export function riyadhMonthStarts(now: Date): { current: Date; previous: Date } {
  const r = new Date(now.getTime() + RIYADH_OFFSET_MS);
  const y = r.getUTCFullYear();
  const m = r.getUTCMonth();
  return {
    current: new Date(Date.UTC(y, m, 1) - RIYADH_OFFSET_MS),
    previous: new Date(Date.UTC(y, m - 1, 1) - RIYADH_OFFSET_MS),
  };
}

/** بداية أسبوع النشر (الأحد) بتوقيت الرياض. */
export function riyadhWeekStart(now: Date): Date {
  const day = riyadhDayStart(now);
  const weekday = new Date(day.getTime() + RIYADH_OFFSET_MS).getUTCDay();
  return new Date(day.getTime() - weekday * DAY_MS);
}

/** فهرس اليوم في سلسلة طولها n تنتهي اليوم (0 = أقدم يوم). -1 خارجها. */
export function dayBucket(at: Date, now: Date, n: number): number {
  const today = riyadhDayStart(now).getTime();
  const day = riyadhDayStart(at).getTime();
  const back = Math.round((today - day) / DAY_MS);
  if (back < 0 || back >= n) return -1;
  return n - 1 - back;
}

/** فهرس الأسبوع في سلسلة طولها n تنتهي بالأسبوع الحالي (0 = الأقدم). -1 خارجها. */
export function weekBucket(at: Date, now: Date, n: number): number {
  const thisWeek = riyadhWeekStart(now).getTime();
  const wk = riyadhWeekStart(at).getTime();
  const back = Math.round((thisWeek - wk) / (7 * DAY_MS));
  if (back < 0 || back >= n) return -1;
  return n - 1 - back;
}

async function lastRemindersFor(kind: string, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({ entityId: activityLogs.entityId, at: sql<string>`max(${activityLogs.createdAt})` })
    .from(activityLogs)
    .where(
      and(
        eq(activityLogs.entityType, kind),
        inArray(activityLogs.entityId, ids),
        gte(activityLogs.createdAt, new Date(Date.now() - 30 * DAY_MS)),
      ),
    )
    .groupBy(activityLogs.entityId);
  for (const r of rows) {
    const d = r.at ? new Date(r.at) : null;
    if (d && !Number.isNaN(d.getTime())) out.set(r.entityId, d.toISOString());
  }
  return out;
}

// ============================================================
// المراسلون
// ============================================================

export type ReporterPulse = {
  monthPublished: number;
  prevMonthPublished: number;
  monthViews: number;
  pending: number;
  last14: number[];
  lastPublishedAt: string | null;
  lastTitle: string | null;
  lastRemindedAt: string | null;
};

export async function getReportersPulse(now = new Date()): Promise<{
  monthStart: string;
  reporters: Record<string, ReporterPulse>;
}> {
  const list = await listReporters();
  const ids = list.map((r) => r.id);
  const { current, previous } = riyadhMonthStarts(now);
  const out: Record<string, ReporterPulse> = {};
  for (const id of ids) {
    out[id] = {
      monthPublished: 0,
      prevMonthPublished: 0,
      monthViews: 0,
      pending: 0,
      last14: new Array(14).fill(0),
      lastPublishedAt: null,
      lastTitle: null,
      lastRemindedAt: null,
    };
  }
  if (ids.length === 0) return { monthStart: current.toISOString(), reporters: out };

  const since = new Date(Math.min(previous.getTime(), riyadhDayStart(now).getTime() - 13 * DAY_MS));
  const owner = or(
    inArray(articles.reporterId, ids),
    inArray(articles.authorId, ids),
    inArray(articles.submitterId, ids),
  );
  const [published, pending, lastAny, reminders] = await Promise.all([
    db
      .select({
        reporterId: articles.reporterId,
        authorId: articles.authorId,
        submitterId: articles.submitterId,
        publishedAt: articles.publishedAt,
        views: articles.views,
      })
      .from(articles)
      .where(and(eq(articles.status, "published"), gte(articles.publishedAt, since), owner)),
    db
      .select({
        reporterId: articles.reporterId,
        authorId: articles.authorId,
        submitterId: articles.submitterId,
      })
      .from(articles)
      .where(and(awaitingEditorialNowSql, owner)),
    // آخر خبر منشور بقواعد الإسناد نفسها (مراسل أو كاتب أو مُرسل)، ثم يُختار الأحدث لكل مراسل.
    Promise.all(
      [articles.reporterId, articles.authorId, articles.submitterId].map((col) =>
        db
          .selectDistinctOn([col], { ownerId: col, title: articles.title, publishedAt: articles.publishedAt })
          .from(articles)
          .where(and(eq(articles.status, "published"), inArray(col, ids)))
          .orderBy(col, desc(articles.publishedAt)),
      ),
    ).then((sets) => sets.flat()),
    lastRemindersFor("reporter_license_reminder", ids),
  ]);

  const idSet = new Set(ids);
  const ownerOf = (r: { reporterId: string | null; authorId: string | null; submitterId: string | null }) =>
    [r.reporterId, r.authorId, r.submitterId].find((x): x is string => !!x && idSet.has(x)) ?? null;

  for (const a of published) {
    const id = ownerOf(a);
    if (!id || !a.publishedAt) continue;
    const at = new Date(a.publishedAt);
    const p = out[id];
    if (at >= current) {
      p.monthPublished += 1;
      p.monthViews += a.views ?? 0;
    } else if (at >= previous) {
      p.prevMonthPublished += 1;
    }
    const b = dayBucket(at, now, 14);
    if (b >= 0) p.last14[b] += 1;
  }
  for (const a of pending) {
    const id = ownerOf(a);
    if (id) out[id].pending += 1;
  }
  for (const l of lastAny) {
    if (!l.ownerId || !out[l.ownerId] || !l.publishedAt) continue;
    const at = new Date(l.publishedAt).toISOString();
    const p = out[l.ownerId];
    if (p.lastPublishedAt && p.lastPublishedAt >= at) continue;
    p.lastPublishedAt = at;
    p.lastTitle = l.title;
  }
  reminders.forEach((at, id) => {
    if (out[id]) out[id].lastRemindedAt = at;
  });
  return { monthStart: current.toISOString(), reporters: out };
}

export type ReporterPerformance = {
  monthPublished: number;
  prevMonthPublished: number;
  monthViews: number;
  avgViews: number;
  pending: number;
  daily30: number[];
  top: Array<{ id: string; title: string; slug: string | null; views: number; vsUsual: number | null }>;
};

export async function getReporterPerformance(
  reporterId: string,
  now = new Date(),
): Promise<ReporterPerformance> {
  const { current, previous } = riyadhMonthStarts(now);
  const since90 = new Date(now.getTime() - 90 * DAY_MS);
  const since = new Date(Math.min(previous.getTime(), since90.getTime()));
  const owner = or(
    eq(articles.reporterId, reporterId),
    eq(articles.authorId, reporterId),
    eq(articles.submitterId, reporterId),
  );
  const [rows, [pend]] = await Promise.all([
    db
      .select({
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        publishedAt: articles.publishedAt,
        views: articles.views,
      })
      .from(articles)
      .where(and(eq(articles.status, "published"), gte(articles.publishedAt, since), owner)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(articles)
      .where(and(awaitingEditorialNowSql, owner)),
  ]);

  const daily30 = new Array(30).fill(0);
  let monthPublished = 0;
  let prevMonthPublished = 0;
  let monthViews = 0;
  let sum90 = 0;
  let n90 = 0;
  const month: typeof rows = [];
  for (const r of rows) {
    if (!r.publishedAt) continue;
    const at = new Date(r.publishedAt);
    if (at >= current) {
      monthPublished += 1;
      monthViews += r.views ?? 0;
      month.push(r);
    } else if (at >= previous) {
      prevMonthPublished += 1;
    }
    if (at >= since90) {
      sum90 += r.views ?? 0;
      n90 += 1;
    }
    const b = dayBucket(at, now, 30);
    if (b >= 0) daily30[b] += 1;
  }
  const usual = n90 > 0 ? sum90 / n90 : 0;
  const top = month
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 3)
    .map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      views: r.views ?? 0,
      vsUsual: usual > 0 && n90 >= 3 ? Math.round(((r.views ?? 0) / usual) * 10) / 10 : null,
    }));
  return {
    monthPublished,
    prevMonthPublished,
    monthViews,
    avgViews: monthPublished > 0 ? Math.round(monthViews / monthPublished) : 0,
    pending: pend?.n ?? 0,
    daily30,
    top,
  };
}

// ============================================================
// كتّاب الرأي
// ============================================================

export type WriterWeekState = "published" | "scheduled" | "review" | "waiting" | "late" | "none";

export type WriterPulse = {
  weeks12: number[];
  avgViews: number;
  monthPublished: number;
  thisWeek: WriterWeekState;
  lastRemindedAt: string | null;
};

/** حالة مقالة الكاتب في أسبوع النشر الحالي. */
export function resolveWriterWeekState(input: {
  hasSchedule: boolean;
  weekday: number | null;
  publishedThisWeek: boolean;
  scheduledThisWeek: boolean;
  pendingCount: number;
  now: Date;
}): WriterWeekState {
  if (!input.hasSchedule || input.weekday === null) return "none";
  if (input.publishedThisWeek) return "published";
  if (input.scheduledThisWeek) return "scheduled";
  if (input.pendingCount > 0) return "review";
  const today = new Date(riyadhDayStart(input.now).getTime() + RIYADH_OFFSET_MS).getUTCDay();
  return input.weekday < today ? "late" : "waiting";
}

export async function getOpinionWritersPulse(now = new Date()): Promise<{
  weekStart: string;
  writers: Record<string, WriterPulse>;
}> {
  const writers = await listOpinionWriters();
  const ids = writers.map((w) => w.id);
  const weekStart = riyadhWeekStart(now);
  const weekEnd = new Date(weekStart.getTime() + 7 * DAY_MS);
  const { current } = riyadhMonthStarts(now);
  const out: Record<string, WriterPulse> = {};
  if (ids.length === 0) return { weekStart: weekStart.toISOString(), writers: out };

  const since = new Date(weekStart.getTime() - 11 * 7 * DAY_MS);
  const [rows, avg, sched, reminders] = await Promise.all([
    db
      .select({ authorId: articles.authorId, publishedAt: articles.publishedAt })
      .from(articles)
      .where(
        and(
          eq(articles.articleType, "opinion"),
          eq(articles.status, "published"),
          inArray(articles.authorId, ids),
          gte(articles.publishedAt, new Date(Math.min(since.getTime(), current.getTime()))),
        ),
      ),
    db
      .select({
        authorId: articles.authorId,
        avgViews: sql<number>`coalesce(round(avg(${articles.views})), 0)::int`,
      })
      .from(articles)
      .where(
        and(
          eq(articles.articleType, "opinion"),
          eq(articles.status, "published"),
          inArray(articles.authorId, ids),
        ),
      )
      .groupBy(articles.authorId),
    db
      .select({ authorId: articles.authorId, scheduledAt: articles.scheduledAt })
      .from(articles)
      .where(
        and(
          eq(articles.articleType, "opinion"),
          eq(articles.status, "scheduled"),
          inArray(articles.authorId, ids),
          gte(articles.scheduledAt, weekStart),
        ),
      ),
    lastRemindersFor("opinion_writer_reminder", ids),
  ]);

  const avgBy = new Map(avg.map((a) => [a.authorId, a.avgViews]));
  for (const w of writers) {
    const mine = rows.filter((r) => r.authorId === w.id && r.publishedAt);
    const weeks12 = new Array(12).fill(0);
    let monthPublished = 0;
    let publishedThisWeek = false;
    for (const r of mine) {
      const at = new Date(r.publishedAt as Date);
      const b = weekBucket(at, now, 12);
      if (b >= 0) weeks12[b] += 1;
      if (at >= current) monthPublished += 1;
      if (at >= weekStart && at < weekEnd) publishedThisWeek = true;
    }
    const scheduledThisWeek = sched.some(
      (s) => s.authorId === w.id && s.scheduledAt && new Date(s.scheduledAt) < weekEnd,
    );
    out[w.id] = {
      weeks12,
      avgViews: avgBy.get(w.id) ?? 0,
      monthPublished,
      thisWeek: resolveWriterWeekState({
        hasSchedule: !!w.schedule && w.schedule.active,
        weekday: w.schedule?.weekday ?? null,
        publishedThisWeek,
        scheduledThisWeek,
        pendingCount: w.pendingCount,
        now,
      }),
      lastRemindedAt: reminders.get(w.id) ?? null,
    };
  }
  return { weekStart: weekStart.toISOString(), writers: out };
}

// ============================================================
// «ذكّره» — بريد واحد يرسله المسؤول بضغطة
// ============================================================

export class ReminderError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function assertCooldown(kind: string, id: string) {
  const last = (await lastRemindersFor(kind, [id])).get(id);
  if (last && Date.now() - new Date(last).getTime() < REMINDER_COOLDOWN_MS) {
    throw new ReminderError("أُرسل له تذكير خلال آخر 20 ساعة", 429);
  }
}

function wrapEmail(name: string, lines: string[]): { html: string; text: string } {
  const text = [`أهلًا ${name}،`, "", ...lines, "", "فريق سبق"].join("\n");
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;color:#1B2B3A">
<p>أهلًا ${escapeHtml(name)}،</p>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}<p>فريق سبق</p></div>`;
  return { html, text };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

async function loadPerson(id: string) {
  const [u] = await db
    .select({ id: users.id, email: users.email, firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!u) throw new ReminderError("الشخص غير موجود", 404);
  if (!u.email) throw new ReminderError("لا يوجد بريد لهذا الشخص", 400);
  return { ...u, email: u.email, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || "زميلنا" };
}

export async function sendReporterLicenseReminder(reporterId: string, adminId: string) {
  const reporter = (await listReporters()).find((r) => r.id === reporterId);
  if (!reporter) throw new ReminderError("المراسل غير موجود", 404);
  await assertCooldown("reporter_license_reminder", reporterId);
  const person = await loadPerson(reporterId);
  const lic = reporter.mediaLicense;
  const expires = lic.expiresAt ? new Date(lic.expiresAt).toLocaleDateString("en-GB") : null;
  const line = !lic.number
    ? "لم يُرفع ترخيصك المهني في حسابك بعد. ارفعه من «ملفي» في لوحة سبق حتى تُنشر أخبارك دون توقف."
    : lic.expired
      ? `انتهى ترخيصك المهني${expires ? ` في ${expires}` : ""}. جدّده وارفع الترخيص الجديد من «ملفي» في لوحة سبق لتعود أخبارك للنشر.`
      : `يقترب انتهاء ترخيصك المهني${expires ? ` (${expires})` : ""}. جدّده وارفع الترخيص الجديد من «ملفي» في لوحة سبق قبل انتهائه.`;
  const { html, text } = wrapEmail(person.name, [line]);
  const r = await sendEmailNotification({ to: person.email, subject: "تذكير بترخيصك المهني — سبق", html, text });
  if (!r.success) throw new ReminderError("تعذر إرسال البريد", 502);
  await logActivity({
    userId: adminId,
    action: "remind",
    entityType: "reporter_license_reminder",
    entityId: reporterId,
  });
  return { sentAt: new Date().toISOString() };
}

export async function sendOpinionWriterReminder(writerId: string, adminId: string) {
  const writer = (await listOpinionWriters()).find((w) => w.id === writerId);
  if (!writer) throw new ReminderError("الكاتب غير موجود", 404);
  if (!writer.schedule) throw new ReminderError("لا يوم نشر محددًا لهذا الكاتب", 400);
  await assertCooldown("opinion_writer_reminder", writerId);
  const person = await loadPerson(writerId);
  const day = ARABIC_DAYS[writer.schedule.weekday] ?? "";
  const slot = writer.nextSlot ? new Date(writer.nextSlot).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" }) : null;
  const lines = [
    `نذكّرك بموعد مقالتك الأسبوعية في سبق يوم ${day} الساعة ${writer.schedule.publishTime}${slot ? ` (${slot})` : ""}.`,
    "أرسل مقالتك من مساحة الكاتب قبل موعدها بيومين على الأقل حتى تمر بالمراجعة وتُنشر في وقتها.",
  ];
  const { html, text } = wrapEmail(person.name, lines);
  const r = await sendEmailNotification({ to: person.email, subject: "تذكير بموعد مقالتك — سبق", html, text });
  if (!r.success) throw new ReminderError("تعذر إرسال البريد", 502);
  await logActivity({
    userId: adminId,
    action: "remind",
    entityType: "opinion_writer_reminder",
    entityId: writerId,
  });
  return { sentAt: new Date().toISOString() };
}
