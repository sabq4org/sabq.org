import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  buildMcpConcretePath,
  buildMcpQueryString,
  classifyMcpTier,
  decideMcpOperation,
  mcpBotChoosesAnyPublisher,
  makeMcpOperation,
  MCP_PRIVATE_READ_DOMAINS,
  MCP_READ_PRESETS,
  parseMcpPolicy,
  type McpOperation,
} from "@shared/mcpDashboard";
import {
  _resetBridgeForTests,
  consumeBridgeNonce,
  createBridgeIdentityMiddleware,
  executeBridgeCall,
  issueBridgeNonce,
  MCP_BRIDGE_HEADER,
} from "../../server/services/mcp/bridge";
import { collectOperations, mountPrefixFromRegexp } from "../../server/services/mcp/catalog";
import { handleMcpMessage, type McpDeps } from "../../server/services/mcp/server";

const BASE = { domains: {}, deny: [] as string[], disabled: false, level: "custom" as const, mascot: null, managed: false, manageBots: false };

const op = (method: string, path: string) => makeMcpOperation(method, path) as McpOperation;

describe("catalog rules", () => {
  it("keeps auth, tokens, other internal APIs and the connector itself out of the catalog", () => {
    for (const path of [
      "/api/login",
      "/api/auth/user",
      "/api/admin/users/:id/reset-password",
      "/api/admin/bot-publisher-tokens",
      "/api/internal/bot-banned-words",
      "/api/v1/staff/me",
      "/api/mcp",
      "/api/admin/2fa/disable",
      "/api/admin/articles/:id/upload",
    ]) {
      expect(makeMcpOperation("GET", path), path).toBeNull();
    }
  });

  it("keeps bot domains out of read presets and treats desk as private", () => {
    expect(MCP_PRIVATE_READ_DOMAINS.has("bot-desk")).toBe(true);
    expect(Object.values(MCP_READ_PRESETS).flatMap((preset) => preset.domains)).not.toEqual(expect.arrayContaining(["bot-drafts"]));
    for (const preset of Object.values(MCP_READ_PRESETS)) {
      for (const domain of ["bot-drafts", "bot-desk", "bot-social"]) expect(preset.domains).not.toContain(domain);
    }
  });

  it("exposes only supported JSON bot routes in their own domains", () => {
    for (const domain of ["bot-drafts", "bot-desk", "bot-social"]) {
      expect(op("GET", `/api/internal/${domain}/items`).domain).toBe(domain);
      expect(op("POST", `/api/internal/${domain}/publish`).tier).toBe("sensitive");
    }
    expect(op("GET", "/api/internal/bot-drafts").domain).toBe("bot-drafts");
    expect(op("POST", "/api/internal/bot-drafts/en/images/inline").tier).toBe("write");
    for (const path of ["/api/internal/bot-drafts/images", "/api/internal/bot-drafts/en/images", "/api/internal/bot-social/images", "/api/internal/bot-desk/social/tweets/video-upload-url", "/api/internal/meetings-agent"]) {
      expect(makeMcpOperation("POST", path)).toBeNull();
    }
  });

  it("classifies reads, writes and sensitive operations", () => {
    expect(classifyMcpTier("GET", "/api/admin/articles")).toBe("read");
    expect(classifyMcpTier("PATCH", "/api/admin/articles/:id")).toBe("write");
    expect(classifyMcpTier("POST", "/api/admin/articles/:id/publish")).toBe("sensitive");
    expect(classifyMcpTier("DELETE", "/api/admin/categories/:id")).toBe("sensitive");
    expect(classifyMcpTier("PATCH", "/api/admin/users/:id")).toBe("sensitive");
    expect(classifyMcpTier("POST", "/api/admin/comments/:id/approve")).toBe("sensitive");
    expect(classifyMcpTier("PUT", "/api/admin/settings/homepage")).toBe("sensitive");
    // تغريدة مكتب سبق قد تُنشر فورًا على إكس.
    expect(classifyMcpTier("POST", "/api/internal/bot-desk/social/tweets")).toBe("sensitive");
    expect(classifyMcpTier("POST", "/api/internal/bot-desk/social/tweets/preview")).toBe("write");
    expect(classifyMcpTier("PATCH", "/api/internal/bot-drafts/opinion/published/:id")).toBe("sensitive");
    expect(classifyMcpTier("PATCH", "/api/internal/bot-drafts/opinion/drafts/:id")).toBe("write");
    expect(classifyMcpTier("GET", "/api/admin/settings/homepage")).toBe("read");
  });

  it("derives the domain from the path", () => {
    expect(op("GET", "/api/admin/comments").domain).toBe("comments");
    expect(op("GET", "/api/dashboard/stats").domain).toBe("stats");
    expect(op("GET", "/api/categories").domain).toBe("categories");
  });
});

describe("policy decisions", () => {
  const bot = { ...BASE, name: "مدقق", read: ["preset:newsroom", "GET /api/admin/users"], write: ["PATCH /api/admin/articles/:id"], sensitive: [] as string[], full: false };

  it("denies everything for an unregistered bot", () => {
    expect(decideMcpOperation(undefined, op("GET", "/api/admin/articles"))).toEqual({ allowed: false, reason: "not_registered" });
  });

  it("grants reads by preset but never private domains through a preset", () => {
    expect(decideMcpOperation(bot, op("GET", "/api/admin/articles")).allowed).toBe(true);
    expect(decideMcpOperation(bot, op("GET", "/api/admin/activity-logs")).allowed).toBe(false);
    expect(decideMcpOperation(bot, op("GET", "/api/admin/articles/:id/ip-views")).allowed).toBe(false);
    expect(decideMcpOperation(bot, op("GET", "/api/admin/comments")).allowed).toBe(false);
    expect(decideMcpOperation({ ...bot, read: ["preset:newsroom"] }, op("GET", "/api/admin/users")).allowed).toBe(false);
    expect(decideMcpOperation(bot, op("GET", "/api/admin/users")).allowed).toBe(true);
  });

  it("allows writes only when listed explicitly, and never sensitive ones", () => {
    expect(decideMcpOperation(bot, op("PATCH", "/api/admin/articles/:id")).allowed).toBe(true);
    expect(decideMcpOperation(bot, op("POST", "/api/admin/articles")).allowed).toBe(false);
    const greedy = { ...bot, write: ["POST /api/admin/articles/:id/publish", "DELETE /api/admin/articles/:id"] };
    expect(decideMcpOperation(greedy, op("POST", "/api/admin/articles/:id/publish"))).toEqual({ allowed: false, reason: "sensitive" });
    expect(decideMcpOperation(greedy, op("DELETE", "/api/admin/articles/:id"))).toEqual({ allowed: false, reason: "sensitive" });
  });

  it("allows a sensitive operation only when listed under sensitive", () => {
    const pub = { ...bot, sensitive: ["POST /api/admin/articles/:id/publish"] };
    expect(decideMcpOperation(pub, op("POST", "/api/admin/articles/:id/publish"))).toEqual({ allowed: true, via: "explicit" });
    expect(decideMcpOperation(pub, op("DELETE", "/api/admin/articles/:id"))).toEqual({ allowed: false, reason: "sensitive" });
    const statusEdit = { ...bot, write: [], sensitive: ["PATCH /api/admin/articles/:id"] };
    expect(decideMcpOperation(statusEdit, op("PATCH", "/api/admin/articles/:id"))).toEqual({ allowed: true, via: "explicit" });
  });

  it("grants every catalog operation to a full-access bot", () => {
    const full = { ...bot, full: true };
    for (const o of [op("GET", "/api/admin/activity-logs"), op("POST", "/api/admin/articles"), op("POST", "/api/admin/articles/:id/publish"), op("DELETE", "/api/admin/articles/:id"), op("PATCH", "/api/admin/users/:id")]) {
      expect(decideMcpOperation(full, o)).toEqual({ allowed: true, via: "full" });
    }
    expect(parseMcpPolicy({ enabled: true, bots: { u9: { full: "yes" } } }).bots.u9.full).toBe(false);
    expect(parseMcpPolicy({ enabled: true, bots: { u9: { full: true } } }).bots.u9.full).toBe(true);
  });

  it("lets only a full-access bot on an enabled connector choose any publisher", () => {
    const bots = { full: { ...bot, full: true }, limited: bot };
    expect(mcpBotChoosesAnyPublisher({ enabled: true, bots }, "full")).toBe(true);
    expect(mcpBotChoosesAnyPublisher({ enabled: false, bots }, "full")).toBe(false);
    expect(mcpBotChoosesAnyPublisher({ enabled: true, bots }, "limited")).toBe(false);
    expect(mcpBotChoosesAnyPublisher({ enabled: true, bots }, "nobody")).toBe(false);
  });

  it("«يختار أي وكالة» يفتح اختيار الناشر لبوت غير كامل، إلا إن كان موقوفًا", () => {
    const bots = { pick: { ...bot, anyPublisher: true }, stopped: { ...bot, anyPublisher: true, disabled: true } };
    expect(mcpBotChoosesAnyPublisher({ enabled: true, bots }, "pick")).toBe(true);
    expect(mcpBotChoosesAnyPublisher({ enabled: false, bots }, "pick")).toBe(false);
    expect(mcpBotChoosesAnyPublisher({ enabled: true, bots }, "stopped")).toBe(false);
    expect(parseMcpPolicy({ enabled: true, bots: { u9: { anyPublisher: "yes" } } }).bots.u9.anyPublisher).not.toBe(true);
  });

  it("parses a missing or broken setting as disabled", () => {
    expect(parseMcpPolicy(null)).toEqual({ enabled: false, bots: {} });
    expect(parseMcpPolicy("x")).toEqual({ enabled: false, bots: {} });
    expect(parseMcpPolicy({ enabled: "yes", bots: [] })).toEqual({ enabled: false, bots: {} });
    const parsed = parseMcpPolicy({ enabled: true, bots: { u1: { ...BASE, name: "ب", read: ["a", 3], write: "x" }, "bad id!": {} } });
    expect(parsed).toEqual({ enabled: true, bots: { u1: { ...BASE, name: "ب", read: ["a"], write: [], sensitive: [], full: false } } });
  });
});

describe("path and query building", () => {
  it("encodes params and rejects traversal", () => {
    expect(buildMcpConcretePath("/api/admin/articles/:id", { id: "abc-123" })).toBe("/api/admin/articles/abc-123");
    expect(() => buildMcpConcretePath("/api/admin/articles/:id", { id: "../users" })).toThrow();
    expect(() => buildMcpConcretePath("/api/admin/articles/:id", { id: "a/b" })).toThrow();
    expect(() => buildMcpConcretePath("/api/admin/articles/:id", {})).toThrow();
  });

  it("builds simple query strings only", () => {
    expect(buildMcpQueryString({ limit: 5, q: "سبق" })).toBe(`?limit=5&q=${encodeURIComponent("سبق")}`);
    expect(() => buildMcpQueryString({ q: { $ne: 1 } })).toThrow();
    expect(() => buildMcpQueryString({ "a&b": 1 })).toThrow();
  });
});

describe("router introspection", () => {
  it("collects routes from the app and mounted routers", () => {
    const app = express();
    app.get("/api/admin/articles", (_req, res) => res.end());
    const sub = express.Router();
    sub.patch("/items/:id", (_req, res) => res.end());
    app.use("/api/admin/widgets", sub);
    app.post("/api/login", (_req, res) => res.end());
    const ops = collectOperations((app as unknown as { _router: { stack: never[] } })._router.stack);
    expect([...ops.keys()].sort()).toEqual(["GET /api/admin/articles", "PATCH /api/admin/widgets/items/:id"]);
  });

  it("reads static mount prefixes and skips dynamic ones", () => {
    expect(mountPrefixFromRegexp(Object.assign(/^\/?(?=\/|$)/i, { fast_slash: true }))).toBe("");
    expect(mountPrefixFromRegexp(/^\/api\/desk\/?(?=\/|$)/i)).toBe("/api/desk");
    expect(mountPrefixFromRegexp(/^\/api\/(?:([^/]+?))\/?(?=\/|$)/i)).toBeNull();
  });
});

describe("bridge (real loopback HTTP)", () => {
  let server: ReturnType<express.Express["listen"]>;
  const seen: Array<{ user: unknown; authed: boolean }> = [];

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use(createBridgeIdentityMiddleware(async (id) => (id === "u-ok" ? ({ id: "u-ok", role: "editor" } as unknown as Express.User) : null)));
    app.all("/api/admin/probe", (req, res) => {
      const authed = Boolean(req.isAuthenticated?.());
      seen.push({ user: req.user, authed });
      if (!authed) return res.status(401).json({ message: "Unauthorized" });
      res.json({ ok: true, method: req.method, body: req.body });
    });
    await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", () => resolve()); });
    (globalThis as { __sabqPort?: number }).__sabqPort = (server.address() as AddressInfo).port;
  });

  afterAll(() => {
    server.close();
    delete (globalThis as { __sabqPort?: number }).__sabqPort;
  });

  beforeEach(() => {
    _resetBridgeForTests();
    seen.length = 0;
  });

  it("runs the route as the bot's staff user", async () => {
    const result = await executeBridgeCall({ method: "POST", path: "/api/admin/probe", query: "", body: { a: 1 }, userId: "u-ok", botName: "t" });
    expect(result.status).toBe(200);
    expect(JSON.parse(result.text)).toEqual({ ok: true, method: "POST", body: { a: 1 } });
    expect(seen[0]).toMatchObject({ authed: true, user: { id: "u-ok" } });
  });

  it("rejects a forged or replayed header instead of falling back to anonymous", async () => {
    const port = (globalThis as { __sabqPort?: number }).__sabqPort;
    const forged = await fetch(`http://127.0.0.1:${port}/api/admin/probe`, { headers: { [MCP_BRIDGE_HEADER]: "guess" } });
    expect(forged.status).toBe(403);
    expect(seen).toHaveLength(0);
  });

  it("refuses a nonce used for another path, method, or from a non-loopback socket", () => {
    const fakeReq = (headers: Record<string, string>, method: string, url: string, remote = "127.0.0.1") =>
      ({ headers, method, originalUrl: url, url, socket: { remoteAddress: remote } }) as never;
    const n1 = issueBridgeNonce({ userId: "u-ok", method: "GET", path: "/api/admin/probe", botName: "t" });
    expect(consumeBridgeNonce(fakeReq({ [MCP_BRIDGE_HEADER]: n1 }, "GET", "/api/admin/other"))).toBeNull();
    expect(consumeBridgeNonce(fakeReq({ [MCP_BRIDGE_HEADER]: n1 }, "GET", "/api/admin/probe"))).toBeNull(); // consumed
    const n2 = issueBridgeNonce({ userId: "u-ok", method: "GET", path: "/api/admin/probe", botName: "t" });
    expect(consumeBridgeNonce(fakeReq({ [MCP_BRIDGE_HEADER]: n2 }, "GET", "/api/admin/probe", "203.0.113.9"))).toBeNull();
    const n3 = issueBridgeNonce({ userId: "u-ok", method: "GET", path: "/api/admin/probe", botName: "t" });
    expect(consumeBridgeNonce(fakeReq({ [MCP_BRIDGE_HEADER]: n3 }, "POST", "/api/admin/probe"))).toBeNull();
    const n4 = issueBridgeNonce({ userId: "u-ok", method: "GET", path: "/api/admin/probe", botName: "t" });
    expect(consumeBridgeNonce(fakeReq({ [MCP_BRIDGE_HEADER]: n4 }, "GET", "/api/admin/probe?x=1"))).toMatchObject({ userId: "u-ok" });
  });

  it("returns 401 when the staff account can no longer log in", async () => {
    const result = await executeBridgeCall({ method: "GET", path: "/api/admin/probe", query: "", userId: "u-banned", botName: "t" });
    expect(result.status).toBe(401);
  });
});

describe("JSON-RPC protocol and tools", () => {
  const catalog = new Map<string, McpOperation>(
    [op("GET", "/api/admin/articles"), op("PATCH", "/api/admin/articles/:id"), op("POST", "/api/admin/articles/:id/publish"), op("POST", "/api/internal/bot-drafts/:id/request-revision")].map((o) => [o.id, o]),
  );
  const principal = { userId: "u1", name: "بوت", tokenPrefix: "botpub_x", tokenExpiresAt: new Date("2027-01-01T00:00:00Z") };
  let calls: Array<Record<string, unknown>>;
  let audits: Array<Record<string, unknown>>;
  let reservation: { state: "reserved"; id: string } | { state: "done"; status: number | null } | { state: "pending" };
  let finished: Array<Record<string, unknown>>;
  const deps = (enabled = true): McpDeps => ({
    catalog: () => catalog,
    policy: async () => ({ enabled, bots: { u1: { ...BASE, name: "مدقق", read: ["preset:newsroom"], write: ["PATCH /api/admin/articles/:id"], sensitive: [], full: false } } }),
    execute: async (input) => { calls.push(input); return { status: 200, text: JSON.stringify({ ok: true }), truncated: false }; },
    audit: async (entry) => { audits.push(entry); },
    reserveWrite: async () => reservation,
    finishWrite: async (id, result) => { finished.push({ id, ...result }); },
    rateLimit: () => true,
  });
  const call = (name: string, args: unknown, d = deps()) =>
    handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, principal, d);
  const textOf = (reply: { body?: unknown }) => (reply.body as { result: { content: Array<{ text: string }> } }).result.content[0].text;
  const isError = (reply: { body?: unknown }) => Boolean((reply.body as { result: { isError?: boolean } }).result.isError);

  beforeEach(() => { calls = []; audits = []; finished = []; reservation = { state: "reserved", id: "r1" }; });

  it("answers initialize, notifications, tools/list and unknown methods", async () => {
    const init = await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } }, principal, deps());
    expect((init.body as { result: { protocolVersion: string } }).result.protocolVersion).toBe("2025-06-18");
    expect((await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, principal, deps())).status).toBe(202);
    const list = await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" }, principal, deps());
    expect((list.body as { result: { tools: Array<{ name: string }> } }).result.tools.map((t) => t.name)).toEqual([
      "sabq_whoami", "sabq_catalog", "sabq_describe", "sabq_call", "sabq_bots",
    ]);
    const callTool = (list.body as { result: { tools: Array<{ name: string; description: string }> } }).result.tools.find((tool) => tool.name === "sabq_call")!;
    expect(callTool.description).toContain("سياسة الموصل");
    expect(callTool.description).toContain("sabq_describe");
    expect(callTool.description).toContain("بطلب صريح");
    const unknown = await handleMcpMessage({ jsonrpc: "2.0", id: 3, method: "resources/list" }, principal, deps());
    expect((unknown.body as { error: { code: number } }).error.code).toBe(-32601);
  });

  describe("sabq_bots (إدارة البوتات)", () => {
    let botCalls: Array<[string, ...unknown[]]>;
    const botsDeps = (manageBots: boolean, disabled = false): McpDeps => {
      botCalls = [];
      return {
        ...deps(),
        policy: async () => ({ enabled: true, bots: { u1: { ...BASE, name: "مهندس سبق", read: [], write: [], sensitive: [], full: false, manageBots, disabled } } }),
        bots: {
          overview: async () => { botCalls.push(["overview"]); return { enabled: true, bots: [], roles: [], endpoint: "/api/mcp" }; },
          catalog: () => ({ total: 0, areas: [] }),
          create: async (actor, input) => { botCalls.push(["create", actor, input]); return { userId: "bot-new", token: "botpub_secret", tokenPrefix: "botpub_se" }; },
          save: async (userId, input) => { botCalls.push(["save", userId, input]); return {} as never; },
          role: async (actor, userId, role) => { botCalls.push(["role", actor, userId, role]); },
          stop: async (userId) => { botCalls.push(["stop", userId]); return { revoked: 1 }; },
          rotate: async (actor, userId) => { botCalls.push(["rotate", actor, userId]); return { token: "botpub_new" }; },
          connector: async (enabled) => { botCalls.push(["connector", enabled]); },
          activity: async (action, entityId) => { botCalls.push(["activity", action, entityId]); },
        },
      };
    };

    it("يرفض بوتًا لم يُمنح «يدير البوتات» أو موقوفًا", async () => {
      for (const d of [botsDeps(false), botsDeps(true, true)]) {
        const reply = await call("sabq_bots", { action: "overview" }, d);
        expect(isError(reply)).toBe(true);
        expect(botCalls).toEqual([]);
      }
      expect(audits.at(-1)).toMatchObject({ tool: "sabq_bots", outcome: "denied", reason: "manage_bots_not_granted" });
    });

    it("ينشئ بوتًا باسم البوت المدير ويرجع التوكن ويسجل النشاط", async () => {
      const d = botsDeps(true);
      const reply = await call("sabq_bots", { action: "create", name: "حارس", mascot: "zip", role: "editor", level: "read", idempotencyKey: "create-0001" }, d);
      expect(isError(reply)).toBe(false);
      expect(textOf(reply)).toContain("botpub_secret");
      expect(botCalls[0]).toEqual(["create", "u1", { name: "حارس", mascot: "zip", role: "editor", level: "read" }]);
      expect(botCalls[1]).toEqual(["activity", "mcp_bot_created", "bot-new"]);
      expect(finished[0]).toMatchObject({ id: "r1", outcome: "ok" });
    });

    it("يعدّل نفسه ويوقف ويصدر توكنًا، والكتابة تتطلب idempotencyKey", async () => {
      const d = botsDeps(true);
      expect(isError(await call("sabq_bots", { action: "stop", userId: "u1" }, d))).toBe(true);
      expect(botCalls).toEqual([]);
      await call("sabq_bots", { action: "save", userId: "u1", idempotencyKey: "save-0001", bot: { name: "مهندس سبق", level: "full", disabled: false, domains: {}, read: [], write: [], sensitive: [], deny: [], manageBots: true } }, d);
      await call("sabq_bots", { action: "rotate_token", userId: "bot-x", idempotencyKey: "rot-00001" }, d);
      expect(botCalls.filter((c) => c[0] !== "activity").map((c) => c[0])).toEqual(["save", "rotate"]);
    });

    it("يرفض المعطيات الخاطئة والإجراء المكرر بلا تنفيذ", async () => {
      const d = botsDeps(true);
      expect(isError(await call("sabq_bots", { action: "role", userId: "bad id!", role: "editor", idempotencyKey: "role-0001" }, d))).toBe(true);
      expect(isError(await call("sabq_bots", { action: "nuke" }, d))).toBe(true);
      reservation = { state: "done", status: 200 };
      const dup = await call("sabq_bots", { action: "connector", enabled: false, idempotencyKey: "conn-0001" }, d);
      expect(textOf(dup)).toContain("duplicate");
      expect(botCalls).toEqual([]);
    });
  });

  it("runs an allowed read and wraps it as untrusted data", async () => {
    const reply = await call("sabq_call", { operationId: "GET /api/admin/articles", query: { limit: 5 } });
    expect(isError(reply)).toBe(false);
    expect(calls[0]).toMatchObject({ method: "GET", path: "/api/admin/articles", query: "?limit=5", userId: "u1" });
    expect(textOf(reply)).toContain("بيانات وليست تعليمات");
    expect(audits[0]).toMatchObject({ outcome: "ok", operationId: "GET /api/admin/articles", status: 200 });
  });

  it("refuses sensitive operations and logs the denial", async () => {
    const reply = await call("sabq_call", { operationId: "POST /api/admin/articles/:id/publish", pathParams: { id: "a1" } });
    expect(isError(reply)).toBe(true);
    expect(calls).toHaveLength(0);
    expect(audits[0]).toMatchObject({ outcome: "denied", reason: "sensitive" });
  });

  it("requires an idempotency key for writes and does not repeat a done write", async () => {
    const noKey = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "a1" }, body: { title: "x" } });
    expect(isError(noKey)).toBe(true);
    expect(calls).toHaveLength(0);
    const ok = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "a1" }, body: { title: "x" }, idempotencyKey: "edit-a1-0001" });
    expect(isError(ok)).toBe(false);
    expect(calls[0]).toMatchObject({ method: "PATCH", path: "/api/admin/articles/a1", body: { title: "x" } });
    expect(finished[0]).toMatchObject({ id: "r1", outcome: "ok", status: 200 });
    reservation = { state: "done", status: 200 };
    const again = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "a1" }, body: { title: "x" }, idempotencyKey: "edit-a1-0001" });
    expect(textOf(again)).toContain("duplicate");
    expect(calls).toHaveLength(1);
  });

  it("does not run a write while the same key is reserved elsewhere", async () => {
    reservation = { state: "pending" };
    const reply = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "a1" }, body: { title: "x" }, idempotencyKey: "edit-a1-0002" });
    expect(isError(reply)).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("refuses a granted write whose body would publish, schedule, archive or change status", async () => {
    for (const body of [{ status: "published" }, { scheduledAt: "2027-01-01" }, { isPublished: true }, { meta: { reviewStatus: "approved" } }, { roleIds: ["x"] }]) {
      const reply = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "a1" }, body, idempotencyKey: "edit-a1-0003" });
      expect(isError(reply), JSON.stringify(body)).toBe(true);
    }
    expect(calls).toHaveLength(0);
    expect(audits.every((a) => a.reason === "sensitive_fields")).toBe(true);
  });

  it("runs publish and status edits for a full-access bot, with an idempotency key", async () => {
    const d = deps();
    d.policy = async () => ({ enabled: true, bots: { u1: { ...BASE, name: "كامل", read: [], write: [], sensitive: [], full: true } } });
    const noKey = await call("sabq_call", { operationId: "POST /api/admin/articles/:id/publish", pathParams: { id: "a1" } }, d);
    expect(isError(noKey)).toBe(true);
    const pub = await call("sabq_call", { operationId: "POST /api/admin/articles/:id/publish", pathParams: { id: "a1" }, idempotencyKey: "pub-a1-0001" }, d);
    expect(isError(pub)).toBe(false);
    const status = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "a1" }, body: { status: "published" }, idempotencyKey: "edit-a1-0009" }, d);
    expect(isError(status)).toBe(false);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /api/admin/articles/a1/publish", "PATCH /api/admin/articles/a1"]);
    expect(JSON.parse(textOf(await call("sabq_whoami", {}, d)))).toMatchObject({ fullAccess: true, allowedOperations: 4 });
  });

  it("redacts personal data from preset reads and secrets from every read", async () => {
    const d = deps();
    d.execute = async (input) => { calls.push(input); return { status: 200, text: JSON.stringify({ items: [{ title: "t", userEmail: "a@b.c", phone: "05", passwordHash: "h" }] }), truncated: false }; };
    const viaPreset = textOf(await call("sabq_call", { operationId: "GET /api/admin/articles" }, d));
    expect(viaPreset).not.toContain("a@b.c");
    expect(viaPreset).not.toContain("\"05\"");
    expect(viaPreset).not.toContain("\"h\"");
    d.policy = async () => ({ enabled: true, bots: { u1: { ...BASE, name: "م", read: ["GET /api/admin/articles"], write: [], sensitive: [], full: false } } });
    const explicit = textOf(await call("sabq_call", { operationId: "GET /api/admin/articles" }, d));
    expect(explicit).toContain("a@b.c");
    expect(explicit).not.toContain("\"h\"");
  });

  it("keeps whoami available but blocks the rest when the connector is off", async () => {
    const who = await call("sabq_whoami", {}, deps(false));
    expect(JSON.parse(textOf(who))).toMatchObject({ userId: "u1", registered: true, connectorEnabled: false });
    const blocked = await call("sabq_call", { operationId: "GET /api/admin/articles" }, deps(false));
    expect(isError(blocked)).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("lists only allowed operations by default", async () => {
    const reply = await call("sabq_catalog", { domain: "articles" });
    const ids = (JSON.parse(textOf(reply)) as { operations: Array<{ id: string }> }).operations.map((o) => o.id);
    expect(ids).toEqual(["GET /api/admin/articles", "PATCH /api/admin/articles/:id"]);
  });

  it("تعديل مادة منشورة حساس: يُرفض بلا منح، والمسودة تمر، والمنح الحساس يفتحه", async () => {
    const statuses: Record<string, string> = { pub1: "published", d1: "draft" };
    const withStatus = (sensitive: string[] = []): McpDeps => ({
      ...deps(),
      policy: async () => ({ enabled: true, bots: { u1: { ...BASE, name: "مدقق", read: ["preset:newsroom"], write: ["PATCH /api/admin/articles/:id"], sensitive, full: false } } }),
      articleStatus: async (_lang, id) => statuses[id] ?? null,
    });
    const published = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "pub1" }, body: { title: "x" }, idempotencyKey: "edit-pub-01" }, withStatus());
    expect(isError(published)).toBe(true);
    expect(textOf(published)).toContain("منشورة");
    expect(calls).toEqual([]);
    expect(audits.at(-1)).toMatchObject({ outcome: "denied", reason: "published_edit" });
    const draft = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "d1" }, body: { title: "x" }, idempotencyKey: "edit-dr-001" }, withStatus());
    expect(isError(draft)).toBe(false);
    expect(calls).toHaveLength(1);
    const granted = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "pub1" }, body: { title: "x" }, idempotencyKey: "edit-pub-02" }, withStatus(["PATCH /api/admin/articles/:id"]));
    expect(isError(granted)).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it("طلب التعديل يُرفض على المنشور والمجدول بلا منح حساس، ويمر على المسودة", async () => {
    const id = "POST /api/internal/bot-drafts/:id/request-revision";
    const statuses: Record<string, string> = { s1: "scheduled", p1: "published", d1: "draft" };
    const d: McpDeps = {
      ...deps(),
      policy: async () => ({ enabled: true, bots: { u1: { ...BASE, name: "مدقق", read: [], write: [id], sensitive: [], full: false } } }),
      articleStatus: async (_lang, articleId) => statuses[articleId] ?? null,
    };
    for (const [articleId, key] of [["s1", "rev-sched-01"], ["p1", "rev-publ-01"]]) {
      const reply = await call("sabq_call", { operationId: id, pathParams: { id: articleId }, body: {}, idempotencyKey: key }, d);
      expect(isError(reply)).toBe(true);
    }
    expect(calls).toEqual([]);
    const draft = await call("sabq_call", { operationId: id, pathParams: { id: "d1" }, body: {}, idempotencyKey: "rev-draft-01" }, d);
    expect(isError(draft)).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("الترجمة والإنعاش حساسان دائمًا", () => {
    expect(classifyMcpTier("POST", "/api/internal/bot-drafts/:id/translate-to-english")).toBe("sensitive");
    expect(classifyMcpTier("POST", "/api/internal/bot-drafts/en/:id/resurface")).toBe("sensitive");
    expect(classifyMcpTier("POST", "/api/internal/bot-drafts/:id/request-revision")).toBe("write");
  });

  it("تعذّر قراءة حالة المادة يوقف التعديل بدل تمريره", async () => {
    const failing: McpDeps = { ...deps(), articleStatus: async () => { throw new Error("db down"); } };
    const reply = await call("sabq_call", { operationId: "PATCH /api/admin/articles/:id", pathParams: { id: "pub1" }, body: { title: "x" }, idempotencyKey: "edit-pub-03" }, failing);
    expect(isError(reply)).toBe(true);
    expect(calls).toEqual([]);
  });
});
