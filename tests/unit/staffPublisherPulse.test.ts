import { describe, expect, it } from "vitest";
import { buildDailyFromDays, buildDailyThisMonth, buildPulse, buildPulseFromDays, pulseWindow, riyadhKey } from "../../shared/staffPublisherPulse";

// 2026-12-12 20:00 Riyadh = 17:00Z
const now = new Date("2026-12-12T17:00:00Z");
const at = (s: string) => new Date(s);

describe("staffPublisherPulse", () => {
  it("bounds the month and the same period last month in Riyadh time", () => {
    const w = pulseWindow(now);
    expect(w.monthStart.toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(w.prevMonthStart.toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(w.prevSameEnd.toISOString()).toBe("2026-11-12T17:00:00.000Z");
    expect(w.sparkStart.toISOString()).toBe("2026-11-28T21:00:00.000Z");
    expect(w.dayOfMonth).toBe(12);
  });

  it("counts this month, the comparable period and the last 14 days", () => {
    const p = buildPulse([
      at("2026-11-30T21:30:00Z"), // Dec 1 00:30 Riyadh → this month, day index 2
      at("2026-11-30T20:30:00Z"), // Nov 30 23:30 Riyadh → last month, after same period
      at("2026-11-05T09:00:00Z"), // within same period last month
      at("2026-11-12T18:00:00Z"), // after the comparable cutoff
      at("2026-12-12T16:00:00Z"), // today
      at("2026-12-12T18:00:00Z"), // future: ignored
    ], now);
    expect(p.publishedThisMonth).toBe(2);
    expect(p.publishedPreviousPeriod).toBe(1);
    expect(p.last14Days).toHaveLength(14);
    expect(p.last14Days[13]).toBe(1);
    expect(p.last14Days[1]).toBe(1); // Nov 30
    expect(p.last14Days[2]).toBe(1); // Dec 1
    expect(p.last14Days.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("builds daily counts from the 1st to today", () => {
    const d = buildDailyThisMonth([at("2026-11-30T21:30:00Z"), at("2026-12-12T10:00:00Z"), at("2026-12-12T11:00:00Z")], now);
    expect(d).toHaveLength(12);
    expect(d[0]).toBe(1);
    expect(d[11]).toBe(2);
  });
});

describe("buildPulseFromDays (DB-aggregated, no row cap)", () => {
  it("matches buildPulse/buildDailyThisMonth for the same publishes", () => {
    const now = new Date("2026-12-12T17:00:00Z");
    const times = [
      "2026-11-30T20:59:00Z", // Nov 30 Riyadh (prev period)
      "2026-11-30T21:00:00Z", // Dec 1 Riyadh
      "2026-12-05T10:00:00Z",
      "2026-12-12T16:00:00Z",
      "2026-12-12T16:30:00Z",
      "2026-11-12T16:59:00Z", // inside prev same period
    ].map((s) => new Date(s));
    const days = new Map<string, number>();
    for (const t of times) days.set(riyadhKey(t), (days.get(riyadhKey(t)) ?? 0) + 1);
    const w = pulseWindow(now);
    const previous = times.filter((t) => t >= w.prevMonthStart && t < w.prevSameEnd).length;
    expect(buildPulseFromDays(days, previous, now)).toEqual(buildPulse(times, now));
    expect(buildDailyFromDays(days, now)).toEqual(buildDailyThisMonth(times, now));
  });
});
