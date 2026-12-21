import { beforeEach, describe, expect, it, vi } from "vitest";

const { anthropicCreate } = vi.hoisted(() => ({ anthropicCreate: vi.fn() }));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: anthropicCreate };
  },
}));

// editorGatewayText يستورد البوابة (ومعها قاعدة البيانات)؛ parseModelJson لا يحتاجها.
vi.mock("../../server/ai/gateway", () => ({ aiGateway: { complete: vi.fn() } }));

import { claudeRequestRules } from "../../server/ai/gateway/claudeModelRules";
import { anthropicAdapter } from "../../server/ai/gateway/adapters/anthropic";
import { parseModelJson } from "../../server/ai/editorGatewayText";
import { DEFAULT_FEATURES, getDefaultModel } from "../../server/ai/gateway/defaults";
import { isReasoningStyleModel, openaiReasoningEffort } from "../../server/ai/gateway/adapters/openai";

const MESSAGES = [
  { role: "system" as const, content: "تعليمات" },
  { role: "user" as const, content: "خبر" },
];

describe("claudeRequestRules", () => {
  it("keeps temperature and no thinking field for 4.x and older", () => {
    expect(claudeRequestRules("claude-sonnet-4-6")).toEqual({ sendTemperature: true });
    expect(claudeRequestRules("claude-haiku-4-5")).toEqual({ sendTemperature: true });
    expect(claudeRequestRules("claude-3-5-sonnet-20241022")).toEqual({ sendTemperature: true });
  });

  it("drops temperature and turns thinking off where the model allows it", () => {
    expect(claudeRequestRules("claude-haiku-5-5")).toEqual({ sendTemperature: false, thinking: { type: "disabled" } });
    expect(claudeRequestRules("claude-sonnet-5")).toEqual({ sendTemperature: false, thinking: { type: "disabled" } });
    expect(claudeRequestRules("claude-sonnet-5-5")).toEqual({ sendTemperature: false, thinking: { type: "between_tools" } });
  });

  it("lowers effort and adds token headroom for Sonnet 5.6, which rejects every thinking-off value", () => {
    expect(claudeRequestRules("claude-sonnet-5-6")).toEqual({
      sendTemperature: false,
      thinking: undefined,
      effort: "low",
      thinkingHeadroomTokens: 4000,
    });
  });

  it("sends no thinking field for always-thinking models", () => {
    expect(claudeRequestRules("claude-opus-5-5")).toEqual({ sendTemperature: false, thinking: undefined });
    expect(claudeRequestRules("claude-fable-5-1")).toEqual({ sendTemperature: false, thinking: undefined });
  });
});

describe("anthropic adapter on Claude 5.x", () => {
  beforeEach(() => {
    anthropicCreate.mockReset();
    anthropicCreate.mockResolvedValue({
      content: [{ type: "text", text: "ok" }],
      usage: { input_tokens: 10, output_tokens: 2 },
      stop_reason: "end_turn",
    });
  });

  it("omits temperature and sends the thinking rule for Sonnet 5.5", async () => {
    await anthropicAdapter.complete!("claude-sonnet-5-5", { messages: MESSAGES, temperature: 0.8, timeoutMs: 1000 });
    const body = anthropicCreate.mock.calls[0][0];
    expect(body.temperature).toBeUndefined();
    expect(body.thinking).toEqual({ type: "between_tools" });
  });

  it("sends effort and headroom, and no thinking or temperature, to Sonnet 5.6", async () => {
    await anthropicAdapter.complete!("claude-sonnet-5-6", { messages: MESSAGES, temperature: 0.8, maxTokens: 1024, timeoutMs: 1000 });
    const body = anthropicCreate.mock.calls[0][0];
    expect(body.temperature).toBeUndefined();
    expect(body.thinking).toBeUndefined();
    expect(body.output_config).toEqual({ effort: "low" });
    expect(body.max_tokens).toBe(5024);
  });

  it("keeps both effort and the JSON schema when structured outputs are on", async () => {
    vi.stubEnv("CLAUDE_STRUCTURED_OUTPUTS", "on");
    try {
      const schema = { type: "object" };
      await anthropicAdapter.complete!("claude-sonnet-5-6", { messages: MESSAGES, jsonSchema: schema, timeoutMs: 1000 });
      expect(anthropicCreate.mock.calls[0][0].output_config).toEqual({
        effort: "low",
        format: { type: "json_schema", schema },
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("leaves the caller's token cap and output_config alone on Sonnet 5.5", async () => {
    await anthropicAdapter.complete!("claude-sonnet-5-5", { messages: MESSAGES, maxTokens: 1024, timeoutMs: 1000 });
    const body = anthropicCreate.mock.calls[0][0];
    expect(body.max_tokens).toBe(1024);
    expect(body.output_config).toBeUndefined();
  });

  it("throws when the output never matched the schema", async () => {
    anthropicCreate.mockResolvedValue({
      content: [{ type: "text", text: '{"title":"نا' }],
      usage: { input_tokens: 10, output_tokens: 5 },
      stop_reason: "schema_enforcement_failed",
    });
    await expect(
      anthropicAdapter.complete!("claude-sonnet-5-6", { messages: MESSAGES, timeoutMs: 1000 }),
    ).rejects.toThrow(/schema_enforcement_failed/);
  });

  it("still sends temperature to Sonnet 4.6", async () => {
    await anthropicAdapter.complete!("claude-sonnet-4-6", { messages: MESSAGES, temperature: 0.8, timeoutMs: 1000 });
    const body = anthropicCreate.mock.calls[0][0];
    expect(body.temperature).toBe(0.8);
    expect(body.thinking).toBeUndefined();
  });

  it("throws on a refusal so the gateway moves to the fallback", async () => {
    anthropicCreate.mockResolvedValue({ content: [], usage: { input_tokens: 10, output_tokens: 0 }, stop_reason: "refusal" });
    await expect(
      anthropicAdapter.complete!("claude-sonnet-5-5", { messages: MESSAGES, timeoutMs: 1000 }),
    ).rejects.toThrow(/refusal/);
  });
});

describe("parseModelJson", () => {
  it("parses plain, fenced and prefixed JSON", () => {
    expect(parseModelJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseModelJson('```json\n{"titles":["عنوان"]}\n```')).toEqual({ titles: ["عنوان"] });
    expect(parseModelJson('إليك النتيجة:\n{"a":"ب"}')).toEqual({ a: "ب" });
  });

  it("throws when there is no JSON object", () => {
    expect(() => parseModelJson("لا يوجد")).toThrow();
  });
});

describe("Claude-first editorial defaults", () => {
  // 2026-12-02: التحرير العميق والعناوين والتدقيق تبقى على Claude.
  it.each(["editor-headlines", "proofread", "irab"])(
    "%s starts on Claude with a GPT fallback",
    (key) => {
      const cfg = DEFAULT_FEATURES.find((f) => f.featureKey === key);
      expect(cfg?.primary.provider).toBe("anthropic");
      expect(cfg?.fallbackChain.some((f) => f.provider === "openai")).toBe(true);
    },
  );
});

describe("editorial features on Sonnet 5.6 (2026-12-21)", () => {
  it("keeps headlines on Sonnet 5.5 (5.6 doubled their latency and cost)", () => {
    expect(DEFAULT_FEATURES.find((f) => f.featureKey === "editor-headlines")?.primary.modelId).toBe("claude-sonnet-5-5");
  });

  it.each(["proofread", "irab", "opinion-writer-ideas", "opinion-writer-coach", "opinion-writer-first-reader"])(
    "%s starts on Sonnet 5.6 and the model is priced",
    (key) => {
      expect(DEFAULT_FEATURES.find((f) => f.featureKey === key)?.primary.modelId).toBe("claude-sonnet-5-6");
      expect(getDefaultModel("anthropic", "claude-sonnet-5-6")?.costPer1MOutput).toBe(10);
    },
  );
});

describe("Claude offload to OpenAI (2026-12-02)", () => {
  it.each([
    "editor-summarize", "editor-seo-analysis", "editor-smart-content", "en-translate", "ur-translate",
    "opinion-desk-prepare", "opinion-writer-style-profile", "duty-monthly-report",
    "infographic-ai", "en-auto-translate-select", "image-scene-brief",
    "article-classification", "comment-moderation", "reply-polish",
  ])("%s starts on a gpt-6 model with Claude as the first fallback", (key) => {
    const cfg = DEFAULT_FEATURES.find((f) => f.featureKey === key);
    expect(cfg?.primary.provider).toBe("openai");
    expect(cfg?.primary.modelId).toMatch(/^gpt-6/);
    expect(cfg?.fallbackChain[0]?.provider).toBe("anthropic");
  });

  it("never routes offloaded features to models OpenAI is shutting down", () => {
    for (const f of DEFAULT_FEATURES) {
      if (f.primary.modelId.startsWith("gpt-6")) {
        expect(["gpt-4o-mini", "gpt-4o", "gpt-5.1"]).not.toContain(f.fallbackChain[0]?.modelId);
      }
    }
  });

  it("moves the audio bulletin script back to Claude with OpenAI as fallback (2026-12-03)", () => {
    const cfg = DEFAULT_FEATURES.find((f) => f.featureKey === "audio-bulletin-script");
    expect(cfg?.primary.provider).toBe("anthropic");
    expect(cfg?.fallbackChain[0]?.modelId).toBe("gpt-6.1-terra");
  });

  it("keeps deep editing and headlines on Claude", () => {
    expect(DEFAULT_FEATURES.find((f) => f.featureKey === "editorial-edit")?.primary.provider).toBe("anthropic");
    expect(DEFAULT_FEATURES.find((f) => f.featureKey === "editor-headlines")?.primary.provider).toBe("anthropic");
  });

  it("prices every gpt-6 model it routes to", () => {
    for (const id of ["gpt-6.1-terra", "gpt-6-luna"]) {
      expect(getDefaultModel("openai", id)?.costPer1MOutput).toBeGreaterThan(0);
    }
  });

  it("gpt-6 requests use max_completion_tokens, no temperature, and reasoning off", () => {
    expect(isReasoningStyleModel("gpt-6.1-terra")).toBe(true);
    expect(isReasoningStyleModel("gpt-6-luna")).toBe(true);
    expect(isReasoningStyleModel("gpt-4o-mini")).toBe(false);
    expect(openaiReasoningEffort("gpt-6-luna")).toBe("none");
    expect(openaiReasoningEffort("gpt-5.1")).toBeUndefined();
  });
});
