/**
 * «الموعد القادم» للأيام العالمية على الخادم، من الدالة الموحّدة في
 * `shared/occasionDates.ts` (بتوقيت الرياض، لا UTC الخادم).
 *
 * يحل محل حساب `storage.getUpcomingWorldDays` (storage.ts مجمّد)، الذي كان
 * يستخدم منتصف ليل UTC، فيُعدّ «اليوم» خطأً بين 00:00 و03:00 بتوقيت الرياض،
 * ويتجاهل `isRecurring` و29 فبراير.
 */
import type { WorldDay } from "@shared/schema";
import {
  occurrencesInRange,
  resolveAnnualOccurrence,
  riyadhYmd,
  toYmd,
  worldDayOccasionInput,
  ymdToIso,
  type OccasionOccurrence,
  type Ymd,
} from "@shared/occasionDates";

export type WorldDayWithOccurrence = WorldDay & {
  /** الموعد القادم بصيغة YYYY-MM-DD (يوم الرياض). */
  nextOccurrence: string;
  daysUntil: number;
};

export function worldDayOccurrence(day: WorldDay, now: Date = new Date()): OccasionOccurrence {
  return resolveAnnualOccurrence(worldDayOccasionInput(day), now);
}

/** الأيام النشطة التي يقع موعدها القادم خلال `days` يومًا (0 = اليوم فقط)، الأقرب أولًا. */
export function selectUpcomingWorldDays(
  allDays: WorldDay[],
  days: number,
  now: Date = new Date(),
): WorldDayWithOccurrence[] {
  const horizon = Math.max(0, Math.floor(days));
  const out: WorldDayWithOccurrence[] = [];
  for (const day of allDays) {
    if (day.isActive === false) continue;
    const occ = worldDayOccurrence(day, now);
    if (occ.daysUntil === null || occ.nextIso === null || occ.daysUntil > horizon) continue;
    out.push({ ...day, nextOccurrence: occ.nextIso, daysUntil: occ.daysUntil });
  }
  return out.sort((a, b) => a.daysUntil - b.daysUntil || a.nameAr.localeCompare(b.nameAr, "ar"));
}

/** عنصر في طبقة الأيام العالمية داخل «تقويم سبق». */
export interface WorldDayLayerItem {
  id: string;
  nameAr: string;
  nameEn: string | null;
  description: string | null;
  category: string;
  color: string | null;
  recurrenceCalendar: string;
  isRecurring: boolean;
  /** يوم الموعد YYYY-MM-DD (يوم الرياض). */
  date: string;
}

/** مواعيد الأيام العالمية النشطة الواقعة في نطاق التقويم المعروض (دون نسخها إلى calendar_events). */
export function worldDaysInRange(allDays: WorldDay[], from: Ymd, to: Ymd): WorldDayLayerItem[] {
  const out: WorldDayLayerItem[] = [];
  for (const day of allDays) {
    if (day.isActive === false) continue;
    for (const g of occurrencesInRange(worldDayOccasionInput(day), from, to)) {
      out.push({
        id: day.id,
        nameAr: day.nameAr,
        nameEn: day.nameEn ?? null,
        description: day.description ?? null,
        category: day.category,
        color: day.color ?? null,
        recurrenceCalendar: day.recurrenceCalendar === "hijri" ? "hijri" : "gregorian",
        isRecurring: day.isRecurring !== false,
        date: ymdToIso(g),
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.nameAr.localeCompare(b.nameAr, "ar"));
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export class WorldDayRecurrenceError extends Error {}

type RecurrenceFields = {
  eventDate?: string | null;
  month?: number | null;
  day?: number | null;
  isRecurring?: boolean | null;
  recurrenceCalendar?: string | null;
  hijriMonth?: number | null;
  hijriDay?: number | null;
  hijriDateOverrides?: Record<string, string> | null;
};

/**
 * يضبط حقول التكرار قبل الحفظ:
 * - هجري: يتحقق من الشهر واليوم، ويكتب الموعد القادم الميلادي في event_date/month/day
 *   حتى تعمل الشاشات القديمة التي تقرأ هذه الأعمدة.
 * - ميلادي أو مرة واحدة: يفرغ الحقول الهجرية، ويشتق month/day من event_date.
 * يعيد الحقول المعدّلة فقط (لا يلمس غيرها).
 */
export function normalizeWorldDayRecurrence<T extends RecurrenceFields>(
  data: T,
  existing?: RecurrenceFields | null,
  now: Date = new Date(),
): T {
  const merged: RecurrenceFields = { ...(existing ?? {}), ...data };
  const calendar = merged.recurrenceCalendar === "hijri" ? "hijri" : "gregorian";
  const out: T = { ...data };

  if (calendar === "hijri") {
    const hm = Number(merged.hijriMonth);
    const hd = Number(merged.hijriDay);
    if (!Number.isInteger(hm) || hm < 1 || hm > 12 || !Number.isInteger(hd) || hd < 1 || hd > 30) {
      throw new WorldDayRecurrenceError("الشهر الهجري (1-12) واليوم (1-30) مطلوبان للتكرار الهجري");
    }
    const overrides: Record<string, string> = {};
    for (const [year, value] of Object.entries(merged.hijriDateOverrides ?? {})) {
      if (!/^\d{4}$/.test(year) || typeof value !== "string" || !ISO_DAY.test(value) || !toYmd(value)) {
        throw new WorldDayRecurrenceError("تاريخ السنة المعدّلة يجب أن يكون بصيغة YYYY-MM-DD");
      }
      overrides[year] = value;
    }
    const occ = resolveAnnualOccurrence(
      { recurrenceCalendar: "hijri", hijriMonth: hm, hijriDay: hd, hijriDateOverrides: overrides },
      now,
    );
    const anchor = occ.next ?? riyadhYmd(now);
    Object.assign(out, {
      recurrenceCalendar: "hijri",
      isRecurring: true,
      hijriMonth: hm,
      hijriDay: hd,
      hijriDateOverrides: overrides,
      eventDate: ymdToIso(anchor),
      month: anchor.month,
      day: anchor.day,
    });
    return out;
  }

  if (data.recurrenceCalendar !== undefined || existing?.recurrenceCalendar === "hijri") {
    Object.assign(out, { recurrenceCalendar: "gregorian", hijriMonth: null, hijriDay: null, hijriDateOverrides: {} });
  }
  if (data.eventDate) {
    const ymd = toYmd(data.eventDate);
    if (!ymd) throw new WorldDayRecurrenceError("تاريخ المناسبة غير صالح");
    Object.assign(out, { month: ymd.month, day: ymd.day });
  }
  return out;
}
