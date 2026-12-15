import { describe, expect, it } from "vitest";
import { botDeskOpinionListQuerySchema, filterBotDeskOpinionItems } from "../../shared/botDeskOpinionList";

const item = (id: string, status: string, submittedAt: string | null) => ({
  article: { id, title: id, status, submittedAt, scheduledAt: null, publishedAt: null },
});

describe("bot-desk opinion list filters", () => {
  const items = [
    item("a", "new_draft", "2026-12-10T05:00:00.000Z"),
    item("b", "new_draft", "2026-12-10T08:00:00.000Z"),
    item("c", "scheduled", "2026-12-10T09:00:00.000Z"),
    item("d", "new_draft", null),
    { article: null },
  ] as never[];

  it("keeps everything with an article when no filter", () => {
    expect(filterBotDeskOpinionItems(items, {}).map((i: any) => i.article.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("filters by status", () => {
    expect(filterBotDeskOpinionItems(items, { status: "new_draft" }).map((i: any) => i.article.id)).toEqual(["a", "b", "d"]);
  });

  it("filters strictly after since and drops missing submittedAt", () => {
    const out = filterBotDeskOpinionItems(items, { status: "new_draft", since: "2026-12-10T05:00:00Z" });
    expect(out.map((i: any) => i.article.id)).toEqual(["b"]);
  });

  it("validates query", () => {
    expect(botDeskOpinionListQuerySchema.safeParse({ status: "pending_review" }).success).toBe(false);
    expect(botDeskOpinionListQuerySchema.safeParse({ since: "yesterday" }).success).toBe(false);
    expect(botDeskOpinionListQuerySchema.safeParse({ status: "new_draft", since: "2026-12-10T08:00:00+03:00", weekStart: "2026-12-06" }).success).toBe(true);
  });
});
