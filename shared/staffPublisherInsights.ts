export const STAFF_PUBLISHER_INSIGHTS_TIME_ZONE = "Asia/Riyadh" as const;
export const DAY_MS = 86_400_000;
export const MIN_RUNWAY_EVENTS = 3;
export const MIN_RUNWAY_DAYS = 3;
export const MIN_REWORK_SAMPLE = 3;

export type InsightsConfidence = "high" | "limited" | "insufficient";
export type PackageStatus = "active" | "upcoming" | "expired" | "inactive";
export type RunwayStatus = "unlimited" | "days" | "insufficient_sample" | "exhausted" | "no_package";

type CreditBalance = { isUnlimited: boolean; remainingCredits: number };
type ActivePackage = CreditBalance & { startDate: Date; expiryDate: Date | null };

export function hasUsableCredits(pkg: CreditBalance): boolean {
  return pkg.isUnlimited || pkg.remainingCredits > 0;
}

// Caller supplies only packages within their active publishing window.
// Keep an exhausted package visible when no usable balance remains.
export function selectCurrentPackage<T extends ActivePackage>(active: readonly T[]): T | null {
  const usable = active.filter(hasUsableCredits);
  return (usable.length ? usable : [...active]).sort((a, b) => {
    // Match publisherCreditService: an unlimited package is selected before
    // a limited package, then the package expiring soonest.
    if (a.isUnlimited !== b.isUnlimited) return a.isUnlimited ? -1 : 1;
    if (!a.expiryDate && !b.expiryDate) return a.startDate.getTime() - b.startDate.getTime();
    if (!a.expiryDate) return 1;
    if (!b.expiryDate) return -1;
    return a.expiryDate.getTime() - b.expiryDate.getTime();
  })[0] ?? null;
}

export interface PublishingPeriod {
  published: number;
  views: number;
  avgViews: number | null;
  medianViews: number | null;
}

export interface StaffPublisherInsightPackage {
  id: string;
  name: string;
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  isUnlimited: boolean;
  startDate: string;
  expiryDate: string | null;
  status: PackageStatus;
}

export interface StaffPublisherInsights {
  agency: {
    id: string;
    name: string;
    logoUrl: string | null;
    isActive: boolean;
    autoPublish: boolean;
    health: "healthy" | "suspended" | "window_ended" | "no_package" | "package_expired" | "credits_out" | "expiring_soon";
    suspendedUntil: string | null;
    publishingWindow: { endsAt: string | null; isOpen: boolean; source: "package" | "publisher" | "none" };
  };
  period: { timezone: typeof STAFF_PUBLISHER_INSIGHTS_TIME_ZONE; now: string; from: string; to: string; previousFrom: string; previousTo: string; comparableDays: number; partial: boolean };
  publishing: {
    current: PublishingPeriod;
    previous: PublishingPeriod;
    comparison: { publishedDelta: number; publishedPct: number | null; viewsDelta: number; viewsPct: number | null };
    sample: { currentArticles: number; previousArticles: number; confidence: InsightsConfidence };
    rework: {
      returnedCount: number;
      totalSubmitted: number;
      rate: number | null;
      definition: string;
      reasons: Array<{ code: string; label: string; count: number; share: number | null }>;
      confidence: InsightsConfidence;
    };
  };
  credit: {
    packages: StaffPublisherInsightPackage[];
    consumption: { usedInCurrentPackage: number; refundedInCurrentPackage: number; netUsed: number; avgPerDay: number | null; observedDays: number; confidence: InsightsConfidence };
    runway: { status: RunwayStatus; estimatedDays: number | null; estimatedExhaustionAt: string | null; method: string };
    renewal: { due: boolean; daysUntilExpiry: number | null; nextPackageStart: string | null; request: { id: string; status: string } | null };
  };
  activity: {
    recentPublishes: Array<{ id: string; title: string; publishedAt: string; views: number; creditAction: string | null }>;
    creditEvents: Array<{ id: string; actionType: string; creditsChanged: number; creditsAfter: number; articleId: string | null; createdAt: string; notes: string | null }>;
    renewals: Array<{ id: string; status: string; createdAt: string; handledAt: string | null; offer: unknown }>;
    decisions: Array<{ source: "request" | "article"; id: string; kind: string; status: string; title: string | null; summary: string | null; at: string }>;
    inactivity: { daysSinceLastPublish: number | null; daysSinceLastSubmission: number | null; isIdle: boolean; idleAfterDays: number };
  };
  recommendations: Array<{ code: string; priority: "high" | "medium" | "low"; title: string; body: string; evidence: string[] }>;
  generatedAt: string;
}

export function riyadhMonthStart(now: Date): Date {
  const shifted = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) - 3 * 60 * 60 * 1000);
}

export function buildComparisonPeriod(now: Date) {
  const from = riyadhMonthStart(now);
  const elapsed = Math.max(0, now.getTime() - from.getTime());
  const shifted = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const nextMonth = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 1) - 3 * 60 * 60 * 1000);
  const previousFrom = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() - 1, 1) - 3 * 60 * 60 * 1000);
  const previousTo = new Date(Math.min(previousFrom.getTime() + elapsed, from.getTime()));
  return {
    from,
    to: now,
    previousFrom,
    previousTo,
    comparableDays: Math.floor((previousTo.getTime() - previousFrom.getTime()) / DAY_MS),
    partial: now.getTime() < nextMonth.getTime(),
  };
}

export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export function confidenceForSample(sample: number, minimum = MIN_REWORK_SAMPLE): InsightsConfidence {
  if (sample < minimum) return "insufficient";
  if (sample < minimum * 2) return "limited";
  return "high";
}

export function classifyRunway(input: {
  isUnlimited: boolean;
  remainingCredits: number;
  netUsed: number;
  observedDays: number;
  now: Date;
}): { status: RunwayStatus; estimatedDays: number | null; estimatedExhaustionAt: Date | null; avgPerDay: number | null; confidence: InsightsConfidence } {
  if (input.isUnlimited) return { status: "unlimited", estimatedDays: null, estimatedExhaustionAt: null, avgPerDay: null, confidence: "high" };
  if (input.remainingCredits <= 0) return { status: "exhausted", estimatedDays: 0, estimatedExhaustionAt: input.now, avgPerDay: null, confidence: "high" };
  const avgPerDay = input.observedDays > 0 ? input.netUsed / input.observedDays : 0;
  if (input.netUsed < MIN_RUNWAY_EVENTS || input.observedDays < MIN_RUNWAY_DAYS || avgPerDay <= 0) {
    return { status: "insufficient_sample", estimatedDays: null, estimatedExhaustionAt: null, avgPerDay: avgPerDay || null, confidence: "insufficient" };
  }
  const estimatedDays = Math.max(1, Math.ceil(input.remainingCredits / avgPerDay));
  return {
    status: "days",
    estimatedDays,
    estimatedExhaustionAt: new Date(input.now.getTime() + estimatedDays * DAY_MS),
    avgPerDay: Math.round(avgPerDay * 100) / 100,
    confidence: confidenceForSample(input.netUsed),
  };
}

export function buildRecommendations(input: {
  current: PublishingPeriod;
  comparison: { viewsPct: number | null };
  reworkRate: number | null;
  reworkConfidence: InsightsConfidence;
  runway: RunwayStatus;
  daysUntilExpiry: number | null;
  isIdle: boolean;
  idleDays: number | null;
}): StaffPublisherInsights["recommendations"] {
  const recommendations: StaffPublisherInsights["recommendations"] = [];
  if (input.runway === "exhausted") {
    recommendations.push({ code: "renewal_required", priority: "high", title: "رتّب التجديد قبل النشر التالي", body: "الرصيد الحالي منتهٍ؛ لا يوجد توقع تخميني جديد.", evidence: ["الرصيد المتبقي = 0"] });
  } else if (input.runway === "days") {
    recommendations.push({ code: "monitor_runway", priority: "medium", title: "راقب استهلاك الرصيد", body: "التوقع مبني على الخصومات الفعلية المرصودة فقط، ويُحدّث مع كل نشر جديد.", evidence: ["الاستهلاك الفعلي كافٍ للحساب"] });
  }
  if (input.daysUntilExpiry !== null && input.daysUntilExpiry <= 30 && input.daysUntilExpiry >= 0) {
    recommendations.push({ code: "renewal_due", priority: input.daysUntilExpiry <= 7 ? "high" : "medium", title: "ابدأ التجديد مبكرًا", body: `تنتهي الباقة خلال ${input.daysUntilExpiry} يومًا؛ ابدأ طلب التجديد لتفادي انقطاع نافذة النشر.`, evidence: [`الأيام المتبقية: ${input.daysUntilExpiry}`] });
  }
  if (input.reworkConfidence !== "insufficient" && input.reworkRate !== null && input.reworkRate >= 0.25) {
    recommendations.push({ code: "reduce_rework", priority: "medium", title: "خفّض المواد المعادة", body: "راجِع ملاحظات الإعادة قبل إرسال المادة التالية؛ النسبة مبنية على حالات محفوظة.", evidence: [`نسبة الإعادة: ${Math.round(input.reworkRate * 100)}%`] });
  }
  if (input.comparison.viewsPct !== null && input.comparison.viewsPct <= -20 && input.current.published >= 3) {
    recommendations.push({ code: "review_distribution", priority: "low", title: "راجع أداء التوزيع", body: "انخفضت القراءات عن الفترة المماثلة؛ لا ننسب السبب إلى قناة بعينها دون سجل موثق.", evidence: [`تغير القراءات: ${input.comparison.viewsPct}%`] });
  }
  if (input.isIdle) {
    recommendations.push({ code: "reengage", priority: "low", title: "استأنف النشر", body: "لم تُسجل مادة حديثة ضمن نافذة الخمول؛ راجع الخطة أو أرسل المادة التالية عند الجاهزية.", evidence: [`آخر نشر منذ ${input.idleDays ?? "غير معروف"} يومًا`] });
  }
  return recommendations;
}
