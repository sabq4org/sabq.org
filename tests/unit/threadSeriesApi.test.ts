import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const mocks = vi.hoisted(() => ({
  addTweet: vi.fn(),
  createFromLink: vi.fn(),
  getAdminSeries: vi.fn(),
  getLinkedMap: vi.fn(),
  getPublicSeries: vi.fn(),
  listAdminSeries: vi.fn(),
  listPublicSeries: vi.fn(),
  setSeriesStatus: vi.fn(),
  startPartSave: vi.fn(),
  updateSeries: vi.fn(),
}));
const purge = vi.hoisted(() => vi.fn());

vi.mock("../../server/services/threadSeriesService", () => ({
  ThreadSeriesError: class ThreadSeriesError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
  ...mocks,
}));
vi.mock("../../server/services/cloudflarePurge", () => ({ purgeContentSurfaces: purge }));
vi.mock("@sentry/node", () => ({ captureException: vi.fn() }));
vi.mock("../../server/rbac", () => ({
  requirePermission: (permission: string) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.headers["x-test-user"]) return res.sendStatus(401);
    if (req.headers["x-test-permission"] !== permission) return res.sendStatus(403);
    req.user = { id: String(req.headers["x-test-user"]) } as Express.User;
    next();
  },
}));

import router from "../../server/routes/threadSeries";
import { ThreadSeriesError } from "../../server/services/threadSeriesService";

const app = express();
app.use(express.json());
app.use(router);
const server = createServer(app);
let base = "";
const editor = { "x-test-user": "editor-1", "x-test-permission": "articles.publish", "Content-Type": "application/json" };
const ADMIN = "/api/threads/admin/series";

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
beforeEach(() => vi.resetAllMocks());

const send = (method: string, path: string, body: unknown = {}, headers: Record<string, string> = editor) =>
  fetch(base + path, { method, headers, body: JSON.stringify(body) });

describe("القراءة العامة", () => {
  it("تُخزن القائمة والسلسلة في الكاش العام", async () => {
    mocks.listPublicSeries.mockResolvedValue({ lead: null, items: [] });
    mocks.getPublicSeries.mockResolvedValue({ slug: "abc" });
    for (const path of ["/api/threads", "/api/threads/abc"]) {
      const res = await fetch(base + path);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("s-maxage=60");
    }
  });

  it("سلسلة غير منشورة 404 بلا كاش", async () => {
    mocks.getPublicSeries.mockResolvedValue(null);
    const res = await fetch(`${base}/api/threads/nope`);
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("اللوحة", () => {
  it("مغلقة لغير من يملك النشر", async () => {
    expect((await fetch(base + ADMIN)).status).toBe(401);
    const reader = { ...editor, "x-test-permission": "articles.view" };
    expect((await send("POST", ADMIN, { url: "x" }, reader)).status).toBe(403);
    expect((await send("POST", `${ADMIN}/1/publish`, {}, reader)).status).toBe(403);
    expect(mocks.setSeriesStatus).not.toHaveBeenCalled();
  });

  it("رسالة الخدمة تصل للمحرر كما هي، والخطأ الداخلي لا يتسرب", async () => {
    mocks.createFromLink.mockRejectedValueOnce(new ThreadSeriesError(404, "لم نجد التغريدة"));
    const known = await send("POST", ADMIN, { url: "https://x.com/a/status/1" });
    expect([known.status, (await known.json()).message]).toEqual([404, "لم نجد التغريدة"]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.createFromLink.mockRejectedValueOnce(new Error("connection string leaked"));
    const unknown = await send("POST", ADMIN, { url: "https://x.com/a/status/1" });
    expect([unknown.status, await unknown.text()]).toEqual([500, expect.not.stringContaining("leaked")]);
  });

  it("النشر يفرغ كاش الصفحات، وتعديل المسودة لا يفرغه", async () => {
    mocks.updateSeries.mockResolvedValue({ slug: "abc", publishedAt: null });
    expect((await send("PATCH", `${ADMIN}/1`, { title: "عنوان" })).status).toBe(200);
    expect(purge).not.toHaveBeenCalled();
    mocks.setSeriesStatus.mockResolvedValue({ slug: "abc", publishedAt: "2026-12-24T00:00:00Z" });
    expect((await send("POST", `${ADMIN}/1/publish`)).status).toBe(200);
    expect(mocks.setSeriesStatus).toHaveBeenCalledWith("editor-1", "1", "published");
    expect(purge.mock.calls[0][0]).toEqual(expect.arrayContaining(["/threads", "/threads/abc", "/api/threads", "/api/threads-linked"]));
  });

  it("تعديل غير صالح يُرفض قبل الخدمة", async () => {
    expect((await send("PATCH", `${ADMIN}/1`, { title: "" })).status).toBe(400);
    expect(mocks.updateSeries).not.toHaveBeenCalled();
  });
});
