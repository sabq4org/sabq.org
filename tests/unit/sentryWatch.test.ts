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
});
