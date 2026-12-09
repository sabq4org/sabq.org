import { describe, expect, it } from "vitest";
import {
  arabicAgo,
  arabicNewsCount,
  decodeNewsFeedCursor,
  encodeNewsFeedCursor,
  newsFeedGroupKey,
  newsFeedGroupTitle,
  newsFeedWindow,
  normalizeNewsFeedQuery,
  riyadhClock,
  riyadhStartOfDay,
} from "@shared/newsFeed";

// 10:17 صباحًا بتوقيت الرياض يوم 9 ديسمبر 2026.
const NOW = new Date("2026-12-09T07:17:00Z");

describe("newsFeed windows (Riyadh days)", () => {
  it("starts the Riyadh day at 21:00 UTC the previous day", () => {
    expect(riyadhStartOfDay(NOW).toISOString()).toBe("2026-12-08T21:00:00.000Z");
    // 01:30 الرياض ما زال اليوم نفسه
    expect(riyadhStartOfDay(new Date("2026-12-08T22:30:00Z")).toISOString()).toBe("2026-12-08T21:00:00.000Z");
  });

  it("yesterday is the whole previous Riyadh day and nothing of today", () => {
    const w = newsFeedWindow("yesterday", NOW);
    expect(w.from.toISOString()).toBe("2026-12-07T21:00:00.000Z");
    expect(w.to.toISOString()).toBe("2026-12-08T21:00:00.000Z");
  });

  it("week covers today and the six days before it", () => {
    const w = newsFeedWindow("week", NOW);
    expect(w.from.toISOString()).toBe("2026-12-02T21:00:00.000Z");
    expect(w.to.getTime()).toBeGreaterThan(NOW.getTime());
  });
});

describe("newsFeed cursor", () => {
  it("round-trips and rejects junk", () => {
    const c = { publishedAt: new Date("2026-12-09T06:56:54.372Z"), id: "a940b5c2-ecaf-4c97-89a7-71ac7f71e055" };
    expect(decodeNewsFeedCursor(encodeNewsFeedCursor(c))).toEqual(c);
    expect(decodeNewsFeedCursor("nope")).toBeNull();
    expect(decodeNewsFeedCursor("2026-12-09T06:56:54.372Z_bad id;drop")).toBeNull();
    expect(decodeNewsFeedCursor(42)).toBeNull();
  });
});

describe("newsFeed grouping", () => {
  it("groups by last hour, morning, dawn and previous Riyadh days", () => {
    expect(newsFeedGroupKey(new Date("2026-12-09T07:03:00Z"), NOW)).toBe("hour");
    expect(newsFeedGroupKey(new Date("2026-12-09T05:21:00Z"), NOW)).toBe("morning"); // 08:21
    expect(newsFeedGroupKey(new Date("2026-12-09T01:35:00Z"), NOW)).toBe("dawn"); // 04:35
    expect(newsFeedGroupKey(new Date("2026-12-08T20:56:00Z"), NOW)).toBe("2026-12-08"); // 23:56 أمس
  });

  it("titles yesterday as «أمس» with its date", () => {
    expect(newsFeedGroupTitle("2026-12-08", NOW)).toEqual({ title: "أمس", hint: "8 ديسمبر" });
    expect(newsFeedGroupTitle("2026-12-05", NOW)).toEqual({ title: "5 ديسمبر", hint: "" });
    expect(newsFeedGroupTitle("morning", NOW).title).toBe("صباح اليوم");
  });
});

describe("newsFeed Arabic text", () => {
  it("uses correct Arabic number agreement", () => {
    expect(arabicNewsCount(1)).toBe("خبر واحد");
    expect(arabicNewsCount(2)).toBe("خبران");
    expect(arabicNewsCount(5)).toBe("5 أخبار");
    expect(arabicNewsCount(41)).toBe("41 خبرًا");
    expect(arabicAgo(20)).toBe("20 دقيقة");
    expect(arabicAgo(3)).toBe("3 دقائق");
    expect(arabicAgo(120)).toBe("ساعتين");
  });

  it("prints Riyadh clock time and strips LIKE wildcards from queries", () => {
    expect(riyadhClock(new Date("2026-12-09T07:03:10Z"))).toBe("10:03");
    expect(normalizeNewsFeedQuery("  الرياض%_  ")).toBe("الرياض");
    expect(normalizeNewsFeedQuery(undefined)).toBe("");
  });
});
