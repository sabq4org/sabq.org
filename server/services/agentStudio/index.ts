/**
 * استوديو بوتات سبق — خدمة المرحلة الأولى (كل Drizzle هنا وفق ADR-001).
 * البوتات وإسناد المهام والتشغيل والمحادثة والجدولة على القائد.
 * القدرات قراءة فقط؛ المحادثة تمر بموجّه طلبات عبر aiGateway بنموذج البوت.
 */
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  agentStudioAgents,
  agentStudioAssignments,
  agentStudioMessages,
  agentStudioRuns,
  aiUsageLogs,
  type AgentStudioAgentRow,
  type AgentStudioAssignmentRow,
  type AgentStudioRunRow,
} from "@shared/schema";
import {
  AGENT_MAX_CONSECUTIVE_FAILURES,
  AGENT_MODELS,
  AGENT_RUN_STALE_MS,
  AGENT_STUDIO_PAUSED_SETTING,
  AGENT_STATE_LABELS,
  agentSlugBase,
  computeNextRunAt,
  deriveAgentState,
  getCapability,
  parseRouterDecision,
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

export class AgentStudioError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const NOT_READY = "الاستوديو غير مهيأ بعد: ملف SQL لم يُنفذ على القاعدة.";

function isMissingTable(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "42P01" || e?.cause?.code === "42P01";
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

function riyadhDayStartUtc(now = new Date()): Date {
  const local = new Date(now.getTime() + 3 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 3 * 3600_000);
}

export const featureKeyFor = (slug: string) => `agent-studio-${slug}`;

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
      return { ready: true, paused, agents: [], counts: { running: 0, waiting: 0, error: 0, paused: 0 } };
    }
    const ids = agents.map((a) => a.id);
    const [assignments, lastRuns, lastMsgs, costs] = await Promise.all([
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
      db
        .select({ featureKey: aiUsageLogs.featureKey, usd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedCostUsd}),0)::float8` })
        .from(aiUsageLogs)
        .where(and(gte(aiUsageLogs.createdAt, riyadhDayStartUtc()), sql`${aiUsageLogs.featureKey} like 'agent-studio-%'`))
        .groupBy(aiUsageLogs.featureKey),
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
      });
      if (state !== "idle") counts[state]++;
      const enabledNext = asg
        .filter((x) => x.isEnabled && x.nextRunAt)
        .map((x) => new Date(x.nextRunAt as Date).getTime())
        .sort((p, q) => p - q)[0];
      let stateDetail: string = AGENT_STATE_LABELS[state];
      if (state === "error") {
        stateDetail = a.consecutiveFailures >= AGENT_MAX_CONSECUTIVE_FAILURES
          ? `أوقف نفسه بعد ${a.consecutiveFailures} إخفاقات متتالية`
          : `فشل آخر تشغيل${run?.errorAr ? `: ${run.errorAr}` : ""}`;
      } else if (state === "running") {
        stateDetail = `يعمل الآن: ${getCapability(run!.capabilityKey)?.labelAr ?? run!.capabilityKey}`;
      } else if (state === "waiting") {
        stateDetail = card?.summaryAr ?? stateDetail;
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
        costTodayUsd: Number(costs.find((c) => c.featureKey === featureKeyFor(a.slug))?.usd ?? 0),
        consecutiveFailures: a.consecutiveFailures,
        assignments: asg.map(toAssignmentDTO),
      };
    });
    return { ready: true, paused, agents: dto, counts };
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

export async function listMessages(agentId: string, limit = 80): Promise<AgentMessageDTO[]> {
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
    return rows.map((m) => {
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
              status: run.status as "running" | "succeeded" | "failed",
              meta: runMeta(run),
            }
          : null,
        createdAt: iso(m.createdAt)!,
      };
    });
  });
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
    if (input.status !== undefined) {
      patch.status = input.status;
      // الاستئناف يصفّر عداد الإخفاقات ليخرج البوت من «متعثر»
      if (input.status === "active") patch.consecutiveFailures = 0;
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
      .set({ deletedAt: new Date(), deletedBy: userId, status: "paused", updatedAt: new Date() })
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
      const result = await Promise.race([
        handler(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("انتهت مهلة التشغيل (30 ثانية)")), 30_000)),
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
        await db.update(agentStudioAgents).set({ status: "paused" }).where(eq(agentStudioAgents.id, agentId));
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

/** الجدولة: يطالب ذريًا بكل مهمة مستحقة (آمن مع نسختين) ثم يشغّلها. يُستدعى على القائد. */
export async function runDueAssignments(now = new Date()): Promise<number> {
  if (await isStudioPaused()) return 0;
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
      .where(and(eq(agentStudioAssignments.id, d.id), eq(agentStudioAssignments.nextRunAt, d.nextRunAt as Date)))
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

function routerSystemPrompt(agent: AgentStudioAgentRow, caps: { key: string; hint: string }[]): string {
  const list = caps.length ? caps.map((c) => `- ${c.key}: ${c.hint}`).join("\n") : "- (لا مهام مسندة)";
  return [
    `أنت «${agent.name}»، بوت في استوديو بوتات صحيفة سبق. تتحدث مع مسؤول الصحيفة بعربية مختصرة وودودة.`,
    `دورك كما كتبه المسؤول: ${agent.roleDescription || "غير محدد"}`,
    "مهامك المتاحة (لا تملك غيرها):",
    list,
    "إذا طلب المسؤول شيئًا تؤديه إحدى مهامك فشغّلها. لا تخترع أرقامًا أو حقائق عن الصحيفة أبدًا؛ الأرقام تأتي فقط من تشغيل المهام.",
    "إذا طلب شيئًا خارج مهامك فقل ذلك بوضوح واذكر ما تستطيعه.",
    'ردك JSON فقط بأحد شكلين: {"action":"run","capability":"<مفتاح المهمة>","reply":"<جملة قصيرة>"} أو {"action":"answer","reply":"<ردك>"}',
  ].join("\n");
}

export async function chat(agentId: string, text: string, userId: string): Promise<void> {
  return guard(async () => {
    const agent = await getAgentOr404(agentId);
    const clean = text.trim().slice(0, 2000);
    if (!clean) throw new AgentStudioError(400, "الرسالة فارغة");
    await db.insert(agentStudioMessages).values({ agentId, authorType: "user", authorId: userId, kind: "text", content: clean });

    const asg = await db
      .select()
      .from(agentStudioAssignments)
      .where(and(eq(agentStudioAssignments.agentId, agentId), eq(agentStudioAssignments.isEnabled, true)));
    const caps = asg
      .map((a) => getCapability(a.capabilityKey))
      .filter((c): c is NonNullable<typeof c> => !!c)
      .map((c) => ({ key: c.key, hint: c.routerHint }));

    const history = await db
      .select()
      .from(agentStudioMessages)
      .where(and(eq(agentStudioMessages.agentId, agentId), eq(agentStudioMessages.kind, "text")))
      .orderBy(desc(agentStudioMessages.createdAt))
      .limit(8);
    history.reverse();
    const messages = history.map((m) => ({
      role: (m.authorType === "user" ? "user" : "assistant") as "user" | "assistant",
      content: m.content,
    }));

    let raw = "";
    try {
      const res = await aiGateway.complete({
        feature: featureKeyFor(agent.slug),
        userId,
        model: { provider: agent.modelProvider as "anthropic", modelId: agent.modelId },
        timeoutMs: 30_000,
        messages: [{ role: "system", content: routerSystemPrompt(agent, caps) }, ...messages],
        options: { maxTokens: 600, jsonMode: true },
      });
      raw = res.truncated ? "" : res.content;
    } catch (err) {
      // التفاصيل التقنية للسجل فقط؛ المحادثة تعرض سببًا مفهومًا
      console.error("[agent-studio] chat model call failed:", err instanceof Error ? err.message : err);
      await db.insert(agentStudioMessages).values({
        agentId,
        authorType: "system",
        kind: "error",
        content: "تعذر الوصول إلى نموذج الذكاء الآن. جرّب بعد قليل، أو شغّل المهمة مباشرة من زر «شغّل الآن».",
      });
      return;
    }
    const decision = parseRouterDecision(raw, caps.map((c) => c.key));
    await db.insert(agentStudioMessages).values({ agentId, authorType: "agent", kind: "text", content: decision.reply });
    if (decision.action === "run") {
      await runCapability(agentId, decision.capability, "chat", userId);
    }
  });
}
