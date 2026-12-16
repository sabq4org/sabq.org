import { describe, expect, it } from "vitest";
import {
  buildSidebarPendingRows,
  emptySidebarPending,
  formatPulseCount,
  isSidebarPulseSettingOn,
  sidebarMascotForHour,
  spendPercent,
  sumSidebarPending,
} from "@shared/sidebarPulse";

describe("sidebar pulse — بانتظار قرارك", () => {
  it("keeps the approved order and drops zero rows", () => {
    const rows = buildSidebarPendingRows({ ...emptySidebarPending(), holds: 1, reporters: 7, social: 6, opinion: 0 });
    expect(rows.map((r) => r.key)).toEqual(["reporters", "social", "holds"]);
    expect(rows.find((r) => r.key === "holds")?.tone).toBe("red");
    expect(rows.find((r) => r.key === "reporters")?.tone).toBe("amber");
  });

  it("sums only valid positive counts (the mockup total 23)", () => {
    const pending = { reporters: 7, email: 3, opinion: 4, editRequests: 2, social: 6, tickets: 0, holds: 1 };
    expect(sumSidebarPending(pending)).toBe(23);
    expect(sumSidebarPending({ ...emptySidebarPending(), reporters: -3, email: Number.NaN })).toBe(0);
    expect(sumSidebarPending(null)).toBe(0);
  });

  it("links each row to the list that holds the same count", () => {
    const rows = buildSidebarPendingRows({ reporters: 1, email: 1, opinion: 1, editRequests: 1, social: 1, tickets: 1, holds: 1 });
    expect(Object.fromEntries(rows.map((r) => [r.key, r.path]))).toEqual({
      reporters: "/desk#news",
      email: "/desk#news",
      opinion: "/desk#opinion",
      editRequests: "/desk#news",
      social: "/dashboard/social-publishing",
      tickets: "/desk#messages",
      holds: "/dashboard/publish-banned-words",
    });
  });
});

describe("sidebar pulse — helpers", () => {
  it("computes spend percent and rejects a missing cap", () => {
    expect(spendPercent(62, 100)).toBe(62);
    expect(spendPercent(0, 100)).toBe(0);
    expect(spendPercent(5000, 100)).toBe(999);
    expect(spendPercent(10, 0)).toBeNull();
    expect(spendPercent(10, Number.NaN)).toBeNull();
  });

  it("caps badge text at 99+", () => {
    expect(formatPulseCount(5)).toBe("5");
    expect(formatPulseCount(100)).toBe("99+");
    expect(formatPulseCount(-1)).toBe("0");
  });

  it("is on unless the setting explicitly turns it off", () => {
    expect(isSidebarPulseSettingOn(undefined)).toBe(true);
    expect(isSidebarPulseSettingOn(true)).toBe(true);
    expect(isSidebarPulseSettingOn(false)).toBe(false);
    expect(isSidebarPulseSettingOn("off")).toBe(false);
    expect(isSidebarPulseSettingOn({ enabled: false })).toBe(false);
    expect(isSidebarPulseSettingOn({ enabled: true })).toBe(true);
  });

  it("picks the bot of the hour like the newsroom hero", () => {
    expect(sidebarMascotForHour(8).key).toBe("pom");
    expect(sidebarMascotForHour(14).key).toBe("zip");
    expect(sidebarMascotForHour(22).key).toBe("atlas");
    expect(sidebarMascotForHour(3).key).toBe("atlas");
  });
});
