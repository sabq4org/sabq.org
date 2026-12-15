/**
 * تحليلات بوابة الناشرين لمسؤول النظام (تصور 2026-12-15، شاشة «التحليلات»).
 * قراءة فقط. «خبر وكالة» هنا = مقال يحمل publisher_id. الأيام والأشهر بتوقيت الرياض (UTC+3).
 */
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "../db";
import { articles, publisherCredits, publishers } from "@shared/schema";

export type AnalyticsRange = "month" | "30d" | "all";

const RIYADH_MS = 3 * 60 * 60 * 1000;

function riyadhMonthStart(now: Date, monthsBack = 0): Date {
  const r = new Date(now.getTime() + RIYADH_MS);
  return new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() - monthsBack, 1) - RIYADH_MS);
}

export interface PublisherAnalytics {
  range: AnalyticsRange;
  from: string | null;
  published: number;
  /** نفس الفترة من الشهر الماضي (للشهر الجاري فقط). */
  previousPeriod: number | null;
  rejected: number;
  returnedNow: number;
  pendingNow: number;
  review: { avgHours: number | null; maxHours: number | null; samples: number };
  monthly: Array<{ month: string; published: number }>;
  credits: { used: number; total: number; unlimitedPackages: number; activePackages: number };
  topAgencies: Array<{
    publisherId: string;
    agencyName: string;
    logoUrl: string | null;
    published: number;
    remaining: number | "unlimited" | null;
  }>;
  rework: Array<{ publisherId: string; agencyName: string; returnedNow: number; rejected: number; published: number }>;
}

export async function getPublisherAnalytics(range: AnalyticsRange, now: Date = new Date()): Promise<PublisherAnalytics> {
  const from = range === "month" ? riyadhMonthStart(now) : range === "30d" ? new Date(now.getTime() - 30 * 86_400_000) : null;
  const agency = isNotNull(articles.publisherId);
  const publishedIn = from
    ? and(agency, eq(articles.status, "published"), gte(articles.publishedAt, from))
    : and(agency, eq(articles.status, "published"));
  const rejectedIn = from
    ? and(agency, eq(articles.publisherStatus, "rejected"), gte(articles.publisherReviewedAt, from))
    : and(agency, eq(articles.publisherStatus, "rejected"));

  const sixMonthsStart = riyadhMonthStart(now, 5);
  const monthKey = sql<string>`to_char(${articles.publishedAt} + interval '3 hours', 'YYYY-MM')`;

  let previousPeriod: number | null = null;
  const prevPromise =
    range === "month"
      ? (async () => {
          const prevStart = riyadhMonthStart(now, 1);
          const prevEnd = new Date(prevStart.getTime() + (now.getTime() - (from as Date).getTime()));
          const [row] = await db
            .select({ n: sql<number>`count(*)` })
            .from(articles)
            .where(and(agency, eq(articles.status, "published"), gte(articles.publishedAt, prevStart), sql`${articles.publishedAt} < ${prevEnd}`));
          previousPeriod = Number(row?.n) || 0;
        })()
      : Promise.resolve();

  const [[counts], [rejectedRow], [nowRow], [reviewRow], monthlyRows, topRows, reworkRows, creditRows] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(articles).where(publishedIn),
    db.select({ n: sql<number>`count(*)` }).from(articles).where(rejectedIn),
    db
      .select({
        returnedNow: sql<number>`count(*) filter (where ${articles.status} = 'draft' and ${articles.publisherStatus} = 'needs_changes')`,
        pendingNow: sql<number>`count(*) filter (where ${articles.status} = 'draft' and ${articles.publisherStatus} = 'pending')`,
      })
      .from(articles)
      .where(agency),
    db
      .select({
        avg: sql<number | null>`avg(extract(epoch from (${articles.publisherApprovedAt} - ${articles.publisherSubmittedAt})) / 3600)`,
        max: sql<number | null>`max(extract(epoch from (${articles.publisherApprovedAt} - ${articles.publisherSubmittedAt})) / 3600)`,
        n: sql<number>`count(*)`,
      })
      .from(articles)
      .where(
        and(
          publishedIn,
          isNotNull(articles.publisherApprovedAt),
          isNotNull(articles.publisherSubmittedAt),
          sql`${articles.publisherApprovedAt} >= ${articles.publisherSubmittedAt}`,
        ),
      ),
    db
      .select({ month: monthKey, n: sql<number>`count(*)` })
      .from(articles)
      .where(and(agency, eq(articles.status, "published"), gte(articles.publishedAt, sixMonthsStart)))
      .groupBy(monthKey),
    db
      .select({
        publisherId: articles.publisherId,
        agencyName: publishers.agencyName,
        logoUrl: publishers.logoUrl,
        n: sql<number>`count(*)`,
      })
      .from(articles)
      .innerJoin(publishers, eq(articles.publisherId, publishers.id))
      .where(publishedIn)
      .groupBy(articles.publisherId, publishers.agencyName, publishers.logoUrl)
      .orderBy(desc(sql`count(*)`))
      .limit(8),
    db
      .select({
        publisherId: articles.publisherId,
        agencyName: publishers.agencyName,
        returnedNow: sql<number>`count(*) filter (where ${articles.status} = 'draft' and ${articles.publisherStatus} = 'needs_changes')`,
        rejected: sql<number>`count(*) filter (where ${articles.publisherStatus} = 'rejected'${from ? sql` and ${articles.publisherReviewedAt} >= ${from}` : sql``})`,
        published: sql<number>`count(*) filter (where ${articles.status} = 'published'${from ? sql` and ${articles.publishedAt} >= ${from}` : sql``})`,
      })
      .from(articles)
      .innerJoin(publishers, eq(articles.publisherId, publishers.id))
      .where(agency)
      .groupBy(articles.publisherId, publishers.agencyName),
    db
      .select({
        publisherId: publisherCredits.publisherId,
        isUnlimited: publisherCredits.isUnlimited,
        total: publisherCredits.totalCredits,
        used: publisherCredits.usedCredits,
        remaining: publisherCredits.remainingCredits,
        expiryDate: publisherCredits.expiryDate,
      })
      .from(publisherCredits)
      .where(eq(publisherCredits.isActive, true)),
    prevPromise,
  ]);

  const usable = creditRows.filter((c) => !c.expiryDate || new Date(c.expiryDate) >= now);
  const remainingBy = new Map<string, number | "unlimited">();
  for (const c of usable) {
    const prev = remainingBy.get(c.publisherId);
    if (c.isUnlimited || prev === "unlimited") remainingBy.set(c.publisherId, "unlimited");
    else remainingBy.set(c.publisherId, (prev ?? 0) + (Number(c.remaining) || 0));
  }
  const limited = usable.filter((c) => !c.isUnlimited);

  const monthly: PublisherAnalytics["monthly"] = [];
  const byMonth = new Map(monthlyRows.map((r) => [r.month, Number(r.n) || 0]));
  for (let i = 5; i >= 0; i -= 1) {
    const start = new Date(riyadhMonthStart(now, i).getTime() + RIYADH_MS);
    const key = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`;
    monthly.push({ month: key, published: byMonth.get(key) ?? 0 });
  }

  const rework = reworkRows
    .map((r) => ({
      publisherId: r.publisherId as string,
      agencyName: r.agencyName,
      returnedNow: Number(r.returnedNow) || 0,
      rejected: Number(r.rejected) || 0,
      published: Number(r.published) || 0,
    }))
    .filter((r) => r.returnedNow + r.rejected > 0)
    .sort((a, b) => b.returnedNow + b.rejected - (a.returnedNow + a.rejected))
    .slice(0, 5);

  const topIds = topRows.map((r) => r.publisherId).filter((id): id is string => Boolean(id));

  return {
    range,
    from: from ? from.toISOString() : null,
    published: Number(counts?.n) || 0,
    previousPeriod,
    rejected: Number(rejectedRow?.n) || 0,
    returnedNow: Number(nowRow?.returnedNow) || 0,
    pendingNow: Number(nowRow?.pendingNow) || 0,
    review: {
      avgHours: reviewRow?.avg === null || reviewRow?.avg === undefined ? null : Number(reviewRow.avg),
      maxHours: reviewRow?.max === null || reviewRow?.max === undefined ? null : Number(reviewRow.max),
      samples: Number(reviewRow?.n) || 0,
    },
    monthly,
    credits: {
      used: limited.reduce((n, c) => n + (Number(c.used) || 0), 0),
      total: limited.reduce((n, c) => n + (Number(c.total) || 0), 0),
      unlimitedPackages: usable.filter((c) => c.isUnlimited).length,
      activePackages: usable.length,
    },
    topAgencies: topRows
      .filter((r) => topIds.includes(r.publisherId as string))
      .map((r) => ({
        publisherId: r.publisherId as string,
        agencyName: r.agencyName,
        logoUrl: r.logoUrl,
        published: Number(r.n) || 0,
        remaining: remainingBy.get(r.publisherId as string) ?? null,
      })),
    rework,
  };
}
