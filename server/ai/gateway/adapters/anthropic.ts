// Anthropic adapter: text completion only.

import Anthropic from "@anthropic-ai/sdk";
import { AIGatewayError, type AdapterCompleteParams, type AdapterCompleteResult, type ProviderAdapter } from "../types";
import { claudeJsonOutput } from "../../claudeStructuredOutputs";
import { claudeRequestRules, isUnusableClaudeStop } from "../claudeModelRules";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    client = new Anthropic({
      apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
      baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
    });
  }
  return client;
}

// Anthropic requires max_tokens; features that care seed their own value.
const DEFAULT_MAX_TOKENS = 4096;

export const anthropicAdapter: ProviderAdapter = {
  provider: "anthropic",

  isConfigured(): boolean {
    return Boolean(process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY);
  },

  async complete(modelId: string, params: AdapterCompleteParams): Promise<AdapterCompleteResult> {
    // Anthropic takes system prompts as a top-level param, not a message role.
    const systemParts = params.messages.filter((m) => m.role === "system").map((m) => m.content);
    const systemText = systemParts.join("\n\n");
    const chat = params.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
    const rules = claudeRequestRules(modelId);
    // effort وformat يسكنان الحقل نفسه، فندمجهما بدل أن يمحو أحدهما الآخر.
    const outputConfig = {
      ...(rules.effort ? { effort: rules.effort } : {}),
      ...((params.jsonSchema ? claudeJsonOutput(params.jsonSchema).output_config : undefined) as object | undefined),
    };

    const response = await getClient().messages.create(
      {
        model: modelId,
        max_tokens: (params.maxTokens ?? DEFAULT_MAX_TOKENS) + (rules.thinkingHeadroomTokens ?? 0),
        ...(params.temperature !== undefined && rules.sendTemperature ? { temperature: params.temperature } : {}),
        ...(rules.thinking ? { thinking: rules.thinking } : {}),
        ...(systemParts.length
          ? {
              system: params.cacheSystemPrompt
                ? [{ type: "text", text: systemText, cache_control: { type: "ephemeral" } }]
                : systemText,
            }
          : {}),
        messages: chat.length ? chat : [{ role: "user", content: "" }],
        ...(Object.keys(outputConfig).length ? { output_config: outputConfig } : {}),
      } as Anthropic.MessageCreateParamsNonStreaming,
      { timeout: params.timeoutMs, signal: params.signal, maxRetries: 0 },
    );

    // رفض أمان (Sonnet 5.5 وما بعده) أو خرج لم يطابق المخطط (Sonnet 5.6): لا نص يصلح. نرمي خطأً قابلًا للانتقال
    // حتى تكمل البوابة على النموذج التالي في السلسلة بدل إعادة نص فارغ.
    if (isUnusableClaudeStop(response.stop_reason)) {
      throw new AIGatewayError(`anthropic/${modelId}: ${response.stop_reason}`, {
        code: "MODEL_ERROR",
        provider: "anthropic",
        modelId,
        retryable: false,
      });
    }

    // Collect every text block: on models where thinking is on by default the first
    // block is a thinking block, and reading content[0] alone returns "" silently.
    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");
    return {
      content: text,
      // input_tokens excludes cached prefix tokens; add them back so usage is the full
      // prompt size, and report them separately so cost prices each at its own rate.
      inputTokens:
        response.usage.input_tokens +
        (response.usage.cache_read_input_tokens ?? 0) +
        (response.usage.cache_creation_input_tokens ?? 0),
      cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
      outputTokens: response.usage.output_tokens,
      truncated: response.stop_reason === "max_tokens",
    };
  },
};
