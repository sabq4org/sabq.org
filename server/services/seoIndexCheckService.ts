// سرعة الأرشفة في Google: يسأل URL Inspection API عن كل خبر جديد بعد 10 دقائق وبعد ساعة من نشره،
// ويحفظ النتيجة في seo_index_checks. يعيد استخدام حساب الخدمة وخاصية Search Console نفسيهما
// في seoWeeklyService (نطاق قراءة فقط). لا يطلب فهرسة ولا يغيّر شيئًا في الموقع أو في Search Console.
// الحصة: 2000 فحص يوميًا و600 في الدقيقة للخاصية؛ الاستهلاك المتوقع نحو 350 يوميًا.

import * as Sentry from "@sentry/node";
import { and, desc, gte, inArray, isNotNull, lte, ne, sql, eq } from "drizzle-orm";
import { db } from "../db";
import { articles, enArticles, urArticles, seoIndexChecks } from "@shared/schema";
import {
  INDEX_CHECK_CATCHUP_MIN,
  INDEX_CHECK_LOOKBACK_MIN,
  articlePublicUrl,
  classifyInspectionError,
  dueSlots,
  riyadhRangeStart,
  slotIsLate,
  summarizeIndexChecks,
  type IndexCheckLanguage,
  type IndexCheckSlot,
  type IndexSpeedDay,
  type InspectionErrorKind,
} from "@shared/seoIndexChecks";
import { GSC_SITE, accessToken, maskedServiceAccount } from "./seoWeeklyService";

const INSPECT_ENDPOINT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const MINUTE_MS = 60 * 1000;

/** سقف 24 ساعة متحركة، أقل من حصة Google (2000) ليبقى هامش للفحص اليدوي في Search Console. */
const DAILY_CAP = Math.max(0, Number(process.env.SEO_INDEX_CHECKS_DAILY_CAP) || 1200);
/** أقصى فحوص في الدورة الواحدة (كل دقيقة)، بعيدًا عن حد 600/دقيقة. */
const PER_TICK_CAP = 20;
const QUOTA_PAUSE_MS = 15 * MINUTE_MS;
const ACCESS_PAUSE_MS = 6 * 60 * MINUTE_MS;
const TABLE_RECHECK_MS = 60 * MINUTE_MS;

export type AccessProblem = { code: string; message: string | null; at: string };

// التوقف المؤقت يخص القائد فقط (هو من يستدعي Google). مشكلة الصلاحية نفسها تُحفظ صفًا في الجدول
// (status=error, error_code=no_access|api_disabled) فتقرؤها النسختان، وتبقى بعد انتقال القيادة.
let pausedUntil = 0;
let lastAccessKind: InspectionErrorKind | null = null;
/** بعد الإقلاع أو انتهاء توقف: دورة استدراك تسجل المواعيد الفائتة. */
let needCatchUp = true;
let tableReady: boolean | null = null;
let tableCheckedAt = 0;

export function isSeoIndexChecksEnabled(): boolean {
  return (process.env.SEO_INDEX_CHECKS || "on").toLowerCase() !== "off";
}

export class InspectionError extends Error {
  constructor(message: string, public kind: InspectionErrorKind, public status: number) {
    super(message);
  }
}

export type InspectionResult = {
  verdict: string | null;
  coverageState: string | null;
  indexingState: string | null;
  pageFetchState: string | null;
  robotsTxtState: string | null;
  lastCrawlTime: Date | null;
  googleCanonical: string | null;
};

type IndexStatusResult = {
  verdict?: string;
  coverageState?: string;
  indexingState?: string;
  pageFetchState?: string;
  robotsTxtState?: string;
  lastCrawlTime?: string;
  googleCanonical?: string;
};

export function parseInspection(body: unknown): InspectionResult {
  const r = ((body as { inspectionResult?: { indexStatusResult?: IndexStatusResult } })?.inspectionResult?.indexStatusResult ??
    {}) as IndexStatusResult;
  const crawl = r.lastCrawlTime ? new Date(r.lastCrawlTime) : null;
  return {
    verdict: r.verdict ?? null,
    coverageState: r.coverageState ?? null,
    indexingState: r.indexingState ?? null,
    pageFetchState: r.pageFetchState ?? null,
    robotsTxtState: r.robotsTxtState ?? null,
    lastCrawlTime: crawl && !Number.isNaN(crawl.getTime()) ? crawl : null,
    googleCanonical: r.googleCanonical ?? null,
  };
}

/** فحص رابط واحد. يرمي InspectionError بنوع الخطأ (حصة، صلاحية، واجهة معطلة، غيره). */
export async function inspectUrl(url: string): Promise<InspectionResult> {
  let token: string;
  try {
    token = await accessToken();
  } catch (error) {
    const e = error as Error & { code?: string };
    throw new InspectionError(e.message, e.code === "not_configured" ? "no_access" : "other", 0);
  }
  const res = await fetch(INSPECT_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ inspectionUrl: url, siteUrl: GSC_SITE, languageCode: "en-US" }),
    signal: AbortSignal.timeout(30000),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } };
  if (!res.ok) {
    const message = `${data.error?.status ?? ""} ${data.error?.message || `HTTP ${res.status}`}`.trim();
    throw new InspectionError(message, classifyInspectionError(res.status, message), res.status);
  }
  return parseInspection(data);
}

async function isTableReady(now: number): Promise<boolean> {
  if (tableReady === true) return true;
  if (tableReady === false && now - tableCheckedAt < TABLE_RECHECK_MS) return false;
  const res = await db.execute(sql`SELECT to_regclass('public.seo_index_checks') IS NOT NULL AS ready`);
  tableReady = Boolean((res.rows[0] as { ready?: boolean } | undefined)?.ready);
  tableCheckedAt = now;
  if (!tableReady) console.warn("[SeoIndexChecks] table seo_index_checks is missing — waiting for the migration");
  return tableReady;
}

type Candidate = { language: IndexCheckLanguage; articleId: string; url: string; publishedAt: Date };

async function recentArticles(now: Date, from: Date, limit: number): Promise<Candidate[]> {
  const to = new Date(now.getTime() - 10 * MINUTE_MS);
  // نفس شروط خريطة أخبار Google (sitemap-news.xml): منشور، بعنوان، تاريخ نشره مضى.
  const [ar, en, ur] = await Promise.all([
    db
      .select({ id: articles.id, slug: articles.slug, englishSlug: articles.englishSlug, publishedAt: articles.publishedAt })
      .from(articles)
      .where(and(eq(articles.status, "published"), isNotNull(articles.title), ne(articles.title, ""), gte(articles.publishedAt, from), lte(articles.publishedAt, to)))
      .orderBy(desc(articles.publishedAt))
      .limit(limit),
    db
      .select({ id: enArticles.id, slug: enArticles.slug, englishSlug: enArticles.englishSlug, publishedAt: enArticles.publishedAt })
      .from(enArticles)
      .where(and(eq(enArticles.status, "published"), isNotNull(enArticles.title), ne(enArticles.title, ""), gte(enArticles.publishedAt, from), lte(enArticles.publishedAt, to)))
      .orderBy(desc(enArticles.publishedAt))
      .limit(limit),
    db
      .select({ id: urArticles.id, slug: urArticles.slug, englishSlug: urArticles.englishSlug, publishedAt: urArticles.publishedAt })
      .from(urArticles)
      .where(and(eq(urArticles.status, "published"), isNotNull(urArticles.title), ne(urArticles.title, ""), gte(urArticles.publishedAt, from), lte(urArticles.publishedAt, to)))
      .orderBy(desc(urArticles.publishedAt))
      .limit(limit),
  ]);
  type Row = { id: string; slug: string; englishSlug: string | null; publishedAt: Date | null };
  const out: Candidate[] = [];
  const add = (language: IndexCheckLanguage, rows: Row[]) => {
    for (const r of rows) {
      const slug = r.englishSlug || r.slug;
      if (!slug || !r.publishedAt) continue;
      out.push({ language, articleId: r.id, url: articlePublicUrl(language, slug), publishedAt: r.publishedAt });
    }
  };
  add("ar", ar);
  add("en", en);
  add("ur", ur);
  return out;
}

/** أقدم نشاط للمهمة: لا استدراك لأخبار نُشرت قبل أن تبدأ المهمة أصلًا. */
async function firstCheckAt(): Promise<Date | null> {
  // epoch رقمي لتفادي تفسير نص التاريخ بتوقيت الخادم المحلي.
  const [row] = await db
    .select({ epoch: sql<number | null>`extract(epoch from min(${seoIndexChecks.checkedAt}))::float8` })
    .from(seoIndexChecks);
  return row?.epoch == null ? null : new Date(Number(row.epoch) * 1000);
}

async function apiCallsLast24h(now: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(seoIndexChecks)
    .where(and(gte(seoIndexChecks.checkedAt, new Date(now.getTime() - 24 * 60 * MINUTE_MS)), ne(seoIndexChecks.status, "missed")));
  return Number(row?.n ?? 0);
}

function noteAccessProblem(kind: InspectionErrorKind, message: string, now: Date) {
  const first = lastAccessKind !== kind;
  lastAccessKind = kind;
  pausedUntil = now.getTime() + ACCESS_PAUSE_MS;
  console.error(`[SeoIndexChecks] paused 6h — ${kind}: ${message}`);
  if (first) {
    Sentry.captureMessage(`SEO index checks paused: ${kind}`, {
      level: "warning",
      tags: { subsystem: "seo-index-checks" },
      extra: { message: message.slice(0, 500) },
    });
  }
}

export type TickResult = { skipped?: string; inspected: number; missed: number; errors: number };

/** دورة واحدة (كل دقيقة على القائد). لا ترمي. */
export async function runSeoIndexCheckTick(now: Date = new Date()): Promise<TickResult> {
  const result: TickResult = { inspected: 0, missed: 0, errors: 0 };
  try {
    if (!isSeoIndexChecksEnabled()) return { ...result, skipped: "disabled" };
    if (now.getTime() < pausedUntil) {
      needCatchUp = true;
      return { ...result, skipped: "paused" };
    }
    if (!(await isTableReady(now.getTime()))) return { ...result, skipped: "no_table" };

    // دورة عادية: آخر 95 دقيقة. دورة استدراك (بعد إقلاع أو توقف، وكل نصف ساعة): آخر 26 ساعة،
    // من دون أخبار سبقت أول نشاط للمهمة، فتُسجَّل المواعيد الفائتة missed ولا تختفي من التغطية.
    let from = new Date(now.getTime() - INDEX_CHECK_LOOKBACK_MIN * MINUTE_MS);
    let limit = 300;
    if (needCatchUp || now.getUTCMinutes() % 30 === 0) {
      needCatchUp = false;
      const first = await firstCheckAt();
      const catchUpFrom = new Date(now.getTime() - INDEX_CHECK_CATCHUP_MIN * MINUTE_MS);
      if (first) {
        // أول نشاط فحص خبرًا نُشر قبله بنافذة الدورة العادية؛ لا أبعد من ذلك ولا من 26 ساعة.
        const firstFloor = new Date(first.getTime() - INDEX_CHECK_LOOKBACK_MIN * MINUTE_MS);
        const floor = firstFloor > catchUpFrom ? firstFloor : catchUpFrom;
        if (floor < from) from = floor;
      }
      limit = 1500;
    }
    const candidates = await recentArticles(now, from, limit);
    if (!candidates.length) return result;

    const existing = await db
      .select({ language: seoIndexChecks.language, articleId: seoIndexChecks.articleId, slot: seoIndexChecks.slot })
      .from(seoIndexChecks)
      .where(inArray(seoIndexChecks.articleId, candidates.map((c) => c.articleId)));
    const done = new Map<string, Set<IndexCheckSlot>>();
    for (const e of existing) {
      const key = `${e.language}:${e.articleId}`;
      if (!done.has(key)) done.set(key, new Set());
      done.get(key)!.add(e.slot as IndexCheckSlot);
    }

    const work = candidates
      .flatMap((c) => dueSlots(c.publishedAt, now, done.get(`${c.language}:${c.articleId}`) ?? new Set()).map((d) => ({ ...c, ...d })))
      .sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
    if (!work.length) return result;

    let budget = Math.min(PER_TICK_CAP, DAILY_CAP - (await apiCallsLast24h(now)));
    const base = (w: (typeof work)[number]) => ({
      language: w.language,
      articleId: w.articleId,
      url: w.url,
      publishedAt: w.publishedAt,
      slot: w.slot,
    });

    for (const w of work) {
      // التأخر يُعاد حسابه بالوقت الفعلي قبل كل طلب: الطلبات متتابعة وقد يطول الواحد حتى 30 ثانية.
      if (w.late || slotIsLate(w.slot, w.publishedAt, new Date())) {
        await db.insert(seoIndexChecks).values({ ...base(w), status: "missed" }).onConflictDoNothing();
        result.missed++;
        continue;
      }
      if (budget <= 0) continue; // ينتظر الدورة التالية؛ وإن فات وقته يُسجل missed
      budget--;
      try {
        const r = await inspectUrl(w.url);
        await db.insert(seoIndexChecks).values({ ...base(w), status: "ok", ...r }).onConflictDoNothing();
        result.inspected++;
        lastAccessKind = null;
      } catch (error) {
        const e = error instanceof InspectionError ? error : new InspectionError((error as Error).message, "other", 0);
        if (e.kind === "quota") {
          pausedUntil = now.getTime() + QUOTA_PAUSE_MS;
          console.warn(`[SeoIndexChecks] quota hit, pausing 15m: ${e.message}`);
          break;
        }
        if (e.kind === "no_access" || e.kind === "api_disabled") {
          await db
            .insert(seoIndexChecks)
            .values({ ...base(w), status: "error", errorCode: e.kind, errorMessage: e.message.slice(0, 500) })
            .onConflictDoNothing();
          result.errors++;
          noteAccessProblem(e.kind, e.message, now);
          break;
        }
        await db
          .insert(seoIndexChecks)
          .values({ ...base(w), status: "error", errorCode: String(e.status || "fetch"), errorMessage: e.message.slice(0, 500) })
          .onConflictDoNothing();
        result.errors++;
      }
    }
    return result;
  } catch (error) {
    console.error("[SeoIndexChecks] tick failed:", error);
    Sentry.captureException(error, { tags: { subsystem: "seo-index-checks" } });
    return { ...result, skipped: "failed" };
  }
}

export type IndexSpeedSummary = {
  site: string;
  serviceAccount: string | null;
  enabled: boolean;
  tableReady: boolean;
  dailyCap: number;
  usedLast24h: number;
  /** آخر رفض صلاحية من Google لم يتبعه فحص ناجح (من الجدول، فتراه النسختان). */
  accessProblem: AccessProblem | null;
  days: IndexSpeedDay[];
};

/** ملخص يومي: الأخبار المفحوصة، نسبة المؤرشف عند 10 دقائق وعند ساعة، ووسيط الزمن إلى أول زحف. */
export async function getIndexSpeedSummary(daysRaw: unknown, now: Date = new Date()): Promise<IndexSpeedSummary> {
  const days = Math.min(31, Math.max(1, Math.floor(Number(daysRaw) || 7)));
  const ready = await isTableReady(now.getTime());
  const base = {
    site: GSC_SITE,
    serviceAccount: maskedServiceAccount(),
    enabled: isSeoIndexChecksEnabled(),
    tableReady: ready,
    dailyCap: DAILY_CAP,
  };
  if (!ready) return { ...base, accessProblem: null, usedLast24h: 0, days: [] };
  const rows = await db
    .select({
      language: seoIndexChecks.language,
      articleId: seoIndexChecks.articleId,
      slot: seoIndexChecks.slot,
      status: seoIndexChecks.status,
      verdict: seoIndexChecks.verdict,
      publishedAt: seoIndexChecks.publishedAt,
      lastCrawlTime: seoIndexChecks.lastCrawlTime,
    })
    .from(seoIndexChecks)
    .where(gte(seoIndexChecks.publishedAt, riyadhRangeStart(now, days)));
  return {
    ...base,
    accessProblem: await latestAccessProblem(),
    usedLast24h: await apiCallsLast24h(now),
    days: summarizeIndexChecks(rows),
  };
}

async function latestAccessProblem(): Promise<AccessProblem | null> {
  const [problem] = await db
    .select({ code: seoIndexChecks.errorCode, message: seoIndexChecks.errorMessage, at: seoIndexChecks.checkedAt })
    .from(seoIndexChecks)
    .where(and(eq(seoIndexChecks.status, "error"), inArray(seoIndexChecks.errorCode, ["no_access", "api_disabled"])))
    .orderBy(desc(seoIndexChecks.checkedAt))
    .limit(1);
  if (!problem) return null;
  const [ok] = await db
    .select({ at: seoIndexChecks.checkedAt })
    .from(seoIndexChecks)
    .where(and(eq(seoIndexChecks.status, "ok"), gte(seoIndexChecks.checkedAt, problem.at)))
    .limit(1);
  return ok ? null : { code: problem.code ?? "no_access", message: problem.message, at: problem.at.toISOString() };
}

/** فحص صلاحية حساب الخدمة على URL Inspection: يستهلك فحصًا واحدًا من الحصة. */
export async function probeUrlInspectionAccess(): Promise<{ ok: boolean; site: string; serviceAccount: string | null; code?: string; error?: string; verdict?: string | null }> {
  const base = { site: GSC_SITE, serviceAccount: maskedServiceAccount() };
  try {
    const r = await inspectUrl("https://sabq.org/");
    return { ok: true, ...base, verdict: r.verdict };
  } catch (error) {
    const e = error instanceof InspectionError ? error : new InspectionError((error as Error).message, "other", 0);
    return { ok: false, ...base, code: e.kind, error: e.message };
  }
}

/** للاختبارات فقط. */
export function __resetSeoIndexCheckState() {
  pausedUntil = 0;
  lastAccessKind = null;
  needCatchUp = true;
  tableReady = null;
  tableCheckedAt = 0;
}
