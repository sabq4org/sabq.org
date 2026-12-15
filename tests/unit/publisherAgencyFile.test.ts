import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/services/publisherInsightsService", () => ({ withUsualComparison: vi.fn() }));

import { buildDailySeries } from "../../server/services/publisherAgencyFileService";

describe("buildDailySeries", () => {
  it("ends today (Riyadh) with the oldest day first", () => {
    // 22:30 UTC on 14 Dec = 01:30 on 15 Dec in Riyadh
    const now = new Date("2026-12-14T22:30:00Z");
    const counts = new Map([
      ["2026-12-15", 2],
      ["2026-12-14", 1],
      ["2026-11-16", 4],
      ["2026-11-15", 9],
    ]);
    const s = buildDailySeries(counts, now);
    expect(s).toHaveLength(30);
    expect(s[29]).toBe(2);
    expect(s[28]).toBe(1);
    expect(s[0]).toBe(4); // 30 days back including today
    expect(s.reduce((a, b) => a + b, 0)).toBe(7); // 15 Nov is outside the window
  });
});
