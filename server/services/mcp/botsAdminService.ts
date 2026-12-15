/**
 * خدمة صفحة «صلاحيات البوتات»: قراءة السياسة وكتابتها، وإنشاء حساب بوت بدوره وتوكنه،
 * والإيقاف الفوري، وتبديل التوكن، وتغيير الدور. كل كتابة على السياسة داخل معاملة بقفل
 * الصف، والذاكرة المؤقتة في النسخة الأخرى تلحق خلال 5 ثوانٍ.
 */
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { botPublisherTokens, systemSettings, userRoles, users } from "@shared/schema";
import { MCP_ENDPOINT_PATH, MCP_POLICY_SETTING_KEY, parseMcpPolicy, type McpBotPolicy, type McpPolicy } from "@shared/mcpDashboard";
import {
  isRoleAllowedForBot,
  normalizeBotSave,
  type McpBotCreate,
  type McpBotSave,
  type McpBotView,
  type McpBotsOverview,
} from "@shared/mcpBotsAdmin";
import { db } from "../../db";
import { getEffectiveUserPermissions, invalidateUserPermissionCache } from "../../rbac";
import { MCP_MANAGED_BOT_ID_PREFIX, issueManagedBotToken, revokeAllTokensForUser } from "../botPublisherTokenService";
import { _resetPolicyCacheForTests } from "./store";
import { loadBotSocialTokens } from "../socialPublishing/botSocialLogic";

export { buildCatalogView } from "@shared/mcpBotsAdmin";

export class McpBotsAdminError extends Error {
  constructor(message: string, public readonly status = 400, public readonly code = "INVALID") {
    super(message);
    this.name = "McpBotsAdminError";
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function rowsOf<T>(result: unknown): T[] {
  const r = result as { rows?: T[] } | T[];
  return Array.isArray(r) ? r : (r.rows ?? []);
}

/** يقرأ السياسة بقفل الصف ثم يكتب نتيجة mutate. صف مفقود يُنشأ (والموصل يبقى مطفأ). */
async function mutatePolicy<T>(mutate: (policy: McpPolicy, tx: Tx) => Promise<T> | T): Promise<T> {
  const result = await db.transaction(async (tx) => {
    const locked = await tx.execute(sql`select value from system_settings where key = ${MCP_POLICY_SETTING_KEY} for update`);
    const current = rowsOf<{ value: unknown }>(locked)[0]?.value;
    const policy = parseMcpPolicy(current);
    const out = await mutate(policy, tx);
    const value = { enabled: policy.enabled, bots: policy.bots };
    await tx
      .insert(systemSettings)
      .values({ key: MCP_POLICY_SETTING_KEY, value, category: "integrations", isPublic: false })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
    return out;
  });
  _resetPolicyCacheForTests();
  return result;
}

async function readPolicyFresh(): Promise<McpPolicy> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, MCP_POLICY_SETTING_KEY)).limit(1);
  return parseMcpPolicy(row?.value);
}

async function assignableRoles(): Promise<Array<{ id: string; name: string; nameAr: string; status: string }>> {
  const result = await db.execute(sql`select id, name, name_ar, coalesce(to_jsonb(r) ->> 'status', 'active') as status from roles r order by created_at, name`);
  return rowsOf<{ id: string; name: string; name_ar: string; status: string }>(result).map((r) => ({ id: r.id, name: r.name, nameAr: r.name_ar, status: r.status }));
}

export async function loadOverview(): Promise<McpBotsOverview> {
  const policy = await readPolicyFresh();
  const ids = Object.keys(policy.bots);
  const [roleRows, accountRows, tokenRows, recentRows] = await Promise.all([
    assignableRoles(),
    ids.length ? db.select({ id: users.id, role: users.role, status: users.status, firstName: users.firstName }).from(users).where(inArray(users.id, ids)) : Promise.resolve([]),
    ids.length
      ? db
          .select({ id: botPublisherTokens.id, userId: botPublisherTokens.userId, prefix: botPublisherTokens.tokenPrefix, expiresAt: botPublisherTokens.expiresAt, lastUsedAt: botPublisherTokens.lastUsedAt })
          .from(botPublisherTokens)
          .where(and(inArray(botPublisherTokens.userId, ids), isNull(botPublisherTokens.revokedAt), gt(botPublisherTokens.expiresAt, new Date())))
      : Promise.resolve([]),
    ids.length
      ? db.execute(sql`select actor_id, created_at, outcome, metadata from (
          select actor_id, created_at, outcome, metadata, row_number() over (partition by actor_id order by created_at desc) rn
          from bot_editor_operations where operation = 'mcp.call' and actor_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
            and created_at > now() - interval '30 days') t where rn <= 8 order by created_at desc`)
      : Promise.resolve([]),
  ]);
  const roleLabel = new Map(roleRows.map((r) => [r.name, r.nameAr]));
  const supers = new Map<string, boolean>();
  await Promise.all(ids.map(async (id) => supers.set(id, (await getEffectiveUserPermissions(id)).includes("*"))));
  const recent = rowsOf<{ actor_id: string; created_at: string | Date; outcome: string; metadata: Record<string, unknown> | null }>(recentRows);

  const bots: McpBotView[] = ids.map((userId) => {
    const bot = policy.bots[userId];
    const account = accountRows.find((a) => a.id === userId);
    return {
      userId,
      name: bot.name,
      mascot: bot.mascot,
      level: bot.full ? "full" : bot.level,
      full: bot.full,
      disabled: bot.disabled,
      managed: bot.managed,
      manageBots: bot.manageBots,
      anyPublisher: bot.anyPublisher === true,
      botApis: bot.botApis,
      domains: bot.domains,
      read: bot.read,
      write: bot.write,
      sensitive: bot.sensitive,
      deny: bot.deny,
      account: {
        exists: Boolean(account),
        role: account?.role ?? null,
        roleLabelAr: account ? (roleLabel.get(account.role) ?? account.role) : null,
        superuser: supers.get(userId) === true,
        active: account?.status === "active" || account?.status === "pending",
      },
      tokens: tokenRows
        .filter((t) => t.userId === userId)
        .map((t) => ({ id: t.id, prefix: t.prefix, expiresAt: t.expiresAt.toISOString(), lastUsedAt: t.lastUsedAt ? t.lastUsedAt.toISOString() : null })),
      recent: recent
        .filter((r) => r.actor_id === userId)
        .map((r) => ({
          at: new Date(r.created_at).toISOString(),
          op: typeof r.metadata?.op === "string" ? r.metadata.op : null,
          tool: typeof r.metadata?.tool === "string" ? r.metadata.tool : null,
          outcome: r.outcome,
          reason: typeof r.metadata?.reason === "string" ? r.metadata.reason : null,
        })),
    };
  });
  return {
    enabled: policy.enabled,
    bots,
    roles: roleRows
      .filter((r) => r.status === "active")
      .map((r) => ({ name: r.name, labelAr: r.nameAr, allowed: isRoleAllowedForBot(r.name) })),
    endpoint: MCP_ENDPOINT_PATH,
    socialIdentities: loadBotSocialTokens().map((entry) => entry.name),
  };
}

async function assertNotSuperuser(userId: string): Promise<void> {
  if ((await getEffectiveUserPermissions(userId)).includes("*")) {
    throw new McpBotsAdminError("هذا حساب إدارة عليا، والموصل يرفضه. أنشئ حساب بوت مخصصًا.", 409, "SUPERUSER_ACCOUNT");
  }
}

export async function saveBot(userId: string, input: McpBotSave): Promise<McpBotPolicy> {
  return mutatePolicy(async (policy) => {
    const previous = policy.bots[userId];
    if (!previous) throw new McpBotsAdminError("البوت غير مسجّل في الموصل", 404, "NOT_FOUND");
    if (!input.disabled) await assertNotSuperuser(userId);
    const social = input.botApis?.social;
    if (social && !loadBotSocialTokens().some((entry) => entry.name === social)) {
      throw new McpBotsAdminError("هوية إكس غير موجودة في إعدادات الخادم", 400, "UNKNOWN_SOCIAL_IDENTITY");
    }
    const next = normalizeBotSave(input, previous);
    policy.bots[userId] = next;
    return next;
  });
}

export async function setConnectorEnabled(enabled: boolean): Promise<void> {
  await mutatePolicy((policy) => {
    policy.enabled = enabled;
  });
}

async function resolveRole(roleName: string, tx: Tx | typeof db = db) {
  if (!isRoleAllowedForBot(roleName)) throw new McpBotsAdminError("أدوار الإدارة العليا غير مسموحة للبوتات", 403, "ROLE_BLOCKED");
  const result = await tx.execute(sql`select id, name, coalesce(to_jsonb(r) ->> 'status', 'active') as status from roles r where name = ${roleName} limit 1`);
  const role = rowsOf<{ id: string; name: string; status: string }>(result)[0];
  if (!role) throw new McpBotsAdminError("دور غير معروف", 400, "ROLE_UNKNOWN");
  if (role.status !== "active") throw new McpBotsAdminError("هذا الدور غير مفعّل", 400, "ROLE_INACTIVE");
  return role;
}

export interface CreatedBot {
  userId: string;
  name: string;
  token: string;
  tokenPrefix: string;
  expiresAt: string;
  endpoint: string;
}

/** ينشئ حساب موظف للبوت (بلا بريد ولا كلمة مرور، فلا يدخل اللوحة)، بدوره، وتوكنه، ويسجله في الموصل. */
export async function createBot(actorId: string, input: McpBotCreate): Promise<CreatedBot> {
  const userId = `${MCP_MANAGED_BOT_ID_PREFIX}${nanoid()}`;
  const role = await resolveRole(input.role);
  const issued = await mutatePolicy(async (policy, tx) => {
    await tx.insert(users).values({
      id: userId,
      email: null,
      passwordHash: null,
      firstName: input.name,
      lastName: null,
      role: role.name,
      status: "active",
      isProfileComplete: true,
      authProvider: "local",
    });
    await tx.insert(userRoles).values({ userId, roleId: role.id, assignedBy: actorId });
    const token = await issueManagedBotToken(tx, { userId, issuedByUserId: actorId, label: `MCP · ${input.name}` });
    policy.bots[userId] = {
      name: input.name,
      mascot: input.mascot,
      managed: true,
      manageBots: false,
      disabled: false,
      level: input.level,
      full: input.level === "full",
      domains: {},
      read: [],
      write: [],
      sensitive: [],
      deny: [],
    };
    return token;
  });
  invalidateUserPermissionCache(userId);
  return { userId, name: input.name, token: issued.token, tokenPrefix: issued.tokenPrefix, expiresAt: issued.expiresAt.toISOString(), endpoint: MCP_ENDPOINT_PATH };
}

async function requireRegistered(userId: string): Promise<McpBotPolicy> {
  const bot = (await readPolicyFresh()).bots[userId];
  if (!bot) throw new McpBotsAdminError("البوت غير مسجّل في الموصل", 404, "NOT_FOUND");
  return bot;
}

export async function rotateBotToken(actorId: string, userId: string): Promise<CreatedBot> {
  const bot = await requireRegistered(userId);
  await assertNotSuperuser(userId);
  const [account] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!account) throw new McpBotsAdminError("حساب البوت غير موجود", 404, "NOT_FOUND");
  const issued = await db.transaction((tx) => issueManagedBotToken(tx, { userId, issuedByUserId: actorId, label: `MCP · ${bot.name}` }));
  return { userId, name: bot.name, token: issued.token, tokenPrefix: issued.tokenPrefix, expiresAt: issued.expiresAt.toISOString(), endpoint: MCP_ENDPOINT_PATH };
}

/** إيقاف فوري: يُعلَّم البوت موقوفًا وتُبطل كل توكناته. */
export async function stopBot(userId: string): Promise<{ revoked: number }> {
  await mutatePolicy((policy) => {
    const bot = policy.bots[userId];
    if (!bot) throw new McpBotsAdminError("البوت غير مسجّل في الموصل", 404, "NOT_FOUND");
    bot.disabled = true;
  });
  return { revoked: await revokeAllTokensForUser(userId) };
}

/** يستبدل أدوار حساب البوت بدور واحد. لحسابات الموصل المسجّلة فقط. */
export async function setBotRole(actorId: string, userId: string, roleName: string): Promise<void> {
  await requireRegistered(userId);
  await assertNotSuperuser(userId);
  const role = await resolveRole(roleName);
  await db.transaction(async (tx) => {
    await tx.delete(userRoles).where(eq(userRoles.userId, userId));
    await tx.insert(userRoles).values({ userId, roleId: role.id, assignedBy: actorId });
    await tx.update(users).set({ role: role.name }).where(eq(users.id, userId));
  });
  invalidateUserPermissionCache(userId);
}

/**
 * يضيف عمليات محددة إلى قوائم بوت مسجّل (قراءة/كتابة بمعرّف صريح)، دون لمس بقية سياسته.
 * يستعمله «محاسب سبق» في إعدادات الدفع ليأخذ البوت المختار عملياته فقط.
 */
export async function grantBotOperations(userId: string, ops: { read: readonly string[]; write: readonly string[] }): Promise<void> {
  await assertNotSuperuser(userId);
  await mutatePolicy((policy) => {
    const bot = policy.bots[userId];
    if (!bot) throw new McpBotsAdminError("البوت غير مسجّل في الموصل. أنشئه من «صلاحيات البوتات» أولًا.", 404, "NOT_FOUND");
    const add = (list: string[], extra: readonly string[]) => Array.from(new Set([...list, ...extra]));
    bot.read = add(bot.read, ops.read);
    bot.write = add(bot.write, ops.write);
    bot.deny = bot.deny.filter((id) => !ops.read.includes(id) && !ops.write.includes(id));
    if (ops.write.length && bot.level === "read") bot.level = "custom";
  });
}

/** أسماء البوتات المسجلة في الموصل (لقائمة الاختيار). */
export async function listRegisteredBots(): Promise<Array<{ userId: string; name: string; disabled: boolean }>> {
  const policy = await readPolicyFresh();
  return Object.entries(policy.bots).map(([userId, b]) => ({ userId, name: b.name, disabled: b.disabled }));
}
