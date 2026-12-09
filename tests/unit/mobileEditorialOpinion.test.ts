import { describe, expect, it } from "vitest";
import type { StaffOpinionItem } from "../../shared/staffApp";
import { pendingOpinionItems } from "../../server/routes/mobileEditorialOpinion";

function item(id: string | null, status: string, submittedAt: string | null): StaffOpinionItem {
  return {
    writer: { id: "w", name: "كاتب", avatarUrl: null, jobTitle: null, fixedSlot: null },
    slotAt: null,
    state: "arrived",
    article: id
      ? { id, title: id, status: status as never, submittedAt, scheduledAt: null, publishedAt: null }
      : null,
    deeplink: null,
  };
}

describe("pendingOpinionItems", () => {
  it("keeps only new drafts and approved-unscheduled, oldest first, without duplicates", () => {
    const result = pendingOpinionItems([
      item("b", "new_draft", "2026-12-07T05:00:00Z"),
      item("x", "scheduled", "2026-12-07T01:00:00Z"),
      item(null, "new_draft", null),
      item("a", "in_prep", "2026-12-06T05:00:00Z"),
      item("b", "new_draft", "2026-12-07T05:00:00Z"),
      item("p", "published", "2026-12-01T05:00:00Z"),
    ]);
    expect(result.map((r) => r.article?.id)).toEqual(["a", "b"]);
  });
});
