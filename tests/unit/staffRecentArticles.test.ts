import { describe, expect, it } from "vitest";
import { toStaffRecentArticle } from "@shared/staffPublishers";

const base = {
  id: "a1",
  title: "خبر",
  publishedAt: new Date("2026-12-03T10:00:00Z"),
  submittedAt: new Date("2026-12-04T09:00:00Z"),
  updatedAt: new Date("2026-12-05T08:00:00Z"),
  views: 28,
};

describe("toStaffRecentArticle", () => {
  it("hides a deleted (archived) story even if it still says pending", () => {
    expect(toStaffRecentArticle({ ...base, status: "archived", publisherStatus: "pending" })).toBeNull();
  });

  it("hides an agency draft never sent to Sabq", () => {
    expect(toStaffRecentArticle({ ...base, status: "draft", publisherStatus: null })).toBeNull();
  });

  it("shows a pending story with its submit date and no preview views", () => {
    const row = toStaffRecentArticle({ ...base, status: "draft", publisherStatus: "pending" });
    expect(row).toMatchObject({ publisherStatus: "pending", publishedAt: "2026-12-04T09:00:00.000Z", views: 0 });
  });

  it("falls back to updatedAt when the submit date is missing", () => {
    const row = toStaffRecentArticle({ ...base, submittedAt: null, status: "draft", publisherStatus: "needs_changes" });
    expect(row?.publishedAt).toBe("2026-12-05T08:00:00.000Z");
  });

  it("shows a published story with its publish date and views", () => {
    const row = toStaffRecentArticle({ ...base, status: "published", publisherStatus: "approved" });
    expect(row).toMatchObject({ status: "published", publishedAt: "2026-12-03T10:00:00.000Z", views: 28 });
  });

  it("keeps a scheduled story with its publish date", () => {
    const row = toStaffRecentArticle({ ...base, status: "scheduled", publisherStatus: "approved" });
    expect(row).toMatchObject({ status: "scheduled", publishedAt: "2026-12-03T10:00:00.000Z", views: 0 });
  });
});
