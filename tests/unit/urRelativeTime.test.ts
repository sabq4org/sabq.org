import { describe, expect, it } from "vitest";
import { formatUrduTimeAgo } from "@shared/urRelativeTime";

const now = new Date("2026-11-30T14:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("formatUrduTimeAgo", () => {
  it("writes Urdu, not Arabic", () => {
    expect(formatUrduTimeAgo(ago(30_000), now)).toBe("ابھی");
    expect(formatUrduTimeAgo(ago(25 * 60_000), now)).toBe("25 منٹ پہلے");
    expect(formatUrduTimeAgo(ago(3 * 3_600_000), now)).toBe("3 گھنٹے پہلے");
    expect(formatUrduTimeAgo(ago(2 * 86_400_000), now)).toBe("2 دن پہلے");
    expect(formatUrduTimeAgo(ago(65 * 86_400_000), now)).toBe("2 ماہ پہلے");
    expect(formatUrduTimeAgo(ago(400 * 86_400_000), now)).toBe("1 سال پہلے");
  });
  it("never shows 0 years between 360 and 364 days", () => {
    expect(formatUrduTimeAgo(ago(360 * 86_400_000), now)).toBe("11 ماہ پہلے");
    expect(formatUrduTimeAgo(ago(364 * 86_400_000), now)).toBe("11 ماہ پہلے");
    expect(formatUrduTimeAgo(ago(365 * 86_400_000), now)).toBe("1 سال پہلے");
  });
  it("treats future and bad dates safely", () => {
    expect(formatUrduTimeAgo(new Date(now.getTime() + 60_000), now)).toBe("ابھی");
    expect(formatUrduTimeAgo("not a date", now)).toBe("");
  });
});
