import { describe, expect, it, vi } from "vitest";

const { loadGuideEntries } = vi.hoisted(() => ({ loadGuideEntries: vi.fn() }));
vi.mock("../../server/services/serviceGuideStore", () => ({ loadGuideEntries }));

import { getGuide, listGuides } from "../../server/services/newsroom/guides";

const entries = [
  {
    slug: "published-guide", group: "citizen", title: "دليل منشور", summary: "ملخص منشور",
    steps: ["الخطوة الأولى"], sources: [{ label: "مصدر رسمي", href: "https://example.gov.sa/guide" }], reviewedAt: "2026-12-13",
  },
  {
    slug: "another-guide", group: "security", title: "دليل آخر", summary: "ملخص آخر",
    steps: ["خطوة"], sources: [], reviewedAt: "2026-12-12",
  },
] as const;

describe("newsroom public guides", () => {
  it("lists published guides and searches their public text", async () => {
    loadGuideEntries.mockResolvedValue(entries);
    expect(await listGuides({ limit: 10 })).toEqual([
      { slug: "published-guide", title: "دليل منشور", summary: "ملخص منشور", url: "https://sabq.org/services/published-guide" },
      { slug: "another-guide", title: "دليل آخر", summary: "ملخص آخر", url: "https://sabq.org/services/another-guide" },
    ]);
    expect((await listGuides({ q: "منشور", limit: 10 })).map((guide) => guide.slug)).toEqual(["published-guide"]);
  });

  it("maps the current public entry without exposing admin or visitor data", async () => {
    loadGuideEntries.mockResolvedValue([{ ...entries[0], followUp: { question: "سؤال مُعين؟", answer: "إجابة منشورة" } }]);
    const guide = await getGuide({ slug: "published-guide" });
    expect(guide).toMatchObject({
      slug: "published-guide",
      url: "https://sabq.org/services/published-guide",
      sources: [{ title: "مصدر رسمي", url: "https://example.gov.sa/guide" }],
      updatedAt: "2026-12-13",
      markdownUrl: "https://api.sabq.org/api/newsroom/v1/guide.md?slug=published-guide",
    });
    expect(guide?.body).toContain("إجابة منشورة");
    expect(guide?.body).not.toContain("ملخص منشور");
    expect((guide?.body ?? "").trim().split(/\s+/).length).toBeLessThanOrEqual(100);
    expect(guide).not.toHaveProperty("actorId");
    expect(guide).not.toHaveProperty("draft");
  });

  it("returns null for an unknown slug and reads the store afresh", async () => {
    loadGuideEntries.mockResolvedValue([]);
    expect(await getGuide({ slug: "missing" })).toBeNull();
    expect(loadGuideEntries).toHaveBeenCalled();
  });
});
