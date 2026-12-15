import { describe, expect, it } from "vitest";
import {
  buildPublishersPushEvents,
  buildStaffQueue,
  filterPublishersPushEvents,
  normalizePublishersPushPrefs,
  staffPublishersPushPrefsSchema,
} from "@shared/staffPublishers";
import {
  buildPublishersDailyDigest,
  canAttemptPublisherPush,
  recordPublisherAttempt,
  isPublishersDailyDigestDue,
  isPublishersDailyDigestSentToday,
  publishersRiyadhDayKey,
} from "../../server/services/publisherPushDigest";

describe("publisher push preferences", () => {
  it("keeps old preference rows compatible and defaults the new fields safely", () => {
    expect(normalizePublishersPushPrefs({ published: false })).toEqual({
      published: false,
      pending: true,
      tweets: true,
      requests: true,
      mutedAgencyIds: [],
      dailyDigest: false,
    });
    expect(staffPublishersPushPrefsSchema.safeParse({ mutedAgencyIds: ["p1"], dailyDigest: true }).success).toBe(true);
    expect(staffPublishersPushPrefsSchema.safeParse({ mutedAgencyIds: [""], dailyDigest: true }).success).toBe(false);
    expect(normalizePublishersPushPrefs({ mutedAgencyIds: ["p1", "p1", 4, ""] }).mutedAgencyIds).toEqual(["p1"]);
  });

  it("filters every event by agency identity, including published stories", () => {
    const events = buildPublishersPushEvents({
      published: [{ id: "a1", title: "خبر", agencyName: "اسم قديم", agencyId: "agency-muted", publishedAt: "2026-12-12T10:00:00.000Z" }],
      queue: buildStaffQueue({
        sabq: [{ id: "article:a2", kind: "article_review", publisherId: "agency-open", agencyName: "وكالة أخرى", title: "ينتظر", detail: null, waitingSince: "2026-12-12T10:00:00.000Z" }],
        applications: [],
        creditByPublisher: new Map(),
      }),
    });
    expect(filterPublishersPushEvents(events, { mutedAgencyIds: ["agency-muted"] })).toEqual([
      expect.objectContaining({ entityId: "a2", agencyId: "agency-open" }),
    ]);
  });
});

describe("publisher daily digest", () => {
  const now = new Date("2026-12-12T16:00:00.000Z"); // 19:00 Riyadh

  const event = (kind: "published" | "article" | "tweet" | "request", key: string, at: string, agencyId: string | null = "p1") => ({
    key,
    pref: kind === "published" ? "published" : kind === "article" ? "pending" : kind === "tweet" ? "tweets" : "requests",
    kind,
    entityId: key,
    articleId: kind === "published" || kind === "article" ? key : null,
    title: "لا يدخل الملخص",
    body: "لا يدخل الملخص",
    at,
    agencyId,
  } as const);

  it("runs after 18:00 Riyadh and marks one calendar day", () => {
    expect(isPublishersDailyDigestDue(new Date("2026-12-12T14:59:59.000Z"))).toBe(false);
    expect(isPublishersDailyDigestDue(now)).toBe(true);
    expect(publishersRiyadhDayKey(now)).toBe("2026-12-12");
    expect(isPublishersDailyDigestSentToday("2026-12-12", now)).toBe(true);
    expect(isPublishersDailyDigestSentToday("2026-12-11", now)).toBe(false);
  });

  it("counts only today's filtered events and never copies muted content", () => {
    const digest = buildPublishersDailyDigest([
      event("published", "published-1", "2026-12-12T10:00:00.000Z"),
      event("article", "pending-1", "2026-12-12T11:00:00.000Z"),
      event("tweet", "tweet-1", "2026-12-12T12:00:00.000Z"),
      event("request", "request-1", "2026-12-12T13:00:00.000Z"),
      event("published", "yesterday", "2026-12-11T20:00:00.000Z"),
    ], now);
    expect(digest).toMatchObject({
      dayKey: "2026-12-12",
      counts: { published: 1, pending: 1, tweets: 1, requests: 1, total: 4 },
    });
    expect(digest?.body).toContain("الإجمالي 4");
    expect(digest?.body).not.toContain("لا يدخل الملخص");
    expect(buildPublishersDailyDigest([], now)).toBeNull();
  });
});

it("retries failed recipients only, including bursts, and stops after the third attempt", () => {
  const failed: Record<string, number> = {};
  recordPublisherAttempt(failed, { a: 1, b: 2 }, ["a", "b"], false);
  expect(canAttemptPublisherPush(failed, "a")).toBe(true);
  expect(canAttemptPublisherPush(failed, "b")).toBe(false);
  const successful: Record<string, number> = {};
  recordPublisherAttempt(successful, failed, ["a"], true);
  expect(successful).toEqual({});
  expect(canAttemptPublisherPush(undefined, "digest:2026-12-12")).toBe(true);
});
