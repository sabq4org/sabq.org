import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/ai/gateway", () => ({ aiGateway: {} }));
vi.mock("../../server/storage", () => ({ storage: {} }));
vi.mock("../../server/services/staffSystemHealthService", () => ({ listStaffHealthModels: vi.fn(), listStaffHealthBudgets: vi.fn() }));
import { computeNextRunAt, deriveAgentState, parseRouterDecision, agentSlugBase } from "@shared/agentStudio";
import { friendlyRunError } from "../../server/services/agentStudio";
import { findSpendSpikes, formatCommentQueue, formatModelsHealth, formatSpend } from "../../server/services/agentStudio/capabilities";

describe("deriveAgentState", () => {
  const base = { status: "active" as const, consecutiveFailures: 0, hasRunningRun: false, lastRunStatus: null, lastRunAttention: false };
  it("idle by default", () => expect(deriveAgentState(base)).toBe("idle"));
  it("running wins over everything", () => expect(deriveAgentState({ ...base, hasRunningRun: true, consecutiveFailures: 5 })).toBe("running"));
  it("error after 3 failures even when paused", () => expect(deriveAgentState({ ...base, status: "paused", consecutiveFailures: 3 })).toBe("error"));
  it("paused", () => expect(deriveAgentState({ ...base, status: "paused" })).toBe("paused"));
  it("last run failed = error", () => expect(deriveAgentState({ ...base, lastRunStatus: "failed" })).toBe("error"));
  it("attention = waiting", () => expect(deriveAgentState({ ...base, lastRunStatus: "succeeded", lastRunAttention: true })).toBe("waiting"));
});

describe("computeNextRunAt", () => {
  const from = new Date("2026-11-29T10:17:00Z"); // 13:17 Riyadh
  it("manual = null", () => expect(computeNextRunAt("manual", from)).toBeNull());
  it("m30", () => expect(computeNextRunAt("m30", from)?.toISOString()).toBe("2026-11-29T10:30:00.000Z"));
  it("h1", () => expect(computeNextRunAt("h1", from)?.toISOString()).toBe("2026-11-29T11:00:00.000Z"));
  it("h3 on Riyadh boundaries (15:00 Riyadh)", () => expect(computeNextRunAt("h3", from)?.toISOString()).toBe("2026-11-29T12:00:00.000Z"));
  it("daily 9:00 Riyadh tomorrow when past", () => expect(computeNextRunAt("daily", from)?.toISOString()).toBe("2026-11-30T06:00:00.000Z"));
  it("daily 9:00 Riyadh today when before", () =>
    expect(computeNextRunAt("daily", new Date("2026-11-29T03:00:00Z"))?.toISOString()).toBe("2026-11-29T06:00:00.000Z"));
});

describe("parseRouterDecision", () => {
  const allowed = ["ai_ops.models_health"];
  it("accepts a run on an allowed capability", () => {
    expect(parseRouterDecision('{"action":"run","capability":"ai_ops.models_health","reply":"حاضر"}', allowed)).toEqual({
      action: "run", capability: "ai_ops.models_health", reply: "حاضر",
    });
  });
  it("never runs a capability outside the bot's list", () => {
    expect(parseRouterDecision('{"action":"run","capability":"comments.queue_digest","reply":"تم"}', allowed)).toEqual({ action: "answer", reply: "تم" });
  });
  it("extracts JSON wrapped in text", () => {
    expect(parseRouterDecision('ok: {"action":"answer","reply":"أهلًا"} done', allowed)).toEqual({ action: "answer", reply: "أهلًا" });
  });
  it("broken JSON falls back to text, not a run", () => {
    const d = parseRouterDecision('{"action":"run", oops', allowed);
    expect(d.action).toBe("answer");
  });
  it("empty reply gets a polite fallback", () => {
    expect(parseRouterDecision("", allowed).reply.length).toBeGreaterThan(0);
  });
});

describe("agentSlugBase", () => {
  it("arabic name falls back to bot", () => expect(agentSlugBase("مراقب النماذج")).toBe("bot"));
  it("latin name is slugged", () => expect(agentSlugBase("Spend Watch!")).toBe("spend-watch"));
});

describe("capability formatters", () => {
  it("models health: all good", () => {
    const c = formatModelsHealth([{ status: "up" } as never, { status: "up" } as never], []);
    expect(c.attention).toBe(false);
    expect(c.lines[0]).toContain("2 من 2");
  });
  it("models health: down model and hot budget need attention", () => {
    const c = formatModelsHealth(
      [{ status: "down", providerLabel: "OpenAI", modelId: "gpt-x", lastError: { code: "429" } } as never],
      [{ label: "شهري", spentUsd: 90, limitUsd: 100, percent: 90 } as never],
    );
    expect(c.attention).toBe(true);
    expect(c.lines.join("\n")).toContain("429");
    expect(c.lines.join("\n")).toContain("90%");
  });
  it("spend spikes ignore crumbs and need 2x the average", () => {
    const rows = [
      { featureKey: "a", todayUsd: 0.5, avgDailyUsd: 0.01 },
      { featureKey: "b", todayUsd: 3, avgDailyUsd: 1 },
      { featureKey: "c", todayUsd: 3, avgDailyUsd: 2 },
    ];
    expect(findSpendSpikes(rows).map((r) => r.featureKey)).toEqual(["b"]);
    expect(formatSpend(rows, 10).attention).toBe(true);
    expect(formatSpend([{ featureKey: "c", todayUsd: 1, avgDailyUsd: 2 }], 10).attention).toBe(false);
  });
  it("comment queue flags old pending items", () => {
    const base = { pending: 3, flagged: 0, oldestPendingMinutes: 20, last24h: 10, approved24h: 6, rejected24h: 1 };
    expect(formatCommentQueue(base).attention).toBe(false);
    expect(formatCommentQueue({ ...base, oldestPendingMinutes: 180 }).lines.join("\n")).toContain("3 ساعة");
    expect(formatCommentQueue({ ...base, flagged: 1 }).attention).toBe(true);
  });
});

describe("friendlyRunError", () => {
  it("hides raw SQL", () => expect(friendlyRunError('Failed query: select "status" from "comments"')).not.toContain("select"));
  it("keeps our Arabic timeout text", () => expect(friendlyRunError("انتهت مهلة التشغيل (30 ثانية)")).toBe("انتهت مهلة التشغيل (30 ثانية)"));
  it("maps connection errors", () => expect(friendlyRunError("connect ECONNREFUSED 127.0.0.1")).toBe("تعذر الاتصال بالنظام المطلوب"));
});
