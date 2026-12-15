/**
 * «ملف الوكالة» في لوحة الإدارة (/dashboard/admin/publishers/:id، تصور 2026-12-15).
 * قراءة فقط: نشر الشهر مقابل الفترة نفسها من الشهر الماضي، قراءات الشهر، ما ينتظر
 * المراجعة، الأخبار يومًا بيوم لآخر 30 يومًا، الأكثر قراءة هذا الشهر مع «× المعتاد»،
 * وعدّاد كل حالة لرقائق تبويب «الأخبار».
 *
 * «خبر الوكالة» = المختوم بـ publisher_id (قاعدة البوابة نفسها، getPortalArticles)،
 * والحالات بتعريف فلاتر البوابة نفسها. الأيام بتوقيت الرياض.
 */
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "../db";
import { articles } from "@shared/schema";
import { pulseWindow, riyadhKey } from "@shared/staffPublisherPulse";
import { withUsualComparison } from "./publisherInsightsService";

const DAY_MS = 24 * 60 * 60 * 1000;
export const AGENCY_FILE_DAYS = 30;

export type AgencyFile = {
  monthPublished: number;
  prevSamePeriod: number;
  monthViews: number;
  pending: number;
  pendingOldestAt: string | null;
  counts: { all: number; published: number; pending: number; needs_changes: number; rejected: number };
  /** آخر 30 يومًا، الأقدم أولًا واليوم آخرها. */
  daily30: number[];
  top: Array<{ id: string; title: string; slug: string | null; englishSlug: string | null; views: number; vsUsual: number | null }>;
};

/** يحوّل عدّ الأيام (مفتاح يوم الرياض) إلى سلسلة آخر `days` يومًا تنتهي اليوم. */
export function buildDailySeries(dayCounts: Map<string, number>, now: Date, days = AGENCY_FILE_DAYS): number[] {
  const today = riyadhKey(now);
  const todayStart = new Date(`${today}T00:00:00+03:00`).getTime();
  return Array.from({ length: days }, (_, i) =>
    dayCounts.get(riyadhKey(new Date(todayStart - (days - 1 - i) * DAY_MS))) ?? 0);
}

export async function getAgencyFile(publisherId: string, now = new Date()): Promise<AgencyFile> {
  const mine = eq(articles.publisherId, publisherId);
  const w = pulseWindow(now);
  const seriesFrom = new Date(new Date(`${riyadhKey(now)}T00:00:00+03:00`).getTime() - (AGENCY_FILE_DAYS - 1) * DAY_MS);
  const day = sql<string>`to_char(${articles.publishedAt} + interval '3 hours', 'YYYY-MM-DD')`;
  const isPending = sql`(${articles.status} = 'draft' and ${articles.publisherStatus} = 'pending')`;
  const isChanges = sql`(${articles.status} = 'draft' and ${articles.publisherStatus} = 'needs_changes')`;
  const isRejected = sql`(${articles.status} = 'archived' or ${articles.publisherStatus} = 'rejected')`;

  const [[stats], byDay, topRows] = await Promise.all([
    db
      .select({
        all: sql<number>`count(*)::int`,
        published: sql<number>`count(*) filter (where ${articles.status} = 'published')::int`,
        pending: sql<number>`count(*) filter (where ${isPending})::int`,
        needsChanges: sql<number>`count(*) filter (where ${isChanges})::int`,
        rejected: sql<number>`count(*) filter (where ${isRejected})::int`,
        monthPublished: sql<number>`count(*) filter (where ${articles.status} = 'published' and ${articles.publishedAt} >= ${w.monthStart} and ${articles.publishedAt} <= ${now})::int`,
        prevSamePeriod: sql<number>`count(*) filter (where ${articles.status} = 'published' and ${articles.publishedAt} >= ${w.prevMonthStart} and ${articles.publishedAt} < ${w.prevSameEnd})::int`,
        monthViews: sql<number>`coalesce(sum(${articles.views}) filter (where ${articles.status} = 'published' and ${articles.publishedAt} >= ${w.monthStart}), 0)::int`,
        pendingOldestAt: sql<string | null>`min(coalesce(${articles.publisherSubmittedAt}, ${articles.createdAt})) filter (where ${isPending})`,
      })
      .from(articles)
      .where(mine),
    db
      .select({ day, n: sql<number>`count(*)::int` })
      .from(articles)
      .where(and(mine, eq(articles.status, "published"), gte(articles.publishedAt, seriesFrom), lte(articles.publishedAt, now)))
      .groupBy(day),
    db
      .select({
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        englishSlug: articles.englishSlug,
        status: articles.status,
        views: articles.views,
        publishedAt: articles.publishedAt,
        categoryId: articles.categoryId,
      })
      .from(articles)
      .where(and(mine, eq(articles.status, "published"), gte(articles.publishedAt, w.monthStart)))
      .orderBy(desc(articles.views))
      .limit(5),
  ]);

  const compared = await withUsualComparison(topRows).catch(() => topRows.map((r) => ({ ...r, vsUsual: null })));

  return {
    monthPublished: Number(stats?.monthPublished) || 0,
    prevSamePeriod: Number(stats?.prevSamePeriod) || 0,
    monthViews: Number(stats?.monthViews) || 0,
    pending: Number(stats?.pending) || 0,
    pendingOldestAt: stats?.pendingOldestAt ? new Date(stats.pendingOldestAt).toISOString() : null,
    counts: {
      all: Number(stats?.all) || 0,
      published: Number(stats?.published) || 0,
      pending: Number(stats?.pending) || 0,
      needs_changes: Number(stats?.needsChanges) || 0,
      rejected: Number(stats?.rejected) || 0,
    },
    daily30: buildDailySeries(new Map(byDay.map((r) => [r.day, Number(r.n) || 0])), now),
    top: compared.map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      englishSlug: r.englishSlug,
      views: Number(r.views) || 0,
      vsUsual: r.vsUsual ? r.vsUsual.ratio : null,
    })),
  };
}
