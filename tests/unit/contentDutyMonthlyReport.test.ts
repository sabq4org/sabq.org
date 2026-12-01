import { describe, expect, it } from "vitest";
import {
  buildRuleNotes,
  dayStatus,
  isMonthKey,
  medianOf,
  monthRange,
  previousMonth,
  teamMedians,
  type MonthlyComparable,
} from "@shared/contentDutyMonthlyReport";

const rates = (over: Partial<MonthlyComparable> = {}): MonthlyComparable => ({
  publishedPerShift: 8,
  sharePct: 40,
  editedPerShift: 6,
  decisionsPerShift: 4,
  responseMedianMin: 14,
  onTimePct: 90,
  presentPct: 88,
  actionPct: 52,
  leftAtHandoff: 2,
  ...over,
});

describe("month helpers", () => {
  it("validates and ranges months", () => {
    expect(isMonthKey("2026-12")).toBe(true);
    expect(isMonthKey("2026-13")).toBe(false);
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31", next: "2027-01", days: 31 });
    expect(monthRange("2028-02").days).toBe(29);
    expect(previousMonth("2027-01")).toBe("2026-12");
  });

  it("median ignores nulls", () => {
    expect(medianOf([3, null, 1, 2])).toBe(2);
    expect(medianOf([1, 2, 3, 4])).toBe(2.5);
    expect(medianOf([null])).toBeNull();
  });
});

describe("dayStatus", () => {
  const base = { hasShift: true, worked: true, cover: false, leave: false, coveredByOther: false, future: false, tracked: true, firstActivity: true, lateStartMin: 0, lateLimitMin: 10 };
  it("counts only lateness above the limit", () => {
    expect(dayStatus({ ...base, lateStartMin: 10 })).toBe("on_time");
    expect(dayStatus({ ...base, lateStartMin: 11 })).toBe("late");
  });
  it("never turns leave or a colleague's cover into absence", () => {
    expect(dayStatus({ ...base, worked: false, leave: true })).toBe("leave");
    expect(dayStatus({ ...base, worked: false, coveredByOther: true })).toBe("covered_by_other");
    expect(dayStatus({ ...base, worked: false, hasShift: false })).toBe("off");
  });
  it("does not judge shifts before tracking started", () => {
    expect(dayStatus({ ...base, tracked: false, firstActivity: false })).toBe("untracked");
    expect(dayStatus({ ...base, firstActivity: false })).toBe("no_activity");
  });
});

describe("teamMedians", () => {
  it("compares with colleagues on the same period when at least two exist", () => {
    const pool = [
      { userId: "a", startMinute: 1200, worked: 20, rates: rates({ sharePct: 46 }) },
      { userId: "b", startMinute: 1260, worked: 20, rates: rates({ sharePct: 30 }) },
      { userId: "c", startMinute: 1140, worked: 20, rates: rates({ sharePct: 34 }) },
      { userId: "d", startMinute: 480, worked: 20, rates: rates({ sharePct: 90 }) },
    ];
    const t = teamMedians({ userId: "a", startMinute: 1200 }, pool);
    expect(t.scope).toBe("period");
    expect(t.size).toBe(3);
    expect(t.sharePct).toBe(34);
  });
  it("treats a night shift crossing midnight as the same period", () => {
    const pool = [
      { userId: "a", startMinute: 1380, worked: 10, rates: rates() },
      { userId: "b", startMinute: 60, worked: 10, rates: rates() },
      { userId: "c", startMinute: 0, worked: 10, rates: rates() },
    ];
    expect(teamMedians({ userId: "a", startMinute: 1380 }, pool).scope).toBe("period");
  });
  it("falls back to the whole team and skips people with too few shifts", () => {
    const pool = [
      { userId: "a", startMinute: 1200, worked: 20, rates: rates() },
      { userId: "b", startMinute: 480, worked: 20, rates: rates({ responseMedianMin: 20 }) },
      { userId: "c", startMinute: 1200, worked: 1, rates: rates({ responseMedianMin: 99 }) },
    ];
    const t = teamMedians({ userId: "a", startMinute: 1200 }, pool);
    expect(t.scope).toBe("all");
    expect(t.size).toBe(2);
    expect(t.responseMedianMin).toBe(17);
  });
});

describe("buildRuleNotes", () => {
  const input = (over: Record<string, unknown> = {}) => ({
    shifts: { scheduled: 23, worked: 23, covers: 1, leaves: 1, coveredByOthers: 0, untracked: 0, hours: 138 },
    attendance: { onTime: 20, late: 3, lateAvgMin: 16, noActivity: 0, presentPct: 91, actionPct: 58, gapMedianMin: 18, earlyLeaves: 1, earlyLeaveAvgMin: 25, offShiftActionMin: 420 },
    days: [
      { date: "2026-12-06", status: "late" as const, startedAt: "20:14", lateMin: 14 },
      { date: "2026-12-13", status: "late" as const, startedAt: "20:12", lateMin: 12 },
      { date: "2026-12-29", status: "late" as const, startedAt: "20:22", lateMin: 22 },
    ],
    rates: rates({ sharePct: 46, responseMedianMin: 11, onTimePct: 87, leftAtHandoff: 4 }),
    team: { ...rates({ sharePct: 38, responseMedianMin: 14, leftAtHandoff: 3 }), scope: "period" as const, size: 3 },
    desk: { decisions: 96, responseMedianMin: 11, leftAtHandoff: 4, editRequests: 7, editRequestsWithinHour: 6, opinionReviews: 0 },
    output: { published: 214, scheduled: 31, siteDuringShifts: 465, editedArticles: 173, saves: 486, hourly: [], categories: [] },
    ...over,
  });

  it("writes strengths and watch points from comparable numbers only", () => {
    const notes = buildRuleNotes(input());
    expect(notes.strengths.join(" ")).toContain("أسرع من وسيط الفريق");
    expect(notes.strengths.join(" ")).toContain("46%");
    expect(notes.watch[0]).toContain("تأخر عن بداية الوردية 3 مرات");
    expect(notes.watch[0]).toContain("الأحد");
    expect(notes.watch.join(" ")).toContain("4 مواد متجاوزة");
    expect(notes.suggestion).toBeTruthy();
    // المجدول لا يدخل في القراءة
    expect(JSON.stringify(notes)).not.toContain("31");
  });

  it("refuses to judge a month with too few shifts", () => {
    const notes = buildRuleNotes(input({ shifts: { scheduled: 2, worked: 2, covers: 0, leaves: 0, coveredByOthers: 0, untracked: 0, hours: 12 } }));
    expect(notes.strengths).toEqual([]);
    expect(notes.watch).toEqual([]);
    expect(notes.summary).toContain("لا يكفي");
  });

  it("counts only tracked shifts toward the minimum", () => {
    const notes = buildRuleNotes(input({ shifts: { scheduled: 11, worked: 11, covers: 0, leaves: 0, coveredByOthers: 0, untracked: 9, hours: 66 } }));
    expect(notes.watch).toEqual([]);
    expect(notes.summary).toContain("لا يكفي");
  });

  it("flags shifts with no activity as a roster check, not absence", () => {
    const notes = buildRuleNotes(input({ attendance: { ...input().attendance, late: 0, noActivity: 2 }, days: [] }));
    expect(notes.watch[0]).toContain("إجازة لم تُسجّل");
  });
});
