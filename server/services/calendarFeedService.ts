/**
 * رابط الاشتراك في «تقويم سبق» من تقويم Google أو Apple (المرحلة 3).
 *
 * الرابط سري: 32 بايتًا عشوائية، ولا يُحفظ منه إلا بصمة sha256. لكل محرر رابط واحد فعّال؛
 * إنشاء رابط جديد يلغي القديم. الملف لا يحوي ملاحظات داخلية ولا أسماء المكلّفين ولا أوصاف
 * مناسبات الغرفة الداخلية.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gte, isNull, lte, ne } from "drizzle-orm";
import { db } from "../db";
import { calendarEvents, calendarFeedTokens, coveragePlans, coverageTasks, users, type CalendarFeedToken } from "@shared/schema";
import { addDays, riyadhEndOfDay, riyadhStartOfDay, riyadhYmd, toYmd, ymdToIso } from "@shared/occasionDates";
import { buildIcsCalendar, COVERAGE_TASK_TYPE_LABELS, isCoverageTaskType, type IcsEntry } from "@shared/coveragePlan";
import { storage } from "../storage";
import { worldDaysInRange } from "./worldDayOccurrences";

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
/** مدى الملف: من 30 يومًا مضت إلى سنة قادمة. */
const PAST_DAYS = 30;
const AHEAD_DAYS = 365;

export function hashFeedToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface FeedOptions {
  includeWorldDays: boolean;
  includeEvents: boolean;
  includeMyTasks: boolean;
}

function publicView(row: CalendarFeedToken | undefined) {
  if (!row) return null;
  return {
    id: row.id,
    includeWorldDays: row.includeWorldDays,
    includeEvents: row.includeEvents,
    includeMyTasks: row.includeMyTasks,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

export async function getActiveFeed(userId: string) {
  const [row] = await db
    .select()
    .from(calendarFeedTokens)
    .where(and(eq(calendarFeedTokens.userId, userId), isNull(calendarFeedTokens.revokedAt)))
    .orderBy(asc(calendarFeedTokens.createdAt))
    .limit(1);
  return publicView(row);
}

/** رابط جديد (يلغي أي رابط فعّال سابق). الرمز يُعاد مرة واحدة هنا فقط. */
export async function createFeed(userId: string, options: FeedOptions): Promise<{ token: string; feed: ReturnType<typeof publicView> }> {
  await revokeFeeds(userId);
  const token = randomBytes(32).toString("base64url");
  const [row] = await db
    .insert(calendarFeedTokens)
    .values({ userId, tokenHash: hashFeedToken(token), ...options })
    .returning();
  return { token, feed: publicView(row) };
}

export async function updateFeedOptions(userId: string, options: Partial<FeedOptions>) {
  const patch: Partial<FeedOptions> = {};
  for (const key of ["includeWorldDays", "includeEvents", "includeMyTasks"] as const) {
    if (typeof options[key] === "boolean") patch[key] = options[key];
  }
  if (Object.keys(patch).length === 0) return getActiveFeed(userId);
  const [row] = await db
    .update(calendarFeedTokens)
    .set(patch)
    .where(and(eq(calendarFeedTokens.userId, userId), isNull(calendarFeedTokens.revokedAt)))
    .returning();
  return publicView(row);
}

export async function revokeFeeds(userId: string): Promise<void> {
  await db
    .update(calendarFeedTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(calendarFeedTokens.userId, userId), isNull(calendarFeedTokens.revokedAt)));
}

/** يبني ملف iCal لرمز صالح، أو null (رمز غير صحيح أو ملغى أو حساب موقوف). */
export async function buildFeedForToken(token: string, now = new Date()): Promise<string | null> {
  if (!TOKEN_SHAPE.test(token)) return null;
  const [row] = await db
    .select({ feed: calendarFeedTokens, status: users.status })
    .from(calendarFeedTokens)
    .innerJoin(users, eq(users.id, calendarFeedTokens.userId))
    .where(and(eq(calendarFeedTokens.tokenHash, hashFeedToken(token)), isNull(calendarFeedTokens.revokedAt)))
    .limit(1);
  if (!row || row.status !== "active") return null;
  const feed = row.feed;

  const today = riyadhYmd(now);
  const from = addDays(today, -PAST_DAYS);
  const to = addDays(today, AHEAD_DAYS);
  const origin = (process.env.FRONTEND_URL || "https://sabq.org").replace(/\/$/, "");
  const entries: IcsEntry[] = [];

  if (feed.includeWorldDays) {
    const allDays = await storage.getAllWorldDays({ isActive: true });
    for (const d of worldDaysInRange(allDays, from, to)) {
      entries.push({
        uid: `world-day-${d.id}-${d.date}@sabq.org`,
        date: toYmd(d.date)!,
        title: `◍ ${d.nameAr}`,
        description: d.nameEn || null,
        url: `${origin}/dashboard/world-days?id=${encodeURIComponent(d.id)}`,
        categories: ["يوم عالمي"],
      });
    }
  }

  if (feed.includeEvents) {
    const events = await db
      .select({ id: calendarEvents.id, title: calendarEvents.title, type: calendarEvents.type, dateStart: calendarEvents.dateStart })
      .from(calendarEvents)
      .where(and(gte(calendarEvents.dateStart, riyadhStartOfDay(from)), lte(calendarEvents.dateStart, riyadhEndOfDay(to))))
      .orderBy(asc(calendarEvents.dateStart))
      .limit(1000);
    for (const e of events) {
      const ymd = toYmd(e.dateStart);
      if (!ymd) continue;
      entries.push({
        uid: `calendar-event-${e.id}@sabq.org`,
        date: ymd,
        title: e.title,
        url: `${origin}/dashboard/calendar/events/${encodeURIComponent(e.id)}`,
        categories: ["تقويم سبق"],
      });
    }
  }

  if (feed.includeMyTasks) {
    const tasks = await db
      .select({ id: coverageTasks.id, title: coverageTasks.title, taskType: coverageTasks.taskType, dueDate: coverageTasks.dueDate, occasionTitle: coveragePlans.occasionTitle })
      .from(coverageTasks)
      .innerJoin(coveragePlans, eq(coveragePlans.id, coverageTasks.planId))
      .where(
        and(
          eq(coverageTasks.assigneeId, feed.userId),
          ne(coverageTasks.status, "cancelled"),
          gte(coverageTasks.dueDate, ymdToIso(from)),
          lte(coverageTasks.dueDate, ymdToIso(to)),
        ),
      )
      .limit(500);
    for (const t of tasks) {
      const ymd = toYmd(String(t.dueDate));
      if (!ymd) continue;
      const label = isCoverageTaskType(t.taskType) ? COVERAGE_TASK_TYPE_LABELS[t.taskType] : "مهمة";
      entries.push({
        uid: `coverage-task-${t.id}@sabq.org`,
        date: ymd,
        title: `تسليم ${label}: ${t.title}`,
        description: `ضمن تغطية ${t.occasionTitle}`,
        url: `${origin}/dashboard/calendar`,
        categories: ["مهامي"],
      });
    }
  }

  // آخر استخدام، مرة في الساعة على الأكثر (تطبيقات التقويم تطلب الملف كثيرًا).
  if (!feed.lastUsedAt || now.getTime() - new Date(feed.lastUsedAt).getTime() > 60 * 60 * 1000) {
    await db.update(calendarFeedTokens).set({ lastUsedAt: now }).where(eq(calendarFeedTokens.id, feed.id));
  }

  entries.sort((a, b) => ymdToIso(a.date).localeCompare(ymdToIso(b.date)));
  return buildIcsCalendar(entries, { name: "تقويم سبق", now });
}
