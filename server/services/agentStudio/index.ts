/**
 * استوديو بوتات سبق — الخدمة (كل Drizzle هنا وفق ADR-001).
 * البوتات وإسناد المهام والتشغيل والمحادثة والجدولة على القائد.
 * القدرات قراءة فقط؛ المحادثة تمر بموجّه طلبات عبر aiGateway بنموذج البوت.
 * المرحلة 2: سقف شهري وحد يومي لكل بوت، إيقاف آلي بسببه، وكشف التشغيل المنقطع.
 * المرحلة 3: طلبات تنفيذ ببطاقة «نفّذ / إلغاء»؛ التنفيذ بصلاحيات من طلب وبعد تأكيده فقط.
 */
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, ne, sql } from "drizzle-orm";
import { db } from "../../db";
import { riyadhDayLabel } from "@shared/deskAgents";
import {
  agentStudioActions,
  agentStudioAgents,
  agentStudioAssignments,
  agentStudioMessages,
  agentStudioRuns,
  aiUsageLogs,
  users,
  type AgentStudioActionRow,
  type AgentStudioAgentRow,
  type AgentStudioAssignmentRow,
  type AgentStudioRunRow,
} from "@shared/schema";
import {
  AGENT_ACTION_TTL_MS,
  AGENT_DEFAULT_CHAT_COST_USD,
  AGENT_MAX_CONSECUTIVE_FAILURES,
  AGENT_MODELS,
  AGENT_RUN_STALE_MS,
  AGENT_STUDIO_PAUSED_SETTING,
  AGENT_STATE_LABELS,
  agentSlugBase,
  computeNextRunAt,
  deriveAgentState,
  effectiveActionStatus,
  getCapability,
  isOverBudget,
  isOverDailyLimit,
  parseAgentStep,
  AGENT_MAX_TOOL_STEPS,
  riyadhDayStartUtc,
  riyadhMonthStartUtc,
  type AgentActionDTO,
  type AgentActionStatus,
  type AgentCostEstimateDTO,
  type AgentPausedReason,
  type AgentAssignmentDTO,
  type AgentDTO,
  type AgentMascot,
  type AgentMessageDTO,
  type AgentRunCard,
  type AgentRunTrigger,
  type AgentSchedule,
  type AgentStudioOverview,
} from "@shared/agentStudio";
import { storage } from "../../storage";
import { aiGateway } from "../../ai/gateway";
import { CAPABILITY_HANDLERS } from "./capabilities";
import { canViewAllArticles, serializeToolResult, toolsForPermissions, type ChatTool, type ChatToolContext } from "./chatTools";
import { getEffectiveUserPermissions } from "../../rbac";
import type { ChatMessage } from "../../ai/gateway/types";
import { ActionError, actionsForPermissions, getChatAction, type ActionContext, type ChatAction } from "./actions";
import { connectorToolsForAgent, resolveConnectorAction } from "../connectors/agentBridge";

export class AgentStudioError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const NOT_READY = "الاستوديو غير مهيأ بعد: ملف SQL لم يُنفذ على القاعدة.";

/** 42P01 جدول غير موجود (ملف المرحلة 1)، 42703 عمود غير موجود (ملف المرحلة 2). */
function isMissingTable(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  const code = e?.code ?? e?.cause?.code;
  return code === "42P01" || code === "42703";
}

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (isMissingTable(err)) throw new AgentStudioError(503, NOT_READY);
    throw err;
  }
}

// ── الإعدادات ──

export async function isStudioPaused(): Promise<boolean> {
  try {
    const raw = await storage.getSystemSetting(AGENT_STUDIO_PAUSED_SETTING);
    const v = (raw as { value?: unknown } | undefined)?.value ?? raw;
    return v === true || v === "true";
  } catch {
    return false;
  }
}

export async function setStudioPaused(paused: boolean): Promise<void> {
  await storage.upsertSystemSetting(AGENT_STUDIO_PAUSED_SETTING, paused, "agent_studio", false);
}

// ── القراءة ──

function iso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  return Number.isNaN(x.getTime()) ? null : x.toISOString();
}

export const featureKeyFor = (slug: string) => `agent-studio-${slug}`;

/** إنفاق البوتات على الذكاء (من ai_usage_logs) منذ تاريخ، مفهرسًا بالـslug. */
async function spendSince(since: Date, slugs?: string[]): Promise<Map<string, number>> {
  const keys = slugs?.map(featureKeyFor);
  if (keys && keys.length === 0) return new Map();
  const rows = await db
    .select({ featureKey: aiUsageLogs.featureKey, usd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedCostUsd}),0)::float8` })
    .from(aiUsageLogs)
    .where(and(gte(aiUsageLogs.createdAt, since), keys ? inArray(aiUsageLogs.featureKey, keys) : sql`${aiUsageLogs.featureKey} like 'agent-studio-%'`))
    .groupBy(aiUsageLogs.featureKey);
  return new Map(rows.map((r) => [r.featureKey.replace(/^agent-studio-/, ""), Number(r.usd)]));
}

/** ما يُحسب على الحد اليومي: التشغيلات اليدوية والمجدولة + رسائل المسؤول (تشغيل المحادثة محسوب في رسالته). */
async function usageToday(agentIds: string[]): Promise<Map<string, number>> {
  if (agentIds.length === 0) return new Map();
  const since = riyadhDayStartUtc();
  const [runs, msgs] = await Promise.all([
    db
      .select({ agentId: agentStudioRuns.agentId, n: sql<number>`count(*)::int` })
      .from(agentStudioRuns)
      .where(and(inArray(agentStudioRuns.agentId, agentIds), gte(agentStudioRuns.startedAt, since), ne(agentStudioRuns.trigger, "chat")))
      .groupBy(agentStudioRuns.agentId),
    db
      .select({ agentId: agentStudioMessages.agentId, n: sql<number>`count(*)::int` })
      .from(agentStudioMessages)
      .where(and(inArray(agentStudioMessages.agentId, agentIds), gte(agentStudioMessages.createdAt, since), eq(agentStudioMessages.authorType, "user")))
      .groupBy(agentStudioMessages.agentId),
  ]);
  const out = new Map<string, number>();
  for (const r of [...runs, ...msgs]) out.set(r.agentId, (out.get(r.agentId) ?? 0) + Number(r.n));
  return out;
}

const usdText = (n: number) => `${(Math.round(n * 100) / 100).toFixed(2)}$`;

function toAssignmentDTO(a: AgentStudioAssignmentRow): AgentAssignmentDTO {
  return {
    capabilityKey: a.capabilityKey,
    schedule: a.schedule as AgentSchedule,
    isEnabled: a.isEnabled,
    nextRunAt: iso(a.nextRunAt),
    lastRunAt: iso(a.lastRunAt),
  };
}

export async function getOverview(): Promise<AgentStudioOverview> {
  return guard(async () => {
    const agents = await db
      .select()
      .from(agentStudioAgents)
      .where(isNull(agentStudioAgents.deletedAt))
      .orderBy(asc(agentStudioAgents.createdAt));
    const paused = await isStudioPaused();
    if (agents.length === 0) {
      return { ready: true, paused, agents: [], counts: { running: 0, waiting: 0, error: 0, paused: 0 }, costTodayUsd: 0, costMonthUsd: 0 };
    }
    const ids = agents.map((a) => a.id);
    const [assignments, lastRuns, lastMsgs, costs, monthCosts, used, pendingActs] = await Promise.all([
      db.select().from(agentStudioAssignments).where(inArray(agentStudioAssignments.agentId, ids)),
      db
        .selectDistinctOn([agentStudioRuns.agentId])
        .from(agentStudioRuns)
        .where(inArray(agentStudioRuns.agentId, ids))
        .orderBy(agentStudioRuns.agentId, desc(agentStudioRuns.startedAt)),
      db
        .selectDistinctOn([agentStudioMessages.agentId], {
          agentId: agentStudioMessages.agentId,
          content: agentStudioMessages.content,
          createdAt: agentStudioMessages.createdAt,
        })
        .from(agentStudioMessages)
        .where(and(inArray(agentStudioMessages.agentId, ids), inArray(agentStudioMessages.authorType, ["agent", "system"])))
        .orderBy(agentStudioMessages.agentId, desc(agentStudioMessages.createdAt)),
      spendSince(riyadhDayStartUtc()),
      spendSince(riyadhMonthStartUtc()),
      usageToday(ids),
      db
        .select({ agentId: agentStudioActions.agentId, summaryAr: agentStudioActions.summaryAr, createdAt: agentStudioActions.createdAt })
        .from(agentStudioActions)
        .where(and(inArray(agentStudioActions.agentId, ids), eq(agentStudioActions.status, "pending"), sql`${agentStudioActions.expiresAt} > now()`))
        .orderBy(desc(agentStudioActions.createdAt)),
    ]);
    const counts = { running: 0, waiting: 0, error: 0, paused: 0 };
    const now = Date.now();
    const dto: AgentDTO[] = agents.map((a) => {
      const run = lastRuns.find((r) => r.agentId === a.id) as AgentStudioRunRow | undefined;
      const msg = lastMsgs.find((m) => m.agentId === a.id);
      const asg = assignments.filter((x) => x.agentId === a.id);
      const running = !!run && run.status === "running" && now - new Date(run.startedAt).getTime() < AGENT_RUN_STALE_MS;
      const card = (run?.card ?? null) as AgentRunCard | null;
      const state = deriveAgentState({
        status: a.status as "active" | "paused",
        consecutiveFailures: a.consecutiveFailures,
        hasRunningRun: running,
        // فشل سابق لاستئناف البوت أو تعديله لا يُبقيه «متعثرًا»
        lastRunStatus: run
          ? run.status === "running" && !running
            ? "failed"
            : run.status === "failed" && new Date(run.startedAt).getTime() < new Date(a.updatedAt).getTime()
              ? null
              : (run.status as "running" | "succeeded" | "failed")
          : null,
        lastRunAttention: !!card?.attention,
        pendingActions: pendingActs.filter((x) => x.agentId === a.id).length,
      });
      const pendingAct = pendingActs.find((x) => x.agentId === a.id);
      if (state !== "idle") counts[state]++;
      const enabledNext = asg
        .filter((x) => x.isEnabled && x.nextRunAt)
        .map((x) => new Date(x.nextRunAt as Date).getTime())
        .sort((p, q) => p - q)[0];
      const costMonthUsd = monthCosts.get(a.slug) ?? 0;
      const usedToday = used.get(a.id) ?? 0;
      const pausedReason = (a.status === "paused" ? (a.pausedReason ?? "manual") : null) as AgentPausedReason | null;
      let stateDetail: string = AGENT_STATE_LABELS[state];
      if (state === "paused" && pausedReason === "budget") {
        stateDetail = `أوقف نفسه: بلغ سقفه الشهري (${usdText(costMonthUsd)} من ${usdText(a.monthlyBudgetUsd ?? 0)})`;
      } else if (state === "idle" && isOverDailyLimit(usedToday, a.dailyRunLimit)) {
        stateDetail = `بلغ حده اليومي (${a.dailyRunLimit} تشغيل)؛ يعود منتصف الليل`;
      } else if (state === "error") {
        stateDetail = a.consecutiveFailures >= AGENT_MAX_CONSECUTIVE_FAILURES
          ? `أوقف نفسه بعد ${a.consecutiveFailures} إخفاقات متتالية`
          : `فشل آخر تشغيل${run?.errorAr ? `: ${run.errorAr}` : ""}`;
      } else if (state === "running") {
        stateDetail = `يعمل الآن: ${getCapability(run!.capabilityKey)?.labelAr ?? run!.capabilityKey}`;
      } else if (state === "waiting") {
        stateDetail = pendingAct ? `ينتظر قرارك: ${pendingAct.summaryAr}` : card?.summaryAr ?? stateDetail;
      }
      return {
        id: a.id,
        slug: a.slug,
        name: a.name,
        avatarKey: a.avatarKey as AgentMascot,
        roleDescription: a.roleDescription,
        modelId: a.modelId,
        status: a.status as "active" | "paused",
        state,
        stateDetail,
        lastMessage: msg?.content ?? null,
        lastActivityAt: iso(msg?.createdAt ?? run?.startedAt ?? a.createdAt),
        nextRunAt: a.status === "active" && enabledNext ? new Date(enabledNext).toISOString() : null,
        costTodayUsd: costs.get(a.slug) ?? 0,
        costMonthUsd,
        monthlyBudgetUsd: a.monthlyBudgetUsd ?? null,
        dailyRunLimit: a.dailyRunLimit ?? null,
        usedToday,
        pausedReason,
        consecutiveFailures: a.consecutiveFailures,
        assignments: asg.map(toAssignmentDTO),
      };
    });
    const sum = (xs: number[]) => Math.round(xs.reduce((p, q) => p + q, 0) * 10_000) / 10_000;
    return {
      ready: true,
      paused,
      agents: dto,
      counts,
      costTodayUsd: sum(dto.map((x) => x.costTodayUsd)),
      costMonthUsd: sum(dto.map((x) => x.costMonthUsd)),
    };
  });
}

async function getAgentOr404(id: string): Promise<AgentStudioAgentRow> {
  const [a] = await db
    .select()
    .from(agentStudioAgents)
    .where(and(eq(agentStudioAgents.id, id), isNull(agentStudioAgents.deletedAt)))
    .limit(1);
  if (!a) throw new AgentStudioError(404, "البوت غير موجود");
  return a;
}

export async function listMessages(agentId: string, limit = 80, viewerId?: string): Promise<AgentMessageDTO[]> {
  return guard(async () => {
    await getAgentOr404(agentId);
    const rows = await db
      .select()
      .from(agentStudioMessages)
      .where(eq(agentStudioMessages.agentId, agentId))
      .orderBy(desc(agentStudioMessages.createdAt))
      .limit(Math.min(Math.max(limit, 1), 200));
    rows.reverse();
    const runIds = rows.map((r) => r.runId).filter((x): x is string => !!x);
    const runs = runIds.length ? await db.select().from(agentStudioRuns).where(inArray(agentStudioRuns.id, runIds)) : [];
    const actionIds = rows.map((r) => r.actionId).filter((x): x is string => !!x);
    const acts = actionIds.length ? await db.select().from(agentStudioActions).where(inArray(agentStudioActions.id, actionIds)) : [];
    return rows.map((m) => {
      const act = m.actionId ? acts.find((x) => x.id === m.actionId) : undefined;
      const run = m.runId ? runs.find((r) => r.id === m.runId) : undefined;
      const card = (run?.card ?? null) as AgentRunCard | null;
      const cap = run ? getCapability(run.capabilityKey) : undefined;
      return {
        id: m.id,
        authorType: m.authorType as AgentMessageDTO["authorType"],
        kind: m.kind as AgentMessageDTO["kind"],
        content: m.content,
        run: run
          ? {
              title: card?.title ?? cap?.labelAr ?? run.capabilityKey,
              summaryAr: card?.summaryAr ?? (run.status === "failed" ? run.errorAr ?? "فشل التشغيل" : ""),
              lines: card?.lines ?? [],
              attention: !!card?.attention,
              metrics: Array.isArray(card?.metrics) ? card.metrics : [],
              callout: card?.callout ?? null,
              note: card?.note ?? null,
              status: run.status as "running" | "succeeded" | "failed",
              meta: runMeta(run),
            }
          : null,
        action: act ? toActionDTO(act, viewerId) : null,
        createdAt: iso(m.createdAt)!,
      };
    });
  });
}

function toActionDTO(a: AgentStudioActionRow, viewerId?: string): AgentActionDTO {
  const status = effectiveActionStatus(a.status as AgentActionStatus, a.expiresAt);
  return {
    id: a.id,
    key: a.actionKey,
    status,
    summaryAr: a.summaryAr,
    details: Array.isArray(a.details) ? a.details : [],
    resultAr: a.resultAr,
    errorAr: a.errorAr,
    link: a.link,
    expiresAt: iso(a.expiresAt)!,
    decidedAt: iso(a.decidedAt),
    canDecide: status === "pending" && !!viewerId && viewerId === a.requestedBy,
  };
}

function runMeta(run: AgentStudioRunRow): string {
  const parts: string[] = [];
  if (run.finishedAt) {
    const secs = Math.max(0, Math.round((new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()) / 1000));
    parts.push(`استغرق ${secs} ث`);
  }
  parts.push(run.modelId ? run.modelId : "بلا نموذج ذكاء · مجاني");
  parts.push(run.trigger === "schedule" ? "تشغيل مجدول" : run.trigger === "chat" ? "من المحادثة" : "تشغيل يدوي");
  return parts.join(" · ");
}

/** سبب فشل مفهوم للمسؤول؛ نص الخطأ التقني (استعلامات SQL وغيرها) يبقى في سجل الخادم. */
export function friendlyRunError(raw: string): string {
  if (/[\u0600-\u06FF]/.test(raw) && !/Failed query|select |insert |update /i.test(raw)) return raw.slice(0, 200);
  if (/timeout|timed out/i.test(raw)) return "انتهت مهلة الاتصال بالنظام";
  if (/ECONNREFUSED|ENOTFOUND|connect/i.test(raw)) return "تعذر الاتصال بالنظام المطلوب";
  return "تعذر قراءة البيانات من النظام. التفاصيل في سجل الخادم";
}

// ── الإنشاء والتعديل والحذف ──

export interface AgentInput {
  name: string;
  avatarKey: AgentMascot;
  roleDescription: string;
  modelId: string;
  assignments: { capabilityKey: string; schedule: AgentSchedule; isEnabled: boolean }[];
  /** null = بلا سقف. غير مرسل عند الإنشاء = القيمة الافتراضية من القاعدة. */
  monthlyBudgetUsd?: number | null;
  dailyRunLimit?: number | null;
}

function modelFor(modelId: string) {
  const m = AGENT_MODELS.find((x) => x.modelId === modelId);
  if (!m) throw new AgentStudioError(400, "النموذج غير مسموح");
  return m;
}

function validateAssignments(list: AgentInput["assignments"]) {
  const seen = new Set<string>();
  for (const a of list) {
    if (!getCapability(a.capabilityKey) || !CAPABILITY_HANDLERS[a.capabilityKey]) {
      throw new AgentStudioError(400, `مهمة غير معروفة: ${a.capabilityKey}`);
    }
    if (seen.has(a.capabilityKey)) throw new AgentStudioError(400, "مهمة مكررة");
    seen.add(a.capabilityKey);
  }
}

async function uniqueSlug(name: string): Promise<string> {
  const base = agentSlugBase(name);
  for (let i = 0; i < 5; i++) {
    const slug = `${base}-${Math.random().toString(36).slice(2, 7)}`;
    const [hit] = await db.select({ id: agentStudioAgents.id }).from(agentStudioAgents).where(eq(agentStudioAgents.slug, slug)).limit(1);
    if (!hit) return slug;
  }
  throw new AgentStudioError(500, "تعذر توليد معرّف للبوت");
}

async function syncAssignments(agentId: string, list: AgentInput["assignments"]) {
  const existing = await db.select().from(agentStudioAssignments).where(eq(agentStudioAssignments.agentId, agentId));
  const now = new Date();
  for (const a of list) {
    const prev = existing.find((e) => e.capabilityKey === a.capabilityKey);
    const next = a.isEnabled ? computeNextRunAt(a.schedule, now) : null;
    if (prev) {
      const scheduleChanged = prev.schedule !== a.schedule || prev.isEnabled !== a.isEnabled;
      await db
        .update(agentStudioAssignments)
        .set({ schedule: a.schedule, isEnabled: a.isEnabled, ...(scheduleChanged ? { nextRunAt: next } : {}) })
        .where(eq(agentStudioAssignments.id, prev.id));
    } else {
      await db.insert(agentStudioAssignments).values({
        agentId,
        capabilityKey: a.capabilityKey,
        schedule: a.schedule,
        isEnabled: a.isEnabled,
        nextRunAt: next,
      });
    }
  }
  // مهمة أُزيلت من القائمة = تُعطَّل (لا حذف للصفوف)
  for (const e of existing) {
    if (!list.some((a) => a.capabilityKey === e.capabilityKey) && e.isEnabled) {
      await db.update(agentStudioAssignments).set({ isEnabled: false, nextRunAt: null }).where(eq(agentStudioAssignments.id, e.id));
    }
  }
}

export async function createAgent(input: AgentInput, userId: string): Promise<{ id: string }> {
  return guard(async () => {
    const m = modelFor(input.modelId);
    validateAssignments(input.assignments);
    const slug = await uniqueSlug(input.name);
    const [row] = await db
      .insert(agentStudioAgents)
      .values({
        slug,
        name: input.name,
        avatarKey: input.avatarKey,
        roleDescription: input.roleDescription,
        modelProvider: m.provider,
        modelId: m.modelId,
        ...(input.monthlyBudgetUsd !== undefined ? { monthlyBudgetUsd: input.monthlyBudgetUsd } : {}),
        ...(input.dailyRunLimit !== undefined ? { dailyRunLimit: input.dailyRunLimit } : {}),
        createdBy: userId,
      })
      .returning({ id: agentStudioAgents.id });
    await syncAssignments(row.id, input.assignments);
    await db.insert(agentStudioMessages).values({
      agentId: row.id,
      authorType: "agent",
      kind: "text",
      content: input.assignments.length
        ? `أهلًا، أنا ${input.name}. جاهز لمهامي، ويمكنك أن تطلب مني تشغيل أي منها الآن.`
        : `أهلًا، أنا ${input.name}. لم تُسند لي مهام بعد؛ أضفها من ملف البوت.`,
    });
    return { id: row.id };
  });
}

export async function updateAgent(
  id: string,
  input: Partial<AgentInput> & { status?: "active" | "paused" },
): Promise<void> {
  return guard(async () => {
    const a = await getAgentOr404(id);
    const patch: Partial<typeof agentStudioAgents.$inferInsert> = { updatedAt: new Date() };
    if (input.name !== undefined) patch.name = input.name;
    if (input.avatarKey !== undefined) patch.avatarKey = input.avatarKey;
    if (input.roleDescription !== undefined) patch.roleDescription = input.roleDescription;
    if (input.modelId !== undefined) {
      const m = modelFor(input.modelId);
      patch.modelProvider = m.provider;
      patch.modelId = m.modelId;
    }
    if (input.monthlyBudgetUsd !== undefined) patch.monthlyBudgetUsd = input.monthlyBudgetUsd;
    if (input.dailyRunLimit !== undefined) patch.dailyRunLimit = input.dailyRunLimit;
    if (input.status !== undefined) {
      patch.status = input.status;
      patch.pausedReason = input.status === "paused" ? "manual" : null;
      // الاستئناف يصفّر عداد الإخفاقات ليخرج البوت من «متعثر»
      if (input.status === "active") {
        patch.consecutiveFailures = 0;
        // بوت بلغ سقفه لا يُستأنف إلا برفع السقف (في نفس الطلب أو قبله)
        const budget = input.monthlyBudgetUsd !== undefined ? input.monthlyBudgetUsd : a.monthlyBudgetUsd;
        const spent = (await spendSince(riyadhMonthStartUtc(), [a.slug])).get(a.slug) ?? 0;
        if (isOverBudget(spent, budget)) {
          throw new AgentStudioError(409, `البوت بلغ سقفه الشهري (${usdText(spent)} من ${usdText(budget ?? 0)}). ارفع السقف من ملف البوت ثم استأنفه.`);
        }
      }
    }
    await db.update(agentStudioAgents).set(patch).where(eq(agentStudioAgents.id, a.id));
    if (input.assignments) {
      validateAssignments(input.assignments);
      await syncAssignments(a.id, input.assignments);
    }
    if (input.status && input.status !== a.status) {
      await db.insert(agentStudioMessages).values({
        agentId: a.id,
        authorType: "system",
        kind: "text",
        content: input.status === "paused" ? "أُوقف البوت مؤقتًا. لن تعمل مهامه المجدولة حتى الاستئناف." : "استُؤنف البوت وعادت مهامه المجدولة.",
      });
    }
  });
}

/** حذف ناعم: يختفي البوت وتتوقف مهامه فورًا ويبقى سجله. يتطلب تطابق الاسم. */
export async function deleteAgent(id: string, confirmName: string, userId: string): Promise<void> {
  return guard(async () => {
    const a = await getAgentOr404(id);
    if (confirmName.trim() !== a.name.trim()) throw new AgentStudioError(400, "الاسم المكتوب لا يطابق اسم البوت");
    await db
      .update(agentStudioAgents)
      .set({ deletedAt: new Date(), deletedBy: userId, status: "paused", pausedReason: "manual", updatedAt: new Date() })
      .where(eq(agentStudioAgents.id, a.id));
    await db
      .update(agentStudioAssignments)
      .set({ isEnabled: false, nextRunAt: null })
      .where(eq(agentStudioAssignments.agentId, a.id));
  });
}

// ── التشغيل ──

export async function runCapability(
  agentId: string,
  capabilityKey: string,
  trigger: AgentRunTrigger,
  requestedBy: string | null,
): Promise<{ runId: string; status: "succeeded" | "failed" }> {
  return guard(async () => {
    const agent = await getAgentOr404(agentId);
    const cap = getCapability(capabilityKey);
    const handler = CAPABILITY_HANDLERS[capabilityKey];
    if (!cap || !handler) throw new AgentStudioError(400, "مهمة غير معروفة");
    const [asg] = await db
      .select()
      .from(agentStudioAssignments)
      .where(and(eq(agentStudioAssignments.agentId, agentId), eq(agentStudioAssignments.capabilityKey, capabilityKey)))
      .limit(1);
    if (!asg || !asg.isEnabled) throw new AgentStudioError(400, "هذه المهمة غير مسندة لهذا البوت");
    // التشغيل المجدول يعيد فحص الإيقاف لحظة التنفيذ: قد يكون البوت أوقف نفسه أو أُوقف هو أو الاستوديو أثناء الدفعة
    if (trigger === "schedule" && (agent.status !== "active" || (await isStudioPaused()))) {
      throw new AgentStudioError(409, "SKIPPED_PAUSED");
    }
    // تشغيل المحادثة محسوب في رسالة المسؤول التي أطلقته
    if (trigger !== "chat") await enforceLimits(agent, trigger);

    const [run] = await db
      .insert(agentStudioRuns)
      .values({ agentId, capabilityKey, trigger, status: "running", requestedBy })
      .returning();
    const msg = await db
      .insert(agentStudioMessages)
      .values({ agentId, authorType: "agent", kind: "run", content: cap.labelAr, runId: run.id })
      .returning({ id: agentStudioMessages.id });
    void msg;

    let status: "succeeded" | "failed" = "succeeded";
    try {
      const timeoutMs = cap.timeoutMs ?? 30_000;
      const result = await Promise.race([
        handler(agent),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`انتهت مهلة التشغيل (${Math.round(timeoutMs / 1000)} ثانية)`)), timeoutMs),
        ),
      ]);
      await db
        .update(agentStudioRuns)
        .set({
          status: "succeeded",
          card: result.card as unknown as Record<string, unknown>,
          modelId: result.modelId ?? null,
          tokensIn: result.tokensIn ?? 0,
          tokensOut: result.tokensOut ?? 0,
          costUsd: result.costUsd ?? 0,
          finishedAt: new Date(),
        })
        .where(eq(agentStudioRuns.id, run.id));
      await db.update(agentStudioAgents).set({ consecutiveFailures: 0 }).where(eq(agentStudioAgents.id, agentId));
      if (trigger === "schedule" && cap.alertOnAttention && result.card.attention && !result.silent) {
        void alertAttention(agent, result.card);
      }
    } catch (err) {
      status = "failed";
      const raw = err instanceof Error ? err.message : String(err);
      const errorAr = friendlyRunError(raw);
      console.error(`[agent-studio] run ${capabilityKey} failed for ${agent.slug}:`, raw.slice(0, 500));
      await db
        .update(agentStudioRuns)
        .set({ status: "failed", errorAr, finishedAt: new Date() })
        .where(eq(agentStudioRuns.id, run.id));
      const [upd] = await db
        .update(agentStudioAgents)
        .set({ consecutiveFailures: sql`${agentStudioAgents.consecutiveFailures} + 1` })
        .where(eq(agentStudioAgents.id, agentId))
        .returning({ n: agentStudioAgents.consecutiveFailures });
      if ((upd?.n ?? 0) >= AGENT_MAX_CONSECUTIVE_FAILURES) {
        await db.update(agentStudioAgents).set({ status: "paused", pausedReason: "failures" }).where(eq(agentStudioAgents.id, agentId));
        await db.insert(agentStudioMessages).values({
          agentId,
          authorType: "system",
          kind: "error",
          content: `فشل التشغيل ${upd.n} مرات متتالية، فأوقفت البوت تلقائيًا حتى لا يكرر المحاولة. آخر سبب: ${errorAr}`,
        });
      }
    }
    await db.update(agentStudioAssignments).set({ lastRunAt: new Date() }).where(eq(agentStudioAssignments.id, asg.id));
    return { runId: run.id, status };
  });
}

/** تنبيه مهمة مجدولة وجدت ما يستحق: صندوق الوارد لمديري الاستوديو + إشعار «مكتب سبق» للمشرفين. لا يرمي. */
async function alertAttention(agent: AgentStudioAgentRow, card: AgentRunCard): Promise<void> {
  try {
    const [{ listStaffPermissionRecipientUserIds, sendStaffAdminPush }, { storage }] = await Promise.all([
      import("../staffAppPushService"),
      import("../../storage"),
    ]);
    const body = [card.summaryAr, card.callout?.text].filter(Boolean).join(" — ").slice(0, 240);
    const ids = await listStaffPermissionRecipientUserIds("agent_studio.manage", null);
    await Promise.all(
      ids.slice(0, 50).map((userId) =>
        storage
          .createNotification({
            userId,
            type: "agent_studio_alert",
            title: `${agent.name}: ${card.title}`,
            body,
            deeplink: `/dashboard/agents?bot=${agent.id}`,
            metadata: { agentId: agent.id },
          })
          .catch(() => null),
      ),
    );
    await sendStaffAdminPush("adminAlerts", {
      title: `${agent.name}: ${card.title}`,
      body,
      type: "admin_alert",
      deeplink: "sabqdesk://notifications",
      data: { agentId: agent.id },
      collapseId: `agent-alert-${agent.id}`,
    });
  } catch (err) {
    console.error("[agent-studio] attention alert failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * يفرض الحد اليومي والسقف الشهري قبل أي تشغيل أو رسالة.
 * السقف: يوقف البوت آليًا مرة واحدة ويكتب السبب في محادثته. الحد اليومي: يرفض دون إيقاف.
 * المجدول يُتخطى بصمت (409 SKIPPED_*)، واليدوي والمحادثة يعيدان سببًا مفهومًا.
 */
async function enforceLimits(agent: AgentStudioAgentRow, trigger: AgentRunTrigger): Promise<void> {
  const spent = (await spendSince(riyadhMonthStartUtc(), [agent.slug])).get(agent.slug) ?? 0;
  if (isOverBudget(spent, agent.monthlyBudgetUsd)) {
    const why = `بلغ سقفه الشهري (${usdText(spent)} من ${usdText(agent.monthlyBudgetUsd ?? 0)})`;
    const paused = await db
      .update(agentStudioAgents)
      .set({ status: "paused", pausedReason: "budget" })
      .where(and(eq(agentStudioAgents.id, agent.id), eq(agentStudioAgents.status, "active")))
      .returning({ id: agentStudioAgents.id });
    if (paused.length > 0) {
      await db.insert(agentStudioMessages).values({
        agentId: agent.id,
        authorType: "system",
        kind: "error",
        content: `أوقفت البوت تلقائيًا لأنه ${why}. يعود أول الشهر، أو ارفع السقف من ملف البوت ثم استأنفه.`,
      });
    }
    throw new AgentStudioError(trigger === "schedule" ? 409 : 402, trigger === "schedule" ? "SKIPPED_BUDGET" : `البوت ${why}. ارفع السقف من ملف البوت.`);
  }
  const used = (await usageToday([agent.id])).get(agent.id) ?? 0;
  if (isOverDailyLimit(used, agent.dailyRunLimit)) {
    throw new AgentStudioError(
      trigger === "schedule" ? 409 : 429,
      trigger === "schedule" ? "SKIPPED_LIMIT" : `البوت بلغ حده اليومي (${agent.dailyRunLimit} تشغيل ورسالة). يعود منتصف الليل بتوقيت الرياض، أو ارفع الحد من ملف البوت.`,
    );
  }
}

/**
 * تشغيل بقي «يعمل» بعد المهلة (أُعيد تشغيل الخادم أو انقطع أثناءه) يُغلق فاشلًا بسبب واضح،
 * ويُحسب إخفاقًا للبوت. آمن مع نسختين: التحديث مشروط بأن يكون ما زال «يعمل».
 */
export async function reapStaleRuns(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - AGENT_RUN_STALE_MS);
  const stale = await db
    .update(agentStudioRuns)
    .set({ status: "failed", errorAr: "انقطع التشغيل قبل اكتماله (غالبًا أُعيد تشغيل الخادم)", finishedAt: now })
    .where(and(eq(agentStudioRuns.status, "running"), lt(agentStudioRuns.startedAt, cutoff)))
    .returning({ agentId: agentStudioRuns.agentId });
  for (const r of stale) {
    await db
      .update(agentStudioAgents)
      .set({ consecutiveFailures: sql`${agentStudioAgents.consecutiveFailures} + 1` })
      .where(eq(agentStudioAgents.id, r.agentId));
  }
  return stale.length;
}

/**
 * متوسط تكلفة رسالة المحادثة لكل نموذج من آخر 30 يومًا: إنفاق البوت كله (كل استدعاءات
 * حلقة الأدوات) مقسومًا على عدد رسائل المسؤول إليه، ثم يُجمع حسب نموذج البوت الحالي.
 * (البوابة تسجّل صفًا لكل استدعاء، والرسالة الواحدة قد تستدعي النموذج حتى 5 مرات.)
 */
export async function getCostEstimate(): Promise<AgentCostEstimateDTO> {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const byModel = new Map<string, { usd: number; msgs: number }>();
  try {
    const agents = await db.select({ id: agentStudioAgents.id, slug: agentStudioAgents.slug, modelId: agentStudioAgents.modelId }).from(agentStudioAgents);
    if (agents.length) {
      const [spend, msgs] = await Promise.all([
        spendSince(since, agents.map((a) => a.slug)),
        db
          .select({ agentId: agentStudioMessages.agentId, n: sql<number>`count(*)::int` })
          .from(agentStudioMessages)
          .where(and(gte(agentStudioMessages.createdAt, since), eq(agentStudioMessages.authorType, "user")))
          .groupBy(agentStudioMessages.agentId),
      ]);
      for (const a of agents) {
        const cur = byModel.get(a.modelId) ?? { usd: 0, msgs: 0 };
        cur.usd += spend.get(a.slug) ?? 0;
        cur.msgs += Number(msgs.find((m) => m.agentId === a.id)?.n ?? 0);
        byModel.set(a.modelId, cur);
      }
    }
  } catch (err) {
    console.error("[agent-studio] cost estimate query failed:", err instanceof Error ? err.message : err);
  }
  return {
    models: AGENT_MODELS.map((m) => {
      const r = byModel.get(m.modelId);
      // أقل من 5 رسائل لا يكفي لمتوسط موثوق
      if (r && r.msgs >= 5 && r.usd > 0) return { modelId: m.modelId, perMessageUsd: r.usd / r.msgs, sampleSize: r.msgs, source: "actual" as const };
      return { modelId: m.modelId, perMessageUsd: AGENT_DEFAULT_CHAT_COST_USD[m.modelId] ?? 0.01, sampleSize: r?.msgs ?? 0, source: "default" as const };
    }),
  };
}

/**
 * تجدد الميزانية: بوت أوقفه سقفه الشهري يعود آليًا متى صار إنفاق الشهر الحالي دون سقفه
 * (أول الشهر، أو بعد رفع السقف). لا يلمس الإيقاف اليدوي ولا إيقاف الإخفاقات.
 */
export async function resumeBudgetPausedAgents(): Promise<number> {
  const paused = await db
    .select()
    .from(agentStudioAgents)
    .where(and(eq(agentStudioAgents.status, "paused"), eq(agentStudioAgents.pausedReason, "budget"), isNull(agentStudioAgents.deletedAt)));
  if (paused.length === 0) return 0;
  const spend = await spendSince(riyadhMonthStartUtc(), paused.map((a) => a.slug));
  let n = 0;
  for (const a of paused) {
    if (isOverBudget(spend.get(a.slug) ?? 0, a.monthlyBudgetUsd)) continue;
    const res = await db
      .update(agentStudioAgents)
      .set({ status: "active", pausedReason: null, updatedAt: new Date() })
      .where(and(eq(agentStudioAgents.id, a.id), eq(agentStudioAgents.status, "paused"), eq(agentStudioAgents.pausedReason, "budget")))
      .returning({ id: agentStudioAgents.id });
    if (res.length === 0) continue;
    n++;
    await db.insert(agentStudioMessages).values({
      agentId: a.id,
      authorType: "system",
      kind: "text",
      content: "تجددت الميزانية، فاستأنفت عملي ومهامي المجدولة.",
    });
  }
  return n;
}

/** الجدولة: يطالب ذريًا بكل مهمة مستحقة (آمن مع نسختين) ثم يشغّلها. يُستدعى على القائد. */
export async function runDueAssignments(now = new Date()): Promise<number> {
  if (await isStudioPaused()) return 0;
  try {
    const reaped = await reapStaleRuns(now);
    if (reaped > 0) console.warn(`[agent-studio] closed ${reaped} interrupted run(s)`);
    const resumed = await resumeBudgetPausedAgents();
    if (resumed > 0) console.log(`[agent-studio] resumed ${resumed} bot(s) after budget renewal`);
    await expireStaleActions();
  } catch (err) {
    if (isMissingTable(err)) return 0;
    throw err;
  }
  let due: { id: string; agentId: string; capabilityKey: string; schedule: string; nextRunAt: Date | null }[];
  try {
    due = await db
      .select({
        id: agentStudioAssignments.id,
        agentId: agentStudioAssignments.agentId,
        capabilityKey: agentStudioAssignments.capabilityKey,
        schedule: agentStudioAssignments.schedule,
        nextRunAt: agentStudioAssignments.nextRunAt,
      })
      .from(agentStudioAssignments)
      .innerJoin(agentStudioAgents, eq(agentStudioAgents.id, agentStudioAssignments.agentId))
      .where(
        and(
          eq(agentStudioAssignments.isEnabled, true),
          lte(agentStudioAssignments.nextRunAt, now),
          eq(agentStudioAgents.status, "active"),
          isNull(agentStudioAgents.deletedAt),
        ),
      )
      .limit(20);
  } catch (err) {
    if (isMissingTable(err)) return 0;
    throw err;
  }
  let ran = 0;
  for (const d of due) {
    const next = computeNextRunAt(d.schedule as AgentSchedule, now);
    // المطالبة الذرية: ينجح تحديث واحد فقط لنفس next_run_at القديم
    const claimed = await db
      .update(agentStudioAssignments)
      .set({ nextRunAt: next })
      // مقارنة بدقة الملّي ثانية: القيمة المقروءة في JS تفقد الميكروثانية إن كُتبت من SQL مباشرة
      .where(and(eq(agentStudioAssignments.id, d.id), sql`date_trunc('milliseconds', ${agentStudioAssignments.nextRunAt}) = ${d.nextRunAt as Date}`))
      .returning({ id: agentStudioAssignments.id });
    if (claimed.length === 0) continue;
    try {
      await runCapability(d.agentId, d.capabilityKey, "schedule", null);
      ran++;
    } catch (err) {
      if (err instanceof AgentStudioError && err.status === 409) continue;
      console.error("[agent-studio] scheduled run failed:", err instanceof Error ? err.message : err);
    }
  }
  return ran;
}

// ── المحادثة ──
// حلقة أدوات: النموذج يطلب أداة قراءة بمعطيات ← نشغّلها ← يرى النتيجة ← يطلب أخرى أو يجيب.
// البوابة لا تدعم استدعاء الأدوات الأصلي، فالبروتوكول JSON يتحقق منه parseAgentStep.

/** «اليوم 13:00» أو «أمس 18:00» أو «29/11 18:00» بتوقيت الرياض. */
function riyadhStamp(at: Date, now = new Date()): string {
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
  return `${riyadhDayLabel(at, now) ?? "اليوم"} ${clock}`;
}

function chatSystemPrompt(agent: AgentStudioAgentRow, specialty: string[], tools: ChatTool[], actions: ChatAction[], blockedConnectorTools: string[] = []): string {
  const toolList = tools.length
    ? tools.map((t) => `- ${t.name}: ${t.description} المعطيات: ${t.argsHint}`).join("\n")
    : "- (لا أدوات متاحة لصلاحيات هذا المسؤول)";
  const actionList = actions.length
    ? actions.map((t) => `- ${t.name}: ${t.description} المعطيات: ${t.argsHint}`).join("\n")
    : "- (لا يملك هذا المسؤول صلاحية أي فعل متاح للبوت)";
  const today = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", dateStyle: "full", timeStyle: "short" }).format(new Date());
  return [
    `أنت «${agent.name}»، بوت في غرفة عمليات صحيفة سبق، تحادث أحد مسؤولي الصحيفة. الآن في الرياض: ${today}.`,
    `دورك كما كتبه المسؤول: ${agent.roleDescription || "مساعد عام"}`,
    specialty.length ? `تخصصك الأساسي: ${specialty.join("، ")}. لكن أجب عن أي سؤال تملك له أداة.` : "",
    "",
    "أدوات القراءة (تعيد بيانات حقيقية من أنظمة سبق):",
    toolList,
    "",
    "أدوات التنفيذ (تُستدعى بالشكل نفسه، لكنها لا تنفّذ: تجهّز بطاقة يراها المسؤول ويضغط فيها «نفّذ» بنفسه):",
    actionList,
    "",
    ...(blockedConnectorTools.length
      ? [
          "أدوات في موصلات خارجية مربوطة لك لكنها «ممنوعة» الآن (لا تستطيع استدعاءها):",
          blockedConnectorTools.map((n) => `- ${n}`).join("\n"),
          "إذا كان الجواب يحتاج واحدة منها فلا تقل «لا أملك أداة»: سمِّها للمسؤول باسمها كما هو أعلاه، واطلب منه تفعيلها بالوضع المكتوب بجانبها من صفحة الموصل في «الموصلات».",
          "",
        ]
      : []),
    "طريقة العمل:",
    "1. إذا احتجت بيانات لتجيب، اطلب أداة واحدة في كل خطوة، بمعطيات تناسب السؤال تحديدًا (مثلًا: أقدم تعليق معلق = comments_list بـ status pending وorder oldest وlimit 1).",
    "2. بعد أن ترى النتيجة، أجب على سؤال المسؤول نفسه مباشرة: اذكر التفاصيل المطلوبة (النص، العنوان، الوقت، الرقم)، لا ملخصًا عامًا مكررًا.",
    "3. إن لم تكفِ النتيجة فاطلب أداة أخرى. لا تكرر الأداة نفسها بالمعطيات نفسها.",
    "4. لا تخترع أرقامًا أو حقائق أبدًا؛ كل رقم من نتيجة أداة. إذا لم تجد أداة مناسبة فقل ذلك بوضوح واقترح ما تستطيعه.",
    "5. إذا طُلب فعل له أداة تنفيذ: اجلب ما تحتاجه بأدوات القراءة أولًا (مثل id التعليق)، ثم اطلب أداة التنفيذ مرة واحدة، واكتب في reply جملة قصيرة تقدّم البطاقة. لا تقل أبدًا إنك نفّذت؛ المسؤول هو من يضغط «نفّذ». إذا أعادت الأداة سببًا أو سؤالًا فانقله للمسؤول بوضوح ولا تخمّن (خاصة في الأشخاص والأدوار). فعل بلا أداة تنفيذ: قل إنه غير متاح للبوت بعد، ويتم من صفحته في اللوحة.",
    "6. نتائج المهام السابقة في المحادثة لقطات قديمة بتاريخها. أي سؤال عن أرقام أو حال «الآن» أو «اليوم» (الأكثر قراءة، الإنفاق، التعليقات، الخادم...) اطلب له الأداة من جديد دائمًا، ولا تنقل أرقام لقطة قديمة.",
    "7. أسلوبك: عربية مختصرة وودودة، أرقام لاتينية، نقاط عند تعدد العناصر. لا تذكر أسماء الأدوات للمسؤول إلا أداة موصل ممنوعة يحتاجها. حوّل الدقائق إلى ساعات أو أيام حين تكبر.",
    "8. اكتب نصًا عاديًا بلا Markdown: لا ** ولا ` ولا # ولا جداول. للتعداد استخدم «- » أو «1. » في أول السطر فقط.",
    "",
    "ردك دائمًا JSON واحد فقط بأحد شكلين:",
    '{"action":"tool","tool":"<اسم الأداة>","args":{...},"reply":"<ما تبحث عنه بكلمات قليلة>"}',
    '{"action":"answer","reply":"<جوابك النهائي للمسؤول>"}',
  ].filter((l) => l !== null).join("\n");
}

export async function chat(agentId: string, text: string, userId: string): Promise<void> {
  return guard(async () => {
    const agent = await getAgentOr404(agentId);
    const clean = text.trim().slice(0, 2000);
    if (!clean) throw new AgentStudioError(400, "الرسالة فارغة");
    // الحدود قبل استدعاء النموذج: الرسالة المرفوضة تُحفظ مع سبب الرفض ولا تستدعي النموذج
    try {
      await enforceLimits(agent, "chat");
    } catch (err) {
      if (err instanceof AgentStudioError && (err.status === 402 || err.status === 429)) {
        await db.insert(agentStudioMessages).values({ agentId, authorType: "user", authorId: userId, kind: "text", content: clean });
        await db.insert(agentStudioMessages).values({ agentId, authorType: "system", kind: "error", content: err.message });
        return;
      }
      throw err;
    }
    await db.insert(agentStudioMessages).values({ agentId, authorType: "user", authorId: userId, kind: "text", content: clean });

    const [asg, perms, [me]] = await Promise.all([
      db
        .select()
        .from(agentStudioAssignments)
        .where(and(eq(agentStudioAssignments.agentId, agentId), eq(agentStudioAssignments.isEnabled, true))),
      getEffectiveUserPermissions(userId),
      db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1),
    ]);
    const toolCtx: ChatToolContext = { userId, canViewAllArticles: canViewAllArticles(perms, me?.role) };
    const specialty = asg.map((a) => getCapability(a.capabilityKey)?.labelAr).filter((x): x is string => !!x);
    // أدوات الموصلات الخارجية المسموحة لهذا البوت (صفحة «الموصلات») تنضم لأدواته.
    const cx = await connectorToolsForAgent(agentId, perms);
    const tools = [...toolsForPermissions(perms), ...cx.tools];
    const actions = [...actionsForPermissions(perms), ...cx.actions];
    const actionCtx: ActionContext = { userId, perms, agentName: agent.name };

    // سياق المحادثة: آخر الرسائل النصية + ملخصات بطاقات التشغيل (ليفهم «وش أقدمها؟» بعد بطاقة)
    const history = await db
      .select()
      .from(agentStudioMessages)
      .where(and(eq(agentStudioMessages.agentId, agentId), inArray(agentStudioMessages.kind, ["text", "run", "action"]), ne(agentStudioMessages.authorType, "system")))
      .orderBy(desc(agentStudioMessages.createdAt))
      .limit(10);
    history.reverse();
    const runIds = history.map((m) => m.runId).filter((x): x is string => !!x);
    const runs = runIds.length ? await db.select().from(agentStudioRuns).where(inArray(agentStudioRuns.id, runIds)) : [];
    const histActionIds = history.map((m) => m.actionId).filter((x): x is string => !!x);
    const histActs = histActionIds.length ? await db.select().from(agentStudioActions).where(inArray(agentStudioActions.id, histActionIds)) : [];
    const convo: ChatMessage[] = [];
    for (const m of history) {
      let content = m.content;
      if (m.kind === "action") {
        const act = histActs.find((x) => x.id === m.actionId);
        if (!act) continue;
        const st = effectiveActionStatus(act.status as AgentActionStatus, act.expiresAt);
        content = `[بطاقة تنفيذ: ${act.summaryAr} — الحالة: ${ACTION_STATUS_AR[st]}${act.errorAr ? ` (${act.errorAr})` : ""}]`;
      } else if (m.kind === "run") {
        const card = runs.find((r) => r.id === m.runId)?.card as AgentRunCard | null | undefined;
        if (!card) continue;
        // لقطة قديمة: نوسمها بوقتها حتى لا يعيد النموذج أرقامها كأنها الآن (ملاحظة علي 2026-12-01).
        const when = m.createdAt ? riyadhStamp(m.createdAt) : "وقت سابق";
        content = `[نتيجة مهمة «${card.title}» — لقطة قديمة من ${when}، أرقامها لا تصلح جوابًا الآن] ${card.summaryAr}\n${card.lines.join("\n")}`;
      }
      const role = m.authorType === "user" ? "user" : "assistant";
      // دمج المتتالي من نفس الدور (Claude يشترط التناوب)
      const last = convo[convo.length - 1];
      if (last && last.role === role) last.content += `\n\n${content}`;
      else convo.push({ role, content });
    }
    while (convo.length && convo[0].role !== "user") convo.shift();

    const system: ChatMessage = { role: "system", content: chatSystemPrompt(agent, specialty, tools, actions, cx.blocked) };
    let pendingActionId: string | null = null;
    const used: string[] = [];
    const seen = new Set<string>();
    const fail = async () => {
      await db.insert(agentStudioMessages).values({
        agentId,
        authorType: "system",
        kind: "error",
        content: "تعذر الوصول إلى نموذج الذكاء الآن. جرّب بعد قليل، أو شغّل المهمة مباشرة من زر «شغّل الآن».",
      });
    };

    let reply: string | null = null;
    for (let step = 0; step <= AGENT_MAX_TOOL_STEPS && reply === null; step++) {
      const lastStep = step === AGENT_MAX_TOOL_STEPS;
      const msgs = lastStep
        ? [...convo, { role: "user" as const, content: "اكتفِ بما جمعته وأجب الآن بالشكل answer." }]
        : convo;
      let raw = "";
      try {
        const res = await aiGateway.complete({
          feature: featureKeyFor(agent.slug),
          userId,
          model: { provider: agent.modelProvider as "anthropic", modelId: agent.modelId },
          timeoutMs: 30_000,
          messages: [system, ...mergeTail(msgs)],
          options: { maxTokens: 1200, jsonMode: true, cacheSystemPrompt: true },
        });
        raw = res.truncated ? "" : res.content;
      } catch (err) {
        console.error("[agent-studio] chat model call failed:", err instanceof Error ? err.message : err);
        await fail();
        return;
      }
      const decision = parseAgentStep(raw, lastStep ? [] : [...tools.map((t) => t.name), ...actions.map((t) => t.name)]);
      if (decision.type === "answer") {
        reply = decision.reply;
        break;
      }
      const action = actions.find((a) => a.name === decision.tool);
      if (action) {
        const outcome = await proposeAction(agent, action, decision.args, actionCtx);
        if (outcome.actionId) {
          pendingActionId = outcome.actionId;
          used.push(`تجهيز طلب: ${action.labelAr}`);
          reply = decision.note || "جهّزت الطلب. راجعه، ثم اضغط «نفّذ» إن كان صحيحًا.";
          break;
        }
        convo.push({ role: "assistant", content: JSON.stringify({ action: "tool", tool: action.name, args: decision.args }) });
        convo.push({ role: "user", content: `[نتيجة ${action.name}]\n${outcome.messageAr}` });
        continue;
      }
      const tool = tools.find((t) => t.name === decision.tool)!;
      const key = `${tool.name}:${JSON.stringify(decision.args)}`;
      let resultText: string;
      if (seen.has(key)) {
        resultText = "طلبت هذه الأداة بنفس المعطيات قبل قليل؛ استخدم النتيجة السابقة وأجب.";
      } else {
        seen.add(key);
        const parsed = tool.args.safeParse(decision.args);
        if (!parsed.success) {
          resultText = `معطيات غير صالحة: ${parsed.error.issues[0]?.message ?? "خطأ"}. الشكل الصحيح: ${tool.argsHint}`;
        } else {
          try {
            const out = await Promise.race([
              tool.run(parsed.data, toolCtx),
              new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 15_000)),
            ]);
            resultText = serializeToolResult(out);
            if (!used.includes(tool.labelAr)) used.push(tool.labelAr);
          } catch (err) {
            console.error(`[agent-studio] tool ${tool.name} failed:`, err instanceof Error ? err.message : err);
            resultText = `تعذرت قراءة البيانات (${friendlyRunError(err instanceof Error ? err.message : String(err))}).`;
          }
        }
      }
      convo.push({ role: "assistant", content: JSON.stringify({ action: "tool", tool: tool.name, args: decision.args }) });
      convo.push({ role: "user", content: `[نتيجة ${tool.name}]\n${resultText}` });
    }

    if (used.length) {
      await db.insert(agentStudioMessages).values({ agentId, authorType: "system", kind: "text", content: `اطّلع على: ${used.join("، ")}` });
    }
    await db.insert(agentStudioMessages).values({ agentId, authorType: "agent", kind: "text", content: reply ?? "لم أصل إلى جواب. أعد صياغة طلبك من فضلك." });
    if (pendingActionId) {
      await db.insert(agentStudioMessages).values({ agentId, authorType: "agent", kind: "action", content: "", actionId: pendingActionId });
    }
  });
}

// ── طلبات التنفيذ ──

const ACTION_STATUS_AR: Record<AgentActionStatus, string> = {
  pending: "تنتظر «نفّذ»",
  running: "جارٍ التنفيذ",
  executed: "نُفّذت",
  failed: "لم تتم",
  cancelled: "ألغاها المسؤول",
  expired: "انتهت مهلتها دون تنفيذ",
};

/** يجهّز البطاقة: prepare يقرأ ويتحقق ولا يغيّر شيئًا؛ السبب عند الامتناع يعود للنموذج. */
async function proposeAction(
  agent: AgentStudioAgentRow,
  action: ChatAction,
  rawArgs: Record<string, unknown>,
  ctx: ActionContext,
): Promise<{ actionId: string | null; messageAr: string }> {
  const parsed = action.args.safeParse(rawArgs);
  if (!parsed.success) {
    return { actionId: null, messageAr: `معطيات غير صالحة: ${parsed.error.issues[0]?.message ?? "خطأ"}. الشكل الصحيح: ${action.argsHint}` };
  }
  let prep;
  try {
    prep = await action.prepare(parsed.data, ctx);
  } catch (err) {
    console.error(`[agent-studio] prepare ${action.name} failed:`, err instanceof Error ? err.message : err);
    return { actionId: null, messageAr: `تعذر تجهيز الطلب (${friendlyRunError(err instanceof Error ? err.message : String(err))}).` };
  }
  if (!prep.ok) return { actionId: null, messageAr: prep.messageAr };
  const [row] = await db
    .insert(agentStudioActions)
    .values({
      agentId: agent.id,
      actionKey: action.name,
      payload: prep.payload,
      summaryAr: prep.summaryAr,
      details: prep.details,
      targetId: prep.targetId,
      targetVersion: prep.targetVersion,
      requestedBy: ctx.userId,
      expiresAt: new Date(Date.now() + AGENT_ACTION_TTL_MS),
    })
    .returning({ id: agentStudioActions.id });
  return { actionId: row.id, messageAr: "" };
}

export interface DecideContext {
  userId: string;
  ip?: string;
  userAgent?: string;
}

/** «نفّذ» أو «إلغاء» ممن طلب فقط. المطالبة ذرية فلا يُنفَّذ الطلب مرتين مع نقرتين أو نسختين. */
export async function decideAction(
  agentId: string,
  actionId: string,
  decision: "confirm" | "cancel",
  ctx: DecideContext,
): Promise<AgentActionDTO> {
  return guard(async () => {
    const agent = await getAgentOr404(agentId);
    const [act] = await db
      .select()
      .from(agentStudioActions)
      .where(and(eq(agentStudioActions.id, actionId), eq(agentStudioActions.agentId, agentId)))
      .limit(1);
    if (!act) throw new AgentStudioError(404, "الطلب غير موجود");
    if (act.requestedBy !== ctx.userId) throw new AgentStudioError(403, "هذا الطلب لا يقرره إلا من طلبه");
    const now = new Date();
    if (effectiveActionStatus(act.status as AgentActionStatus, act.expiresAt, now) === "expired" && act.status === "pending") {
      await db.update(agentStudioActions).set({ status: "expired" }).where(and(eq(agentStudioActions.id, act.id), eq(agentStudioActions.status, "pending")));
      throw new AgentStudioError(409, "انتهت مهلة الطلب دون تنفيذ. اطلبه من البوت من جديد ليقرأ الحالة الحالية.");
    }
    const [claimed] = await db
      .update(agentStudioActions)
      .set({ status: decision === "cancel" ? "cancelled" : "running", decidedBy: ctx.userId, decidedAt: now })
      .where(and(eq(agentStudioActions.id, act.id), eq(agentStudioActions.status, "pending"), sql`${agentStudioActions.expiresAt} > now()`))
      .returning();
    if (!claimed) throw new AgentStudioError(409, "قُرر هذا الطلب من قبل");
    if (decision === "cancel") return toActionDTO(claimed, ctx.userId);

    const finish = async (values: Partial<AgentStudioActionRow>) => {
      const [row] = await db.update(agentStudioActions).set(values).where(eq(agentStudioActions.id, act.id)).returning();
      return toActionDTO(row, ctx.userId);
    };
    // صلاحيات لحظة التنفيذ لا لحظة الطلب
    const perms = await getEffectiveUserPermissions(ctx.userId);
    const action = getChatAction(act.actionKey) ?? (await resolveConnectorAction(act.actionKey, agentId, perms));
    if (!action) return finish({ status: "failed", errorAr: "هذا النوع من الطلبات لم يعد متاحًا" });
    if (!perms.includes("*") && !action.permissions.some((c) => perms.includes(c))) {
      return finish({ status: "failed", errorAr: `لم تعد تملك صلاحية «${action.labelAr}»` });
    }
    const actx: ActionContext = { userId: ctx.userId, perms, agentName: agent.name, ip: ctx.ip, userAgent: ctx.userAgent };
    // لا نعلن الفشل بمهلة والكتابة ما زالت جارية: النتيجة تُسجَّل حين تنتهي فعلًا،
    // وإن طالت أكثر من 20 ثانية نعيد البطاقة «جارٍ التنفيذ…» وتتحدث وحدها لاحقًا.
    const settled = action
      .execute(act.payload, actx, act.targetVersion)
      .then((out) => finish({ status: "executed", resultAr: out.resultAr, link: out.link }))
      .catch((err) => {
        if (err instanceof ActionError) return finish({ status: "failed", errorAr: err.message });
        console.error(`[agent-studio] execute ${act.actionKey} failed:`, err instanceof Error ? err.message : err);
        return finish({ status: "failed", errorAr: friendlyRunError(err instanceof Error ? err.message : String(err)) });
      });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 20_000);
    });
    const done = await Promise.race([settled, slow]);
    if (timer) clearTimeout(timer);
    return done ?? toActionDTO(claimed, ctx.userId);
  });
}

/** يُغلق الطلبات التي فاتت مهلتها (العرض يعاملها منتهية قبل ذلك أيضًا). */
export async function expireStaleActions(): Promise<number> {
  const rows = await db
    .update(agentStudioActions)
    .set({ status: "expired" })
    .where(and(eq(agentStudioActions.status, "pending"), lt(agentStudioActions.expiresAt, new Date())))
    .returning({ id: agentStudioActions.id });
  return rows.length;
}

/** Claude يشترط أن تبدأ بالمستخدم وتتناوب الأدوار؛ ندمج المتتالي احتياطًا. */
function mergeTail(msgs: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of msgs) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) out[out.length - 1] = { role: m.role, content: `${last.content}\n\n${m.content}` };
    else out.push({ ...m });
  }
  return out;
}
