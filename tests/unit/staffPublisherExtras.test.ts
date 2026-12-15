import type { AddressInfo } from "node:net";
import express from "express";
import { beforeAll, afterAll, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ insights: vi.fn(), context: vi.fn(), presence: vi.fn(), audit: vi.fn(), retry: vi.fn() }));
vi.mock("../../server/services/staffPublishersService", () => ({ StaffPublishersError: class extends Error {} }));
vi.mock("../../server/services/staffPublisherInvite", () => ({ retryPublisherInvite: mocks.retry }));
vi.mock("../../server/services/staffPublisherInsights", () => ({ getPublisherInsights: mocks.insights }));
vi.mock("../../server/services/staffPublisherReview", () => ({
  getPublisherReview: mocks.context, setPublisherPresence: mocks.presence,
}));
import { registerPublisherExtrasRoutes } from "../../server/routes/staffPublisherExtras";

let server: ReturnType<express.Express["listen"]>;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  const router = express.Router();
  registerPublisherExtrasRoutes(router, {
    requireStaffAuth(req, res, next) {
      if (!req.get("x-role")) return res.sendStatus(401);
      Object.assign(req, { staffAuth: { user: { id: "viewer" }, capabilities: { canPublishers: { view: req.get("x-role") !== "other", decide: req.get("x-role") === "admin" } } } });
      next();
    },
    sendError: (res, code, body) => res.status(code).json(body),
    audit: mocks.audit,
  });
  app.use("/api/v1/staff", router);
  await new Promise<void>((done) => { server = app.listen(0, "127.0.0.1", done); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/staff/publishers`;
});
afterAll(() => { server.close(); });
const headers = { "x-role": "staff", "Content-Type": "application/json" };
const post = (body: unknown) => fetch(base + "/articles/a1/presence", { method: "POST", headers, body: JSON.stringify(body) });

it("rejects missing sessions, non-viewers and invalid ids before reading", async () => {
  expect((await fetch(base + "/agencies/p1/insights")).status).toBe(401);
  expect((await fetch(base + "/articles/a1/review", { headers: { "x-role": "other" } })).status).toBe(403);
  expect((await fetch(base + "/agencies/a%20b/insights", { headers })).status).toBe(400);
  expect(mocks.context).not.toHaveBeenCalled();
  expect(mocks.insights).not.toHaveBeenCalled();
});
it("serves staff-only insights and review history without caching", async () => {
  mocks.insights.mockResolvedValueOnce(null).mockResolvedValueOnce({ recommendations: [] });
  expect((await fetch(base + "/agencies/missing/insights", { headers })).status).toBe(404);
  const response = await fetch(base + "/agencies/p1/insights", { headers });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ recommendations: [] });
  mocks.context.mockResolvedValue({ previous: null, reviewers: [] });
  expect(await (await fetch(base + "/articles/a1/review", { headers })).json()).toEqual({ previous: null, reviewers: [] });
});
it("accepts only boolean presence, deriving the person from staff authentication and auditing the write", async () => {
  expect((await post({ active: true, userId: "other" })).status).toBe(400);
  expect((await post({ active: "false" })).status).toBe(400);
  expect(mocks.presence).not.toHaveBeenCalled();
  mocks.presence.mockResolvedValue({ reviewers: [] });
  for (const active of [true, false]) {
    expect((await post({ active })).status).toBe(200);
    expect(mocks.presence).toHaveBeenLastCalledWith("a1", "viewer", active);
    expect(mocks.audit).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ entityId: "a1", newValue: { active } }));
  }
});

it("limits invitation follow-up to decision makers, the registered recipient and one attempt per minute", async () => {
  const send = (role: string, body = {}) => fetch(base + "/applications/ap1/retry-invite", {
    method: "POST", headers: { ...headers, "x-role": role }, body: JSON.stringify(body),
  });
  expect((await send("staff")).status).toBe(403);
  expect((await send("admin", { email: "other@example.test" })).status).toBe(400);
  expect(mocks.retry).not.toHaveBeenCalled();
  mocks.retry.mockResolvedValueOnce(true);
  expect(await (await send("admin")).json()).toMatchObject({ mailSent: true });
  expect(mocks.audit).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
    entityId: "ap1", action: "publisher_invite_retry", newValue: { mailSent: true },
  }));
  expect((await send("admin")).status).toBe(429);
  expect(mocks.retry).toHaveBeenCalledTimes(1);
});
