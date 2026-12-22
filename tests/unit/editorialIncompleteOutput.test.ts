import { beforeEach, describe, expect, it, vi } from "vitest";

// ردود Claude المقطوعة أو غير المطابقة للمخطط تصل بحالة 200: يجب ألا تصل ناقصة إلى المحرر.
const { create, gateway, openaiFallback } = vi.hoisted(() => {
  // قبل الاستيراد: عميل OpenAI يُنشأ عند تحميل الوحدة ويرفض غياب المفتاح (كما في CI).
  process.env.OPENAI_API_KEY ||= "test";
  return { create: vi.fn(), gateway: vi.fn(), openaiFallback: vi.fn() };
});

vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create }; } }));
vi.mock("../../server/ai/gateway", () => ({ aiGateway: { complete: gateway } }));
vi.mock("../../server/ai/gateway/usageLogger", () => ({ logUsage: vi.fn() }));
vi.mock("../../server/ai/gateway/configStore", () => ({ getModel: vi.fn(async () => undefined) }));
vi.mock("../../server/ai/gateway/trackedOpenAI", () => ({ trackedOpenAICompletion: openaiFallback }));

import { summarizeText, translateContent } from "../../server/ai-content-tools";
import { summarizeArticle } from "../../server/openai";
import { generateSeoMetadata } from "../../server/seo-generator";

const reply = (stop_reason: string, ...texts: string[]) => ({
  stop_reason,
  content: texts.map((text) => ({ type: "text", text })),
  usage: { input_tokens: 1, output_tokens: 1 },
});
const SEO = {
  metaTitle: "A sufficiently long SEO title for testing",
  metaDescription: "A sufficiently long SEO description for testing the incomplete output path.",
  keywords: ["sabq", "news", "test"],
  socialTitle: "Social title",
  socialDescription: "Social description",
  imageAltText: "News image",
};
const ARTICLE = { id: "1", title: "Title", content: "Body ".repeat(40) };

beforeEach(() => {
  create.mockReset();
  gateway.mockReset();
  openaiFallback.mockReset();
});

describe("incomplete Claude output in the editorial tools", () => {
  it.each(["max_tokens", "refusal"])("rejects a summary and a translation that stopped on %s", async (stop) => {
    create.mockResolvedValue(reply(stop, "نص مقطو"));
    await expect(summarizeText("نص الخبر", "ar")).rejects.toThrow();
    await expect(translateContent("نص الخبر", "ar", "en")).rejects.toThrow();
  });

  it("returns every text block of a complete translation, not just the first block", async () => {
    create.mockResolvedValue({
      ...reply("end_turn"),
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: "Part one. " }, { type: "text", text: "Part two." }],
    });
    expect((await translateContent("نص", "ar", "en")).translatedText).toBe("Part one. Part two.");
  });

  it("rejects a truncated article summary and keeps a complete one", async () => {
    gateway.mockResolvedValueOnce({ content: "موجز مقطو", truncated: true, provider: "anthropic", modelId: "m" });
    await expect(summarizeArticle("خبر أول")).rejects.toThrow();
    gateway.mockResolvedValueOnce({ content: "موجز كامل.", truncated: false, provider: "anthropic", modelId: "m" });
    expect(await summarizeArticle("خبر ثان")).toBe("موجز كامل.");
  });

  it("discards SEO output that failed its schema, even when it parses, and uses the fallback", async () => {
    create.mockResolvedValue(reply("schema_enforcement_failed", JSON.stringify({ ...SEO, metaTitle: "partial" })));
    openaiFallback.mockResolvedValue({ choices: [{ message: { content: JSON.stringify(SEO) }, finish_reason: "stop" }], usage: {} });
    const result = await generateSeoMetadata(ARTICLE, "en");
    expect(result.provider).toBe("openai");
    expect(result.content.metaTitle).toBe(SEO.metaTitle);
  });
});
