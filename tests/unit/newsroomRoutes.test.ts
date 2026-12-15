import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GUIDE_ENTRIES } from "@shared/servicePages/guideEntries";
import { listNews, getArticle } from "../../server/services/newsroom/news";
import router from "../../server/routes/newsroom";

vi.mock("../../server/services/newsroom/news", () => ({
  listNews: vi.fn(async () => []), getArticle: vi.fn(), listSections: vi.fn(async () => []),
}));
vi.mock("../../server/services/serviceGuideStore", () => ({ loadGuideEntries: async () => GUIDE_ENTRIES }));

describe("public newsroom HTTP contract", () => {
  let server: ReturnType<express.Express["listen"]>;
  let base: string;
  beforeAll(async () => {
    const app = express();
    app.use("/api/newsroom", express.json({ limit: "16kb" }), router);
    await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
    base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/newsroom";
  });
  afterAll(() => { server.close(); });
  const rpc = async (method: string, params: object) => (await fetch(base + "/mcp", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  })).json();

  it("lists the same seven read tools and parameters in both interfaces", async () => {
    const { result } = await rpc("tools/list", {});
    const spec = await (await fetch(base + "/openapi.json")).json();
    expect(result.tools).toHaveLength(7);
    expect(Object.keys(spec.paths)).toHaveLength(9);
    for (const tool of result.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(JSON.stringify(spec.paths)).toContain('"' + tool.name + '"');
    }
    expect(spec.paths["/search"].get.parameters.find((p: { name: string }) => p.name === "q").required).toBe(false);
  });

  it("keeps list limits, language and scope strict across transports", async () => {
    for (const path of ["latest?limit=0","latest?limit=51","latest?limit=2.5","latest?limit=1&limit=2",
      "latest?lang=fr","search?q=%25%25","guide?slug=..","sections?author=1","guides?lang=ur"]) {
      expect((await fetch(base + "/v1/" + path)).status, path).toBe(400);
    }
    expect((await rpc("tools/call", { name: "get_latest_news", arguments: { limit: "2" } })).result.isError).toBe(true);
    expect(listNews).not.toHaveBeenCalled();
    const topic = "الأهلي";
    expect((await fetch(base + "/v1/search?q=" + encodeURIComponent(topic))).status).toBe(200);
    expect(listNews).toHaveBeenCalledWith({ lang: "ar", limit: 10, q: topic });
    expect((await fetch(base + "/v1/breaking?limit=2&lang=ur")).status).toBe(200);
    expect(listNews).toHaveBeenCalledWith({ lang: "ur", breaking: true, limit: 2 });
    expect((await fetch(base + "/v1/latest")).status).toBe(200);
    expect(listNews).toHaveBeenCalledWith({ lang: "ar", limit: 10 });
    expect((await fetch(base + "/v1/dashboard")).status).toBe(404);
  });

  it("resolves published guide citations in JSON, MCP and Markdown", async () => {
    const slug = "citizen-account-objection";
    const result = await (await fetch(base + "/v1/guide?slug=" + slug)).json();
    const rpcResult = await rpc("tools/call", { name: "get_guide", arguments: { slug } });
    expect(JSON.parse(rpcResult.result.content[0].text)).toEqual(result);
    expect(result.data.sources.length).toBeGreaterThan(0);
    const md = await fetch(base + "/v1/guide.md?slug=" + slug);
    expect(md.headers.get("content-type")).toContain("text/markdown");
    expect(md.headers.get("cache-control")).toBe("no-store");
    expect(md.headers.get("link")).toContain("https://sabq.org/services/" + slug);
    expect(await md.text()).toContain(result.data.sources[0].url);
  });

  it("serves the full body in article.md when the article carries one", async () => {
    vi.mocked(getArticle).mockResolvedValueOnce({
      slug: "full-body-md", title: "خبر كامل", url: "https://sabq.org/article/full-body-md", summary: "ملخص قصير",
      body: "الفقرة الأولى\n\nالفقرة الثانية", wordCount: 4, lang: "ar", author: null, section: null, breaking: false, markdownUrl: "",
      publishedAt: "2026-12-12", updatedAt: "2026-12-13",
    } as never);
    const text = await (await fetch(base + "/v1/article.md?slug=full-body-md")).text();
    expect(text).toContain("الفقرة الثانية");
    expect(text).not.toContain("ملخص قصير");
  });

  it("rechecks withdrawn summaries and never serves a prior version on failure", async () => {
    vi.mocked(getArticle).mockResolvedValueOnce({
      slug: "one", title: "خبر", url: "https://sabq.org/article/one", summary: "ملخص الخبر",
      body: null, lang: "ar", author: null, section: null, breaking: false, markdownUrl: "",
      publishedAt: "2026-12-12", updatedAt: "2026-12-13",
    }).mockResolvedValue(null);
    const url = base + "/v1/article.md?slug=one";
    expect(await (await fetch(url)).text()).toContain("ملخص الخبر");
    expect((await fetch(url)).status).toBe(200); // cached result remains valid for its TTL
    await new Promise(resolve => setTimeout(resolve, 1));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.advanceTimersByTime(60_001);
    expect((await fetch(url)).status).toBe(404);
    const withdrawn = (await rpc("tools/call", { name: "get_article", arguments: { slug: "one" } })).result;
    expect(withdrawn.isError).toBe(true);
    expect(withdrawn.content[0].text).toBe("Article not found or not published");
    vi.mocked(getArticle).mockRejectedValueOnce(new Error("private detail"));
    const response = await fetch(url);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private detail");
    vi.useRealTimers();
  });
});
