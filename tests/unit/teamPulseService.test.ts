import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/rbac", () => ({ logActivity: vi.fn() }));
vi.mock("../../server/services/email", () => ({ sendEmailNotification: vi.fn() }));
vi.mock("../../server/services/reportersAdminService", () => ({ listReporters: vi.fn() }));
vi.mock("../../server/services/opinionWritersService", () => ({
  listOpinionWriters: vi.fn(),
  awaitingEditorialSql: vi.fn(),
}));

import {
  dayBucket,
  resolveWriterWeekState,
  riyadhDayStart,
  riyadhWeekStart,
  weekBucket,
} from "../../server/services/teamPulseService";

// 2026-12-15 is a Tuesday. 22:30Z is already Wednesday 01:30 in Riyadh.
const tueNoonRiyadh = new Date("2026-12-15T09:00:00Z");
const wedEarlyRiyadh = new Date("2026-12-15T22:30:00Z");

describe("Riyadh day/week boundaries", () => {
  it("starts the day at Riyadh midnight", () => {
    expect(riyadhDayStart(tueNoonRiyadh).toISOString()).toBe("2026-12-14T21:00:00.000Z");
    expect(riyadhDayStart(wedEarlyRiyadh).toISOString()).toBe("2026-12-15T21:00:00.000Z");
  });

  it("starts the publishing week on Sunday in Riyadh", () => {
    expect(riyadhWeekStart(tueNoonRiyadh).toISOString()).toBe("2026-12-12T21:00:00.000Z");
    // Saturday night Riyadh still belongs to the old week; Sunday 00:30 starts a new one.
    expect(riyadhWeekStart(new Date("2026-12-19T20:30:00Z")).toISOString()).toBe("2026-12-12T21:00:00.000Z");
    expect(riyadhWeekStart(new Date("2026-12-19T21:30:00Z")).toISOString()).toBe("2026-12-19T21:00:00.000Z");
  });
});

describe("series buckets", () => {
  it("puts today last and drops days outside the window", () => {
    expect(dayBucket(tueNoonRiyadh, tueNoonRiyadh, 14)).toBe(13);
    expect(dayBucket(new Date("2026-12-14T09:00:00Z"), tueNoonRiyadh, 14)).toBe(12);
    expect(dayBucket(new Date("2026-12-02T09:00:00Z"), tueNoonRiyadh, 14)).toBe(0);
    expect(dayBucket(new Date("2026-12-01T09:00:00Z"), tueNoonRiyadh, 14)).toBe(-1);
    expect(dayBucket(new Date("2026-12-16T09:00:00Z"), tueNoonRiyadh, 14)).toBe(-1);
  });

  it("counts a 22:30Z item as the next Riyadh day", () => {
    expect(dayBucket(wedEarlyRiyadh, wedEarlyRiyadh, 30)).toBe(29);
    expect(dayBucket(tueNoonRiyadh, wedEarlyRiyadh, 30)).toBe(28);
  });

  it("puts the current week last in a 12-week streak", () => {
    expect(weekBucket(tueNoonRiyadh, tueNoonRiyadh, 12)).toBe(11);
    expect(weekBucket(new Date("2026-12-10T09:00:00Z"), tueNoonRiyadh, 12)).toBe(10);
    expect(weekBucket(new Date("2026-09-27T09:00:00Z"), tueNoonRiyadh, 12)).toBe(0);
    expect(weekBucket(new Date("2026-09-26T09:00:00Z"), tueNoonRiyadh, 12)).toBe(-1);
  });
});

describe("resolveWriterWeekState", () => {
  const base = {
    hasSchedule: true,
    weekday: 1,
    publishedThisWeek: false,
    scheduledThisWeek: false,
    pendingCount: 0,
    now: tueNoonRiyadh,
  };

  it("has no state without a weekly day", () => {
    expect(resolveWriterWeekState({ ...base, hasSchedule: false })).toBe("none");
    expect(resolveWriterWeekState({ ...base, weekday: null })).toBe("none");
  });

  it("prefers published, then scheduled, then in review", () => {
    expect(resolveWriterWeekState({ ...base, publishedThisWeek: true, scheduledThisWeek: true, pendingCount: 1 })).toBe("published");
    expect(resolveWriterWeekState({ ...base, scheduledThisWeek: true, pendingCount: 1 })).toBe("scheduled");
    expect(resolveWriterWeekState({ ...base, pendingCount: 2 })).toBe("review");
  });

  it("is late only after the writer's day has passed in Riyadh", () => {
    expect(resolveWriterWeekState({ ...base, weekday: 1 })).toBe("late"); // Monday < Tuesday
    expect(resolveWriterWeekState({ ...base, weekday: 2 })).toBe("waiting"); // today
    expect(resolveWriterWeekState({ ...base, weekday: 4 })).toBe("waiting");
    expect(resolveWriterWeekState({ ...base, weekday: 2, now: wedEarlyRiyadh })).toBe("late");
  });
});
