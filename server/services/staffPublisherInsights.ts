import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { db } from "../db";
import {
  articleEvents,
  articles,
  publisherCreditLogs,
  publisherCredits,
  publisherRequests,
  publishers,
  type Publisher,
} from "@shared/schema";
import { effectivePublishingEndsAt } from "@shared/publisherWindow";
import { agencyArticleCondition } from "./staffPublishersService";
import {
  buildComparisonPeriod,
  buildRecommendations,
  classifyRunway,
  confidenceForSample,
  DAY_MS,
  percentChange,
  type InsightsConfidence,
  type PackageStatus,
  type PublishingPeriod,
  type RunwayStatus,
  type StaffPublisherInsights,
} from "@shared/staffPublisherInsights";

const IDLE_AFTER_DAYS = 14;
const RUNWAY_LOOKBACK_DAYS = 30;
const LIVE_RENEWAL_STATUSES = ["open", "offered", "accepted"] as const;

type PackageRow = typeof publisherCredits.$inferSelect;

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function n(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function packageStatus(pkg: PackageRow, now: Date): PackageStatus {
  if (!pkg.isActive) return "inactive";
  if (pkg.startDate.getTime() > now.getTime()) return "upcoming";
  if (pkg.expiryDate && pkg.expiryDate.getTime() < now.getTime()) return "expired";
  return "active";
}

function periodValue(row: Record<string, unknown> | undefined, prefix: "current" | "previous"): PublishingPeriod {
  return {
    published: n(row?.[`${prefix}Published`]),
    views: n(row?.[`${prefix}Views`]),
    avgViews: row?.[`${prefix}AvgViews`] == null ? null : Math.round(n(row?.[`${prefix}AvgViews`]) * 10) / 10,
    medianViews: row?.[`${prefix}MedianViews`] == null ? null : Math.round(n(row?.[`${prefix}MedianViews`]) * 10) / 10,
  };
}

function daysBetween(now: Date, value: Date | string | null | undefined): number | null {
  const at = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((now.getTime() - at) / DAY_MS));
}

function asConfidence(sample: number): InsightsConfidence {
  return confidenceForSample(sample);
}

function currentPackage(packages: PackageRow[], now: Date): PackageRow | null {
  const active = packages.filter((pkg) => packageStatus(pkg, now) === "active");
  return active.sort((a, b) => {
    // Match publisherCreditService: an unlimited package is selected before
    // a limited package, then the package expiring soonest.
    if (a.isUnlimited !== b.isUnlimited) return a.isUnlimited ? -1 : 1;
    if (!a.expiryDate && !b.expiryDate) return a.startDate.getTime() - b.startDate.getTime();
    if (!a.expiryDate) return 1;
    if (!b.expiryDate) return -1;
    return a.expiryDate.getTime() - b.expiryDate.getTime();
  })[0] ?? null;
}

function healthFor(publisher: Publisher, packages: PackageRow[], now: Date, windowEndsAt: Date | null): StaffPublisherInsights["agency"]["health"] {
  if (!publisher.isActive || (publisher.suspendedUntil && publisher.suspendedUntil.getTime() > now.getTime())) return "suspended";
  if (windowEndsAt && windowEndsAt.getTime() < now.getTime()) return "window_ended";
  const active = packages.filter((pkg) => packageStatus(pkg, now) === "active");
  if (active.length === 0) return packages.some((pkg) => packageStatus(pkg, now) === "expired") ? "package_expired" : "no_package";
  if (active.every((pkg) => !pkg.isUnlimited && pkg.remainingCredits <= 0)) return "credits_out";
  const expiring = active.some((pkg) => pkg.expiryDate && Math.ceil((pkg.expiryDate.getTime() - now.getTime()) / DAY_MS) <= 7);
  if (expiring) return "expiring_soon";
  return "healthy";
}

function safeOffer(offer: unknown): unknown {
  if (!offer || typeof offer !== "object" || Array.isArray(offer)) return null;
  const value = offer as Record<string, unknown>;
  return {
    packageType: value.packageType ?? null,
    totalCredits: value.totalCredits ?? null,
    durationMonths: value.durationMonths ?? null,
    startDate: value.startDate ?? null,
    validUntil: value.validUntil ?? null,
    note: typeof value.note === "string" ? value.note.slice(0, 500) : null,
    response: value.response ?? null,
    respondedAt: value.respondedAt ?? null,
  };
}

function reworkReason(row: { publisherStatus: string | null; reviewStatus: string | null; publisherReviewNotes: string | null }): [string, string] {
  const note = (row.publisherReviewNotes ?? "").toLocaleLowerCase("ar");
  if (note.includes("مصدر") || note.includes("توثيق") || note.includes("مرجع")) return ["source", "المصدر والتوثيق"];
  if (note.includes("صورة") || note.includes("صور") || note.includes("حقوق")) return ["image", "الصورة وحقوقها"];
  if (note.includes("عنوان") || note.includes("headline")) return ["title", "العنوان"];
  if (row.publisherStatus === "rejected") return ["rejected", "قرار رفض"];
  if (row.publisherStatus === "needs_changes" || row.reviewStatus === "needs_changes") return ["content", "المتن والتحرير"];
  return ["other", "سبب آخر محفوظ"];
}

function recommendationEvidence(recommendations: StaffPublisherInsights["recommendations"], runway: ReturnType<typeof classifyRunway>, current: PublishingPeriod) {
  return recommendations.map((item) => ({ ...item, evidence: item.evidence.length ? item.evidence : [`منشور الفترة: ${current.published}`, `حالة الرصيد: ${runway.status}`] }));
}

/**
 * قراءة ملف وكالة قائم لموظفي سبق. لا يكتب شيئًا ولا يستخدم طرفًا خارجيًا.
 * مواد الوكالة هنا تستخدم قاعدة الإسناد المشتركة: publisher_id المختوم، أو
 * المادة غير المختومة التي خُصمت من رصيد الوكالة أو كتبها مالكها/عضو مرتبط بها.
 */
export async function getPublisherInsights(agencyID: string, now = new Date()): Promise<StaffPublisherInsights | null> {
  const [publisher] = await db.select().from(publishers).where(eq(publishers.id, agencyID)).limit(1);
  if (!publisher) return null;

  const period = buildComparisonPeriod(now);
  const runwayLookbackStart = new Date(now.getTime() - RUNWAY_LOOKBACK_DAYS * DAY_MS);
  const [packages, summaryRows, submittedRows, recentRows, recentPublishRows, creditEvents, creditUsageRows, requests, articleDecisions] = await Promise.all([
    db.select().from(publisherCredits).where(eq(publisherCredits.publisherId, publisher.id)).orderBy(desc(publisherCredits.startDate)),
    db
      .select({
        currentPublished: sql<number>`count(*) filter (where ${articles.publishedAt} >= ${period.from} and ${articles.publishedAt} < ${period.to})::int`,
        currentViews: sql<number>`coalesce(sum(${articles.views}) filter (where ${articles.publishedAt} >= ${period.from} and ${articles.publishedAt} < ${period.to}), 0)::bigint`,
        currentAvgViews: sql<number>`avg(${articles.views}) filter (where ${articles.publishedAt} >= ${period.from} and ${articles.publishedAt} < ${period.to})::float8`,
        currentMedianViews: sql<number>`percentile_cont(0.5) within group (order by ${articles.views}) filter (where ${articles.publishedAt} >= ${period.from} and ${articles.publishedAt} < ${period.to})::float8`,
        previousPublished: sql<number>`count(*) filter (where ${articles.publishedAt} >= ${period.previousFrom} and ${articles.publishedAt} < ${period.previousTo})::int`,
        previousViews: sql<number>`coalesce(sum(${articles.views}) filter (where ${articles.publishedAt} >= ${period.previousFrom} and ${articles.publishedAt} < ${period.previousTo}), 0)::bigint`,
        previousAvgViews: sql<number>`avg(${articles.views}) filter (where ${articles.publishedAt} >= ${period.previousFrom} and ${articles.publishedAt} < ${period.previousTo})::float8`,
        previousMedianViews: sql<number>`percentile_cont(0.5) within group (order by ${articles.views}) filter (where ${articles.publishedAt} >= ${period.previousFrom} and ${articles.publishedAt} < ${period.previousTo})::float8`,
      })
      .from(articles)
      .where(and(agencyArticleCondition(publisher.id), eq(articles.status, "published"), gte(articles.publishedAt, period.previousFrom), lt(articles.publishedAt, period.to))),
    db
      .select({ publisherStatus: articles.publisherStatus, reviewStatus: articles.reviewStatus, publisherReviewNotes: articles.publisherReviewNotes })
      .from(articles)
      .where(and(agencyArticleCondition(publisher.id), gte(articles.publisherSubmittedAt, period.from), lt(articles.publisherSubmittedAt, period.to))),
    db
      .select({ publisherSubmittedAt: articles.publisherSubmittedAt })
      .from(articles)
      .where(and(agencyArticleCondition(publisher.id), ne(articles.status, "archived"), lt(articles.publisherSubmittedAt, now)))
      .orderBy(desc(articles.publisherSubmittedAt))
      .limit(1),
    db
      .select({ id: articles.id, title: articles.title, views: articles.views, publishedAt: articles.publishedAt })
      .from(articles)
      .where(and(agencyArticleCondition(publisher.id), eq(articles.status, "published"), lt(articles.publishedAt, now)))
      .orderBy(desc(articles.publishedAt))
      .limit(12),
    db
      .select({ id: publisherCreditLogs.id, actionType: publisherCreditLogs.actionType, creditsChanged: publisherCreditLogs.creditsChanged, creditsAfter: publisherCreditLogs.creditsAfter, articleId: publisherCreditLogs.articleId, creditPackageId: publisherCreditLogs.creditPackageId, createdAt: publisherCreditLogs.createdAt, notes: publisherCreditLogs.notes })
      .from(publisherCreditLogs)
      .where(eq(publisherCreditLogs.publisherId, publisher.id))
      .orderBy(desc(publisherCreditLogs.createdAt))
      .limit(30),
    db
      .select({
        creditPackageId: publisherCreditLogs.creditPackageId,
        used: sql<number>`count(*) filter (where ${publisherCreditLogs.actionType} = 'credit_used')::int`,
        refunded: sql<number>`count(*) filter (where ${publisherCreditLogs.actionType} = 'credit_refunded')::int`,
        recent: sql<number>`-coalesce(sum(${publisherCreditLogs.creditsChanged}) filter
          (where ${publisherCreditLogs.createdAt} >= ${runwayLookbackStart}), 0)::int`,
      })
      .from(publisherCreditLogs)
      .innerJoin(publisherCredits, eq(publisherCredits.id, publisherCreditLogs.creditPackageId))
      .where(and(eq(publisherCreditLogs.publisherId, publisher.id), eq(publisherCredits.isActive, true),
        inArray(publisherCreditLogs.actionType, ["credit_used", "credit_refunded"]),
        gte(publisherCreditLogs.createdAt, publisherCredits.startDate), lt(publisherCreditLogs.createdAt, now)))
      .groupBy(publisherCreditLogs.creditPackageId),
    db.select().from(publisherRequests).where(eq(publisherRequests.publisherId, publisher.id)).orderBy(desc(publisherRequests.createdAt)).limit(30),
    db
      .select({ id: articleEvents.id, articleId: articleEvents.articleId, eventType: articleEvents.eventType, summary: articleEvents.summary, createdAt: articleEvents.createdAt, title: articles.title })
      .from(articleEvents)
      .innerJoin(articles, eq(articleEvents.articleId, articles.id))
      .where(and(agencyArticleCondition(publisher.id), inArray(articleEvents.eventType, ["approved", "rejected", "published"])))
      .orderBy(desc(articleEvents.createdAt))
      .limit(30),
  ]);

  const activePackages = packages.filter((pkg) => packageStatus(pkg, now) === "active");
  const current = currentPackage(packages, now);
  const next = packages.filter((pkg) => pkg.isActive && pkg.startDate.getTime() > now.getTime()).sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0] ?? null;
  const windowEndsAt = effectivePublishingEndsAt(publisher.publishingEndsAt, packages, now);
  const hasPackageWindow = packages.some((pkg) => pkg.isActive && (!pkg.expiryDate || pkg.expiryDate.getTime() >= now.getTime()));
  const currentPeriod = periodValue(summaryRows[0] as Record<string, unknown> | undefined, "current");
  const previousPeriod = periodValue(summaryRows[0] as Record<string, unknown> | undefined, "previous");

  const returnedRows = submittedRows.filter((row) => row.publisherStatus === "needs_changes" || row.publisherStatus === "rejected" || row.reviewStatus === "needs_changes");
  const reasonCounts = new Map<string, { label: string; count: number }>();
  for (const row of returnedRows) {
    const reason = reworkReason(row);
    const existing = reasonCounts.get(reason[0]) ?? { label: reason[1], count: 0 };
    existing.count += 1;
    reasonCounts.set(reason[0], existing);
  }
  const reworkConfidence = asConfidence(submittedRows.length);
  const reworkRate = submittedRows.length ? returnedRows.length / submittedRows.length : null;
  const rework = {
    returnedCount: returnedRows.length,
    totalSubmitted: submittedRows.length,
    rate: reworkRate === null ? null : Math.round(reworkRate * 1000) / 1000,
    definition: "الإعادة = حالة publisherStatus=needs_changes أو rejected أو reviewStatus=needs_changes، والمقام كل مادة أُرسلت خلال الفترة عبر publisherSubmittedAt.",
    reasons: [...reasonCounts.entries()].map(([code, value]) => ({ code, label: value.label, count: value.count, share: returnedRows.length ? Math.round((value.count / returnedRows.length) * 1000) / 1000 : null })),
    confidence: reworkConfidence,
  };

  const packageViews = activePackages.sort((a, b) => Number(b.id === current?.id) - Number(a.id === current?.id)).map((pkg) => ({ ...pkg, status: packageStatus(pkg, now) as PackageStatus }));
  const packagesForConsumption = new Set(activePackages.map((pkg) => pkg.id));
  const usage = creditUsageRows.filter(row => packagesForConsumption.has(row.creditPackageId))
    .reduce((totals, row) => ({
      used: totals.used + row.used, refunded: totals.refunded + row.refunded, recent: totals.recent + row.recent,
    }), { used: 0, refunded: 0, recent: 0 });
  const netUsed = Math.max(0, usage.used - usage.refunded);
  const observedDays = current ? Math.max(1, Math.ceil((now.getTime() - Math.max(Math.min(...activePackages.map(pkg => pkg.startDate.getTime())), runwayLookbackStart.getTime())) / DAY_MS)) : 0;
  const totalRemaining = activePackages.filter((pkg) => !pkg.isUnlimited).reduce((sum, pkg) => sum + Math.max(0, pkg.remainingCredits), 0);
  const runway = current
    ? classifyRunway({ isUnlimited: activePackages.some((pkg) => pkg.isUnlimited), remainingCredits: totalRemaining, netUsed: Math.max(0, usage.recent), observedDays, now })
    : { status: "no_package" as RunwayStatus, estimatedDays: null, estimatedExhaustionAt: null, avgPerDay: null, confidence: "insufficient" as InsightsConfidence };
  const liveRenewal = requests.find((request) => request.type === "renewal" && (LIVE_RENEWAL_STATUSES as readonly string[]).includes(request.status)) ?? null;
  const daysUntilExpiry = current?.expiryDate ? Math.ceil((current.expiryDate.getTime() - now.getTime()) / DAY_MS) : null;
  const renewalDue = !!current && !next && !liveRenewal && daysUntilExpiry !== null && daysUntilExpiry >= 0 && daysUntilExpiry <= (current.isUnlimited ? 90 : 30);

  const latestPublished = recentPublishRows[0] ?? null;
  const latestSubmitted = recentRows[0] ?? null;
  const daysSinceLastPublish = daysBetween(now, latestPublished?.publishedAt);
  const daysSinceLastSubmission = daysBetween(now, latestSubmitted?.publisherSubmittedAt);
  const isIdle = (daysSinceLastPublish === null || daysSinceLastPublish >= IDLE_AFTER_DAYS) && (daysSinceLastSubmission === null || daysSinceLastSubmission >= IDLE_AFTER_DAYS);
  const comparison = {
    publishedDelta: currentPeriod.published - previousPeriod.published,
    publishedPct: percentChange(currentPeriod.published, previousPeriod.published),
    viewsDelta: currentPeriod.views - previousPeriod.views,
    viewsPct: percentChange(currentPeriod.views, previousPeriod.views),
  };
  const runwayResult = { status: runway.status, estimatedDays: runway.estimatedDays, estimatedExhaustionAt: iso(runway.estimatedExhaustionAt), method: "الخصومات الفعلية credit_used ناقص credit_refunded خلال آخر 30 يومًا، وبحد بداية الباقة الحالية؛ لا توقع عند عينة غير كافية." };
  const recommendations = recommendationEvidence(buildRecommendations({ current: currentPeriod, comparison, reworkRate, reworkConfidence, runway: runway.status, daysUntilExpiry: renewalDue ? daysUntilExpiry : null, isIdle, idleDays: daysSinceLastPublish ?? daysSinceLastSubmission }), runway, currentPeriod)
    .sort((a, b) => Number(b.priority === "high") - Number(a.priority === "high"));
  const health = healthFor(publisher, packages, now, windowEndsAt);
  const packageStatusRows: StaffPublisherInsights["credit"]["packages"] = packageViews.map((pkg) => ({ id: pkg.id, name: pkg.packageName, totalCredits: pkg.totalCredits, usedCredits: pkg.usedCredits, remainingCredits: pkg.remainingCredits, isUnlimited: pkg.isUnlimited, startDate: pkg.startDate.toISOString(), expiryDate: iso(pkg.expiryDate), status: pkg.status }));
  const latestActionByArticle = new Map<string, string>();
  for (const event of creditEvents) if (event.articleId && !latestActionByArticle.has(event.articleId)) latestActionByArticle.set(event.articleId, event.actionType);

  return {
    agency: {
      id: publisher.id,
      name: publisher.agencyName,
      logoUrl: publisher.logoUrl ?? null,
      isActive: publisher.isActive,
      autoPublish: publisher.autoPublish,
      health,
      suspendedUntil: iso(publisher.suspendedUntil),
      publishingWindow: { endsAt: iso(windowEndsAt), isOpen: publisher.isActive && (!windowEndsAt || windowEndsAt.getTime() >= now.getTime()), source: hasPackageWindow ? "package" : publisher.publishingEndsAt ? "publisher" : "none" },
    },
    period: { timezone: "Asia/Riyadh", now: now.toISOString(), from: period.from.toISOString(), to: period.to.toISOString(), previousFrom: period.previousFrom.toISOString(), previousTo: period.previousTo.toISOString(), comparableDays: period.comparableDays, partial: period.partial },
    publishing: { current: currentPeriod, previous: previousPeriod, comparison, sample: { currentArticles: currentPeriod.published, previousArticles: previousPeriod.published, confidence: asConfidence(Math.max(currentPeriod.published, previousPeriod.published)) }, rework },
    credit: {
      packages: packageStatusRows,
      consumption: { usedInCurrentPackage: usage.used, refundedInCurrentPackage: usage.refunded, netUsed, avgPerDay: runway.avgPerDay, observedDays, confidence: runway.confidence },
      runway: runwayResult,
      renewal: { due: renewalDue, daysUntilExpiry, nextPackageStart: iso(next?.startDate), request: liveRenewal ? { id: liveRenewal.id, status: liveRenewal.status } : null },
    },
    activity: {
      recentPublishes: recentPublishRows.filter((row) => row.publishedAt).map((row) => ({ id: row.id, title: row.title, publishedAt: row.publishedAt!.toISOString(), views: n(row.views), creditAction: latestActionByArticle.get(row.id) ?? null })),
      creditEvents: creditEvents.map((event) => ({ id: event.id, actionType: event.actionType, creditsChanged: event.creditsChanged, creditsAfter: event.creditsAfter, articleId: event.articleId, createdAt: event.createdAt.toISOString(), notes: event.notes ?? null })),
      renewals: requests.filter((request) => request.type === "renewal").map((request) => ({ id: request.id, status: request.status, createdAt: request.createdAt.toISOString(), handledAt: iso(request.handledAt), offer: safeOffer(request.offer) })),
      decisions: [
        ...requests.filter((request) => request.status !== "open").map((request) => ({ source: "request" as const, id: request.id, kind: request.type, status: request.status, title: null, summary: request.message ?? null, at: (request.handledAt ?? request.createdAt).toISOString() })),
        ...articleDecisions.map((event) => ({ source: "article" as const, id: event.id, kind: event.eventType, status: event.eventType, title: event.title ?? null, summary: event.summary ?? null, at: event.createdAt.toISOString() })),
      ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30),
      inactivity: { daysSinceLastPublish, daysSinceLastSubmission, isIdle, idleAfterDays: IDLE_AFTER_DAYS },
    },
    recommendations,
    generatedAt: now.toISOString(),
  };
}
