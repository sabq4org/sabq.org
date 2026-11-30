/**
 * عرض شهر في «تقويم سبق»: مناسبات النطاق المعروض، والمناسبات القادمة،
 * وأعداد البطاقات، في طلب واحد.
 *
 * لماذا: الصفحة كانت تطلب `/api/calendar` بلا معاملات، فيُعيد الخادم أقدم
 * 50 مناسبة فقط (ترتيب تصاعدي بتاريخ البدء). كل ما بعد أول 50 لا يصل للواجهة،
 * فيظهر الشهر الحالي «0 مناسبة» وتفرغ «المناسبات القادمة»، بينما البطاقات
 * تعدّ ما وصل من المناسبات القديمة. هنا كل شيء يُحسب من قاعدة البيانات
 * مباشرة وبحدود يوم الرياض.
 */
import { and, asc, eq, gte, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import { calendarEvents, categories } from "@shared/schema";
import { riyadhEndOfDay, riyadhStartOfDay, riyadhYmd, type Ymd } from "@shared/occasionDates";
import { clampRange, type CalendarTypeFilter } from "./calendarOverviewParams";

export { parseRangeParam, parseTypeFilter } from "./calendarOverviewParams";

/** أقصى عدد مناسبات في النطاق المعروض (شهر + أيام الأسابيع المجاورة). */
const RANGE_LIMIT = 500;
const UPCOMING_LIMIT = 8;

export interface CalendarOverviewParams {
  from: Ymd;
  to: Ymd;
  type?: CalendarTypeFilter;
  search?: string;
  /** حدود الشهر المعروض لأعداد البطاقات (الافتراضي: from/to). */
  statsFrom?: Ymd;
  statsTo?: Ymd;
  now?: Date;
}

export interface CalendarOverviewStats {
  global: number;
  national: number;
  internal: number;
  highPriority: number;
  total: number;
}

function eventEnd() {
  return sql`coalesce(${calendarEvents.dateEnd}, ${calendarEvents.dateStart})`;
}

function filterConditions(type?: CalendarTypeFilter, search?: string): SQL[] {
  const conditions: SQL[] = [];
  if (type === "HIGH") conditions.push(gte(calendarEvents.importance, 4));
  else if (type && type !== "ALL") conditions.push(eq(calendarEvents.type, type));
  const q = search?.trim();
  if (q) {
    const like = `%${q}%`;
    conditions.push(
      or(
        ilike(calendarEvents.title, like),
        ilike(calendarEvents.description, like),
        sql`array_to_string(${calendarEvents.tags}, ' ') ilike ${like}`,
      )!,
    );
  }
  return conditions;
}

const eventSelect = {
  id: calendarEvents.id,
  title: calendarEvents.title,
  slug: calendarEvents.slug,
  description: calendarEvents.description,
  type: calendarEvents.type,
  dateStart: calendarEvents.dateStart,
  dateEnd: calendarEvents.dateEnd,
  importance: calendarEvents.importance,
  tags: calendarEvents.tags,
  source: calendarEvents.source,
  categoryId: categories.id,
  categoryNameAr: categories.nameAr,
};

type EventRow = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  type: string;
  dateStart: Date;
  dateEnd: Date | null;
  importance: number;
  tags: string[] | null;
  source: string | null;
  categoryId: string | null;
  categoryNameAr: string | null;
};

function shapeEvent(row: EventRow) {
  const { categoryId, categoryNameAr, ...rest } = row;
  return {
    ...rest,
    category: categoryId ? { id: categoryId, nameAr: categoryNameAr ?? "" } : null,
  };
}

export async function getCalendarOverview(params: CalendarOverviewParams) {
  const { from, to } = clampRange(params.from, params.to);
  const today = riyadhYmd(params.now ?? new Date());
  const rangeStart = riyadhStartOfDay(from);
  const rangeEnd = riyadhEndOfDay(to);
  const todayStart = riyadhStartOfDay(today);
  const filters = filterConditions(params.type, params.search);

  // تداخل مع النطاق: تبدأ قبل نهايته وتنتهي بعد بدايته (تشمل المناسبات متعددة الأيام).
  const inRange = and(
    lte(calendarEvents.dateStart, rangeEnd),
    sql`${eventEnd()} >= ${rangeStart}`,
    ...filters,
  );
  // القادمة: لم تنتهِ قبل بداية يوم الرياض الحالي (مناسبة اليوم تبقى ظاهرة طوال اليوم).
  const upcomingWhere = and(sql`${eventEnd()} >= ${todayStart}`, ...filters);

  const [rangeRows, upcomingRows, [statsRow]] = await Promise.all([
    db
      .select(eventSelect)
      .from(calendarEvents)
      .leftJoin(categories, eq(calendarEvents.categoryId, categories.id))
      .where(inRange)
      .orderBy(asc(calendarEvents.dateStart))
      .limit(RANGE_LIMIT),
    db
      .select(eventSelect)
      .from(calendarEvents)
      .leftJoin(categories, eq(calendarEvents.categoryId, categories.id))
      .where(upcomingWhere)
      .orderBy(asc(calendarEvents.dateStart))
      .limit(UPCOMING_LIMIT),
    // البطاقات تعدّ كل مناسبات الشهر المعروض (دون فلتر أو بحث)، فتتطابق مع شبكة الشهر.
    db
      .select({
        total: sql<number>`count(*)::int`,
        global: sql<number>`count(*) filter (where ${calendarEvents.type} = 'GLOBAL')::int`,
        national: sql<number>`count(*) filter (where ${calendarEvents.type} = 'NATIONAL')::int`,
        internal: sql<number>`count(*) filter (where ${calendarEvents.type} = 'INTERNAL')::int`,
        highPriority: sql<number>`count(*) filter (where ${calendarEvents.importance} >= 4)::int`,
      })
      .from(calendarEvents)
      .where(
        and(
          lte(calendarEvents.dateStart, riyadhEndOfDay(params.statsTo ?? to)),
          sql`${eventEnd()} >= ${riyadhStartOfDay(params.statsFrom ?? from)}`,
        ),
      ),
  ]);

  const stats: CalendarOverviewStats = {
    total: statsRow?.total ?? 0,
    global: statsRow?.global ?? 0,
    national: statsRow?.national ?? 0,
    internal: statsRow?.internal ?? 0,
    highPriority: statsRow?.highPriority ?? 0,
  };

  return {
    range: { from, to },
    events: (rangeRows as EventRow[]).map(shapeEvent),
    upcoming: (upcomingRows as EventRow[]).map(shapeEvent),
    stats,
  };
}
