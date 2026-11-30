/**
 * طبقة «الأيام العالمية» داخل تقويم سبق.
 *
 * الأيام العالمية تُقرأ من جدول world_days مباشرة (`/api/world-days/occurrences`)
 * ولا تُنسخ إلى calendar_events. تظهر بإطار منقّط وعلامة ◍ حتى لا تختلط بخطط الغرفة.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { HIJRI_MONTHS_AR, toHijri, type Ymd } from "@shared/occasionDates";

export interface WorldDayLayerItem {
  id: string;
  nameAr: string;
  nameEn: string | null;
  description: string | null;
  category: string;
  color: string | null;
  recurrenceCalendar: "gregorian" | "hijri" | string;
  isRecurring: boolean;
  /** YYYY-MM-DD (يوم الرياض). */
  date: string;
}

export const WORLD_DAY_CATEGORY_LABELS: Record<string, string> = {
  international: "دولي",
  national: "وطني",
  religious: "ديني",
};

/** تفضيل كل محرر لإظهار الطبقة، في متصفحه. */
const LAYER_PREF_NAME = "sabq-calendar-world-days-layer";

export function useWorldDaysLayerPref(): [boolean, (next: boolean) => void] {
  const [on, setOn] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(LAYER_PREF_NAME) !== "0";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYER_PREF_NAME, on ? "1" : "0");
    } catch {
      // التخزين غير متاح (نافذة خاصة): يبقى الاختيار لهذه الجلسة.
    }
  }, [on]);
  return [on, setOn];
}

/**
 * مطابقة فلتر التقويم: «عالمي» = الدولية، «وطني» = الوطنية والدينية،
 * «داخلي» و«أولوية عالية» لا تخص الأيام العالمية.
 */
export function filterWorldDays(
  items: WorldDayLayerItem[],
  typeFilter: string,
  search: string,
): WorldDayLayerItem[] {
  const q = search.trim().toLowerCase();
  return items.filter((item) => {
    if (typeFilter === "INTERNAL" || typeFilter === "HIGH") return false;
    if (typeFilter === "GLOBAL" && item.category !== "international") return false;
    if (typeFilter === "NATIONAL" && item.category === "international") return false;
    if (!q) return true;
    return (
      item.nameAr.toLowerCase().includes(q) ||
      (item.nameEn || "").toLowerCase().includes(q) ||
      (item.description || "").toLowerCase().includes(q)
    );
  });
}

export function worldDayHref(id: string): string {
  return `/dashboard/world-days?id=${encodeURIComponent(id)}`;
}

export function WorldDayChip({ item, compact = false }: { item: WorldDayLayerItem; compact?: boolean }) {
  return (
    <Link href={worldDayHref(item.id)}>
      <div
        className={`flex items-start gap-1 rounded border border-dashed border-sky-300 bg-white px-1.5 py-0.5 font-medium text-sky-800 transition-colors hover:border-sky-500 hover:bg-sky-50 ${
          compact ? "text-[11px]" : "text-xs"
        }`}
        title={`${item.nameAr} · يوم عالمي${item.recurrenceCalendar === "hijri" ? " (هجري)" : ""}`}
        data-testid={`world-day-chip-${item.id}`}
      >
        <span aria-hidden className="text-sky-400 leading-tight">◍</span>
        <span className="line-clamp-2 leading-tight">{item.nameAr}</span>
      </div>
    </Link>
  );
}

/** رقم اليوم الهجري الصغير في خانة التقويم، وأول الشهر باسمه («1 رجب»). */
export function HijriDayLabel({ ymd }: { ymd: Ymd }) {
  const h = toHijri(ymd);
  if (!Number.isFinite(h.day)) return null;
  if (h.day === 1) {
    return (
      <span
        className="rounded-full bg-sky-50 px-1.5 text-[10px] font-semibold leading-4 text-sky-800 tabular-nums"
        title={`1 ${HIJRI_MONTHS_AR[h.month - 1]} ${h.year} هـ`}
      >
        1 {HIJRI_MONTHS_AR[h.month - 1]}
      </span>
    );
  }
  return (
    <span className="text-[10px] text-muted-foreground tabular-nums" title={`${h.day} ${HIJRI_MONTHS_AR[h.month - 1]} ${h.year} هـ`}>
      {h.day}
    </span>
  );
}

export function WorldDaysLayerToggle({
  on,
  count,
  onChange,
}: {
  on: boolean;
  count: number;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="no-min-touch-size inline-flex items-center gap-2 rounded-full border border-sky-300 bg-white py-1 pe-1.5 ps-3 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50"
      data-testid="toggle-world-days-layer"
      title={on ? "إخفاء الأيام العالمية من التقويم" : "إظهار الأيام العالمية في التقويم"}
    >
      <span>الأيام العالمية</span>
      {on && <span className="rounded-full bg-sky-50 px-1.5 tabular-nums">{count}</span>}
      <span
        aria-hidden
        className={`relative inline-block h-[18px] w-8 rounded-full transition-colors ${on ? "bg-primary" : "bg-slate-300"}`}
      >
        <span
          className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white shadow transition-all ${on ? "right-4" : "right-0.5"}`}
        />
      </span>
    </button>
  );
}
