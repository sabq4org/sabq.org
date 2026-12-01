import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {}, getDatabaseStatus: vi.fn() }));
vi.mock("../../server/rbac", () => ({ getUserPermissions: vi.fn(), getEffectiveUserPermissions: vi.fn(), logActivity: vi.fn() }));
vi.mock("../../server/memoryCache", () => ({ memoryCache: { invalidatePattern: vi.fn() } }));
vi.mock("../../server/services/commentLoyalty", () => ({ syncCommentPoints: vi.fn() }));
vi.mock("../../server/services/userAdminService", () => ({
  UserAdminError: class extends Error {},
  getUserProfile: vi.fn(),
  listUsers: vi.fn(),
  loadActor: vi.fn(),
  saveUser: vi.fn(),
}));
vi.mock("../../server/leaderElection", () => ({ isLeader: () => true }));
vi.mock("../../server/utils/runtimeDiagnostics", () => ({ runtimeSnapshot: vi.fn() }));
vi.mock("../../server/ai/gateway", () => ({ aiGateway: {} }));
vi.mock("../../server/storage", () => ({ storage: {} }));
vi.mock("../../server/services/staffSystemHealthService", () => ({ listStaffHealthModels: vi.fn(), listStaffHealthBudgets: vi.fn() }));
import {
  AGENT_CAPABILITIES,
  AGENT_ACTION_TTL_MS,
  computeNextRunAt,
  deriveAgentState,
  effectiveActionStatus,
  estimateMonthlyCostUsd,
  isOverBudget,
  isOverDailyLimit,
  parseAgentStep,
  agentSlugBase,
  riyadhDayStartUtc,
  riyadhMonthStartUtc,
} from "@shared/agentStudio";
import { friendlyRunError } from "../../server/services/agentStudio";
import {
  CAPABILITY_HANDLERS,
  findSpendSpikes,
  formatCommentQueue,
  formatDrafts,
  formatEngagement,
  formatModelsHealth,
  formatSpend,
  formatSystemHealth,
} from "../../server/services/agentStudio/capabilities";
import { CHAT_TOOLS, serializeToolResult, toolsForPermissions } from "../../server/services/agentStudio/chatTools";
import { CHAT_ACTIONS, actionsForPermissions, getChatAction, matchRole, slugFromEnglish } from "../../server/services/agentStudio/actions";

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

describe("parseAgentStep", () => {
  const allowed = ["comments_list"];
  it("accepts a tool call with args", () => {
    expect(parseAgentStep('{"action":"tool","tool":"comments_list","args":{"status":"pending","limit":1},"reply":"أبحث"}', allowed)).toEqual({
      type: "tool", tool: "comments_list", args: { status: "pending", limit: 1 }, note: "أبحث",
    });
  });
  it("never calls a tool outside the allowed list", () => {
    const d = parseAgentStep('{"action":"tool","tool":"articles_search","args":{}}', allowed);
    expect(d.type).toBe("answer");
  });
  it("array args become empty object", () => {
    const d = parseAgentStep('{"action":"tool","tool":"comments_list","args":[1,2]}', allowed);
    expect(d).toMatchObject({ type: "tool", args: {} });
  });
  it("extracts JSON wrapped in text", () => {
    expect(parseAgentStep('ok: {"action":"answer","reply":"أهلًا"} done', allowed)).toEqual({ type: "answer", reply: "أهلًا" });
  });
  it("broken JSON falls back to text, never a tool call", () => {
    expect(parseAgentStep('{"action":"tool", oops', allowed).type).toBe("answer");
  });
  it("plain text is an answer", () => {
    expect(parseAgentStep("أقدم تعليق منذ 318 يومًا", allowed)).toEqual({ type: "answer", reply: "أقدم تعليق منذ 318 يومًا" });
  });
  it("empty reply gets a polite fallback", () => {
    const d = parseAgentStep("", allowed);
    expect(d.type === "answer" && d.reply.length > 0).toBe(true);
  });
});

describe("chat tools", () => {
  it("names are unique and every capability tool has a handler", () => {
    const names = CHAT_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const c of AGENT_CAPABILITIES) expect(CAPABILITY_HANDLERS[c.key]).toBeTypeOf("function");
  });
  it("wildcard sees every tool; no permission sees none", () => {
    expect(toolsForPermissions(["*"]).length).toBe(CHAT_TOOLS.length);
    expect(toolsForPermissions([])).toEqual([]);
  });
  it("comments moderator sees comment tools only", () => {
    const names = toolsForPermissions(["comments.view"]).map((t) => t.name);
    expect(names).toContain("comments_list");
    expect(names).not.toContain("articles_search");
    expect(names).not.toContain("ai_spend_today");
  });
  it("comments_list args clamp and default", () => {
    const t = CHAT_TOOLS.find((x) => x.name === "comments_list")!;
    expect(t.args.parse({})).toMatchObject({ status: "pending", order: "oldest", limit: 5 });
    expect(t.args.safeParse({ limit: 500 }).success).toBe(false);
    expect(t.args.safeParse({ status: "deleted" }).success).toBe(false);
  });
  it("tool results are capped", () => {
    const out = serializeToolResult({ x: "a".repeat(10_000) }, 100);
    expect(out.length).toBeLessThan(120);
  });
});

describe("limits and cost", () => {
  it("budget: null = no cap", () => {
    expect(isOverBudget(100, null)).toBe(false);
    expect(isOverBudget(5, 5)).toBe(true);
    expect(isOverBudget(4.99, 5)).toBe(false);
  });
  it("daily limit", () => {
    expect(isOverDailyLimit(100, 100)).toBe(true);
    expect(isOverDailyLimit(99, 100)).toBe(false);
    expect(isOverDailyLimit(10_000, null)).toBe(false);
  });
  it("Riyadh day and month starts", () => {
    const now = new Date("2026-11-30T22:30:00Z"); // 01:30 Dec 1 Riyadh
    expect(riyadhDayStartUtc(now).toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(riyadhMonthStartUtc(now).toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(riyadhMonthStartUtc(new Date("2026-11-29T10:00:00Z")).toISOString()).toBe("2026-10-31T21:00:00.000Z");
  });
  it("monthly estimate: free tasks cost nothing, chat by actual average", () => {
    expect(estimateMonthlyCostUsd({ tasks: [{ capabilityKey: "ai_ops.models_health", schedule: "m30" }], chatCostPerMessageUsd: 0.003, chatMessagesPerDay: 10 })).toEqual({
      tasksUsd: 0, chatUsd: 0.9, totalUsd: 0.9,
    });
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
  it("spend card shows a metrics grid with Arabic feature names", () => {
    const card = formatSpend(
      [
        { featureKey: "editorial-edit", todayUsd: 3.26, avgDailyUsd: 4 },
        { featureKey: "unknown-x", todayUsd: 1.13, avgDailyUsd: 2 },
      ],
      18,
    );
    expect(card.metrics?.map((m) => m.label)).toEqual(["اليوم حتى الآن", "المعدل اليومي (7 أيام)", "من المعدل", "قفزات"]);
    expect(card.metrics?.[0]).toMatchObject({ value: "4.39", unit: "$" });
    expect(card.metrics?.[2]).toMatchObject({ value: "73", unit: "%" });
    expect(card.note).toBe("الأعلى اليوم: التحرير بأسلوب سبق 3.26$ · unknown-x 1.13$");
    expect(card.callout).toBeNull();
  });
  it("comment queue flags old pending items", () => {
    const base = { pending: 3, flagged: 0, oldestPendingMinutes: 20, last24h: 10, approved24h: 6, rejected24h: 1 };
    expect(formatCommentQueue(base).attention).toBe(false);
    expect(formatCommentQueue({ ...base, oldestPendingMinutes: 180 }).lines.join("\n")).toContain("3 ساعة");
    expect(formatCommentQueue({ ...base, flagged: 1 }).attention).toBe(true);
  });
  it("comment queue shows days for very old items", () => {
    const base = { pending: 954, flagged: 1, oldestPendingMinutes: 7628 * 60, last24h: 50, approved24h: 40, rejected24h: 3 };
    expect(formatCommentQueue(base).lines.join("\n")).toContain("318 يومًا");
  });
  it("drafts: overdue scheduled needs attention", () => {
    const base = { pendingReview: 2, needsChanges: 1, oldestPendingMinutes: 30, scheduledNext24h: [], overdueScheduled: [], published24h: 120 };
    expect(formatDrafts(base).attention).toBe(false);
    const late = formatDrafts({ ...base, overdueScheduled: [{ title: "خبر عالق", minutesLate: 45 }] });
    expect(late.attention).toBe(true);
    expect(late.summaryAr).toContain("فات موعد");
    expect(formatDrafts({ ...base, oldestPendingMinutes: 200 }).attention).toBe(true);
  });
  it("engagement: drop vs normal", () => {
    const base = { published24h: 100, avgPublishedPerDay: 110, comments24h: 50, avgCommentsPerDay: 60, top: [{ title: "خبر", views: 1200, comments: 3 }] };
    expect(formatEngagement(base).attention).toBe(false);
    expect(formatEngagement(base).lines.join("\n")).toContain("1,200");
    expect(formatEngagement({ ...base, published24h: 40 }).attention).toBe(true);
    expect(formatEngagement({ ...base, avgCommentsPerDay: 5, comments24h: 0 }).attention).toBe(false);
  });
  it("system health thresholds", () => {
    const ok = { dbConnected: true, dbProbeMs: 12, poolWaiting: 0, poolTotal: 10, rssMb: 900, maxLoopLagMs: 40, uptimeS: 7200, leader: true, failedBotRunsToday: 0 };
    expect(formatSystemHealth(ok).attention).toBe(false);
    expect(formatSystemHealth({ ...ok, dbConnected: false }).summaryAr).toContain("غير متصلة");
    expect(formatSystemHealth({ ...ok, rssMb: 2100 }).attention).toBe(true);
    expect(formatSystemHealth({ ...ok, poolWaiting: 8 }).attention).toBe(true);
    const many = formatSystemHealth({ ...ok, dbConnected: false, rssMb: 2100, poolWaiting: 8, maxLoopLagMs: 2000, failedBotRunsToday: 3 });
    // التحذيرات والتعثرات أولًا حتى لا يقتطعها حدّ الأسطر في التطبيق.
    expect(many.lines.slice(0, 5).every((l) => l.startsWith("تنبيه:") || l.startsWith("تشغيلات بوتات"))).toBe(true);
    expect(many.lines[4]).toBe("تشغيلات بوتات تعثرت اليوم: 3");
  });
  it("V2: health/comments/drafts cards carry a 2x2 metric grid", () => {
    const ok = { dbConnected: true, dbProbeMs: 2, poolWaiting: 0, poolTotal: 17, rssMb: 2104, maxLoopLagMs: 8, uptimeS: 7200, leader: true, failedBotRunsToday: 0 };
    const h = formatSystemHealth(ok);
    expect(h.metrics?.map((m) => [m.label, m.value, m.unit ?? null, m.tone ?? null])).toEqual([
      ["استجابة القاعدة", "2", "ملّي ثانية", null],
      ["الذاكرة", "2104", "ميجا", "warn"],
      ["أعلى تأخر", "8", "ملّي ثانية", null],
      ["اتصالات القاعدة", "17", "ينتظر 0", null],
    ]);
    expect(h.note).toBe("يعمل منذ ساعتين · من النسخة القائدة");
    expect(h.callout).toBeNull();
    const c = formatCommentQueue({ pending: 958, flagged: 0, oldestPendingMinutes: 320 * 1440, last24h: 40, approved24h: 39, rejected24h: 1 });
    expect(c.metrics?.map((m) => m.value)).toEqual(["958", "40", "39", "1"]);
    expect(c.callout).toEqual({ text: "أقدم تعليق معلّق منذ 320 يومًا", tone: "warn" });
    const d = formatDrafts({ pendingReview: 1, needsChanges: 0, oldestPendingMinutes: 58, scheduledNext24h: [], overdueScheduled: [], published24h: 195 });
    expect(d.metrics?.map((m) => [m.value, m.unit ?? null])).toEqual([["1", null], ["0", null], ["195", null], ["58", "دقيقة"]]);
    const late = formatDrafts({
      pendingReview: 0,
      needsChanges: 0,
      oldestPendingMinutes: null,
      scheduledNext24h: [{ title: "خبر الصباح", at: new Date("2026-12-01T15:15:00Z") }],
      overdueScheduled: [
        { title: "خبر أول", minutesLate: 30 },
        { title: "خبر ثانٍ", minutesLate: 45 },
      ],
      published24h: 10,
    });
    // المتأخرات كلها في التنبيه، والقادم في الذيل، فلا يضيع ما كان في lines.
    expect(late.callout?.text.split("\n")).toHaveLength(2);
    expect(late.callout?.text).toContain("خبر ثانٍ");
    expect(late.note).toContain("مجدول خلال 24 ساعة: 1");
  });
});

describe("friendlyRunError", () => {
  it("hides raw SQL", () => expect(friendlyRunError('Failed query: select "status" from "comments"')).not.toContain("select"));
  it("keeps our Arabic timeout text", () => expect(friendlyRunError("انتهت مهلة التشغيل (30 ثانية)")).toBe("انتهت مهلة التشغيل (30 ثانية)"));
  it("maps connection errors", () => expect(friendlyRunError("connect ECONNREFUSED 127.0.0.1")).toBe("تعذر الاتصال بالنظام المطلوب"));
});

describe("phase 3 actions", () => {
  it("a pending action is waiting even when the bot is paused", () => {
    const base = { status: "paused" as const, consecutiveFailures: 0, hasRunningRun: false, lastRunStatus: null, lastRunAttention: false };
    expect(deriveAgentState({ ...base, pendingActions: 1 })).toBe("waiting");
    expect(deriveAgentState({ ...base, pendingActions: 0 })).toBe("paused");
  });

  it("pending past its expiry reads as expired; decided statuses stay", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    expect(effectiveActionStatus("pending", new Date(now.getTime() + 1000), now)).toBe("pending");
    expect(effectiveActionStatus("pending", new Date(now.getTime() - 1), now)).toBe("expired");
    expect(effectiveActionStatus("executed", new Date(now.getTime() - 1), now)).toBe("executed");
    expect(AGENT_ACTION_TTL_MS).toBe(15 * 60_000);
  });

  it("actions are gated by the requester's permissions", () => {
    expect(actionsForPermissions([]).length).toBe(0);
    expect(actionsForPermissions(["*"]).length).toBe(CHAT_ACTIONS.length);
    expect(actionsForPermissions(["comments.moderate"]).map((a) => a.name)).toEqual(["comment_approve", "comment_reject"]);
    expect(actionsForPermissions(["categories.create"]).map((a) => a.name)).toEqual(["category_create"]);
    expect(actionsForPermissions(["users.change_role"]).map((a) => a.name)).toEqual(["staff_change_role"]);
  });

  it("action names never collide with read tools", () => {
    const tools = new Set(CHAT_TOOLS.map((t) => t.name));
    for (const a of CHAT_ACTIONS) expect(tools.has(a.name)).toBe(false);
  });

  it("reject needs a reason; approve needs only the id", () => {
    expect(getChatAction("comment_reject")!.args.safeParse({ commentId: "c1" }).success).toBe(false);
    expect(getChatAction("comment_reject")!.args.safeParse({ commentId: "c1", reason: "إساءة" }).success).toBe(true);
    expect(getChatAction("comment_approve")!.args.safeParse({ commentId: "c1" }).success).toBe(true);
  });

  it("builds a latin slug from the English name", () => {
    expect(slugFromEnglish("Artificial Intelligence")).toBe("artificial-intelligence");
    expect(slugFromEnglish("  Saudi League 2026! ")).toBe("saudi-league-2026");
    expect(slugFromEnglish("الذكاء")).toBe("");
  });

  it("matches Arabic role names loosely but prefers exact", () => {
    const roles = [
      { id: "1", name: "content_manager", nameAr: "مدير محتوى" },
      { id: "2", name: "editor", nameAr: "محرر" },
      { id: "3", name: "system_admin", nameAr: "مدير النظام" },
    ] as never[];
    expect(matchRole(roles, "المحرر").map((r: { id: string }) => r.id)).toEqual(["2"]);
    expect(matchRole(roles, "مدير المحتوى").map((r: { id: string }) => r.id)).toEqual(["1"]);
    expect(matchRole(roles, "editor").map((r: { id: string }) => r.id)).toEqual(["2"]);
    expect(matchRole(roles, "مدير").length).toBe(2);
    expect(matchRole(roles, "ناشر")).toEqual([]);
  });
});
