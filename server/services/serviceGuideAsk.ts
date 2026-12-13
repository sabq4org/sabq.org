// «اسأل مُعين» في دليل سبق للخدمات (/services/guide).
// مُعين يجيب من نصوص الدليل المنشورة ومواعيده فقط عبر بوابة الذكاء الاصطناعي (Haiku 5.5)،
// وكل إجابة مربوطة برابط صفحة من الدليل. الأسئلة تُجمّع بلا بيانات زائر لفريق الدليل.
// التشغيل من لوحة التحكم (system_settings «service_guide_ask»)، ويبدأ مغلقًا للعموم ومفتوحًا للمدير.
// الحماية: حد لكل IP في المسار، سقف يومي هنا، وحفظ الإجابة 6 ساعات لكل سؤال.

import { createHash } from "node:crypto";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { aiGateway } from "../ai/gateway";
import { getRedisClient } from "../redis";
import { memoryCache } from "../memoryCache";
import { systemSettings } from "@shared/schema";
import { deskItems } from "@shared/servicePages/guideDeskSchema";
import { guideVisitorQuestions } from "@shared/servicePages/guideAskSchema";
import {
  ASK_SYSTEM_PROMPT, buildAskContext, hasPersonalData, parseAskReply, questionKey, type AskResult,
} from "@shared/servicePages/guideAsk";
import { upcomingDates } from "@shared/servicePages/guideDirectory";
import type { GuideEntry } from "@shared/servicePages/guideEntries";
import { formatRiyadhDayLabel, riyadhDateISO } from "@shared/mawaeed/dates";
import { loadGuideEntries } from "./serviceGuideStore";
import { getPublicPage } from "./mawaeedService";

export const GUIDE_ASK_FEATURE = "service-guide-ask";
const SETTINGS_KEY = "service_guide_ask";
const PROMPT_VERSION = "v1";
const CACHE_TTL_SECONDS = 6 * 3600;
const TIMEOUT_MS = 12_000;
const DEFAULT_DAILY_LIMIT = 2000;

export type GuideAskSettings = { enabled: boolean; dailyLimit: number };

const settingsSchema = z.strictObject({
  enabled: z.boolean(),
  dailyLimit: z.number().int().min(0).max(100_000),
});

export class GuideAskError extends Error {
  constructor(readonly code: "ASK_DISABLED" | "ASK_DAILY_LIMIT" | "ASK_FAILED", message: string) {
    super(message);
  }
}

export async function readAskSettings(): Promise<GuideAskSettings> {
  const cached = memoryCache.get<GuideAskSettings>(`${SETTINGS_KEY}:settings`);
  if (cached) return cached;
  const rows = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, SETTINGS_KEY)).limit(1);
  const parsed = settingsSchema.safeParse(rows[0]?.value);
  // صف غائب أو تالف = مغلق للعموم.
  const value = parsed.success ? parsed.data : { enabled: false, dailyLimit: DEFAULT_DAILY_LIMIT };
  memoryCache.set(`${SETTINGS_KEY}:settings`, value, 30_000);
  return value;
}

export async function writeAskSettings(body: unknown): Promise<GuideAskSettings> {
  const value = settingsSchema.parse(body);
  await db.insert(systemSettings)
    .values({ key: SETTINGS_KEY, value, category: "system", isPublic: false })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
  memoryCache.delete(`${SETTINGS_KEY}:settings`);
  return value;
}

function cacheKey(key: string, day: string): string {
  return `guide-ask:${PROMPT_VERSION}:${day}:${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
}

async function readCache(key: string): Promise<AskResult | null> {
  const local = memoryCache.get<AskResult>(key);
  if (local) return local;
  const redis = getRedisClient();
  if (!redis) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AskResult;
    memoryCache.set(key, parsed, 10 * 60_000);
    return parsed;
  } catch {
    return null;
  }
}

async function writeCache(key: string, value: AskResult): Promise<void> {
  memoryCache.set(key, value, 10 * 60_000);
  const redis = getRedisClient();
  if (!redis) return;
  try {
    await redis.set(key, JSON.stringify(value), { expiration: { type: "EX", value: CACHE_TTL_SECONDS } });
  } catch {
    // الكاش لتوفير التكلفة فقط.
  }
}

/** يحجز مكانًا من السقف اليومي للأسئلة الجديدة (Redis عبر النسختين، وإلا ذاكرة النسخة). */
async function takeDailySlot(limit: number, day: string): Promise<boolean> {
  if (limit === 0) return false;
  const key = `guide-ask:count:${day}`;
  const redis = getRedisClient();
  if (redis) {
    try {
      return (await redis.incrWithTtl(key, 2 * 24 * 3600)) <= limit;
    } catch {
      // نسقط إلى عدّاد الذاكرة.
    }
  }
  const current = memoryCache.get<number>(key) ?? 0;
  if (current >= limit) return false;
  memoryCache.set(key, current + 1, 26 * 3600_000);
  return true;
}

function topicFor(href: string | null, entries: readonly GuideEntry[]): string | null {
  if (!href) return null;
  const slug = href.split("/").pop() ?? "";
  return entries.find((entry) => entry.slug === slug)?.group ?? null;
}

let tableWarned = false;
/** يسجّل السؤال مجمّعًا. فشل التسجيل لا يُفشل الإجابة (الجدول يُنشأ بملف SQL قبل الدمج). */
async function logQuestion(key: string, sample: string, result: AskResult, topic: string | null): Promise<void> {
  if (result.status === "personal") return;
  const answered = result.status === "answered";
  const sourceHref = answered ? result.source.href : null;
  try {
    await db.insert(guideVisitorQuestions)
      .values({ questionKey: key, sample, answered, sourceHref, topic })
      .onConflictDoUpdate({
        target: guideVisitorQuestions.questionKey,
        set: {
          askedCount: sql`${guideVisitorQuestions.askedCount} + 1`,
          lastAskedAt: new Date(),
          answered,
          sourceHref,
          topic: sql`coalesce(${topic}, ${guideVisitorQuestions.topic})`,
        },
      });
  } catch (error) {
    if (!tableWarned) console.warn("[guide-ask] question log failed:", (error as Error).message);
    tableWarned = true;
  }
}

const inflight = new Map<string, Promise<AskResult>>();

export async function askMueen(question: string, opts: { staff: boolean }, now = new Date()): Promise<{ result: AskResult; cached: boolean }> {
  if (hasPersonalData(question)) return { result: { status: "personal" }, cached: false };
  const settings = await readAskSettings();
  if (!settings.enabled && !opts.staff) throw new GuideAskError("ASK_DISABLED", "مُعين لا يجيب الآن، استخدم البحث.");
  const key = questionKey(question);
  const day = riyadhDateISO(now);
  const cKey = cacheKey(key, day);
  const hit = await readCache(cKey);
  if (hit) {
    void logQuestion(key, question, hit, null);
    return { result: hit, cached: true };
  }
  const running = inflight.get(cKey);
  if (running) return { result: await running, cached: false };

  const job = (async (): Promise<AskResult> => {
    if (!(await takeDailySlot(settings.dailyLimit, day))) {
      throw new GuideAskError("ASK_DAILY_LIMIT", "مُعين أجاب عن أسئلة كثيرة اليوم. استخدم البحث أو تصفح المواضيع.");
    }
    const entries = await loadGuideEntries();
    const view = await getPublicPage(null, null, now).catch(() => null);
    const series = Array.isArray(view?.series) ? view.series : [];
    const context = buildAskContext(entries, upcomingDates(series, day), formatRiyadhDayLabel(now.toISOString()));
    let content: string;
    try {
      const res = await aiGateway.complete({
        feature: GUIDE_ASK_FEATURE,
        timeoutMs: TIMEOUT_MS,
        messages: [
          { role: "system", content: `${ASK_SYSTEM_PROMPT}\n\nنص الدليل:\n${context.text}` },
          { role: "user", content: `سؤال الزائر: ${question}` },
        ],
        options: { jsonMode: true, maxTokens: 400, cacheSystemPrompt: true },
      });
      content = res.content;
    } catch (error) {
      console.error("[guide-ask] model failed:", (error as Error).message);
      throw new GuideAskError("ASK_FAILED", "تعذر على مُعين الإجابة الآن، وهذه أقرب الخدمات لسؤالك.");
    }
    const result = parseAskReply(content, context.refs);
    await writeCache(cKey, result);
    void logQuestion(key, question, result, topicFor(result.status === "answered" ? result.source.href : null, entries));
    return result;
  })();
  inflight.set(cKey, job);
  try {
    return { result: await job, cached: false };
  } finally {
    inflight.delete(cKey);
  }
}

// ── لوحة التحكم: أسئلة الزوار ─────────────────────────────────────────

export type VisitorQuestionRow = {
  id: string; sample: string; askedCount: number; topic: string | null; lastAskedAt: string;
};
export type VisitorQuestionsView = {
  settings: GuideAskSettings;
  week: { asked: number; answered: number };
  open: VisitorQuestionRow[];
};

export async function visitorQuestionsView(now = new Date()): Promise<VisitorQuestionsView> {
  const since = new Date(now.getTime() - 7 * 24 * 3600_000);
  const [settings, totals, open] = await Promise.all([
    readAskSettings(),
    db.select({
      asked: sql<number>`coalesce(sum(${guideVisitorQuestions.askedCount}), 0)::int`,
      answered: sql<number>`coalesce(sum(case when ${guideVisitorQuestions.answered} then ${guideVisitorQuestions.askedCount} else 0 end), 0)::int`,
    }).from(guideVisitorQuestions).where(gte(guideVisitorQuestions.lastAskedAt, since)),
    db.select().from(guideVisitorQuestions)
      .where(and(eq(guideVisitorQuestions.answered, false), isNull(guideVisitorQuestions.handledAt), gte(guideVisitorQuestions.lastAskedAt, since)))
      .orderBy(desc(guideVisitorQuestions.askedCount), desc(guideVisitorQuestions.lastAskedAt))
      .limit(50),
  ]);
  return {
    settings,
    week: { asked: Number(totals[0]?.asked ?? 0), answered: Number(totals[0]?.answered ?? 0) },
    open: open.map((row) => ({
      id: row.id, sample: row.sample, askedCount: row.askedCount, topic: row.topic, lastAskedAt: row.lastAskedAt.toISOString(),
    })),
  };
}

const topicSchema = z.enum(["salaries", "citizen", "security", "pensions", "education", "housing", "government", "bills"]);

/** يرسل سؤالًا لطابور مكتب مُعين بندًا جديدًا ليكتب له صفحة إجابة بعد مراجعة المحرر. */
export async function sendQuestionToDesk(id: string, body: unknown): Promise<{ deskItemId: string }> {
  const { topic } = z.strictObject({ topic: topicSchema }).parse(body);
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(guideVisitorQuestions).where(eq(guideVisitorQuestions.id, id)).limit(1).for("update");
    if (!row) throw new GuideAskError("ASK_FAILED", "not_found");
    if (row.deskItemId) return { deskItemId: row.deskItemId };
    const [item] = await tx.insert(deskItems)
      .values({ topic, intent: `visitor:${row.id}`, cycle: "visitor-questions", question: row.sample.slice(0, 500) })
      .onConflictDoUpdate({ target: [deskItems.topic, deskItems.intent, deskItems.cycle], set: { updatedAt: new Date() } })
      .returning({ id: deskItems.id });
    await tx.update(guideVisitorQuestions).set({ handledAt: new Date(), deskItemId: item.id, topic }).where(eq(guideVisitorQuestions.id, id));
    return { deskItemId: item.id };
  });
}

/** «أفادتني/لا» على إجابة: يزيد العدّاد على السؤال المجمّع إن كان مسجّلًا. */
export async function recordFeedback(question: string, helpful: boolean): Promise<{ ok: true }> {
  const key = questionKey(question);
  try {
    await db.update(guideVisitorQuestions)
      .set(helpful ? { helpfulYes: sql`${guideVisitorQuestions.helpfulYes} + 1` } : { helpfulNo: sql`${guideVisitorQuestions.helpfulNo} + 1` })
      .where(eq(guideVisitorQuestions.questionKey, key));
  } catch (error) {
    console.warn("[guide-ask] feedback failed:", (error as Error).message);
  }
  return { ok: true };
}

export async function dismissQuestion(id: string): Promise<{ ok: true }> {
  await db.update(guideVisitorQuestions).set({ handledAt: new Date() }).where(eq(guideVisitorQuestions.id, id));
  return { ok: true };
}
