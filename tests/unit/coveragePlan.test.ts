import { describe, expect, it } from "vitest";
import {
  archiveSearchTerms,
  buildIcsCalendar,
  buildLoadGrid,
  coverageTemplate,
  defaultDueDate,
  dueReminderKey,
  foldIcsLine,
  pastOccurrences,
  planReadiness,
} from "../../shared/coveragePlan";
import { toHijri } from "../../shared/occasionDates";

const ymd = (year: number, month: number, day: number) => ({ year, month, day });

describe("defaultDueDate", () => {
  const occ = ymd(2026, 12, 10);
  it("puts reports two days and infographics one day before the occasion", () => {
    expect(defaultDueDate(occ, "report", ymd(2026, 12, 1))).toEqual(ymd(2026, 12, 8));
    expect(defaultDueDate(occ, "infographic", ymd(2026, 12, 1))).toEqual(ymd(2026, 12, 9));
    expect(defaultDueDate(occ, "social", ymd(2026, 12, 1))).toEqual(occ);
  });
  it("never returns a date before today", () => {
    expect(defaultDueDate(occ, "report", ymd(2026, 12, 9))).toEqual(ymd(2026, 12, 9));
  });
});

describe("coverageTemplate", () => {
  it("gives report, infographic and social tasks", () => {
    expect(coverageTemplate("يوم اللغة العربية").map((t) => t.taskType)).toEqual(["report", "infographic", "social"]);
  });
});

describe("planReadiness", () => {
  it("is none without tasks and skipped when marked", () => {
    expect(planReadiness([]).state).toBe("none");
    expect(planReadiness([], { skipped: true }).state).toBe("skipped");
  });
  it("counts done, unassigned and overdue, ignoring cancelled", () => {
    const r = planReadiness(
      [
        { status: "done", assigneeId: "a", dueDate: "2026-12-01" },
        { status: "planned", assigneeId: null, dueDate: "2026-12-01" },
        { status: "in_progress", assigneeId: "b", dueDate: "2026-12-09" },
        { status: "cancelled", assigneeId: null, dueDate: "2026-12-01" },
      ],
      { today: ymd(2026, 12, 5) },
    );
    expect(r).toMatchObject({ state: "progress", total: 3, done: 1, percent: 33, unassigned: 1, overdue: 1 });
  });
  it("is ready when all active tasks are done", () => {
    expect(planReadiness([{ status: "done", assigneeId: "a", dueDate: null }]).state).toBe("ready");
  });
});

describe("dueReminderKey", () => {
  const occ = ymd(2026, 12, 10);
  const task = { assigneeId: "u1", status: "planned", remindersSent: {} as Record<string, string> };
  it("fires at 7, 3 and 1 days only", () => {
    expect(dueReminderKey(task, occ, ymd(2026, 12, 3))).toBe("7");
    expect(dueReminderKey(task, occ, ymd(2026, 12, 7))).toBe("3");
    expect(dueReminderKey(task, occ, ymd(2026, 12, 9))).toBe("1");
    expect(dueReminderKey(task, occ, ymd(2026, 12, 5))).toBeNull();
  });
  it("skips sent, done and unassigned tasks", () => {
    expect(dueReminderKey({ ...task, remindersSent: { "3": "x" } }, occ, ymd(2026, 12, 7))).toBeNull();
    expect(dueReminderKey({ ...task, status: "done" }, occ, ymd(2026, 12, 7))).toBeNull();
    expect(dueReminderKey({ ...task, assigneeId: null }, occ, ymd(2026, 12, 7))).toBeNull();
  });
});

describe("buildLoadGrid", () => {
  it("counts open tasks per person per day and puts unassigned last", () => {
    const g = buildLoadGrid(
      [
        { assigneeId: null, dueDate: "2026-12-01", status: "planned" },
        { assigneeId: "a", dueDate: "2026-12-01", status: "planned" },
        { assigneeId: "a", dueDate: "2026-12-01", status: "in_progress" },
        { assigneeId: "a", dueDate: "2026-12-02", status: "done" },
        { assigneeId: "b", dueDate: "2026-12-20", status: "planned" },
      ],
      ymd(2026, 12, 1),
      7,
    );
    expect(g.days[0]).toBe("2026-12-01");
    expect(g.totalTasks).toBe(3);
    expect(g.unassigned).toBe(1);
    expect(g.rows.map((r) => r.assigneeId)).toEqual(["a", null]);
    expect(g.rows[0]).toMatchObject({ total: 2, busyDays: 1 });
    expect(g.totals[0]).toBe(3);
  });
});

describe("archiveSearchTerms", () => {
  it("keeps the full name and adds the core subject", () => {
    const terms = archiveSearchTerms("اليوم العالمي للغة العربية");
    expect(terms[0]).toBe("اليوم العالمي للغة العربية");
    expect(terms).toContain("للغة العربية");
    expect(terms).toContain("اللغة العربية");
  });
});

describe("ICS feed", () => {
  it("builds all-day events with escaping and CRLF", () => {
    const ics = buildIcsCalendar(
      [{ uid: "wd-1@sabq.org", date: ymd(2026, 12, 18), title: "اليوم العالمي, للغة; العربية" }],
      { name: "تقويم سبق", now: new Date("2026-11-28T10:00:00Z") },
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261218");
    expect(ics).toContain("DTEND;VALUE=DATE:20261219");
    expect(ics).toContain("SUMMARY:اليوم العالمي\\, للغة\\; العربية");
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
  });
  it("folds long lines at 75 octets without splitting characters", () => {
    const line = `SUMMARY:${"ع".repeat(80)}`;
    const folded = foldIcsLine(line);
    for (const part of folded.split("\r\n")) expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
});

describe("pastOccurrences", () => {
  it("keeps the Gregorian date for Gregorian days", () => {
    expect(pastOccurrences({ month: 12, day: 18 }, ymd(2026, 12, 18))).toEqual([ymd(2025, 12, 18), ymd(2024, 12, 18)]);
  });
  it("follows the Hijri date for Hijri days", () => {
    const ramadan1448 = ymd(2027, 2, 8);
    const past = pastOccurrences({ recurrenceCalendar: "hijri", hijriMonth: 9, hijriDay: 1 }, ramadan1448);
    expect(past.map((d) => toHijri(d))).toEqual([
      expect.objectContaining({ year: 1447, month: 9, day: 1 }),
      expect.objectContaining({ year: 1446, month: 9, day: 1 }),
    ]);
    expect(past[0]).not.toEqual(ymd(2026, 2, 8));
  });
});
