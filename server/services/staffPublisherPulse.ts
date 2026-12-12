/**
 * «نبض» الوكالات في تطبيق «ناشرو سبق» (تصور 4، 2026-12-12): نشر الشهر
 * ومقارنته بالفترة نفسها من الشهر الماضي، ونشاط آخر 14 يومًا لكل وكالة،
 * والنشر اليومي في ملف الوكالة. قراءة فقط، بتوقيت الرياض (UTC+3 بلا توقيت صيفي).
 *
 * «خبر الوكالة» بنفس قاعدة بقية التطبيق: `agencyArticleCondition`.
 */
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "../db";
import { articles } from "@shared/schema";
import type { StaffPublisherPulse } from "@shared/staffPublishers";
import { buildDailyThisMonth, buildPulse, pulseWindow } from "@shared/staffPublisherPulse";
import { agencyArticleCondition } from "./staffPublishersService";

async function publishedTimes(publisherId: string, from: Date): Promise<Date[]> {
  const rows = await db
    .select({ at: articles.publishedAt })
    .from(articles)
    .where(and(agencyArticleCondition(publisherId), eq(articles.status, "published"), gte(articles.publishedAt, from)))
    .orderBy(sql`${articles.publishedAt}`)
    .limit(5000);
  return rows.map((r) => (r.at ? new Date(r.at) : null)).filter((d): d is Date => d !== null && !Number.isNaN(d.getTime()));
}

/** نبض كل الوكالات المطلوبة. خطأ وكالة واحدة لا يُسقط القائمة: تعود بلا نبض. */
export async function loadAgencyPulses(publisherIds: string[], now: Date = new Date()): Promise<Map<string, StaffPublisherPulse>> {
  const { from } = pulseWindow(now);
  const out = new Map<string, StaffPublisherPulse>();
  const queue = [...publisherIds];
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        out.set(id, buildPulse(await publishedTimes(id, from), now));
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
  return buildDailyThisMonth(await publishedTimes(publisherId, monthStart), now);
}
