import { beforeEach, describe, expect, it, vi } from "vitest";

const complete = vi.hoisted(() => vi.fn());
vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/ai/gateway", () => ({ aiGateway: { complete } }));
vi.mock("../../server/memoryCache", () => ({ memoryCache: { get: vi.fn(), set: vi.fn() } }));

import { coachWriterIdea } from "../../server/services/opinionAuthorWorkspaceService";

describe("coachWriterIdea JSON handling", () => {
  beforeEach(() => complete.mockReset());

  it("retries once when an Arabic JSON response is truncated", async () => {
    complete
      .mockResolvedValueOnce({ content: '{"reflection":"هذه فكرة عربية مبتورة' })
      .mockResolvedValueOnce({ content: JSON.stringify({
        reflection: "فكرة عربية مكتملة",
        questions: ["ما السؤال؟"],
        thesisOptions: ["خيار"],
        outline: ["مقدمة"],
        counterpoint: "رأي آخر",
        sourcesToSeek: ["مصدر رسمي"],
        cautions: ["تحقق من الأرقام"],
      }) });

    const result = await coachWriterIdea("writer-1", "فكرة عربية عن أثر التقنية في التعليم");

    expect(result).toMatchObject({ reflection: "فكرة عربية مكتملة" });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[0][0].timeoutMs).toBeGreaterThan(0);
    // حد 1400 القديم بتر الردود الفعلية؛ المحاولتان بالسقف الأوسع نفسه.
    expect(complete.mock.calls.map(([req]) => req.options.maxTokens)).toEqual([4000, 4000]);
  });

  it("does not return a partial or fabricated result after the repair fails", async () => {
    complete
      .mockResolvedValueOnce({ content: '{"reflection":"إجابة عربية مبتورة' })
      .mockResolvedValueOnce({ content: '{"reflection":"ما زالت مبتورة' });

    await expect(coachWriterIdea("writer-1", "فكرة عربية عن أثر التقنية في التعليم"))
      .rejects.toThrow(SyntaxError);
    expect(complete).toHaveBeenCalledTimes(2);
  });
});
