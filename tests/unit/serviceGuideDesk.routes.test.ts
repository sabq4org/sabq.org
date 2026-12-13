import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { collectOperations } from "../../server/services/mcp/catalog";
import { classifyMcpTier, makeMcpOperation } from "@shared/mcpDashboard";

const mocks = vi.hoisted(() => ({
  submitSignal: vi.fn(),
  reportRun: vi.fn(),
  deskOverview: vi.fn(),
  actOnItem: vi.fn(),
}));
const { submitSignal, reportRun, deskOverview, actOnItem } = mocks;

vi.mock("../../server/services/serviceGuideDeskIntake", () => ({ submitSignal: mocks.submitSignal, reportRun: mocks.reportRun }));
vi.mock("../../server/services/serviceGuideDesk", () => ({ deskOverview: mocks.deskOverview, actOnItem: mocks.actOnItem }));
vi.mock("../../server/services/mcp/bridge", () => ({
  isMcpBridgeRequest: (req: { sabqMcpBridge?: unknown }) => Boolean(req.sabqMcpBridge),
}));
vi.mock("../../server/rbac", () => ({
  requireAuth: (req: any, res: any, next: any) => {
    if (!req.isAuthenticated?.()) return res.status(401).json({ error: "unauthorized" });
    next();
  },
  requireRole: (...required: string[]) => (req: any, res: any, next: any) => {
    if (!required.some((role) => req.user?.roles?.includes(role))) return res.status(403).json({ error: "role_required" });
    next();
  },
  requirePermission: (permission: string) => (req: any, res: any, next: any) => {
    if (!req.user?.permissions?.includes(permission) && !req.user?.permissions?.includes("*")) return res.status(403).json({ error: "permission_required", permission });
    next();
  },
  getEffectiveUserPermissions: async (userId: string) => userId === "admin-actor" ? ["*"] : userId === "supervisor-actor" ? ["service_desk.review"] : [],
}));

import serviceGuideDeskRouter from "../../server/routes/serviceGuideDesk";

type Identity = { id: string; roles: string[]; permissions: string[]; bridge?: boolean };

const identities: Record<string, Identity> = {
  scout: {
    id: "scout-actor",
    roles: ["service_guide_scout"],
    permissions: ["service_desk.submit", "service_desk.report"],
    bridge: true,
  },
  editor: {
    id: "editor-actor",
    roles: ["service_guides_bot"],
    permissions: ["service_guides.read", "service_guides.prepare"],
    bridge: true,
  },
  admin: { id: "admin-actor", roles: ["admin"], permissions: ["*"], bridge: false },
  supervisor: { id: "supervisor-actor", roles: ["service_desk_supervisor"], permissions: ["service_desk.review"], bridge: false },
  supervisorNoPermission: { id: "supervisor-no-permission", roles: ["service_desk_supervisor"], permissions: [], bridge: false },
  wrongRole: { id: "wrong-role-actor", roles: ["service_guides_bot"], permissions: ["service_desk.review"], bridge: false },
  supervisorBridge: { id: "supervisor-bridge", roles: ["service_desk_supervisor"], permissions: ["service_desk.review"], bridge: true },
};

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const identity = identities[String(req.headers["x-identity"] ?? "")];
    if (identity) {
      req.user = { id: identity.id, roles: identity.roles, permissions: identity.permissions };
      req.isAuthenticated = () => true;
      if (identity.bridge) req.sabqMcpBridge = { userId: identity.id };
    }
    next();
  });
  app.use(serviceGuideDeskRouter);
  return app;
}

async function startApp() {
  const app = buildApp();
  const server = await new Promise<ReturnType<express.Express["listen"]>>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  const port = (server.address() as AddressInfo).port;
  return { server, request: (path: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${port}${path}`, init), app };
}

let running: Awaited<ReturnType<typeof startApp>>;

beforeAll(async () => {
  running = await startApp();
});

afterAll(() => running.server.close());

beforeEach(() => {
  vi.clearAllMocks();
  submitSignal.mockResolvedValue({ id: "item-1", duplicate: false });
  reportRun.mockResolvedValue({ id: "run-1" });
  deskOverview.mockResolvedValue({ items: [], runs: [], next: null });
  actOnItem.mockResolvedValue({ id: "item-1", version: 2, state: "draft" });
});

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("service-guide desk route gates", () => {
  it("allows scout intake only through the MCP bridge and preserves the request actor", async () => {
    const response = await running.request("/api/service-desk/signals", {
      ...json({ topic: "citizen", intent: "salary-date", cycle: "evergreen" }),
      headers: { "content-type": "application/json", "x-identity": "scout" },
    });

    expect(response.status).toBe(200);
    expect(submitSignal).toHaveBeenCalledWith("scout-actor", expect.any(Object));
  });

  it("keeps the scout permissions separate", async () => {
    const response = await running.request("/api/service-desk/runs", {
      ...json({ runKey: "run-1", handle: "citizenaccount", outcome: "empty", count: 0 }),
      headers: { "content-type": "application/json", "x-identity": "editor" },
    });

    expect(response.status).toBe(403);
    expect(reportRun).not.toHaveBeenCalled();
  });

  it("allows editor queue/work only through the bridge, with editor permissions", async () => {
    const queue = await running.request("/api/service-desk/queue", { headers: { "x-identity": "editor" } });
    expect(queue.status).toBe(200);
    expect(deskOverview).toHaveBeenCalledWith("editor-actor", expect.any(Object));

    const work = await running.request("/api/service-desk/work", {
      ...json({ id: "00000000-0000-0000-0000-000000000001", version: 1, action: "claim" }),
      headers: { "content-type": "application/json", "x-identity": "editor" },
    });
    expect(work.status).toBe(200);
    expect(actOnItem).toHaveBeenCalledWith("editor-actor", expect.any(Object), false);
  });

  it("rejects browser access to the bridge-only editor routes", async () => {
    const response = await running.request("/api/service-desk/queue", { headers: { "x-identity": "admin" } });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "connector_only" });
    expect(deskOverview).not.toHaveBeenCalled();
  });

  it("keeps admin desk access human-only and passes its actor to writes", async () => {
    const blockedBridge = await running.request("/api/admin/service-guides/desk", { headers: { "x-identity": "editor" } });
    expect(blockedBridge.status).toBe(403);
    expect(await blockedBridge.json()).toEqual({ error: "admin_only" });

    const response = await running.request("/api/admin/service-guides/desk", {
      ...json({ id: "00000000-0000-0000-0000-000000000001", version: 1, action: "return", reason: "needs correction" }),
      headers: { "content-type": "application/json", "x-identity": "admin" },
    });
    expect(response.status).toBe(200);
    expect(actOnItem).toHaveBeenCalledWith("admin-actor", expect.any(Object), true, true);
  });

  it("allows a human supervisor to review, but marks the actor as non-admin", async () => {
    const response = await running.request("/api/admin/service-guides/desk", {
      ...json({ id: "00000000-0000-0000-0000-000000000001", version: 1, action: "return", reason: "needs correction" }),
      headers: { "content-type": "application/json", "x-identity": "supervisor" },
    });

    expect(response.status).toBe(200);
    expect(actOnItem).toHaveBeenCalledWith("supervisor-actor", expect.any(Object), true, false);
  });

  it("rejects a supervisor without review permission and a reviewer with the wrong role", async () => {
    const missingPermission = await running.request("/api/admin/service-guides/desk", {
      ...json({ id: "00000000-0000-0000-0000-000000000001", version: 1, action: "return", reason: "needs correction" }),
      headers: { "content-type": "application/json", "x-identity": "supervisorNoPermission" },
    });
    expect(missingPermission.status).toBe(403);
    expect(await missingPermission.json()).toMatchObject({ error: "permission_required", permission: "service_desk.review" });

    const wrongRole = await running.request("/api/admin/service-guides/desk", {
      ...json({ id: "00000000-0000-0000-0000-000000000001", version: 1, action: "return", reason: "needs correction" }),
      headers: { "content-type": "application/json", "x-identity": "wrongRole" },
    });
    expect(wrongRole.status).toBe(403);
    expect(await wrongRole.json()).toEqual({ error: "role_required" });
    expect(actOnItem).not.toHaveBeenCalled();
  });

  it("rejects MCP even when the bridged account has supervisor role and permission", async () => {
    const response = await running.request("/api/admin/service-guides/desk", {
      ...json({ id: "00000000-0000-0000-0000-000000000001", version: 1, action: "return", reason: "needs correction" }),
      headers: { "content-type": "application/json", "x-identity": "supervisorBridge" },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "admin_only" });
    expect(actOnItem).not.toHaveBeenCalled();
  });
});

describe("service-desk MCP catalog contract", () => {
  it("exposes the new bridge operations while keeping admin routes out", () => {
    const operations = collectOperations((running.app as any)._router.stack);
    expect(operations.has("POST /api/service-desk/signals")).toBe(true);
    expect(operations.has("POST /api/service-desk/runs")).toBe(true);
    expect(operations.has("GET /api/service-desk/queue")).toBe(true);
    expect(operations.has("POST /api/service-desk/work")).toBe(true);
    expect(operations.has("GET /api/admin/service-guides/desk")).toBe(false);
    expect(operations.has("POST /api/admin/service-guides/desk")).toBe(false);

    expect(makeMcpOperation("GET", "/api/service-desk/queue")?.tier).toBe("read");
    expect(makeMcpOperation("POST", "/api/service-desk/work")?.tier).toBe("write");
    expect(classifyMcpTier("POST", "/api/service-desk/work")).toBe("write");
  });
});
