import express from "express";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
vi.mock("../../server/services/newsroom/news", () => ({ listNews: vi.fn(), getArticle: vi.fn(), listSections: vi.fn() }));
vi.mock("../../server/services/serviceGuideStore", () => ({ loadGuideEntries: vi.fn() }));
import router from "../../server/routes/newsroom";

describe("public newsroom rate limit", () => {
  it("allows 300 requests per minute and returns 429 with rate headers", async () => {
    const app = express();
    app.use("/api/newsroom", router);
    const server = await new Promise<ReturnType<typeof app.listen>>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/newsroom/mcp`;
      for (let i = 0; i < 300; i++) expect((await fetch(url)).status).toBe(405);
      const response = await fetch(url);
      expect(response.status).toBe(429);
      for (const header of ["retry-after", "ratelimit-limit", "ratelimit-remaining", "ratelimit-reset", "ratelimit-policy"]) expect(response.headers.get(header), header).not.toBeNull();
    } finally { server.close(); }
  });
});
