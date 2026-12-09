// طلبات البوتات تفضّل Claude في النصوص (2026-12-02) — botAiContext + البوابة.

import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { CircuitBreaker } from "../../server/ai/gateway/circuitBreaker";
import { AIGateway } from "../../server/ai/gateway/gateway";
import {
  botAiContextMiddleware,
  isBotAiRequest,
  preferClaudeFirst,
  runAsBotAiRequest,
} from "../../server/ai/gateway/botAiContext";
import type { ModelRef, ProviderAdapter, ResolvedFeatureConfig } from "../../server/ai/gateway/types";

const TERRA: ModelRef = { provider: "openai", modelId: "gpt-6.1-terra" };
const SONNET: ModelRef = { provider: "anthropic", modelId: "claude-sonnet-5-5" };
const FLASH: ModelRef = { provider: "gemini", modelId: "gemini-flash" };

function gatewayFor(primary: ModelRef, fallbackChain: ModelRef[]) {
  const calls: string[] = [];
  const cfg: ResolvedFeatureConfig = {
    featureKey: "editor-summarize",
    displayName: "موجز",
    category: "editorial",
    primary,
    fallbackChain,
    maxTokens: null,
    temperature: null,
    isEnabled: true,
    allowFailover: true,
    source: "code",
  };
  const adapter = (provider: ProviderAdapter["provider"]): ProviderAdapter => ({
    provider,
    isConfigured: () => true,
    complete: async (modelId) => {
      calls.push(`${provider}:${modelId}`);
      return { content: "ok", inputTokens: 1, outputTokens: 1, truncated: false };
    },
  });
  const adapters = new Map([adapter("openai"), adapter("anthropic"), adapter("gemini")].map((a) => [a.provider, a]));
  const gateway = new AIGateway({
    getFeatureConfig: async () => cfg,
    getModel: async (ref) => ({
      ...ref,
      displayName: ref.modelId,
      capabilities: ["complete"],
      pricingUnit: "tokens",
      costPer1MInput: 1,
      costPer1MOutput: 1,
      costPerUnit: 0,
      isActive: true,
    }),
    getAdapter: (p) => adapters.get(p),
    breaker: new CircuitBreaker(),
    logUsage: () => {},
    notifyIncident: () => {},
    retries: 0,
    timeoutMs: 5000,
  });
  return { gateway, calls };
}

describe("preferClaudeFirst", () => {
  it("moves the first Claude model ahead of OpenAI and keeps the rest in order", () => {
    expect(preferClaudeFirst([TERRA, SONNET, FLASH])).toEqual([SONNET, TERRA, FLASH]);
  });

  it("leaves chains that already start with Claude, or have no Claude, unchanged", () => {
    expect(preferClaudeFirst([SONNET, TERRA])).toEqual([SONNET, TERRA]);
    expect(preferClaudeFirst([TERRA, FLASH])).toEqual([TERRA, FLASH]);
    expect(preferClaudeFirst([FLASH, TERRA, SONNET])).toEqual([FLASH, TERRA, SONNET]);
  });
});

describe("gateway inside a bot request", () => {
  it("serves an OpenAI-first feature from Claude for bots only", async () => {
    const { gateway, calls } = gatewayFor(TERRA, [SONNET, FLASH]);

    const dashboard = await gateway.complete({ feature: "editor-summarize", prompt: "خبر" });
    const bot = await runAsBotAiRequest(() => gateway.complete({ feature: "editor-summarize", prompt: "خبر" }));

    expect(dashboard.provider).toBe("openai");
    expect(bot.provider).toBe("anthropic");
    expect(calls).toEqual(["openai:gpt-6.1-terra", "anthropic:claude-sonnet-5-5"]);
  });

  it("keeps an explicit model override even for bots", async () => {
    const { gateway } = gatewayFor(TERRA, [SONNET]);
    const res = await runAsBotAiRequest(() =>
      gateway.complete({ feature: "editor-summarize", prompt: "خبر", model: TERRA }),
    );
    expect(res.provider).toBe("openai");
  });

  it("carries the bot context into work started with setImmediate (opinion prep)", async () => {
    const seen = await runAsBotAiRequest(
      () => new Promise<boolean>((resolve) => setImmediate(() => resolve(isBotAiRequest()))),
    );
    expect(seen).toBe(true);
    expect(isBotAiRequest()).toBe(false);
  });
});

describe("botAiContextMiddleware", () => {
  it("marks /api/internal/bot-* requests only, across async handlers", async () => {
    const app = express();
    app.use(botAiContextMiddleware);
    app.get("*", async (_req, res) => {
      await new Promise((r) => setTimeout(r, 1));
      res.json({ bot: isBotAiRequest() });
    });
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const get = async (p: string) => (await (await fetch(base + p)).json()).bot;
      expect(await get("/api/internal/bot-drafts/me")).toBe(true);
      expect(await get("/api/internal/bot-desk/opinion/drafts")).toBe(true);
      expect(await get("/api/internal/title-checks")).toBe(false);
      expect(await get("/api/admin/articles")).toBe(false);
    } finally {
      server.close();
    }
  });
});
