import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/ai/gateway", () => ({ aiGateway: { complete: vi.fn() } }));
vi.mock("../../server/services/connectors/agentBridge", () => ({ connectorForScheduledTask: vi.fn() }));
vi.mock("../../server/services/agentStudio/chatTools", () => ({ serializeToolResult: (x: unknown) => JSON.stringify(x) }));

import { computeNextRunAt, getCapability } from "../../shared/agentStudio";
import { formatSentryWatch, parseSentryVerdict } from "../../server/services/agentStudio/sentryWatch";

describe("h12 schedule (8:00 و20:00 بتوقيت الرياض)", () => {
  it("before 8:00 Riyadh → 8:00 same day", () => {
    // 03:00Z = 06:00 Riyadh
    expect(computeNextRunAt("h12", new Date("2026-12-16T03:00:00Z"))?.toISOString()).toBe("2026-12-16T05:00:00.000Z");
  });
  it("between 8:00 and 20:00 → 20:00", () => {
    expect(computeNextRunAt("h12", new Date("2026-12-16T06:15:00Z"))?.toISOString()).toBe("2026-12-16T17:00:00.000Z");
  });
  it("after 20:00 → 8:00 next day", () => {
    expect(computeNextRunAt("h12", new Date("2026-12-16T18:00:00Z"))?.toISOString()).toBe("2026-12-17T05:00:00.000Z");
  });
  it("exactly at a slot moves to the next one", () => {
    expect(computeNextRunAt("h12", new Date("2026-12-16T05:00:00Z"))?.toISOString()).toBe("2026-12-16T17:00:00.000Z");
  });
});

describe("Sentry watch capability", () => {
  it("is in the catalog with h12, alerts and a longer timeout", () => {
    const cap = getCapability("ops.sentry_watch");
    expect(cap?.defaultSchedule).toBe("h12");
    expect(cap?.alertOnAttention).toBe(true);
    expect(cap?.timeoutMs).toBeGreaterThan(30_000);
  });

  it("parses a verdict from an answer step", () => {
    const raw = JSON.stringify({
      action: "answer",
      reply: "x",
      verdict: { alert: true, summary: "خطأ جديد يتكرر", totalIssues: 12, items: [{ title: "503 على /api/sports/today", events: "249", why: "جديد", cause: "مهلة المصدر" }] },
    });
    const v = parseSentryVerdict(raw);
    expect(v?.alert).toBe(true);
    expect(v?.items[0].events).toBe(249);
  });

  it("rejects an answer without a valid verdict", () => {
    expect(parseSentryVerdict('{"action":"answer","reply":"تمام"}')).toBeNull();
    expect(parseSentryVerdict("not json")).toBeNull();
  });

  it("tolerates long text, string booleans, bad items and more than 5 items", () => {
    const items = [{ title: "" }, ...Array.from({ length: 7 }, (_, i) => ({ title: `خطأ ${i}`, events: "1,200", why: null }))];
    const v = parseSentryVerdict(JSON.stringify({ action: "answer", reply: "x", verdict: { alert: "true", summary: "س".repeat(500), items, totalIssues: "null" } }));
    expect(v?.alert).toBe(true);
    expect(v?.summary.length).toBe(300);
    expect(v?.items).toHaveLength(5);
    expect(v?.items[0].events).toBe(1200);
    expect(v?.totalIssues).toBeNull();
  });

  it("falls back to reply when summary is missing", () => {
    expect(parseSentryVerdict('{"action":"answer","reply":"هادئ","verdict":{"alert":false}}')?.summary).toBe("هادئ");
  });

  it("quiet card when nothing stands out", () => {
    const card = formatSentryWatch({ alert: false, summary: "لا جديد", items: [], totalIssues: 7 }, "Sentry");
    expect(card.attention).toBe(false);
    expect(card.callout).toBeNull();
    expect(card.lines[0]).toContain("لا قفزات");
  });

  it("attention card lists items with counts and cause", () => {
    const card = formatSentryWatch(
      { alert: true, summary: "قفزة", items: [{ title: "503 seo-bundle", events: 1249, why: "يتصاعد", cause: "مهلة" }], totalIssues: null },
      "Sentry",
    );
    expect(card.attention).toBe(true);
    expect(card.lines[0]).toContain("1,249 مرة");
    expect(card.lines[0]).toContain("السبب المرجّح: مهلة");
    expect(card.callout?.text).toBe("503 seo-bundle");
  });
});

describe("runSentryWatch loop", () => {
  const agent = { id: "a1", slug: "server-bot", name: "مراقب الخادم", createdBy: "u1", modelProvider: "anthropic", modelId: "claude-haiku-5-5" } as never;

  it("asks for setup when no Sentry connector is allowed", async () => {
    const { connectorForScheduledTask } = await import("../../server/services/connectors/agentBridge");
    vi.mocked(connectorForScheduledTask).mockResolvedValueOnce(null);
    const { runSentryWatch } = await import("../../server/services/agentStudio/sentryWatch");
    const r = await runSentryWatch(agent);
    expect(r.card.attention).toBe(true);
    expect(r.card.lines[0]).toContain("الموصلات");
  });

  it("names missing tools", async () => {
    const { connectorForScheduledTask } = await import("../../server/services/connectors/agentBridge");
    vi.mocked(connectorForScheduledTask).mockResolvedValueOnce({ row: { slug: "sentry", name: "Sentry" }, tools: [], blocked: [] } as never);
    const { runSentryWatch } = await import("../../server/services/agentStudio/sentryWatch");
    const r = await runSentryWatch(agent);
    expect(r.card.lines[0]).toContain("search_issues");
  });

  it("calls tools then returns the verdict card with cost", async () => {
    const { z } = await import("zod");
    const run = vi.fn(async () => "ok");
    const mk = (name: string) => ({ name: `cx_sentry__${name}`, description: name, argsHint: "{}", labelAr: name, permissions: [], args: z.record(z.string(), z.unknown()), run });
    const { connectorForScheduledTask } = await import("../../server/services/connectors/agentBridge");
    vi.mocked(connectorForScheduledTask).mockResolvedValueOnce({ row: { slug: "sentry", name: "Sentry" }, tools: [mk("find_organizations"), mk("search_issues")], blocked: [] } as never);
    const { aiGateway } = await import("../../server/ai/gateway");
    const reply = (content: string) => ({ content, truncated: false, usage: { inputTokens: 10, outputTokens: 5 }, estimatedCostUsd: 0.001, modelId: "claude-haiku-5-5" });
    vi.mocked(aiGateway.complete)
      .mockResolvedValueOnce(reply('{"action":"tool","tool":"cx_sentry__find_organizations","args":{}}') as never)
      .mockResolvedValueOnce(reply('{"action":"tool","tool":"cx_sentry__search_issues","args":{"organizationSlug":"sabq"}}') as never)
      .mockResolvedValueOnce(reply('{"action":"answer","reply":"x","verdict":{"alert":false,"summary":"هادئ","items":[]}}') as never);
    const { runSentryWatch } = await import("../../server/services/agentStudio/sentryWatch");
    const r = await runSentryWatch(agent);
    expect(run).toHaveBeenCalledTimes(2);
    expect(r.card.attention).toBe(false);
    expect(r.tokensIn).toBe(30);
    expect(r.costUsd).toBeCloseTo(0.003);
  });

  const setup = async () => {
    const { z } = await import("zod");
    const run = vi.fn(async () => "ok");
    const mk = (name: string) => ({ name: `cx_sentry__${name}`, description: name, argsHint: "{}", labelAr: name, permissions: [], args: z.record(z.string(), z.unknown()), run });
    const { connectorForScheduledTask } = await import("../../server/services/connectors/agentBridge");
    vi.mocked(connectorForScheduledTask).mockResolvedValueOnce({ row: { slug: "sentry", name: "Sentry" }, tools: [mk("find_organizations"), mk("search_issues")], blocked: [] } as never);
    const { aiGateway } = await import("../../server/ai/gateway");
    vi.mocked(aiGateway.complete).mockReset();
    return { run, complete: vi.mocked(aiGateway.complete) };
  };
  const reply = (content: string, truncated = false) => ({ content, truncated, usage: { inputTokens: 10, outputTokens: 5 }, estimatedCostUsd: 0.001, modelId: "claude-haiku-5-5" });

  it("accepts a bare Sentry tool name", async () => {
    const { run, complete } = await setup();
    complete
      .mockResolvedValueOnce(reply('{"action":"tool","tool":"search_issues","args":{}}') as never)
      .mockResolvedValueOnce(reply('{"action":"answer","reply":"x","verdict":{"alert":false,"summary":"هادئ"}}') as never);
    const { runSentryWatch } = await import("../../server/services/agentStudio/sentryWatch");
    const r = await runSentryWatch(agent);
    expect(run).toHaveBeenCalledTimes(1);
    expect(r.card.summaryAr).toBe("هادئ");
  });

  it("asks again after a reply without a verdict instead of failing", async () => {
    const { complete } = await setup();
    complete
      .mockResolvedValueOnce(reply("لا أخطاء مهمة") as never)
      .mockResolvedValueOnce(reply("", true) as never)
      .mockResolvedValueOnce(reply('{"action":"answer","reply":"x","verdict":{"alert":false,"summary":"هادئ"}}') as never);
    const { runSentryWatch } = await import("../../server/services/agentStudio/sentryWatch");
    const r = await runSentryWatch(agent);
    expect(r.card.summaryAr).toBe("هادئ");
    expect(r.tokensIn).toBe(30);
    const lastCall = complete.mock.calls[2][0] as { messages: Array<{ content: string }> };
    expect(lastCall.messages.at(-1)?.content).toContain("انقطع");
  });

  it("fails after two bad repairs", async () => {
    const { complete } = await setup();
    complete.mockResolvedValue(reply("نص فقط") as never);
    const { runSentryWatch } = await import("../../server/services/agentStudio/sentryWatch");
    await expect(runSentryWatch(agent)).rejects.toThrow("حكمًا صالحًا");
    expect(complete).toHaveBeenCalledTimes(3);
  });
});
