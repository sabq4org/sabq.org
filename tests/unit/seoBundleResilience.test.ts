import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSeoBundleLastGoodCache,
  getArticleSeoBundle,
} from "../../web-next/lib/seoBundle";

describe("web-next seoBundle resilience (503 retry + last-good)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearSeoBundleLastGoodCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("retries once on transient 503 (generation bump) and returns 200 payload", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "retry" }), { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ slug: "news-1", title: "خبر عاجل" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const bundle = await getArticleSeoBundle("news-1", "ar");
    expect(bundle?.title).toBe("خبر عاجل");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("serves bounded last-good copy when both attempts fail with 503", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ slug: "news-2", title: "نسخة سليمة" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    globalThis.fetch = fetchMock as typeof fetch;

    const first = await getArticleSeoBundle("news-2", "ar");
    expect(first?.title).toBe("نسخة سليمة");

    const fallback = await getArticleSeoBundle("news-2", "ar");
    expect(fallback?.title).toBe("نسخة سليمة");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never replays last-good after a real 404 (evicts archived/unpublished article)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ slug: "news-3", title: "خبر مؤقت" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "not_found" }), { status: 404 }))
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    globalThis.fetch = fetchMock as typeof fetch;

    expect((await getArticleSeoBundle("news-3", "ar"))?.title).toBe("خبر مؤقت");
    expect(await getArticleSeoBundle("news-3", "ar")).toBeNull();
    await expect(getArticleSeoBundle("news-3", "ar")).rejects.toThrow(/503/);
  });
});
