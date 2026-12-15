import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { callTool } = vi.hoisted(() => ({ callTool: vi.fn() }));
vi.mock("../../server/services/newsroom/catalogue", () => ({
  tools: [
    {
      name: "get_latest_news",
      title: "أحدث أخبار سبق",
      description: "أحدث الأخبار المنشورة.",
      inputSchema: { type: "object", additionalProperties: false },
    },
  ],
  Unavailable: class extends RangeError {},
  callTool,
}));

import { publicMcp } from "../../server/services/newsroom/protocol";

describe("public Sabq News MCP protocol", () => {
  let server: ReturnType<express.Express["listen"]>;
  let endpoint: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.all("/mcp", publicMcp);
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  });

  afterAll(() => server.close());
  beforeEach(() => callTool.mockReset());

  async function request(body: unknown, headers: Record<string, string> = {}, method = "POST") {
    return fetch(endpoint, {
      method,
      headers: method === "POST" ? { accept: "application/json, text/event-stream", "content-type": "application/json", ...headers } : headers,
      body: method === "POST" ? JSON.stringify(body) : undefined,
    });
  }

  it("negotiates a supported version and counters an unknown version", async () => {
    const response = await request({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2099-01-01" } });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.result.protocolVersion).toBe("2025-11-25");
    expect(payload.result.capabilities.tools).toEqual({ listChanged: false });
    expect(payload.result.serverInfo.name).toBe("sabq-news-mcp");
  });

  it("serves deterministic read-only tool metadata", async () => {
    const response = await request({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.result.tools[0]).toMatchObject({
      name: "get_latest_news",
      title: "أحدث أخبار سبق",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    });
  });

  it("returns text content for successful and bounded catalogue results", async () => {
    callTool.mockResolvedValue({ items: [{ title: "خبر منشور" }] });
    const response = await request({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_latest_news", arguments: {} } });
    const payload = await response.json();
    expect(payload.result).toEqual({ structuredContent: { items: [{ title: "خبر منشور" }] }, content: [{ type: "text", text: '{"items":[{"title":"خبر منشور"}]}' }], isError: false });
    expect(callTool).toHaveBeenCalledWith("get_latest_news", {});
  });

  it("supports ping and notifications without creating a session", async () => {
    const ping = await request({ jsonrpc: "2.0", id: 5, method: "ping" });
    expect(await ping.json()).toEqual({ jsonrpc: "2.0", id: 5, result: {} });
    const notification = await request({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notification.status).toBe(202);
    expect(await notification.text()).toBe("");
  });

  it("reports unsupported methods, protocol headers, and Accept headers correctly", async () => {
    const unknown = await request({ jsonrpc: "2.0", id: 6, method: "resources/list" });
    expect((await unknown.json()).error.code).toBe(-32601);

    const badVersion = await request({ jsonrpc: "2.0", id: 7, method: "ping" }, { "mcp-protocol-version": "2099-01-01" });
    expect(badVersion.status).toBe(400);

    const badAccept = await fetch(endpoint, { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 8, method: "ping" }) });
    expect(badAccept.status).toBe(200);
  });

  it("permits arbitrary origins and server-to-server requests", async () => {
    const rejected = await request({ jsonrpc: "2.0", id: 9, method: "ping" }, { origin: "https://evil.example" });
    expect(rejected.status).toBe(200);
    const nullOrigin = await request({ jsonrpc: "2.0", id: 10, method: "ping" }, { origin: "null" });
    expect(nullOrigin.status).toBe(200);
    const serverToServer = await request({ jsonrpc: "2.0", id: 11, method: "ping" });
    expect(serverToServer.status).toBe(200);
  });

  it("returns an event stream when that is the requested response type", async () => {
    const response = await request({ jsonrpc: "2.0", id: 12, method: "ping" }, { accept: "text/event-stream" });
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(await response.text()).toContain('data: {"jsonrpc":"2.0","id":12,"result":{}}');
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("uses the permitted GET fallback contract without opening an SSE stream", async () => {
    const response = await request(undefined, { accept: "text/event-stream" }, "GET");
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST, GET");
  });
});
