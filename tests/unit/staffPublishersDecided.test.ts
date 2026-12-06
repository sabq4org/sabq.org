import { describe, expect, it } from "vitest";
import {
  buildDecidedToday,
  countPublishedToday,
  riyadhClock,
  riyadhDayStart,
  type DecidedArticleRow,
  type DecidedTweetRow,
} from "@shared/staffPublishers";

const now = new Date("2026-12-06T18:46:00Z"); // 9:46 PM الرياض
const since = riyadhDayStart(now);

function art(over: Partial<DecidedArticleRow>): DecidedArticleRow {
  return {
    id: "a1",
    title: "خبر",
    status: "published",
    publisherStatus: null,
    publisherId: "p1",
    agencyName: "الأفق",
    publishedAt: new Date("2026-12-06T18:42:00Z"),
    scheduledAt: null,
    publisherReviewedBy: null,
    publisherReviewedAt: null,
    updatedAt: new Date("2026-12-06T18:42:00Z"),
    ...over,
  };
}

function tw(over: Partial<DecidedTweetRow>): DecidedTweetRow {
  return {
    id: "t1",
    text: "نص التغريدة",
    articleTitle: null,
    status: "published",
    publisherId: "p1",
    agencyName: "مدار",
    publishedAt: new Date("2026-12-06T18:10:00Z"),
    scheduledAt: null,
    updatedAt: new Date("2026-12-06T18:10:00Z"),
    createdByUserId: "agency-user",
    canceledByUserId: null,
    ...over,
  };
}

describe("riyadhDayStart / riyadhClock", () => {
  it("starts the day at Riyadh midnight (21:00 UTC the day before)", () => {
    expect(since.toISOString()).toBe("2026-12-05T21:00:00.000Z");
    expect(riyadhDayStart(new Date("2026-12-06T20:59:00Z")).toISOString()).toBe("2026-12-05T21:00:00.000Z");
    expect(riyadhDayStart(new Date("2026-12-06T21:00:00Z")).toISOString()).toBe("2026-12-06T21:00:00.000Z");
  });

  it("formats Riyadh time with Latin digits", () => {
    expect(riyadhClock(new Date("2026-12-06T19:30:00Z"))).toBe("10:30 PM");
    expect(riyadhClock(new Date("2026-12-06T09:05:00Z"))).toBe("12:05 PM");
    expect(riyadhClock(new Date("2026-12-05T21:00:00Z"))).toBe("12:00 AM");
  });
});

describe("buildDecidedToday", () => {
  it("labels agency-direct vs Sabq-approved publishes", () => {
    const items = buildDecidedToday({
      articles: [
        // الوكالة الموثوقة: submitPortalArticle يكتب publisher_approved_* باسم مستخدم الوكالة.
        art({ id: "direct", publisherStatus: "approved" }),
        // تعميد سبق: publisher_reviewed_* باسم الموظف.
        art({ id: "ok", publisherStatus: "approved", publisherReviewedBy: "u1", publisherReviewedAt: new Date("2026-12-06T17:00:00Z"), publishedAt: new Date("2026-12-06T17:00:00Z") }),
      ],
      tweets: [],
      since,
    });
    expect(items.map((i) => [i.entityId, i.outcome, i.statusLabel])).toEqual([
      ["direct", "published", "نشرته الوكالة"],
      ["ok", "approved", "نُشر بموافقة سبق"],
    ]);
    expect(countPublishedToday(items)).toBe(2);
  });

  it("drops yesterday's publishes and items still waiting", () => {
    const items = buildDecidedToday({
      articles: [
        art({ id: "old", publishedAt: new Date("2026-12-05T20:00:00Z") }),
        art({ id: "wait", status: "draft", publisherStatus: "pending", publishedAt: null, updatedAt: now }),
      ],
      tweets: [tw({ id: "old-t", publishedAt: new Date("2026-12-05T20:59:00Z") })],
      since,
    });
    expect(items).toEqual([]);
  });

  it("shows scheduled and returned articles with their own tone", () => {
    const items = buildDecidedToday({
      articles: [
        // المحرر يرسل الموعد في scheduledAt، وقد يبقى publishedAt فارغًا.
        art({ id: "s", status: "scheduled", publishedAt: null, scheduledAt: new Date("2026-12-06T19:30:00Z"), updatedAt: new Date("2026-12-06T16:45:00Z") }),
        art({ id: "r", status: "draft", publisherStatus: "needs_changes", publishedAt: null, publisherReviewedAt: new Date("2026-12-06T15:12:00Z") }),
      ],
      tweets: [],
      since,
    });
    expect(items.find((i) => i.entityId === "s")).toMatchObject({ outcome: "scheduled", statusLabel: "مجدول 10:30 PM", tone: "info" });
    expect(items.find((i) => i.entityId === "r")).toMatchObject({ outcome: "returned", statusLabel: "أُعيد للتعديل", tone: "danger" });
    expect(countPublishedToday(items)).toBe(0);
  });

  it("keeps the first agency when the same article comes from two sources", () => {
    const items = buildDecidedToday({
      articles: [
        art({ agencyName: "المختومة", agencyLogoUrl: "https://media.sabq.org/logos/a.png" }),
        art({ agencyName: "عن طريق الكاتب", agencyLogoUrl: "https://media.sabq.org/logos/b.png" }),
      ],
      tweets: [],
      since,
    });
    expect(items).toHaveLength(1);
    expect(items[0].agencyName).toBe("المختومة");
    expect(items[0].agencyLogoUrl).toBe("https://media.sabq.org/logos/a.png");
  });

  it("tells a Sabq rejection from an agency withdrawal, newest first", () => {
    const items = buildDecidedToday({
      articles: [],
      tweets: [
        tw({ id: "pub", articleTitle: "عنوان الخبر" }),
        tw({ id: "rej", status: "canceled", publishedAt: null, canceledByUserId: "staff", updatedAt: new Date("2026-12-06T18:20:00Z") }),
        tw({ id: "wd", status: "canceled", publishedAt: null, canceledByUserId: "agency-user", updatedAt: new Date("2026-12-06T18:30:00Z") }),
      ],
      since,
    });
    expect(items.map((i) => [i.entityId, i.statusLabel])).toEqual([
      ["wd", "سحبتها الوكالة"],
      ["rej", "تغريدة رُفضت"],
      ["pub", "تغريدة نُشرت"],
    ]);
    expect(items.find((i) => i.entityId === "pub")?.title).toBe("عنوان الخبر");
    expect(countPublishedToday(items)).toBe(1);
  });
});
