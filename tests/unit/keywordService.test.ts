import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("keywordService SEO fallback", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock("../../server/db");
    vi.restoreAllMocks();
  });

  function loadService(responses: unknown[], fallback: ReturnType<typeof vi.fn>) {
    const execute = vi.fn(async () => responses.shift());
    vi.doMock("../../server/db", () => ({
      db: { execute },
      executeWithStatementTimeout: fallback,
    }));
    return import("../../server/services/keywordService").then((service) => ({
      service,
      execute,
    }));
  }

  it("keeps the indexed paths free of the fallback transaction", async () => {
    const fallback = vi.fn();
    const { service, execute } = await loadService(
      [{ rows: [{ id: "tag-hit" }] }, { rows: [] }, { rows: [] }, { rows: [] }],
      fallback,
    );

    const result = await service.getArticlesByKeyword("economy");

    expect(result.articles).toEqual([{ id: "tag-hit" }]);
    expect(fallback).not.toHaveBeenCalled();
    // tag join + GIN SEO match + tag-name lookup (latin slug) + Muqtarab topics
    expect(execute).toHaveBeenCalledTimes(4);
  });

  it("a latin tag slug also matches stories keyed by the tag's Arabic name, each with a constant value", async () => {
    const fallback = vi.fn();
    const byName = { id: "by-name", publishedAt: "2026-12-01T00:00:00.000Z" };
    const { service, execute } = await loadService(
      [{ rows: [] }, { rows: [] }, { rows: [{ name_ar: "إيران" }] }, { rows: [byName] }, { rows: [] }],
      fallback,
    );

    const result = await service.getArticlesByKeyword("iran");

    expect(result.articles).toEqual([byName]);
    expect(execute).toHaveBeenCalledTimes(5);
    // لا استعلام فرعي داخل شرط GIN (كان يُسقط الفهرس).
    const ginSql = JSON.stringify(execute.mock.calls[1][0]);
    expect(ginSql).not.toContain("SELECT t.name_ar");
  });

  it("a hyphenated Arabic tag slug also matches stories keyed by the tag's name", async () => {
    const fallback = vi.fn();
    const byName = { id: "by-name-ar", publishedAt: "2026-12-01T00:00:00.000Z" };
    const { service, execute } = await loadService(
      [{ rows: [] }, { rows: [] }, { rows: [{ name_ar: "المركز الوطني للأرصاد" }] }, { rows: [byName] }, { rows: [] }],
      fallback,
    );

    const result = await service.getArticlesByKeyword("المركز-الوطني-للأرصاد");

    expect(result.articles).toEqual([byName]);
    expect(execute).toHaveBeenCalledTimes(5);
  });

  it("an Arabic keyword keeps the original three queries", async () => {
    const fallback = vi.fn();
    const { execute } = await loadService([{ rows: [{ id: "x" }] }, { rows: [] }, { rows: [] }], fallback).then(async (l) => {
      await l.service.getArticlesByKeyword("إيران");
      return l;
    });
    expect(execute).toHaveBeenCalledTimes(3);
  });

  it("merges tag hits with SEO-keyword hits, newest first, without duplicates", async () => {
    const fallback = vi.fn();
    const old = { id: "old-tagged", publishedAt: "2026-01-08T04:01:05.613Z" };
    const fresh = { id: "fresh-seo-only", publishedAt: "2026-09-12T04:23:25.698Z" };
    const { service } = await loadService(
      [{ rows: [old] }, { rows: [fresh, old] }, { rows: [] }],
      fallback,
    );

    const result = await service.getArticlesByKeyword("المركز الوطني للأرصاد");

    expect(result.articles).toEqual([fresh, old]);
    expect(fallback).not.toHaveBeenCalled();
  });

  it("preserves case-insensitive fallback results and applies a 750ms server timeout", async () => {
    const fallback = vi.fn().mockResolvedValue({ rows: [{ id: "seo-hit" }] });
    const { service } = await loadService(
      [{ rows: [] }, { rows: [] }, { rows: [] }],
      fallback,
    );

    const result = await service.getArticlesByKeyword("Economy");

    expect(result.articles).toEqual([{ id: "seo-hit" }]);
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(fallback.mock.calls[0][1]).toBe(750);
    expect(fallback.mock.calls[0][0]).toBeDefined();
  });

  it("degrades only a statement timeout to an empty article result", async () => {
    const fallback = vi.fn().mockRejectedValue({ code: "57014" });
    const { service } = await loadService(
      [{ rows: [] }, { rows: [] }, { rows: [] }],
      fallback,
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(service.getArticlesByKeyword("Economy")).resolves.toEqual({
      articles: [],
      muqtarabTopics: [],
    });
  });

  it("propagates non-timeout database errors", async () => {
    const fallback = vi.fn().mockRejectedValue({ code: "53300" });
    const { service } = await loadService(
      [{ rows: [] }, { rows: [] }, { rows: [] }],
      fallback,
    );

    await expect(service.getArticlesByKeyword("Economy")).rejects.toMatchObject({
      code: "53300",
    });
  });
});
