import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ policy: vi.fn(), principal: vi.fn() }));
vi.mock("../../server/services/mcp/store", () => ({ loadMcpPolicy: state.policy }));
vi.mock("../../server/services/botPublisherTokenService", () => ({ principalForMcpBridgeRequest: state.principal }));
vi.mock("../../server/services/socialPublishing/botSocialLogic", () => ({ loadBotSocialTokens: () => [{ name: "nashr-x" }] }));
import { bridgeBotIdentity } from "../../server/services/mcp/botApiIdentity";
import { createBridgeIdentityMiddleware, issueBridgeNonce, MCP_BRIDGE_HEADER } from "../../server/services/mcp/bridge";

const app = express();
app.use(createBridgeIdentityMiddleware(async (id) => ({ id } as Express.User)));
app.get("/api/internal/:api", async (req, res) => {
  const api = req.params.api === "bot-social" ? "social" : "drafts";
  const result = api === "social" ? await bridgeBotIdentity(req, "social") : await bridgeBotIdentity(req, "drafts");
  res.status("code" in result ? 403 : 200).json(result);
});
const server = createServer(app);
let base: string;
beforeAll(async () => { await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
afterAll(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); });
beforeEach(() => { state.policy.mockReset(); state.principal.mockReset(); });
function call(path: string, valid = true) {
  const nonce = valid ? issueBridgeNonce({ userId: "bot-1", botName: "test", method: "GET", path, tokenId: "t1" }) : "invalid";
  return fetch(base + path, { headers: { [MCP_BRIDGE_HEADER]: nonce } });
}
describe("bot identities via verified MCP bridge", () => {
  it("never lends the shared nashr-sabq identity for drafts; social uses the human-set X identity", async () => {
    // حتى لو بقي مفتاح drafts قديم في السياسة، المسودات تعمل بحساب البوت نفسه.
    state.policy.mockResolvedValue({ enabled: true, bots: { "bot-1": { botApis: { drafts: "nashr-sabq", social: "nashr-x" } } } });
    state.principal.mockResolvedValue({ userId: "bot-1", capabilities: ["read"] });
    expect(await (await call("/api/internal/bot-drafts")).json()).toMatchObject({ identity: { name: "publisher-bot-1", personal: { userId: "bot-1" } } });
    expect(await (await call("/api/internal/bot-social")).json()).toEqual({ identity: { name: "nashr-x" } });
    state.policy.mockResolvedValue({ enabled: true, bots: { "bot-1": { botApis: { social: "unknown" } } } });
    const bad = await call("/api/internal/bot-social");
    expect(bad.status).toBe(403);
    expect(await bad.json()).toMatchObject({ code: "unknown_bot_identity" });
  });
  it("uses its own personal principal and requires a social mapping", async () => {
    state.policy.mockResolvedValue({ enabled: true, bots: { "bot-1": {} } });
    state.principal.mockResolvedValue({ userId: "bot-1", capabilities: ["read"] });
    expect(await (await call("/api/internal/bot-drafts")).json()).toMatchObject({ identity: { name: "publisher-bot-1", personal: { userId: "bot-1" } } });
    const missing = await call("/api/internal/bot-social");
    expect(missing.status).toBe(403);
    expect(await missing.json()).toMatchObject({ code: "not_configured_for_bot" });
  });
  it("rejects a forged bridge header before identity resolution", async () => {
    expect((await call("/api/internal/bot-drafts", false)).status).toBe(403);
    expect(state.policy).not.toHaveBeenCalled();
  });
});
