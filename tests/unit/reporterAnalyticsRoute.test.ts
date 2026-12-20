import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userHasAnyRole: vi.fn(),
  getReporterAnalytics: vi.fn(),
  cacheGet: vi.fn(),
  cacheSet: vi.fn(),
}));

vi.mock("../../server/rbac", () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
  userHasAnyRole: mocks.userHasAnyRole,
}));
vi.mock("../../server/memoryCache", () => ({
  memoryCache: { get: mocks.cacheGet, set: mocks.cacheSet },
}));
vi.mock("../../server/services/reporterAnalyticsService", () => ({
  getReporterAnalytics: mocks.getReporterAnalytics,
}));

import reporterAnalyticsRouter from "../../server/routes/reporterAnalytics";

type RouteHandler = (req: unknown, res: unknown) => Promise<unknown>;

function routeHandler(): RouteHandler {
  const layer = (reporterAnalyticsRouter as unknown as {
    stack: Array<{ route?: { path: string; stack: Array<{ handle: RouteHandler }> } }>;
  }).stack.find((entry) => entry.route?.path === "/api/reporter/analytics");
  if (!layer?.route) throw new Error("Reporter analytics route was not registered");
  return layer.route.stack.at(-1)!.handle;
}

function response() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

describe("GET /api/reporter/analytics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.userHasAnyRole.mockResolvedValue(true);
    mocks.cacheGet.mockReturnValue(undefined);
  });

  it("rejects a request without an authenticated user", async () => {
    const res = response();
    await routeHandler()({ user: undefined }, res);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(mocks.getReporterAnalytics).not.toHaveBeenCalled();
  });

  it("keeps the reporter role guard", async () => {
    mocks.userHasAnyRole.mockResolvedValue(false);
    const res = response();
    await routeHandler()({ user: { id: "staff-1" } }, res);
    expect(mocks.userHasAnyRole).toHaveBeenCalledWith("staff-1", ["reporter"]);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(mocks.getReporterAnalytics).not.toHaveBeenCalled();
  });

  it("serves a warm cache without rebuilding analytics", async () => {
    const cached = { totalArticles: 3 };
    mocks.cacheGet.mockReturnValue(cached);
    const res = response();
    await routeHandler()({ user: { id: "reporter-1" } }, res);
    expect(res.json).toHaveBeenCalledWith(cached);
    expect(mocks.getReporterAnalytics).not.toHaveBeenCalled();
  });

  it("builds and caches a cold response for five minutes", async () => {
    const payload = { totalArticles: 1 };
    mocks.getReporterAnalytics.mockResolvedValue(payload);
    const res = response();
    await routeHandler()({ user: { id: "reporter-1" } }, res);
    expect(mocks.getReporterAnalytics).toHaveBeenCalledWith("reporter-1");
    expect(mocks.cacheSet).toHaveBeenCalledWith(
      "contributor:analytics:reporter:reporter-1",
      payload,
      5 * 60 * 1000,
    );
    expect(res.json).toHaveBeenCalledWith(payload);
  });
});
