import { describe, expect, it } from "vitest";
import { staffNewsQuickEditSchema } from "@shared/staffNews";

const v = "2026-12-07T05:00:00.000Z";

describe("staffNewsQuickEditSchema", () => {
  it("accepts a title and flags with a version", () => {
    const r = staffNewsQuickEditSchema.safeParse({ title: "عنوان أوضح للخبر", isBreaking: true, expectedUpdatedAt: v });
    expect(r.success).toBe(true);
  });

  it("requires the article version (it overwrites the reporter's text)", () => {
    expect(staffNewsQuickEditSchema.safeParse({ title: "عنوان أوضح" }).success).toBe(false);
  });

  it("refuses an empty change and unknown keys", () => {
    expect(staffNewsQuickEditSchema.safeParse({ expectedUpdatedAt: v }).success).toBe(false);
    expect(staffNewsQuickEditSchema.safeParse({ status: "published", expectedUpdatedAt: v }).success).toBe(false);
  });

  it("lets the subtitle be cleared", () => {
    const r = staffNewsQuickEditSchema.safeParse({ subtitle: null, expectedUpdatedAt: v });
    expect(r.success && r.data.subtitle).toBe(null);
  });
});
