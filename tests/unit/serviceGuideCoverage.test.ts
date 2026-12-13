import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuideEntry } from "@shared/servicePages/guideEntries";
import type { GuidePage } from "@shared/servicePages/guides";

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("../../server/db", () => ({ db: { execute } }));

import { withGuideCoverage } from "../../server/services/serviceGuideCoverage";

type TestGuidePage = GuidePage & { guide: GuidePage["guide"] & { topic: GuideEntry["group"] } };
const model = (topic: GuideEntry["group"], detail?: { slug: string; terms: string[] }): TestGuidePage => ({
  id: "guide", title: "دليل", h1: "دليل", description: "", canonical: "https://sabq.org/services/guide",
  dateModified: "2026-12-13", dateModifiedLabel: "السبت 13 ديسمبر 2026", ogImage: "", jsonLd: {}, links: [],
  guide: { groups: [], steps: [], sources: [], topic, answerSlug: detail?.slug, answerTerms: detail?.terms },
} as TestGuidePage);

describe("withGuideCoverage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T12:00:00+03:00"));
    execute.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("adds latest matching articles and marks coverage older than 45 days", async () => {
    execute.mockResolvedValue({ rows: [
      { title: "أهلية حساب المواطن لشهر ديسمبر", englishSlug: "citizen-dec", publishedAt: new Date("2026-12-10T08:00:00Z") },
      { title: "خبر قديم عن حساب المواطن", englishSlug: "citizen-old", publishedAt: new Date("2026-10-01T08:00:00Z") },
    ] });
    const input = model("citizen");
    const result = await withGuideCoverage(input);
    expect(result?.guide.news).toMatchObject([
      { href: "/article/citizen-dec", archive: false },
      { href: "/article/citizen-old", archive: true },
    ]);
  });

  it("shares article matching, falls back to slug and deduplicates before limiting", async () => {
    const row = { title: "الاعتراض على أهلية الضمان الاجتماعي", slug: "valid", publishedAt: new Date() };
    execute.mockResolvedValue({ rows: [
      { ...row, categorySlug: "sports", slug: "sport" },
      { ...row, title: "الضمان الاجتماعي", slug: "broad" },
      row, { ...row, slug: "duplicate" }, { ...row, title: "طلب أهلية الضمان الاجتماعي" },
      ...[1,2,3,4].map(n => ({ ...row, title: row.title + n, slug: "p" + n })),
    ] });
    const result = await withGuideCoverage(model("security"));
    expect(result?.guide.news?.map(link => link.href)).toEqual(["/article/valid", "/article/p1", "/article/p2", "/article/p3"]);
  });

  it("rejects malformed links and never emits draft-shaped rows", async () => {
    execute.mockResolvedValue({ rows: [
      { title: "مسودة", englishSlug: "draft", publishedAt: null },
      { title: "رابط غير لاتيني", englishSlug: "خبر-قديم", publishedAt: new Date() },
    ] });
    expect((await withGuideCoverage(model("housing")))?.guide.news).toEqual([]);
  });

  it("narrows detail coverage to at most two articles matching the answer terms", async () => {
    execute.mockResolvedValue({ rows: [
      { title: "تسجيل الطلاب في نظام نور", englishSlug: "enrollment", publishedAt: new Date() },
      { title: "التقويم الدراسي للطلاب", englishSlug: "calendar", publishedAt: new Date() },
      { title: "خبر عام عن التعليم", englishSlug: "generic", publishedAt: new Date() },
    ] });
    const result = await withGuideCoverage(model("education", { slug: "school-enrollment", terms: ["تسجيل"] }));
    expect(result?.guide.news?.map((link) => link.href)).toEqual(["/article/enrollment"]);
  });

  it("caches a topic and fails soft on a database error", async () => {
    execute.mockRejectedValue(new Error("database unavailable"));
    const input = model("bills");
    expect(await withGuideCoverage(input)).toBe(input);
    execute.mockResolvedValue({ rows: [] });
    await withGuideCoverage(model("bills"));
    await withGuideCoverage(model("bills"));
    expect(execute).toHaveBeenCalledTimes(2);
  });
});
