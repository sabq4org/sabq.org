import { describe, expect, it } from "vitest";
import {
  articlePublicUrl,
  classifyInspectionError,
  dueSlots,
  isIndexedVerdict,
  median,
  riyadhDay,
  riyadhRangeStart,
  slotIsLate,
  summarizeIndexChecks,
  type IndexCheckRowLike,
  type IndexCheckSlot,
} from "@shared/seoIndexChecks";

const pub = new Date("2026-12-11T08:00:00Z");
const at = (min: number) => new Date(pub.getTime() + min * 60_000);
const none = new Set<IndexCheckSlot>();

describe("dueSlots", () => {
  it("nothing is due before 10 minutes", () => {
    expect(dueSlots(pub, at(9.9), none)).toEqual([]);
  });
  it("10m slot is due between 10 and 25 minutes, on time", () => {
    expect(dueSlots(pub, at(10), none)).toEqual([{ slot: "10m", late: false }]);
    expect(dueSlots(pub, at(25), none)).toEqual([{ slot: "10m", late: false }]);
  });
  it("10m slot past 25 minutes is late (recorded as missed, not inspected)", () => {
    expect(dueSlots(pub, at(26), none)).toEqual([{ slot: "10m", late: true }]);
  });
  it("60m slot is due at an hour; the done 10m slot is skipped", () => {
    expect(dueSlots(pub, at(60), new Set<IndexCheckSlot>(["10m"]))).toEqual([{ slot: "60m", late: false }]);
    expect(dueSlots(pub, at(91), new Set<IndexCheckSlot>(["10m"]))).toEqual([{ slot: "60m", late: true }]);
  });
  it("nothing is due when both slots are recorded", () => {
    expect(dueSlots(pub, at(70), new Set<IndexCheckSlot>(["10m", "60m"]))).toEqual([]);
  });
});

describe("articlePublicUrl", () => {
  it("matches the news sitemap paths per language", () => {
    expect(articlePublicUrl("ar", "saudi-news-1")).toBe("https://sabq.org/article/saudi-news-1");
    expect(articlePublicUrl("en", "x y")).toBe("https://sabq.org/en/article/x%20y");
    expect(articlePublicUrl("ur", "abc")).toBe("https://sabq.org/ur/article/abc");
  });
});

describe("riyadh day helpers", () => {
  it("21:30 UTC is the next Riyadh day", () => {
    expect(riyadhDay(new Date("2026-12-10T21:30:00Z"))).toBe("2026-12-11");
    expect(riyadhDay(new Date("2026-12-10T20:59:00Z"))).toBe("2026-12-10");
  });
  it("range start is Riyadh midnight (days - 1) days back", () => {
    const now = new Date("2026-12-11T11:00:00Z");
    expect(riyadhRangeStart(now, 1).toISOString()).toBe("2026-12-10T21:00:00.000Z");
    expect(riyadhRangeStart(now, 7).toISOString()).toBe("2026-12-04T21:00:00.000Z");
  });
});

describe("summarizeIndexChecks", () => {
  const row = (articleId: string, slot: string, status: string, verdict: string | null, crawlMin: number | null, publishedAt = pub): IndexCheckRowLike => ({
    language: "ar",
    articleId,
    slot,
    status,
    verdict,
    publishedAt,
    lastCrawlTime: crawlMin === null ? null : new Date(publishedAt.getTime() + crawlMin * 60_000),
  });

  it("computes % indexed at 10m and 60m over completed checks, and median first crawl", () => {
    const days = summarizeIndexChecks([
      row("a", "10m", "ok", "PASS", 4),
      row("a", "60m", "ok", "PASS", 4),
      row("b", "10m", "ok", "NEUTRAL", null),
      row("b", "60m", "ok", "PASS", 30),
      row("c", "10m", "missed", null, null),
      row("c", "60m", "ok", "NEUTRAL", null),
      row("d", "10m", "error", null, null),
    ]);
    expect(days).toHaveLength(1);
    const d = days[0];
    expect(d.day).toBe("2026-12-11");
    expect(d.articles).toBe(4);
    expect(d.at10m).toEqual({ checked: 2, indexed: 1, pct: 50, missed: 1, errors: 1 });
    expect(d.at60m).toEqual({ checked: 3, indexed: 2, pct: 66.7, missed: 0, errors: 0 });
    expect(d.medianMinutesToFirstCrawl).toBe(17);
    expect(d.crawlSamples).toBe(2);
  });

  it("ignores a crawl before publish (an older version of the URL)", () => {
    const [d] = summarizeIndexChecks([row("a", "10m", "ok", "PASS", -120)]);
    expect(d.medianMinutesToFirstCrawl).toBeNull();
    expect(d.crawlSamples).toBe(0);
  });

  it("groups by Riyadh publish day, newest first, and pct is null with no completed checks", () => {
    const days = summarizeIndexChecks([
      row("a", "10m", "missed", null, null, new Date("2026-12-09T10:00:00Z")),
      row("b", "10m", "ok", "PASS", 3, new Date("2026-12-10T22:00:00Z")),
    ]);
    expect(days.map((d) => d.day)).toEqual(["2026-12-11", "2026-12-09"]);
    expect(days[1].at10m.pct).toBeNull();
  });
});

describe("misc", () => {
  it("only PASS counts as indexed", () => {
    expect(isIndexedVerdict("PASS")).toBe(true);
    expect(isIndexedVerdict("NEUTRAL")).toBe(false);
    expect(isIndexedVerdict(null)).toBe(false);
  });
  it("median", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
  it("classifies inspection errors", () => {
    expect(classifyInspectionError(429, "RESOURCE_EXHAUSTED Quota exceeded")).toBe("quota");
    expect(classifyInspectionError(403, "PERMISSION_DENIED User does not have sufficient permission for site")).toBe("no_access");
    expect(classifyInspectionError(403, "Search Console API has not been used in project 1 before or it is disabled")).toBe("api_disabled");
    expect(classifyInspectionError(500, "INTERNAL")).toBe("other");
  });
});

describe("slotIsLate", () => {
  it("re-evaluates lateness at request time", () => {
    expect(slotIsLate("10m", pub, at(25))).toBe(false);
    expect(slotIsLate("10m", pub, at(25.5))).toBe(true);
    expect(slotIsLate("60m", pub, at(90))).toBe(false);
    expect(slotIsLate("60m", pub, at(91))).toBe(true);
  });
});
