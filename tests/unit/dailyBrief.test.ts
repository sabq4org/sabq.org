import { describe, expect, it } from "vitest";
import {
  type BriefArticle,
  clipSummary,
  hourlyCounts,
  pickBriefDay,
  rankTop,
  riyadhDateKey,
  riyadhDayStart,
  streakLength,
} from "@shared/dailyBrief";

function art(id: string, publishedAt: string, extra: Partial<BriefArticle> = {}): BriefArticle {
  return { id, title: id, url: `/article/${id}`, imageUrl: null, summary: "", section: null, publishedAt, featured: false, breaking: false, views: 0, ...extra };
}

describe("daily brief day window (Riyadh)", () => {
  it("starts the Riyadh day at 21:00 UTC of the previous date", () => {
    expect(riyadhDayStart(new Date("2026-12-13T20:22:00Z")).toISOString()).toBe("2026-12-12T21:00:00.000Z");
    expect(riyadhDayStart(new Date("2026-12-13T21:05:00Z")).toISOString()).toBe("2026-12-13T21:00:00.000Z");
    expect(riyadhDateKey(new Date("2026-12-13T21:05:00Z"))).toBe("2026-12-14");
  });

  it("buckets hours in Riyadh time", () => {
    const counts = hourlyCounts([art("a", "2026-12-13T19:10:00Z"), art("b", "2026-12-13T19:50:00Z"), art("c", "2026-12-12T21:30:00Z")]);
    expect(counts).toHaveLength(24);
    expect(counts[22]).toBe(2);
    expect(counts[0]).toBe(1);
  });

  it("uses today when it has enough news, else yesterday with today's items kept", () => {
    const now = new Date("2026-12-14T03:00:00Z"); // 06:00 Riyadh, Monday
    const today = [art("t1", "2026-12-14T02:00:00Z"), art("t2", "2026-12-14T01:00:00Z")];
    const yesterday = [1, 2, 3, 4, 5, 6].map((n) => art(`y${n}`, `2026-12-13T1${n}:00:00Z`));
    const early = pickBriefDay([...today, ...yesterday], now);
    expect(early.mode).toBe("yesterday");
    expect(early.date).toBe("2026-12-13");
    expect(early.items.map((a) => a.id)).toEqual(yesterday.map((a) => a.id));
    expect(early.todaySoFar.map((a) => a.id)).toEqual(["t1", "t2"]);

    const full = pickBriefDay([...yesterday.map((a, i) => ({ ...a, id: `n${i}`, publishedAt: `2026-12-14T0${i}:10:00Z` })), ...yesterday], new Date("2026-12-14T10:00:00Z"));
    expect(full.mode).toBe("today");
    expect(full.items).toHaveLength(6);
    expect(full.todaySoFar).toEqual([]);
  });

  it("stays on an empty today when yesterday has nothing either", () => {
    const day = pickBriefDay([], new Date("2026-12-14T03:00:00Z"));
    expect(day).toMatchObject({ mode: "today", items: [], todaySoFar: [] });
  });
});

describe("rankTop", () => {
  it("puts editor picks first, then views, then newest", () => {
    const items = [
      art("old-popular", "2026-12-13T08:00:00Z", { views: 900 }),
      art("featured", "2026-12-13T07:00:00Z", { featured: true, views: 10 }),
      art("breaking", "2026-12-13T09:00:00Z", { breaking: true }),
      art("new-tie", "2026-12-13T12:00:00Z", { views: 50 }),
      art("old-tie", "2026-12-13T11:00:00Z", { views: 50 }),
      art("quiet", "2026-12-13T13:00:00Z", { views: 1 }),
    ];
    expect(rankTop(items)).toEqual(["featured", "breaking", "old-popular", "new-tie", "old-tie"]);
  });
});

describe("streakLength", () => {
  it("counts consecutive days ending today or yesterday", () => {
    expect(streakLength(["2026-12-11", "2026-12-12", "2026-12-13"], "2026-12-13")).toBe(3);
    expect(streakLength(["2026-12-11", "2026-12-12"], "2026-12-13")).toBe(2);
    expect(streakLength(["2026-12-10", "2026-12-12", "2026-12-13"], "2026-12-13")).toBe(2);
    expect(streakLength(["2026-12-10"], "2026-12-13")).toBe(0);
    expect(streakLength(["2026-11-30", "2026-12-01"], "2026-12-01")).toBe(2);
  });
});

describe("clipSummary", () => {
  it("keeps short text and cuts long text at a clause or word", () => {
    expect(clipSummary("  نص   قصير ")).toBe("نص قصير");
    const long = "جملة أولى طويلة نسبيًا، " + "كلمة ".repeat(80);
    const out = clipSummary(long, 60);
    expect(out.length).toBeLessThanOrEqual(61);
    expect(out.endsWith("…") || out.endsWith("،")).toBe(true);
  });
});
