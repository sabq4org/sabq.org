import { describe, expect, it } from "vitest";
import {
  compareOccurrences,
  formatDaysUntilAr,
  formatGregorianAr,
  formatHijriUmmAlQura,
  hijriToGregorian,
  occurrencesInRange,
  resolveAnnualOccurrence,
  toHijri,
  riyadhEndOfDay,
  riyadhStartOfDay,
  riyadhYmd,
  toYmd,
} from "@shared/occasionDates";
import {
  normalizeWorldDayRecurrence,
  selectUpcomingWorldDays,
  worldDaysInRange,
  WorldDayRecurrenceError,
} from "../../server/services/worldDayOccurrences";
import { clampRange, parseTypeFilter } from "../../server/services/calendarOverviewParams";
import type { WorldDay } from "@shared/schema";

// 28 نوفمبر 2026، 15:00 بتوقيت الرياض.
const NOW = new Date("2026-11-28T12:00:00Z");

describe("riyadhYmd", () => {
  it("uses Riyadh day, not UTC, between 00:00 and 03:00 Riyadh", () => {
    // 22:30 UTC on 27 Nov = 01:30 Riyadh on 28 Nov.
    expect(riyadhYmd(new Date("2026-11-27T22:30:00Z"))).toEqual({ year: 2026, month: 11, day: 28 });
  });

  it("day bounds are 21:00 UTC of the previous day", () => {
    const d = { year: 2026, month: 11, day: 28 };
    expect(riyadhStartOfDay(d).toISOString()).toBe("2026-11-27T21:00:00.000Z");
    expect(riyadhEndOfDay(d).toISOString()).toBe("2026-11-28T20:59:59.999Z");
  });
});

describe("toYmd", () => {
  it("reads date-only strings literally", () => {
    expect(toYmd("2026-11-21")).toEqual({ year: 2026, month: 11, day: 21 });
  });
  it("converts timestamps to the Riyadh day", () => {
    expect(toYmd("2026-09-22T21:00:00.000Z")).toEqual({ year: 2026, month: 9, day: 23 });
  });
  it("returns null for empty/invalid", () => {
    expect(toYmd(null)).toBeNull();
    expect(toYmd("not a date")).toBeNull();
  });
});

describe("resolveAnnualOccurrence", () => {
  it("occasion that passed this year points to next year with matching countdown", () => {
    // اليوم العالمي للطفل 20 نوفمبر، مخزّن بسنة 2026 — مرّ قبل 8 أيام.
    const occ = resolveAnnualOccurrence({ month: 11, day: 20, eventDate: "2026-11-20" }, NOW);
    expect(occ.nextIso).toBe("2027-11-20");
    expect(occ.daysUntil).toBe(357);
    expect(occ.previous).toEqual({ year: 2026, month: 11, day: 20 });
    expect(occ.daysSincePrevious).toBe(8);
    // التاريخ المعروض يطابق العدّاد (لا «2026 خلال 357 يومًا»).
    expect(formatGregorianAr(occ.next!)).toBe("20 نوفمبر 2027");
  });

  it("occasion today", () => {
    const occ = resolveAnnualOccurrence({ month: 11, day: 28, eventDate: "2025-11-28" }, NOW);
    expect(occ.isToday).toBe(true);
    expect(occ.daysUntil).toBe(0);
    expect(occ.nextIso).toBe("2026-11-28");
  });

  it("is today for a Riyadh user at 01:00 even though UTC is still yesterday", () => {
    const occ = resolveAnnualOccurrence({ month: 11, day: 28 }, new Date("2026-11-27T22:00:00Z"));
    expect(occ.isToday).toBe(true);
  });

  it("upcoming this year, stored with an old year", () => {
    const occ = resolveAnnualOccurrence({ month: 12, day: 3, eventDate: "2024-12-03" }, NOW);
    expect(occ.nextIso).toBe("2026-12-03");
    expect(occ.daysUntil).toBe(5);
  });

  it("national day 23 Sep and founding day 22 Feb", () => {
    expect(resolveAnnualOccurrence({ month: 9, day: 23 }, NOW).nextIso).toBe("2027-09-23");
    expect(resolveAnnualOccurrence({ month: 2, day: 22 }, NOW).nextIso).toBe("2027-02-22");
  });

  it("29 Feb falls on 28 Feb in non-leap years", () => {
    expect(resolveAnnualOccurrence({ month: 2, day: 29 }, NOW).nextIso).toBe("2027-02-28");
    expect(resolveAnnualOccurrence({ month: 2, day: 29 }, new Date("2027-03-10T12:00:00Z")).nextIso).toBe("2028-02-29");
  });

  it("non-recurring past occasion is marked past, not rolled forward", () => {
    const occ = resolveAnnualOccurrence({ month: 11, day: 1, eventDate: "2026-11-01", isRecurring: false }, NOW);
    expect(occ.isPast).toBe(true);
    expect(occ.next).toBeNull();
    expect(occ.daysSincePrevious).toBe(27);
  });

  it("non-recurring future occasion keeps its own year", () => {
    const occ = resolveAnnualOccurrence({ month: 3, day: 1, eventDate: "2028-03-01", isRecurring: false }, NOW);
    expect(occ.nextIso).toBe("2028-03-01");
  });

  it("falls back to eventDate when month/day are missing", () => {
    expect(resolveAnnualOccurrence({ eventDate: "2020-12-10" }, NOW).nextIso).toBe("2026-12-10");
  });
});

describe("ordering", () => {
  it("today first, then nearest upcoming, passed-this-year go by next year, ended last", () => {
    const items = [
      { id: "passed", occ: resolveAnnualOccurrence({ month: 11, day: 21 }, NOW) },
      { id: "ended", occ: resolveAnnualOccurrence({ eventDate: "2026-01-01", isRecurring: false }, NOW) },
      { id: "soon", occ: resolveAnnualOccurrence({ month: 12, day: 1 }, NOW) },
      { id: "today", occ: resolveAnnualOccurrence({ month: 11, day: 28 }, NOW) },
      { id: "jan", occ: resolveAnnualOccurrence({ month: 1, day: 5 }, NOW) },
    ];
    const sorted = [...items].sort((a, b) => compareOccurrences(a.occ, b.occ)).map((x) => x.id);
    expect(sorted).toEqual(["today", "soon", "jan", "passed", "ended"]);
  });
});

describe("Arabic labels and Hijri (Umm al-Qura)", () => {
  it("days-until labels", () => {
    expect(formatDaysUntilAr(0)).toBe("اليوم");
    expect(formatDaysUntilAr(1)).toBe("غدًا");
    expect(formatDaysUntilAr(5)).toBe("خلال 5 أيام");
    expect(formatDaysUntilAr(358)).toBe("خلال 358 يومًا");
  });

  it("Hijri uses Umm al-Qura with Latin digits", () => {
    // 1 رمضان 1448 = 8 فبراير 2027 بتقويم أم القرى.
    expect(formatHijriUmmAlQura({ year: 2027, month: 2, day: 8 })).toContain("رمضان 1448");
    expect(formatHijriUmmAlQura({ year: 2027, month: 2, day: 8 })).toMatch(/^1 /);
    expect(formatHijriUmmAlQura({ year: 2026, month: 11, day: 28 }, "month-year")).toBe("جمادى الآخرة 1448 هـ");
  });
});

function wd(partial: Partial<WorldDay>): WorldDay {
  return {
    id: partial.id ?? "x",
    nameAr: partial.nameAr ?? "مناسبة",
    nameEn: null,
    description: null,
    eventDate: partial.eventDate ?? "2026-01-01",
    month: partial.month ?? 1,
    day: partial.day ?? 1,
    category: "international",
    isRecurring: partial.isRecurring ?? true,
    linkedCategoryId: null,
    sourceUid: null,
    color: null,
    reminderDays: 7,
    isActive: partial.isActive ?? true,
    createdAt: new Date(),
    updatedAt: new Date(),
    createdBy: null,
  } as WorldDay;
}

describe("selectUpcomingWorldDays (server /api/world-days/upcoming)", () => {
  it("returns active days within the window, nearest first, as YYYY-MM-DD", () => {
    const result = selectUpcomingWorldDays(
      [
        wd({ id: "aids", month: 12, day: 1, eventDate: "2025-12-01" }),
        wd({ id: "today", month: 11, day: 28 }),
        wd({ id: "passed", month: 11, day: 21, eventDate: "2026-11-21" }),
        wd({ id: "inactive", month: 11, day: 30, isActive: false }),
        wd({ id: "ended", month: 11, day: 29, eventDate: "2025-11-29", isRecurring: false }),
      ],
      30,
      NOW,
    );
    expect(result.map((d) => [d.id, d.nextOccurrence, d.daysUntil])).toEqual([
      ["today", "2026-11-28", 0],
      ["aids", "2026-12-01", 3],
    ]);
  });
});

describe("calendar overview params", () => {
  it("clamps long ranges and reversed ranges", () => {
    const from = { year: 2026, month: 1, day: 1 };
    expect(clampRange(from, { year: 2027, month: 1, day: 1 }).to).toEqual({ year: 2026, month: 3, day: 4 });
    expect(clampRange(from, { year: 2025, month: 1, day: 1 }).to).toEqual(from);
  });
  it("type filter whitelist", () => {
    expect(parseTypeFilter("HIGH")).toBe("HIGH");
    expect(parseTypeFilter("DROP TABLE")).toBe("ALL");
  });
});

// ===== المرحلة 2: التكرار الهجري وطبقة التقويم =====

describe("التكرار الهجري (أم القرى)", () => {
  const now = new Date("2026-11-28T10:00:00Z"); // 18 جمادى الآخرة 1448

  it("يحوّل الهجري إلى ميلادي والعكس", () => {
    expect(hijriToGregorian(1448, 9, 1)).toEqual({ year: 2027, month: 2, day: 8 });
    expect(hijriToGregorian(1448, 10, 1)).toEqual({ year: 2027, month: 3, day: 9 });
    expect(hijriToGregorian(1448, 12, 10)).toEqual({ year: 2027, month: 5, day: 16 });
    expect(toHijri({ year: 2027, month: 2, day: 8 })).toEqual({ year: 1448, month: 9, day: 1 });
  });

  it("اليوم 30 في شهر من 29 يومًا يقع في آخر الشهر", () => {
    const g = hijriToGregorian(1448, 9, 30)!; // رمضان 1448 تسعة وعشرون يومًا في أم القرى
    expect(toHijri(g)).toEqual({ year: 1448, month: 9, day: 29 });
  });

  it("رمضان القادم بعد 72 يومًا", () => {
    const occ = resolveAnnualOccurrence({ recurrenceCalendar: "hijri", hijriMonth: 9, hijriDay: 1 }, now);
    expect(occ.nextIso).toBe("2027-02-08");
    expect(occ.daysUntil).toBe(72);
  });

  it("مناسبة هجرية مرّت هذه السنة تنتقل للسنة الهجرية التالية", () => {
    const occ = resolveAnnualOccurrence({ recurrenceCalendar: "hijri", hijriMonth: 6, hijriDay: 1 }, now);
    expect(toHijri(occ.next!)).toEqual({ year: 1449, month: 6, day: 1 });
    expect(occ.daysSincePrevious).toBe(17);
  });

  it("مناسبة هجرية اليوم", () => {
    const occ = resolveAnnualOccurrence({ recurrenceCalendar: "hijri", hijriMonth: 6, hijriDay: 18 }, now);
    expect(occ.isToday).toBe(true);
    expect(occ.daysUntil).toBe(0);
  });

  it("التاريخ المعلن بالرؤية يغلب أم القرى لسنته فقط", () => {
    const input = { recurrenceCalendar: "hijri", hijriMonth: 10, hijriDay: 1, hijriDateOverrides: { "1448": "2027-03-10" } };
    expect(resolveAnnualOccurrence(input, now).nextIso).toBe("2027-03-10");
    const later = resolveAnnualOccurrence(input, new Date("2027-03-12T10:00:00Z"));
    expect(toHijri(later.next!)).toEqual({ year: 1449, month: 10, day: 1 });
  });

  it("مواعيد النطاق: هجري وميلادي وغير متكرر", () => {
    const from = { year: 2026, month: 11, day: 22 };
    const to = { year: 2027, month: 1, day: 7 };
    expect(occurrencesInRange({ recurrenceCalendar: "hijri", hijriMonth: 7, hijriDay: 1 }, from, to)).toEqual([
      { year: 2026, month: 12, day: 10 },
    ]);
    expect(occurrencesInRange({ month: 12, day: 18, eventDate: "2019-12-18" }, from, to)).toEqual([
      { year: 2026, month: 12, day: 18 },
    ]);
    expect(occurrencesInRange({ isRecurring: false, eventDate: "2025-12-18" }, from, to)).toEqual([]);
  });

  it("التاريخ المعلن قبل أول محرم بيوم يظهر في نطاق ذلك اليوم", () => {
    const input = { recurrenceCalendar: "hijri", hijriMonth: 1, hijriDay: 1, hijriDateOverrides: { "1449": "2027-06-05" } };
    const day = { year: 2027, month: 6, day: 5 };
    expect(occurrencesInRange(input, day, day)).toEqual([day]);
  });
});

describe("طبقة الأيام العالمية وحفظ التكرار", () => {
  const now = new Date("2026-11-28T10:00:00Z");
  const base = {
    id: "w1", nameAr: "اليوم العالمي للغة العربية", nameEn: null, description: null,
    eventDate: "2020-12-18", month: 12, day: 18, category: "international", isRecurring: true,
    linkedCategoryId: null, sourceUid: null, color: "#1BADF8", reminderDays: 7, isActive: true,
    createdAt: now, updatedAt: now, createdBy: null,
    recurrenceCalendar: "gregorian", hijriMonth: null, hijriDay: null, hijriDateOverrides: {},
  } as const;

  it("يعرض الأيام النشطة فقط في النطاق، مرتبة", () => {
    const items = worldDaysInRange(
      [
        { ...base },
        { ...base, id: "w2", nameAr: "بداية رجب", recurrenceCalendar: "hijri", hijriMonth: 7, hijriDay: 1 },
        { ...base, id: "w3", isActive: false },
      ] as never,
      { year: 2026, month: 11, day: 22 },
      { year: 2027, month: 1, day: 7 },
    );
    expect(items.map((i) => [i.id, i.date])).toEqual([
      ["w2", "2026-12-10"],
      ["w1", "2026-12-18"],
    ]);
  });

  it("الحفظ الهجري يكتب الموعد القادم في event_date", () => {
    const out = normalizeWorldDayRecurrence({ recurrenceCalendar: "hijri", hijriMonth: 9, hijriDay: 1, eventDate: "" }, null, now);
    expect(out).toMatchObject({ eventDate: "2027-02-08", month: 2, day: 8, isRecurring: true });
  });

  it("يرفض تكرارًا هجريًا بلا شهر وتاريخًا معلنًا غير صالح", () => {
    expect(() => normalizeWorldDayRecurrence({ recurrenceCalendar: "hijri" }, null, now)).toThrow(WorldDayRecurrenceError);
    expect(() =>
      normalizeWorldDayRecurrence({ recurrenceCalendar: "hijri", hijriMonth: 9, hijriDay: 1, hijriDateOverrides: { "1448": "10/03/2027" } }, null, now),
    ).toThrow(WorldDayRecurrenceError);
  });

  it("العودة إلى الميلادي تفرغ الحقول الهجرية وتشتق الشهر واليوم", () => {
    const out = normalizeWorldDayRecurrence(
      { recurrenceCalendar: "gregorian", eventDate: "2026-12-18" },
      { recurrenceCalendar: "hijri", hijriMonth: 9, hijriDay: 1 },
      now,
    );
    expect(out).toMatchObject({ hijriMonth: null, hijriDay: null, month: 12, day: 18 });
  });
});
