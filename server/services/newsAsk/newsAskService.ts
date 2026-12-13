// «اسأل سبق عن الخبر» في صفحة الخبر: «سَنَد» يجيب من نص الخبر وتغطيات قصته وأدلة سبق فقط
// عبر بوابة الذكاء الاصطناعي (Haiku 5.5)، وكل إجابة لها مصادر مرقمة من سبق.
// التشغيل من system_settings «news_ask» (صف غائب = مفتوح بسقف يومي افتراضي).
// الحماية: حد لكل IP في المسار، سقف يومي هنا، وحفظ الإجابة 24 ساعة لكل (خبر + نص مصادره الحالي + سؤال).

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemSettings } from "@shared/schema";
import {
  NEWS_ASK_SUGGEST_PROMPT, NEWS_ASK_SYSTEM_PROMPT, limitWords, parseSuggestions, buildNewsAskContext, hasPersonalData, parseNewsAskReply, questionKey, type NewsAskResult,
} from "@shared/newsAsk";
import { riyadhDateISO } from "@shared/mawaeed/dates";
import { db } from "../../db";
import { aiGateway } from "../../ai/gateway";
import { getRedisClient } from "../../redis";
import { memoryCache } from "../../memoryCache";
import { loadArticleGuides, loadAskableArticle, loadStorySiblings } from "./newsAskData";

export const NEWS_ASK_FEATURE = "news-ask";
const SETTINGS_KEY = "news_ask";
const PROMPT_VERSION = "v1";
const CACHE_TTL_SECONDS = 24 * 3600;
const TIMEOUT_MS = 12_000;
const DEFAULT_SETTINGS: NewsAskSettings = { enabled: true, dailyLimit: 1500 };

export type NewsAskSettings = { enabled: boolean; dailyLimit: number };

const settingsSchema = z.strictObject({
  enabled: z.boolean(),
  dailyLimit: z.number().int().min(0).max(100_000),
});

export class NewsAskError extends Error {
  constructor(readonly code: "ASK_DISABLED" | "ASK_DAILY_LIMIT" | "ASK_NOT_FOUND" | "ASK_FAILED", message: string) {
    super(message);
  }
}

export async function readNewsAskSettings(): Promise<NewsAskSettings> {
  const cached = memoryCache.get<NewsAskSettings>(`${SETTINGS_KEY}:settings`);
  if (cached) return cached;
  let value = DEFAULT_SETTINGS;
  try {
    const rows = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, SETTINGS_KEY)).limit(1);
    if (rows[0]) {
      const parsed = settingsSchema.safeParse(rows[0].value);
      // صف تالف = مغلق، حتى لا يفتح خطأ في الإعداد الباب بلا سقف.
      value = parsed.success ? parsed.data : { enabled: false, dailyLimit: 0 };
    }
  } catch {
    value = DEFAULT_SETTINGS;
  }
  memoryCache.set(`${SETTINGS_KEY}:settings`, value, 30_000);
  return value;
}

/** المفتاح يشمل نص كل المصادر: تعديل تغطية أو سحبها أو تغيير دليل يغيّر المفتاح فلا تعود إجابة قديمة. */
function cacheKey(articleId: string, sourcesText: string, key: string): string {
  const hash = createHash("sha256").update(`${articleId}|${sourcesText}|${key}`).digest("hex").slice(0, 32);
  return `news-ask:${PROMPT_VERSION}:${hash}`;
}

async function readCache(key: string): Promise<NewsAskResult | null> {
  const local = memoryCache.get<NewsAskResult>(key);
  if (local) return local;
  const redis = getRedisClient();
  if (!redis) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NewsAskResult;
    memoryCache.set(key, parsed, 10 * 60_000);
    return parsed;
  } catch {
    return null;
  }
}

async function writeCache(key: string, value: NewsAskResult): Promise<void> {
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
  const key = `news-ask:count:${day}`;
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

const inflight = new Map<string, Promise<NewsAskResult>>();

export async function askSanad(slug: string, question: string, now = new Date()): Promise<{ result: NewsAskResult; cached: boolean }> {
  if (hasPersonalData(question)) return { result: { status: "personal" }, cached: false };
  const settings = await readNewsAskSettings();
  if (!settings.enabled) throw new NewsAskError("ASK_DISABLED", "سَنَد لا يجيب الآن.");
  const article = await loadAskableArticle(slug, now);
  if (!article) throw new NewsAskError("ASK_NOT_FOUND", "هذا الخبر لا يدعم الأسئلة.");

  const [siblings, guides] = await Promise.all([
    loadStorySiblings(article.id, now).catch(() => []),
    loadArticleGuides(article).catch(() => []),
  ]);
  const context = buildNewsAskContext(article, siblings, guides);
  const cKey = cacheKey(article.id, `${article.updatedAt}|${context.text}`, questionKey(question));
  const hit = await readCache(cKey);
  if (hit) return { result: hit, cached: true };
  const running = inflight.get(cKey);
  if (running) return { result: await running, cached: false };

  const job = (async (): Promise<NewsAskResult> => {
    if (!(await takeDailySlot(settings.dailyLimit, riyadhDateISO(now)))) {
      throw new NewsAskError("ASK_DAILY_LIMIT", "سَنَد أجاب عن أسئلة كثيرة اليوم. جرّب لاحقًا.");
    }
    let content: string;
    try {
      const res = await aiGateway.complete({
        feature: NEWS_ASK_FEATURE,
        timeoutMs: TIMEOUT_MS,
        messages: [
          { role: "system", content: NEWS_ASK_SYSTEM_PROMPT },
          { role: "user", content: `مصادر سبق:\n${context.text}\n\nسؤال القارئ: ${question}` },
        ],
        options: { jsonMode: true, maxTokens: 500, cacheSystemPrompt: true },
      });
      content = res.content;
    } catch (error) {
      console.error("[news-ask] model failed:", (error as Error).message);
      throw new NewsAskError("ASK_FAILED", "تعذر على سَنَد الإجابة الآن.");
    }
    const result = parseNewsAskReply(content, context.refs);
    await writeCache(cKey, result);
    return result;
  })();
  inflight.set(cKey, job);
  try {
    return { result: await job, cached: false };
  } finally {
    inflight.delete(cKey);
  }
}

// ── أسئلة مقترحة لكل خبر ─────────────────────────────────────────────
// تُكتب مرة لكل (خبر + updatedAt) وتُحفظ 7 أيام لكل القراء؛ الفشل يُحفظ ساعة حتى لا يتكرر الاستدعاء.
export const NEWS_ASK_QUESTIONS_FEATURE = "news-ask-questions";
const QUESTIONS_TTL_SECONDS = 7 * 24 * 3600;
const QUESTIONS_MISS_TTL_SECONDS = 3600;
const QUESTIONS_DAILY_LIMIT = 3000;
const questionsInflight = new Map<string, Promise<string[]>>();

async function readQuestions(key: string): Promise<string[] | null> {
  const local = memoryCache.get<string[]>(key);
  if (local) return local;
  const redis = getRedisClient();
  if (!redis) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    memoryCache.set(key, parsed, 30 * 60_000);
    return parsed as string[];
  } catch {
    return null;
  }
}

async function writeQuestions(key: string, value: string[]): Promise<void> {
  const ttl = value.length ? QUESTIONS_TTL_SECONDS : QUESTIONS_MISS_TTL_SECONDS;
  memoryCache.set(key, value, Math.min(ttl, 30 * 60) * 1000);
  const redis = getRedisClient();
  if (!redis) return;
  try {
    await redis.set(key, JSON.stringify(value), { expiration: { type: "EX", value: ttl } });
  } catch {
    // الكاش لتوفير التكلفة فقط.
  }
}

const SLUG_TTL_MS = 60_000;
const slugInflight = new Map<string, Promise<string[]>>();

/**
 * أسئلة خاصة بالخبر، أو قائمة فارغة (خبر غير مؤهل، الخدمة مغلقة، السقف، أو فشل النموذج).
 * كل زيارة لصفحة الخبر تطلب هذا المسار، فالنتيجة تُحفظ دقيقة لكل slug مع دمج الطلبات
 * المتزامنة، حتى لا تقرأ كل زيارة متن الخبر من القاعدة.
 */
export async function suggestQuestions(slug: string, now = new Date()): Promise<string[]> {
  const slugKey = `news-ask:q-slug:${slug}`;
  const cached = memoryCache.get<string[]>(slugKey);
  if (cached) return cached;
  const running = slugInflight.get(slugKey);
  if (running) return running;
  const job = computeQuestions(slug, now).then((questions) => {
    memoryCache.set(slugKey, questions, SLUG_TTL_MS);
    return questions;
  });
  slugInflight.set(slugKey, job);
  try {
    return await job;
  } finally {
    slugInflight.delete(slugKey);
  }
}

async function computeQuestions(slug: string, now: Date): Promise<string[]> {
  const settings = await readNewsAskSettings();
  if (!settings.enabled) return [];
  const article = await loadAskableArticle(slug, now);
  if (!article) return [];
  const key = `news-ask:q:${PROMPT_VERSION}:${createHash("sha256").update(`${article.id}|${article.updatedAt}`).digest("hex").slice(0, 32)}`;
  const hit = await readQuestions(key);
  if (hit) return hit;
  const running = questionsInflight.get(key);
  if (running) return running;
  const job = (async (): Promise<string[]> => {
    if (!(await takeDailySlot(QUESTIONS_DAILY_LIMIT, `q:${riyadhDateISO(now)}`))) return [];
    let questions: string[] = [];
    try {
      const res = await aiGateway.complete({
        feature: NEWS_ASK_QUESTIONS_FEATURE,
        timeoutMs: TIMEOUT_MS,
        messages: [
          { role: "system", content: NEWS_ASK_SUGGEST_PROMPT },
          { role: "user", content: `الخبر: ${article.title}\n${limitWords(article.text, 600)}` },
        ],
        options: { jsonMode: true, maxTokens: 300, cacheSystemPrompt: true },
      });
      questions = parseSuggestions(res.content);
    } catch (error) {
      console.warn("[news-ask] questions failed:", (error as Error).message);
    }
    await writeQuestions(key, questions);
    return questions;
  })();
  questionsInflight.set(key, job);
  try {
    return await job;
  } finally {
    questionsInflight.delete(key);
  }
}
