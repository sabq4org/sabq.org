import { describe, expect, it } from "vitest";
import { buildComparisonPeriod, buildRecommendations, classifyRunway, confidenceForSample, percentChange, selectCurrentPackage } from "@shared/staffPublisherInsights";

describe("staff publisher insights pure calculations", () => {
  it("uses Riyadh month start and the same period from the first day of the previous month", () => {
    const period = buildComparisonPeriod(new Date("2026-12-12T10:00:00.000Z"));
    expect(period.from.toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(period.previousFrom.toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(period.previousTo.toISOString()).toBe("2026-11-12T10:00:00.000Z");
    expect(period.comparableDays).toBe(11);
  });

  it("caps the previous period at the shorter month", () => {
    const period = buildComparisonPeriod(new Date("2026-03-31T18:00:00.000Z"));
    expect(period.previousFrom.toISOString()).toBe("2026-01-31T21:00:00.000Z");
    expect(period.previousTo.toISOString()).toBe("2026-02-28T21:00:00.000Z");
    expect(period.comparableDays).toBe(28);
  });

  it("does not invent a runway with a small sample", () => {
    const result = classifyRunway({ isUnlimited: false, remainingCredits: 20, netUsed: 2, observedDays: 14, now: new Date("2026-12-12T00:00:00Z") });
    expect(result.status).toBe("insufficient_sample");
    expect(result.estimatedDays).toBeNull();
  });

  it("projects only from actual use and marks an exhausted package", () => {
    const now = new Date("2026-12-12T00:00:00Z");
    expect(classifyRunway({ isUnlimited: false, remainingCredits: 20, netUsed: 10, observedDays: 10, now })).toMatchObject({ status: "days", estimatedDays: 20, avgPerDay: 1 });
    expect(classifyRunway({ isUnlimited: false, remainingCredits: 0, netUsed: 0, observedDays: 10, now })).toMatchObject({ status: "exhausted", estimatedDays: 0 });
  });

  it("keeps zero baselines honest and recommends only evidenced actions", () => {
    expect(percentChange(5, 0)).toBeNull();
    expect(confidenceForSample(2)).toBe("insufficient");
    const recommendations = buildRecommendations({ current: { published: 5, views: 50, avgViews: 10, medianViews: 10 }, comparison: { viewsPct: -30 }, reworkRate: 0.4, reworkConfidence: "high", runway: "exhausted", daysUntilExpiry: 3, isIdle: false, idleDays: null });
    expect(recommendations.map((item) => item.code)).toEqual(expect.arrayContaining(["renewal_required", "renewal_due", "reduce_rework", "review_distribution"]));
  });
});

describe("current publisher package among active packages", () => {
  const empty = { startDate: new Date("2026-10-01"), expiryDate: new Date("2026-11-16"), remainingCredits: 0, isUnlimited: false };
  const available = { ...empty, expiryDate: new Date("2026-12-17"), remainingCredits: 32 };

  it("uses the balance that publishing can actually charge before an earlier exhausted package", () => {
    expect(selectCurrentPackage([empty, available])).toBe(available);
    const unlimited = { ...empty, isUnlimited: true, expiryDate: null };
    expect(selectCurrentPackage([available, unlimited, empty])).toBe(unlimited);
  });

  it("keeps the earliest expiry for usable balances and falls back only after exhaustion", () => {
    const earlier = { ...empty, remainingCredits: 1 };
    expect(selectCurrentPackage([available, earlier])).toBe(earlier);
    expect(selectCurrentPackage([empty])).toBe(empty);
    expect(selectCurrentPackage([])).toBeNull();
  });
});
