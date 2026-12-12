import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  selectPreviousPublisherReviewVersion,
  type StaffPublisherReviewVersionRow,
} from "@shared/staffPublisherReview";

describe("staff publisher review version contract", () => {
  const version = (title: string, content: string, at: string): StaffPublisherReviewVersionRow => ({
    snapshot: { title, content },
    createdAt: at,
  });

  it("returns the saved predecessor of the current article", () => {
    expect(
      selectPreviousPublisherReviewVersion(
        [
          version("الجديد", "نص جديد", "2026-12-12T10:00:00.000Z"),
          version("السابق", "نص سابق", "2026-12-12T09:00:00.000Z"),
        ],
        { title: "الجديد", content: "نص جديد" },
      ),
    ).toEqual({ title: "السابق", content: "نص سابق", at: "2026-12-12T09:00:00.000Z" });
  });

  it("uses the last real snapshot before an earlier return when a note exists", () => {
    expect(
      selectPreviousPublisherReviewVersion(
        [
          version("بعد الإعادة", "النص المعدّل", "2026-12-12T12:00:00.000Z"),
          version("قبل الإعادة", "النص الذي أعيد", "2026-12-12T10:00:00.000Z"),
          version("أقدم", "نص أقدم", "2026-12-12T09:00:00.000Z"),
        ],
        { title: "بعد الإعادة", content: "النص المعدّل" },
        { reviewedAt: "2026-12-12T11:00:00.000Z", notes: "أضف مصدرًا" },
      ),
    ).toEqual({ title: "قبل الإعادة", content: "النص الذي أعيد", at: "2026-12-12T10:00:00.000Z" });
  });

  it("does not invent a previous version when the current snapshot is absent", () => {
    expect(
      selectPreviousPublisherReviewVersion(
        [version("لقطة قديمة", "نص قديم", "2026-12-12T09:00:00.000Z")],
        { title: "حالي", content: "لم يُحفظ" },
      ),
    ).toBeNull();
  });

  it("requires both a prior review note and a real timestamp for the cutoff", () => {
    const rows = [
      version("بعد الإعادة", "المحتوى الحالي", "2026-12-12T12:00:00.000Z"),
      version("قبل الإعادة", "المحتوى السابق", "2026-12-12T10:00:00.000Z"),
    ];
    expect(
      selectPreviousPublisherReviewVersion(rows, { title: "بعد الإعادة", content: "المحتوى الحالي" }, { reviewedAt: "bad", notes: "ملاحظة" }),
    ).toBeNull();
    expect(
      selectPreviousPublisherReviewVersion(rows, { title: "بعد الإعادة", content: "المحتوى الحالي" }, { reviewedAt: "2026-12-12T11:00:00.000Z", notes: " " }),
    ).toEqual({ title: "قبل الإعادة", content: "المحتوى السابق", at: "2026-12-12T10:00:00.000Z" });
  });
});

const makeQuery = (value: unknown) => {
  const query: Record<string, any> = {};
  query.from = vi.fn(() => query);
  query.innerJoin = vi.fn(() => query);
  query.where = vi.fn(() => query);
  query.orderBy = vi.fn(() => query);
  query.limit = vi.fn(async () => value);
  return query;
};

describe("staff publisher review presence fallback", () => {
  beforeEach(() => vi.resetModules());

  it("keeps only active reviewers in the local fallback and scopes them to the article", async () => {
    const db = { select: vi.fn() };
    vi.doMock("../../server/db", () => ({ db }));
    vi.doMock("../../server/redis", () => ({ getRedisClient: () => null }));
    vi.doMock("../../server/services/staffPublishersService", () => ({
      StaffPublishersError: class StaffPublishersError extends Error {
        constructor(public status: number, public code: string, message: string) {
          super(message);
        }
      },
    }));

    const article = {
      id: "a1",
      publisherId: "p1",
      title: "خبر الوكالة",
      content: "النص",
      publisherReviewedAt: null,
      publisherReviewNotes: null,
    };
    db.select
      .mockImplementationOnce(() => makeQuery([article]))
      .mockImplementationOnce(() => makeQuery([{ id: "u1", firstName: "سارة", lastName: "علي" }]))
      .mockImplementationOnce(() => makeQuery([article]));

    const service = await import("../../server/services/staffPublisherReview");
    service.clearPublisherPresenceMemoryForTests();
    await expect(service.setPublisherPresence("a1", "u1", true)).resolves.toEqual({
      reviewers: [{ id: "u1", name: "سارة علي" }],
    });
  });

  it("uses the per-article Redis index and the 110-second TTL without scanning", async () => {
    const db = { select: vi.fn() };
    const redis = {
      expire: vi.fn(async () => 1),
      sadd: vi.fn(async () => 1),
      set: vi.fn(async () => "OK"),
      smembers: vi.fn(async () => ["u1"]),
      mget: vi.fn(async () => [JSON.stringify({ articleId: "a1", userId: "u1", name: "سارة علي", updatedAt: Date.now() })]),
      del: vi.fn(async () => 1),
      scan: vi.fn(),
    };
    vi.doMock("../../server/db", () => ({ db }));
    vi.doMock("../../server/redis", () => ({ getRedisClient: () => redis }));
    vi.doMock("../../server/services/staffPublishersService", () => ({
      StaffPublishersError: class StaffPublishersError extends Error {
        constructor(public status: number, public code: string, message: string) {
          super(message);
        }
      },
    }));

    const article = {
      id: "a1",
      publisherId: "p1",
      title: "خبر الوكالة",
      content: "النص",
      publisherReviewedAt: null,
      publisherReviewNotes: null,
    };
    db.select
      .mockImplementationOnce(() => makeQuery([article]))
      .mockImplementationOnce(() => makeQuery([{ id: "u1", firstName: "سارة", lastName: "علي" }]));

    const service = await import("../../server/services/staffPublisherReview");
    service.clearPublisherPresenceMemoryForTests();
    await expect(service.setPublisherPresence("a1", "u1", true)).resolves.toEqual({
      reviewers: [{ id: "u1", name: "سارة علي" }],
    });
    expect(redis.sadd).toHaveBeenCalledWith("staff-publisher-review:index:v1:a1", "u1");
    expect(redis.expire).toHaveBeenCalledWith("staff-publisher-review:index:v1:a1", 110);
    expect(redis.set).toHaveBeenCalledWith(
      "staff-publisher-review:presence:v1:a1:u1",
      expect.any(String),
      { expiration: { type: "EX", value: 110 } },
    );
    expect(redis.scan).not.toHaveBeenCalled();
  });
});
