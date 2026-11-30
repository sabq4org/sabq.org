/** معاملات `/api/calendar/overview` — منطق صرف بلا قاعدة بيانات (قابل للاختبار). */
import { addDays, toYmd, type Ymd } from "@shared/occasionDates";

export const CALENDAR_TYPE_FILTERS = ["ALL", "NATIONAL", "GLOBAL", "INTERNAL", "HIGH"] as const;
export type CalendarTypeFilter = (typeof CALENDAR_TYPE_FILTERS)[number];

/** أبعد مدى للنطاق المطلوب، حماية من طلب سنوات كاملة. */
const MAX_RANGE_DAYS = 62;

/** يقلّص النطاق إلى MAX_RANGE_DAYS ويضمن from <= to. */
export function clampRange(from: Ymd, to: Ymd): { from: Ymd; to: Ymd } {
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  if (toMs < fromMs) return { from, to: from };
  const maxTo = addDays(from, MAX_RANGE_DAYS);
  const maxToMs = Date.UTC(maxTo.year, maxTo.month - 1, maxTo.day);
  return { from, to: toMs > maxToMs ? maxTo : to };
}

export function parseRangeParam(value: unknown): Ymd | null {
  return typeof value === "string" ? toYmd(value) : null;
}

export function parseTypeFilter(value: unknown): CalendarTypeFilter {
  return typeof value === "string" && (CALENDAR_TYPE_FILTERS as readonly string[]).includes(value)
    ? (value as CalendarTypeFilter)
    : "ALL";
}

