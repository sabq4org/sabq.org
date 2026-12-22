import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_FEATURES } from "../../server/ai/gateway/defaults";
import { CircuitBreaker } from "../../server/ai/gateway/circuitBreaker";
import { AIGateway } from "../../server/ai/gateway/gateway";
import { isRetiredOpenAIModel, openAIChatBody } from "../../server/ai/openaiModels";

const messages = [{ role: "user" as const, content: "س" }];

describe("retired OpenAI models", () => {
  it("rewrites the request into what gpt-6 accepts", () => {
    expect(openAIChatBody({ model: "gpt-4o-mini", messages, temperature: 0.7, top_p: 1, max_tokens: 300 })).toEqual({
      model: "gpt-6-luna", messages, max_completion_tokens: 300, reasoning_effort: "none",
    });
    expect(openAIChatBody({ model: "gpt-4o", messages, max_completion_tokens: 10 }).model).toBe("gpt-6.1-terra");
  });

  it("leaves other models untouched", () => {
    const body = { model: "gpt-5.1", messages, temperature: 0.2 };
    expect(openAIChatBody(body)).toBe(body);
  });

  it("no default feature routes to a retired model", () => {
    for (const f of DEFAULT_FEATURES) {
      for (const m of [f.primary, ...f.fallbackChain]) expect(isRetiredOpenAIModel(m.modelId), f.featureKey).toBe(false);
    }
  });

  it("the gateway replaces a retired model saved in old dashboard settings and never probes it", async () => {
    const calls: string[] = [];
    const gateway = new AIGateway({
      getFeatureConfig: async () => ({
        featureKey: "sports-names", displayName: "x", category: "x", isEnabled: true, allowFailover: true, source: "db",
        primary: { provider: "openai", modelId: "gpt-4o-mini" }, fallbackChain: [], maxTokens: null, temperature: null,
      }),
      getModel: async () => undefined,
      getAdapter: () => ({
        provider: "openai",
        isConfigured: () => true,
        complete: async (modelId) => {
          calls.push(modelId);
          return { content: "ok", inputTokens: 1, outputTokens: 1, truncated: false };
        },
      }),
      breaker: new CircuitBreaker(),
      logUsage: () => {},
      notifyIncident: () => {},
    });
    expect((await gateway.complete({ feature: "sports-names", prompt: "x" })).modelId).toBe("gpt-6-luna");
    await gateway.complete({ feature: "x", prompt: "x", model: { provider: "openai", modelId: "gpt-4o" } });
    expect(await gateway.probeModel({ provider: "openai", modelId: "gpt-4o" })).toMatchObject({ skipped: true });
    expect(calls).toEqual(["gpt-6-luna", "gpt-6.1-terra"]);
  });

  it("no server file requests a retired model by name", () => {
    const allowed = new Set(["server/ai/openaiModels.ts", "server/ai/gateway/defaults.ts"]);
    const offenders = readdirSync("server", { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".ts"))
      .map((f) => path.posix.join("server", f))
      .filter((f) => !allowed.has(f) && /["'`]gpt-4o(-mini)?["'`]/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
