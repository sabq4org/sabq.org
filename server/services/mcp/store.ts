/**
 * طبقة البيانات للموصل: السياسة (system_settings)، السجل (bot_editor_operations)،
 * ومنع التكرار، وتحميل هوية الموظف للجسر.
 */
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { botEditorOperations, systemSettings, users } from "@shared/schema";
import { MCP_POLICY_SETTING_KEY, parseMcpPolicy, type McpPolicy } from "@shared/mcpDashboard";
import { db } from "../../db";
import { canUsePersonalTokenAccount } from "../botPublisherTokenService";
import { getEffectiveUserPermissions } from "../../rbac";

const POLICY_CACHE_MS = 5_000;
let policyCache: { value: McpPolicy; at: number } | null = null;

/** صف مفقود أو معطوب = الموصل مطفأ. */
export async function loadMcpPolicy(): Promise<McpPolicy> {
  if (policyCache && Date.now() - policyCache.at < POLICY_CACHE_MS) return policyCache.value;
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, MCP_POLICY_SETTING_KEY))
    .limit(1);
  const value = parseMcpPolicy(row?.value);
  policyCache = { value, at: Date.now() };
  return value;
}

export function _resetPolicyCacheForTests() {
  policyCache = null;
}

/** حسابات الإدارة العليا ممنوعة: صلاحياتها «*» فلا تحميها صلاحيات المسارات. */
export async function isSuperuserAccount(userId: string): Promise<boolean> {
  const permissions = await getEffectiveUserPermissions(userId);
  return permissions.includes("*");
}

/** نفس شكل passport.deserializeUser، مع فحص الحظر والتعليق في كل نداء. */
export async function loadBridgeUser(userId: string): Promise<Express.User | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user || !canUsePersonalTokenAccount(user)) return null;
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified === true,
    role: user.role,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    profileImageUrl: user.profileImageUrl ?? null,
    allowedLanguages: user.allowedLanguages || [],
    hasPressCard: user.hasPressCard || false,
  } as unknown as Express.User;
}

export interface McpAuditEntry {
  userId: string;
  botName: string;
  tokenPrefix: string;
  tool: string;
  operationId?: string;
  outcome: "ok" | "error" | "denied" | "duplicate";
  status?: number;
  ms?: number;
  reason?: string;
  idempotencyKey?: string;
}

/** بلا نصوص ولا توكنات: من، أي أداة، أي عملية، النتيجة، المدة. */
export async function recordMcpAudit(entry: McpAuditEntry): Promise<void> {
  try {
    await db.insert(botEditorOperations).values({
      actorId: entry.userId,
      operation: "mcp.call",
      outcome: entry.outcome,
      metadata: {
        via: "mcp",
        bot: entry.botName,
        tokenPrefix: entry.tokenPrefix,
        tool: entry.tool,
        ...(entry.operationId ? { op: entry.operationId } : {}),
        ...(entry.status !== undefined ? { status: entry.status } : {}),
        ...(entry.ms !== undefined ? { ms: entry.ms } : {}),
        ...(entry.reason ? { reason: entry.reason } : {}),
        ...(entry.idempotencyKey ? { idem: entry.idempotencyKey } : {}),
      },
    });
  } catch {
    console.error("[MCP] audit write failed");
  }
}

export type WriteReservation =
  | { state: "reserved"; id: string }
  | { state: "done"; status: number | null }
  | { state: "pending" };

/**
 * يحجز مفتاح منع التكرار ذريًا قبل الكتابة (يعمل عبر النسختين): قفل استشاري
 * داخل معاملة قصيرة على (الموظف، المفتاح)، ثم فحص السجل، ثم صف «pending».
 * طلب متزامن بالمفتاح نفسه إما يفشل في أخذ القفل أو يرى الصف فلا يكرر التنفيذ.
 */
export async function reserveIdempotentWrite(entry: {
  userId: string; key: string; botName: string; tokenPrefix: string; operationId: string;
}): Promise<WriteReservation> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return db.transaction(async (tx) => {
    const lock = await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${`mcp:${entry.userId}:${entry.key}`})) as ok`);
    const ok = (lock as unknown as { rows?: Array<{ ok: boolean }> }).rows?.[0]?.ok ?? (lock as unknown as Array<{ ok: boolean }>)[0]?.ok;
    if (!ok) return { state: "pending" } as const;
    const [prior] = await tx
      .select({ outcome: botEditorOperations.outcome, metadata: botEditorOperations.metadata })
      .from(botEditorOperations)
      .where(
        and(
          eq(botEditorOperations.actorId, entry.userId),
          eq(botEditorOperations.operation, "mcp.call"),
          gt(botEditorOperations.createdAt, since),
          sql`${botEditorOperations.metadata}->>'idem' = ${entry.key}`,
          sql`${botEditorOperations.outcome} in ('ok', 'pending')`,
        ),
      )
      .orderBy(desc(botEditorOperations.createdAt))
      .limit(1);
    if (prior?.outcome === "pending") return { state: "pending" } as const;
    if (prior) {
      const status = (prior.metadata as { status?: unknown } | null)?.status;
      return { state: "done", status: typeof status === "number" ? status : null } as const;
    }
    const [row] = await tx
      .insert(botEditorOperations)
      .values({
        actorId: entry.userId,
        operation: "mcp.call",
        outcome: "pending",
        metadata: { via: "mcp", bot: entry.botName, tokenPrefix: entry.tokenPrefix, tool: "sabq_call", op: entry.operationId, idem: entry.key },
      })
      .returning({ id: botEditorOperations.id });
    return { state: "reserved", id: row.id } as const;
  });
}

/** يغلق صف الحجز بالنتيجة. فشل التنفيذ يحرر المفتاح لإعادة المحاولة (outcome=error). */
export async function finishIdempotentWrite(id: string, result: { outcome: "ok" | "error"; status?: number; ms: number; reason?: string }): Promise<void> {
  try {
    await db
      .update(botEditorOperations)
      .set({
        outcome: result.outcome,
        metadata: sql`coalesce(${botEditorOperations.metadata}, '{}'::jsonb) || ${JSON.stringify({
          ...(result.status !== undefined ? { status: result.status } : {}),
          ms: result.ms,
          ...(result.reason ? { reason: result.reason } : {}),
        })}::jsonb`,
      })
      .where(eq(botEditorOperations.id, id));
  } catch {
    console.error("[MCP] audit finish failed");
  }
}
