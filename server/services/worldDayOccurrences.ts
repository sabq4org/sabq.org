/**
 * «الموعد القادم» للأيام العالمية على الخادم، من الدالة الموحّدة في
 * `shared/occasionDates.ts` (بتوقيت الرياض، لا UTC الخادم).
 *
 * يحل محل حساب `storage.getUpcomingWorldDays` (storage.ts مجمّد)، الذي كان
 * يستخدم منتصف ليل UTC، فيُعدّ «اليوم» خطأً بين 00:00 و03:00 بتوقيت الرياض،
 * ويتجاهل `isRecurring` و29 فبراير.
 */
import type { WorldDay } from "@shared/schema";
import { resolveAnnualOccurrence, type OccasionOccurrence } from "@shared/occasionDates";

export type WorldDayWithOccurrence = WorldDay & {
  /** الموعد القادم بصيغة YYYY-MM-DD (يوم الرياض). */
  nextOccurrence: string;
  daysUntil: number;
};

export function worldDayOccurrence(day: WorldDay, now: Date = new Date()): OccasionOccurrence {
  return resolveAnnualOccurrence(
    { month: day.month, day: day.day, eventDate: day.eventDate, isRecurring: day.isRecurring },
    now,
  );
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
