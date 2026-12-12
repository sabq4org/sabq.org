/**
 * «نبض» الوكالات في تطبيق «ناشرو سبق» (تصور 4، 2026-12-12): نشر الشهر
 * ومقارنته بالفترة نفسها من الشهر الماضي، ونشاط آخر 14 يومًا لكل وكالة،
 * والنشر اليومي في ملف الوكالة. قراءة فقط، بتوقيت الرياض (UTC+3 بلا توقيت صيفي).
 *
 * «خبر الوكالة» بنفس قاعدة بقية التطبيق: `agencyArticleCondition`.
 */
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "../db";
import { articles } from "@shared/schema";
import type { StaffPublisherPulse } from "@shared/staffPublishers";
import { buildDailyFromDays, buildPulseFromDays, pulseWindow } from "@shared/staffPublisherPulse";
import { agencyArticleCondition } from "./staffPublishersService";

/** منشور الوكالة مجمّعًا حسب يوم الرياض في القاعدة (لا قصّ مهما كثرت الأخبار). */
async function publishedByDay(publisherId: string, from: Date, now: Date): Promise<Map<string, number>> {
  const day = sql<string>`to_char(${articles.publishedAt} + interval '3 hours', 'YYYY-MM-DD')`;
  const rows = await db
    .select({ day, n: sql<number>`count(*)` })
    .from(articles)
    .where(and(agencyArticleCondition(publisherId), eq(articles.status, "published"),
      gte(articles.publishedAt, from), lte(articles.publishedAt, now)))
    .groupBy(day);
  return new Map(rows.map((r) => [r.day, Number(r.n) || 0]));
}

async function publishedBetween(publisherId: string, from: Date, to: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(articles)
    .where(and(agencyArticleCondition(publisherId), eq(articles.status, "published"),
      gte(articles.publishedAt, from), sql`${articles.publishedAt} < ${to}`));
  return Number(row?.n) || 0;
}

async function pulseFor(publisherId: string, now: Date): Promise<StaffPublisherPulse> {
  const w = pulseWindow(now);
  const [days, previous] = await Promise.all([
    publishedByDay(publisherId, w.from, now),
    publishedBetween(publisherId, w.prevMonthStart, w.prevSameEnd),
  ]);
  return buildPulseFromDays(days, previous, now);
}

/** نبض كل الوكالات المطلوبة. خطأ وكالة واحدة لا يُسقط القائمة: تعود بلا نبض. */
export async function loadAgencyPulses(publisherIds: string[], now: Date = new Date()): Promise<Map<string, StaffPublisherPulse>> {
  const out = new Map<string, StaffPublisherPulse>();
  const queue = [...publisherIds];
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        out.set(id, await pulseFor(id, now));
      } catch (error) {
        console.warn("[staffPublisherPulse] pulse failed", id, error instanceof Error ? error.message : error);
      }
    }
  };
  // عدد الوكالات صغير؛ نحدّ التوازي كي لا نشغل مجمّع الاتصالات.
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  return out;
}

export async function loadDailyThisMonth(publisherId: string, now: Date = new Date()): Promise<number[]> {
  const { monthStart } = pulseWindow(now);
  return buildDailyFromDays(await publishedByDay(publisherId, monthStart, now), now);
}
