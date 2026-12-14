/**
 * «إعلانات سبق»: استعلامات الخدمة الموحدة (ADR-001: المسارات لا تستورد db).
 * الإعلانات في native_ads، والأحداث في sabq_ad_events بحدث واحد لكل (إعلان، نوع، زائر، يوم).
 */
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "../db";
import { advertiserTransactions, categories, nativeAds, sabqAdEvents } from "@shared/schema";
import {
  SABQ_AD_PLACEMENTS_BY_KIND,
  bestHourWindow,
  checkAdContent,
  ctr,
  displayStatus,
  estimateGoalDay,
  isLikelyBot,
  normalizeAdImageUrl,
  normalizePlacement,
  percentOfGoal,
  riyadhDay,
  riyadhHourOf,
  SELF_SERVE_PLACEMENT,
  type SabqAdEventType,
  type SabqAdKind,
  type SabqAdPlacement,
} from "@shared/sabqAds";
import { ADVERTISER_PAUSE_MARK } from "@shared/advertiserPortal";

export class SabqAdsError extends Error {
  constructor(message: string, public httpStatus = 400) {
    super(message);
  }
}

type AdRow = typeof nativeAds.$inferSelect;

const PUBLIC_FIELDS = {
  id: nativeAds.id,
  title: nativeAds.title,
  description: nativeAds.description,
  imageUrl: nativeAds.imageUrl,
  destinationUrl: nativeAds.destinationUrl,
  callToAction: nativeAds.callToAction,
  advertiserName: nativeAds.advertiserName,
  advertiserLogo: nativeAds.advertiserLogo,
  adKind: nativeAds.adKind,
  placement: nativeAds.placement,
  priority: nativeAds.priority,
  targetCategories: nativeAds.targetCategories,
  targetDevices: nativeAds.targetDevices,
};

export type PublicAd = Omit<{ [K in keyof typeof PUBLIC_FIELDS]: AdRow[K] }, "targetCategories" | "targetDevices" | "priority">;

function deviceOf(userAgent: string | undefined): "mobile" | "tablet" | "desktop" {
  const ua = (userAgent || "").toLowerCase();
  if (/ipad|tablet/.test(ua)) return "tablet";
  if (/mobi|iphone|android/.test(ua)) return "mobile";
  return "desktop";
}

/** اختيار عشوائي موزون بالأولوية (أعلى أولوية = فرصة أكبر)، بلا تكرار. */
export function weightedPick<T extends { priority: number }>(rows: T[], limit: number, rand: () => number = Math.random): T[] {
  const pool = [...rows];
  const out: T[] = [];
  while (pool.length && out.length < limit) {
    const weights = pool.map((r) => (Math.max(1, Math.min(10, r.priority || 5)) + 1) ** 2);
    let x = rand() * weights.reduce((a, b) => a + b, 0);
    let i = 0;
    for (; i < pool.length - 1; i++) {
      x -= weights[i];
      if (x <= 0) break;
    }
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

// ─── العرض للقراء ───

/** كاش مشترك لكل موضع: الإعلانات المؤهلة تُقرأ مرة كل دقيقة لكل نسخة، مع دمج الطلبات المتزامنة. */
const SERVE_TTL_MS = 60_000;
type ServeRow = Awaited<ReturnType<typeof loadServable>>[number];
const serveCache = new Map<string, { at: number; rows: ServeRow[] }>();
const serveInflight = new Map<string, Promise<ServeRow[]>>();

async function loadServable(placement: SabqAdPlacement) {
  const now = new Date();
  return db
    .select({ ...PUBLIC_FIELDS, dailyBudgetExhaustedAt: nativeAds.dailyBudgetExhaustedAt })
    .from(nativeAds)
    .where(
      and(
        eq(nativeAds.status, "active"),
        eq(nativeAds.placement, placement),
        lte(nativeAds.startDate, now),
        or(isNull(nativeAds.endDate), gte(nativeAds.endDate, now)),
        or(isNull(nativeAds.goalImpressions), sql`${nativeAds.viewableImpressions} < ${nativeAds.goalImpressions}`),
      ),
    )
    .limit(50);
}

async function servableRows(placement: SabqAdPlacement): Promise<ServeRow[]> {
  const hit = serveCache.get(placement);
  if (hit && Date.now() - hit.at < SERVE_TTL_MS) return hit.rows;
  const running = serveInflight.get(placement);
  if (running) return running;
  const p = loadServable(placement)
    .then((rows) => {
      serveCache.set(placement, { at: Date.now(), rows });
      return rows;
    })
    .finally(() => serveInflight.delete(placement));
  serveInflight.set(placement, p);
  return p;
}

/** يُمسح عند أي تغيير من اللوحة حتى يظهر القرار فورًا على هذه النسخة. */
export function clearServeCache(): void {
  serveCache.clear();
}

/** التصنيفات المستهدفة قد تُحفظ بالمعرّف (لوحة المعلن والمحتوى المدفوع) أو بالـ slug. */
const categoryIdCache = new Map<string, { at: number; id: string | null }>();
async function categoryIdOf(slug: string): Promise<string | null> {
  const hit = categoryIdCache.get(slug);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.id;
  const [row] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).limit(1);
  const id = row?.id ?? null;
  if (categoryIdCache.size > 500) categoryIdCache.clear();
  categoryIdCache.set(slug, { at: Date.now(), id });
  return id;
}

export async function serveAds(input: { placement: SabqAdPlacement; category?: string | null; userAgent?: string; limit: number }): Promise<PublicAd[]> {
  // أسفل الخبر فقط (2026-12-14): بقية أماكن الموقع حصرية لشركة DMS، فلا يُقدَّم فيها إعلان من «إعلانات سبق».
  if (input.placement !== SELF_SERVE_PLACEMENT) return [];
  const rows = await servableRows(input.placement);
  if (rows.length === 0) return [];
  const today = riyadhDay();
  const device = deviceOf(input.userAgent);
  const needsCategory = rows.some((r) => Array.isArray(r.targetCategories) && r.targetCategories.some(Boolean));
  const catKeys = new Set<string>();
  if (input.category && needsCategory) {
    catKeys.add(input.category);
    const id = await categoryIdOf(input.category).catch(() => null);
    if (id) catKeys.add(id);
  }
  const fit = rows.filter((r) => {
    if (r.dailyBudgetExhaustedAt && riyadhDay(new Date(r.dailyBudgetExhaustedAt)) === today) return false;
    if (r.targetDevices && r.targetDevices !== "all" && r.targetDevices !== device) return false;
    const cats = Array.isArray(r.targetCategories) ? r.targetCategories.filter(Boolean) : [];
    return cats.length === 0 || cats.some((c) => catKeys.has(c));
  });
  return weightedPick(fit, input.limit).map(({ targetCategories: _c, targetDevices: _d, priority: _p, dailyBudgetExhaustedAt: _x, ...ad }) => ({
    ...ad,
    imageUrl: normalizeAdImageUrl(ad.imageUrl),
    advertiserLogo: ad.advertiserLogo ? normalizeAdImageUrl(ad.advertiserLogo) : ad.advertiserLogo,
  }));
}

// ─── الأحداث ───

function visitorKeyOf(ip: string, userAgent: string, day: string): string {
  const salt = process.env.SESSION_SECRET || "sabq-ads";
  return createHash("sha256").update(`${salt}|${ip}|${userAgent}|${day}`).digest("hex").slice(0, 32);
}

const COUNTER: Record<SabqAdEventType, "impressions" | "viewableImpressions" | "clicks"> = {
  loaded: "impressions",
  viewable: "viewableImpressions",
  click: "clicks",
};

/** يسجل حدثًا مرة واحدة لكل زائر في اليوم، ويزيد العداد فقط عند أول تسجيل. */
export async function recordEvent(input: {
  adId: string;
  type: SabqAdEventType;
  ip: string;
  userAgent: string;
  categorySlug?: string | null;
}): Promise<{ counted: boolean; reason?: string; costPerClick?: number; dailyBudgetEnabled?: boolean }> {
  const [ad] = await db
    .select({
      id: nativeAds.id,
      status: nativeAds.status,
      placement: nativeAds.placement,
      costPerClick: nativeAds.costPerClick,
      dailyBudgetEnabled: nativeAds.dailyBudgetEnabled,
    })
    .from(nativeAds)
    .where(eq(nativeAds.id, input.adId))
    .limit(1);
  if (!ad || ad.status !== "active") return { counted: false, reason: "inactive" };
  const now = new Date();
  const day = riyadhDay(now);
  const visitorKey = visitorKeyOf(input.ip, input.userAgent, day);
  const base = {
    adId: ad.id,
    visitorKey,
    day,
    placement: ad.placement,
    device: deviceOf(input.userAgent),
    categorySlug: input.categorySlug?.slice(0, 80) || null,
  };
  if (isLikelyBot(input.userAgent)) {
    if (input.type === "loaded") await db.insert(sabqAdEvents).values({ ...base, eventType: "bot" }).onConflictDoNothing();
    return { counted: false, reason: "bot" };
  }
  const inserted = await db
    .insert(sabqAdEvents)
    .values({ ...base, eventType: input.type })
    .onConflictDoNothing()
    .returning({ id: sabqAdEvents.id });
  if (inserted.length === 0) return { counted: false, reason: "duplicate" };
  const col = COUNTER[input.type];
  await db
    .update(nativeAds)
    .set({ [col]: sql`${nativeAds[col]} + 1` })
    .where(eq(nativeAds.id, ad.id));
  return { counted: true, costPerClick: ad.costPerClick ?? 0, dailyBudgetEnabled: !!ad.dailyBudgetEnabled };
}

// ─── لوحة التحكم ───

export interface AdminAd {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string;
  destinationUrl: string;
  advertiserName: string;
  advertiserEmail: string | null;
  isSelfServe: boolean;
  adKind: string;
  placement: SabqAdPlacement;
  status: string;
  display: ReturnType<typeof displayStatus>;
  startDate: string;
  endDate: string | null;
  goalImpressions: number | null;
  viewableImpressions: number;
  impressions: number;
  clicks: number;
  percent: number;
  createdAt: string;
  rejectionReason: string | null;
  reportToken: string | null;
  check: { ok: boolean; notes: string[] };
  paidHalalas: number;
  pausedByAdvertiser: boolean;
}

const iso = (d: Date | string | null) => (d == null ? null : d instanceof Date ? d.toISOString() : new Date(d).toISOString());

function toAdmin(r: AdRow, paid = 0): AdminAd {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    imageUrl: r.imageUrl,
    destinationUrl: r.destinationUrl,
    advertiserName: r.advertiserName,
    advertiserEmail: r.advertiserEmail,
    isSelfServe: r.isSelfServe,
    adKind: r.adKind,
    placement: normalizePlacement(r.placement),
    status: r.status,
    display: displayStatus(r),
    startDate: iso(r.startDate)!,
    endDate: iso(r.endDate),
    goalImpressions: r.goalImpressions,
    viewableImpressions: r.viewableImpressions,
    impressions: r.impressions,
    clicks: r.clicks,
    percent: percentOfGoal(r.viewableImpressions, r.goalImpressions),
    createdAt: iso(r.createdAt)!,
    rejectionReason: r.rejectionReason,
    reportToken: r.reportToken,
    check: checkAdContent(r),
    paidHalalas: paid,
    pausedByAdvertiser: r.status === "paused" && r.rejectionReason === ADVERTISER_PAUSE_MARK,
  };
}

export async function paidByAd(adIds: string[]): Promise<Map<string, number>> {
  if (adIds.length === 0) return new Map();
  const rows = await db
    .select({ adId: advertiserTransactions.adId, total: sql<number>`coalesce(sum(${advertiserTransactions.amountHalalas}), 0)::int` })
    .from(advertiserTransactions)
    .where(and(inArray(advertiserTransactions.adId, adIds), eq(advertiserTransactions.status, "completed"), eq(advertiserTransactions.type, "deposit")))
    .groupBy(advertiserTransactions.adId);
  return new Map(rows.map((r) => [r.adId ?? "", Number(r.total) || 0]));
}

/** ما دفعه المعلن لإعلان واحد (هللات، شامل الضريبة). */
export async function paidHalalasForAd(adId: string): Promise<number> {
  return (await paidByAd([adId])).get(adId) ?? 0;
}

export function lastDays(n: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(riyadhDay(new Date(now.getTime() - i * 86_400_000)));
  return out;
}

async function eventCounts(fromDay: string, adId?: string) {
  const rows = await db
    .select({ type: sabqAdEvents.eventType, n: sql<number>`count(*)::int` })
    .from(sabqAdEvents)
    .where(and(gte(sabqAdEvents.day, fromDay), adId ? eq(sabqAdEvents.adId, adId) : undefined))
    .groupBy(sabqAdEvents.eventType);
  const m = Object.fromEntries(rows.map((r) => [r.type, Number(r.n) || 0])) as Record<string, number>;
  return { loaded: m.loaded ?? 0, viewable: m.viewable ?? 0, click: m.click ?? 0, bot: m.bot ?? 0 };
}

export async function getOverview() {
  const days = lastDays(7);
  const [counts, rows] = await Promise.all([
    eventCounts(days[0]),
    db.select().from(nativeAds).where(inArray(nativeAds.status, ["pending_approval", "pending", "active", "paused", "draft"])).orderBy(desc(nativeAds.createdAt)).limit(200),
  ]);
  const paid = await paidByAd(rows.map((r) => r.id));
  const ads = rows.map((r) => toAdmin(r, paid.get(r.id) ?? 0));
  return {
    kpis: { viewable: counts.viewable, clicks: counts.click, ctr: ctr(counts.click, counts.viewable), bots: counts.bot },
    pending: ads.filter((a) => a.display === "pending"),
    running: ads.filter((a) => ["running", "near_goal", "scheduled", "paused"].includes(a.display)),
    drafts: ads.filter((a) => a.display === "draft"),
    // مفعّلة لكن مدتها أو هدفها انتهى: لا تُعرض للقراء، وتبقى ظاهرة هنا حتى لا «تختفي».
    ended: ads.filter((a) => a.status === "active" && a.display === "done"),
  };
}

export async function getStats() {
  const days = lastDays(7);
  const from = days[0];
  const [counts, daily, byPlacement] = await Promise.all([
    eventCounts(from),
    db
      .select({ day: sabqAdEvents.day, n: sql<number>`count(*)::int` })
      .from(sabqAdEvents)
      .where(and(gte(sabqAdEvents.day, from), eq(sabqAdEvents.eventType, "viewable")))
      .groupBy(sabqAdEvents.day),
    db
      .select({
        placement: sabqAdEvents.placement,
        viewable: sql<number>`count(*) filter (where ${sabqAdEvents.eventType} = 'viewable')::int`,
        clicks: sql<number>`count(*) filter (where ${sabqAdEvents.eventType} = 'click')::int`,
        mobile: sql<number>`count(*) filter (where ${sabqAdEvents.eventType} = 'viewable' and ${sabqAdEvents.device} = 'mobile')::int`,
      })
      .from(sabqAdEvents)
      .where(gte(sabqAdEvents.day, from))
      .groupBy(sabqAdEvents.placement),
  ]);
  const dayMap = new Map(daily.map((d) => [String(d.day), Number(d.n) || 0]));
  return {
    days: days.map((d) => ({ day: d, viewable: dayMap.get(d) ?? 0 })),
    funnel: { loaded: counts.loaded, viewable: counts.viewable, clicks: counts.click },
    bots: counts.bot,
    placements: byPlacement
      .filter((p) => p.placement)
      .map((p) => ({
        placement: normalizePlacement(p.placement),
        viewable: Number(p.viewable) || 0,
        clicks: Number(p.clicks) || 0,
        ctr: ctr(Number(p.clicks) || 0, Number(p.viewable) || 0),
        mobileShare: p.viewable ? Math.round((Number(p.mobile) / Number(p.viewable)) * 100) : null,
      }))
      .sort((a, b) => b.viewable - a.viewable),
  };
}

export interface CreateAdInput {
  title: string;
  description?: string | null;
  imageUrl: string;
  destinationUrl: string;
  advertiserName: string;
  advertiserEmail?: string | null;
  callToAction?: string | null;
  adKind: SabqAdKind;
  placement: SabqAdPlacement;
  startDate: Date;
  endDate: Date | null;
  goalImpressions: number | null;
  publish: boolean;
}

export async function createAd(input: CreateAdInput, userId: string): Promise<AdminAd> {
  if (!SABQ_AD_PLACEMENTS_BY_KIND[input.adKind].includes(input.placement)) throw new SabqAdsError("المكان لا يناسب نوع الإعلان");
  if (input.endDate && input.endDate <= input.startDate) throw new SabqAdsError("تاريخ النهاية قبل البداية");
  const [row] = await db
    .insert(nativeAds)
    .values({
      title: input.title,
      description: input.description || null,
      imageUrl: input.imageUrl,
      destinationUrl: input.destinationUrl,
      callToAction: input.callToAction || "اقرأ المزيد",
      advertiserName: input.advertiserName,
      advertiserEmail: input.advertiserEmail || null,
      adKind: input.adKind,
      placement: input.placement,
      startDate: input.startDate,
      endDate: input.endDate,
      goalImpressions: input.goalImpressions,
      status: input.publish ? "active" : "draft",
      reportToken: randomBytes(18).toString("base64url"),
      reviewedBy: input.publish ? userId : null,
      reviewedAt: input.publish ? new Date() : null,
      targetDevices: "all",
      priority: 5,
      createdBy: userId,
    })
    .returning();
  return toAdmin(row);
}

export async function getAd(id: string): Promise<AdRow | null> {
  const [row] = await db.select().from(nativeAds).where(eq(nativeAds.id, id)).limit(1);
  return row ?? null;
}

export async function decideAd(input: { id: string; decision: "approve" | "reject" | "pause" | "resume"; reason?: string | null; userId: string }): Promise<AdRow> {
  const ad = await getAd(input.id);
  if (!ad) throw new SabqAdsError("الإعلان غير موجود", 404);
  const now = new Date();
  const set: Partial<typeof nativeAds.$inferInsert> = { updatedAt: now };
  if (input.decision === "approve") {
    if (!["pending_approval", "pending", "draft"].includes(ad.status)) throw new SabqAdsError("الإعلان ليس بانتظار قرار", 409);
    Object.assign(set, { status: "active", rejectionReason: null, reviewedBy: input.userId, reviewedAt: now, reportToken: ad.reportToken || randomBytes(18).toString("base64url") });
  } else if (input.decision === "reject") {
    if (!["pending_approval", "pending", "draft"].includes(ad.status)) throw new SabqAdsError("الإعلان ليس بانتظار قرار", 409);
    if (!input.reason?.trim()) throw new SabqAdsError("اختر سبب الرفض");
    Object.assign(set, { status: "rejected", rejectionReason: input.reason.trim().slice(0, 300), reviewedBy: input.userId, reviewedAt: now });
  } else if (input.decision === "pause") {
    if (ad.status !== "active") throw new SabqAdsError("الإعلان لا يعمل الآن", 409);
    set.status = "paused";
  } else {
    if (ad.status !== "paused") throw new SabqAdsError("الإعلان ليس موقوفًا", 409);
    set.status = "active";
    // إيقاف المعلن نفسه يُعلَّم في rejectionReason (shared/advertiserPortal.ts)؛ الاستئناف يمسحه.
    if (ad.rejectionReason === ADVERTISER_PAUSE_MARK) set.rejectionReason = null;
  }
  const [row] = await db.update(nativeAds).set(set).where(eq(nativeAds.id, ad.id)).returning();
  return row;
}

// ─── تقرير المعلن ───

export async function getReportByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [ad] = await db.select().from(nativeAds).where(eq(nativeAds.reportToken, token)).limit(1);
  if (!ad) return null;
  return buildReport(ad);
}

export async function getReportForAdmin(id: string) {
  const ad = await getAd(id);
  return ad ? buildReport(ad) : null;
}

async function buildReport(ad: AdRow) {
  const [reach, mobile, clickRows] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(sabqAdEvents)
      .where(and(eq(sabqAdEvents.adId, ad.id), eq(sabqAdEvents.eventType, "viewable"))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(sabqAdEvents)
      .where(and(eq(sabqAdEvents.adId, ad.id), eq(sabqAdEvents.eventType, "viewable"), eq(sabqAdEvents.device, "mobile"))),
    db
      .select({ createdAt: sabqAdEvents.createdAt, categorySlug: sabqAdEvents.categorySlug })
      .from(sabqAdEvents)
      .where(and(eq(sabqAdEvents.adId, ad.id), eq(sabqAdEvents.eventType, "click")))
      .orderBy(desc(sabqAdEvents.createdAt))
      .limit(2000),
  ]);
  // قرّاء مختلفون = بصمات يومية مختلفة (القارئ نفسه في يومين يُحسب مرتين)، فهو تقدير متحفظ للوصول.
  const reachN = Number(reach[0]?.n) || 0;
  const mobileN = Number(mobile[0]?.n) || 0;
  const catCount = new Map<string, number>();
  for (const c of clickRows) if (c.categorySlug) catCount.set(c.categorySlug, (catCount.get(c.categorySlug) ?? 0) + 1);
  const topSlug = [...catCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  let topCategory: string | null = null;
  if (topSlug) {
    const [cat] = await db.select({ nameAr: categories.nameAr }).from(categories).where(eq(categories.slug, topSlug)).limit(1);
    topCategory = cat?.nameAr ?? null;
  }
  return {
    advertiserName: ad.advertiserName,
    title: ad.title,
    adKind: ad.adKind,
    placement: normalizePlacement(ad.placement),
    startDate: iso(ad.startDate),
    endDate: iso(ad.endDate),
    goalImpressions: ad.goalImpressions,
    viewable: ad.viewableImpressions,
    clicks: ad.clicks,
    ctr: ctr(ad.clicks, ad.viewableImpressions),
    reach: reachN,
    mobileShare: reachN ? Math.round((mobileN / reachN) * 100) : null,
    percent: percentOfGoal(ad.viewableImpressions, ad.goalImpressions),
    remaining: ad.goalImpressions ? Math.max(0, ad.goalImpressions - ad.viewableImpressions) : null,
    expectedDoneDay: estimateGoalDay({ viewable: ad.viewableImpressions, goal: ad.goalImpressions, startDate: ad.startDate }),
    topCategory,
    bestHours: bestHourWindow(clickRows.map((c) => riyadhHourOf(new Date(c.createdAt)))),
    display: displayStatus(ad),
    generatedAt: new Date().toISOString(),
  };
}

/** الإعلانات العاملة التي لها بريد معلن ورمز تقرير، لرسالة الأحد. */
export async function listWeeklyReportRecipients() {
  const rows = await db
    .select()
    .from(nativeAds)
    .where(and(eq(nativeAds.status, "active"), sql`${nativeAds.advertiserEmail} is not null`, sql`${nativeAds.reportToken} is not null`))
    .limit(500);
  return rows.filter((r) => ["running", "near_goal", "done"].includes(displayStatus(r)));
}
