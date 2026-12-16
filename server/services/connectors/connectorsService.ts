/**
 * خدمة «الموصلات»: حفظ الموصلات وأسرارها المشفرة، اكتشاف الأدوات، تسجيل الدخول،
 * الإيقاف الفوري، الحد اليومي، السجل، والإيقاف الآلي حين يرفض الدخول (تنبيه واحد).
 * docs/systems/connectors/SYSTEM.md
 */
import { and, desc, eq, gte, inArray, isNull, like, sql } from "drizzle-orm";
import { agentStudioActions, agentStudioAgents, connectorCalls, connectors, type ConnectorRow } from "@shared/schema";
import {
  CONNECTORS_MANAGE_PERMISSION,
  CONNECTOR_GALLERY,
  effectiveToolMode,
  slugifyConnectorName,
  validateConnectorUrl,
  type ConnectorAuthType,
  type ConnectorCallView,
  type ConnectorStatus,
  type ConnectorToolMode,
  type ConnectorView,
  type ConnectorsOverview,
  type connectorCreateSchema,
  type connectorUpdateSchema,
} from "@shared/connectors";
import type { z } from "zod";
import { db } from "../../db";
import { McpCallError, assertPublicUrl, callTool, listTools, type ToolCallOutput } from "./mcpClient";
import { buildAuthorizeUrl, discoverAuthServer, exchangeCode, newPkce, newState, refreshTokens, registerClient } from "./oauth";
import {
  decryptJson,
  encryptJson,
  encryptionReady,
  redactSecrets,
  secretHint,
  sha256Hex,
  type ConnectorSecret,
  type OAuthPending,
} from "./secrets";

export class ConnectorError extends Error {
  constructor(public status: number, message: string, public code = "CONNECTOR_ERROR") {
    super(message);
  }
}

/** بداية اليوم بتوقيت الرياض (UTC+3 بلا توقيت صيفي). */
export function riyadhDayStart(now = new Date()): Date {
  const shifted = new Date(now.getTime() + 3 * 3600_000);
  shifted.setUTCHours(0, 0, 0, 0);
  return new Date(shifted.getTime() - 3 * 3600_000);
}

async function getRow(id: string): Promise<ConnectorRow> {
  const [row] = await db.select().from(connectors).where(and(eq(connectors.id, id), isNull(connectors.deletedAt))).limit(1);
  if (!row) throw new ConnectorError(404, "الموصل غير موجود", "NOT_FOUND");
  return row;
}

async function usageToday(ids: string[]): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  if (!ids.length) return out;
  const rows = await db
    .select({ cid: connectorCalls.connectorId, tool: connectorCalls.toolName, n: sql<number>`count(*)::int` })
    .from(connectorCalls)
    .where(and(inArray(connectorCalls.connectorId, ids), gte(connectorCalls.createdAt, riyadhDayStart()), sql`${connectorCalls.kind} <> 'test'`))
    .groupBy(connectorCalls.connectorId, connectorCalls.toolName);
  for (const r of rows) {
    if (!out.has(r.cid)) out.set(r.cid, new Map());
    out.get(r.cid)!.set(r.tool, r.n);
  }
  return out;
}

function toView(row: ConnectorRow, usage: Map<string, number> | undefined): ConnectorView {
  const modes = (row.toolModes ?? {}) as Record<string, ConnectorToolMode>;
  const tools = (row.tools ?? []).map((t) => ({
    name: t.name,
    title: t.title || t.name,
    description: t.description ?? "",
    readOnly: t.readOnly,
    mode: effectiveToolMode(modes[t.name], t.readOnly),
    usesToday: usage?.get(t.name) ?? 0,
  }));
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    galleryKey: row.galleryKey,
    url: row.url,
    authType: row.authType as ConnectorAuthType,
    status: row.status as ConnectorStatus,
    enabled: row.enabled,
    hasSecret: !!row.secretEnc,
    secretHint: row.secretHint,
    allowedAgentIds: (row.allowedAgentIds ?? []) as string[],
    dailyLimit: row.dailyLimit,
    lastError: row.lastError,
    lastErrorAt: row.lastErrorAt?.toISOString() ?? null,
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    usesToday: [...(usage?.values() ?? [])].reduce((a, b) => a + b, 0),
    tools,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function loadOverview(): Promise<ConnectorsOverview> {
  const rows = await db.select().from(connectors).where(isNull(connectors.deletedAt)).orderBy(desc(connectors.createdAt));
  const usage = await usageToday(rows.map((r) => r.id));
  const agents = await db
    .select({ id: agentStudioAgents.id, name: agentStudioAgents.name, avatarKey: agentStudioAgents.avatarKey })
    .from(agentStudioAgents)
    .where(isNull(agentStudioAgents.deletedAt))
    .orderBy(agentStudioAgents.name);
  const [pending] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(agentStudioActions)
    .where(and(eq(agentStudioActions.status, "pending"), like(agentStudioActions.actionKey, "cx\\_%"), sql`${agentStudioActions.expiresAt} > now()`));
  const views = rows.map((r) => toView(r, usage.get(r.id)));
  return {
    connectors: views,
    agents,
    gallery: CONNECTOR_GALLERY,
    pendingApprovals: pending?.n ?? 0,
    callsToday: views.reduce((a, v) => a + v.usesToday, 0),
    encryptionReady: encryptionReady(),
  };
}

export async function getConnectorView(id: string): Promise<ConnectorView> {
  const row = await getRow(id);
  const usage = await usageToday([id]);
  return toView(row, usage.get(id));
}

export async function listCalls(id: string, limit = 30): Promise<ConnectorCallView[]> {
  await getRow(id);
  const rows = await db
    .select({ c: connectorCalls, agentName: agentStudioAgents.name })
    .from(connectorCalls)
    .leftJoin(agentStudioAgents, eq(agentStudioAgents.id, connectorCalls.agentId))
    .where(eq(connectorCalls.connectorId, id))
    .orderBy(desc(connectorCalls.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows.map(({ c, agentName }) => ({
    id: c.id,
    tool: c.toolName,
    agentName: agentName ?? null,
    kind: c.kind as ConnectorCallView["kind"],
    ok: c.ok,
    errorAr: c.errorAr,
    durationMs: c.durationMs,
    createdAt: c.createdAt.toISOString(),
  }));
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugifyConnectorName(name).slice(0, 40);
  for (let i = 0; i < 20; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    const [hit] = await db.select({ id: connectors.id }).from(connectors).where(eq(connectors.slug, slug)).limit(1);
    if (!hit) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function encryptKey(secret: string): { secretEnc: string; secretHint: string } {
  if (!encryptionReady()) throw new ConnectorError(503, "مفتاح تشفير الموصلات غير مضبوط على الخادم", "NO_ENCRYPTION");
  const payload: ConnectorSecret = { kind: "key", key: secret.trim() };
  return { secretEnc: encryptJson(payload), secretHint: secretHint(secret) };
}

export async function createConnector(input: z.infer<typeof connectorCreateSchema>, userId: string): Promise<ConnectorView> {
  const checked = validateConnectorUrl(input.url);
  if (!checked.ok) throw new ConnectorError(400, checked.messageAr, "BAD_URL");
  try {
    await assertPublicUrl(checked.url);
  } catch (err) {
    throw new ConnectorError(400, err instanceof Error ? err.message : "الرابط غير صالح", "BAD_URL");
  }
  if (input.authType === "key" && !input.secret?.trim()) throw new ConnectorError(400, "أدخل المفتاح أو الرمز", "NO_SECRET");
  const secret = input.authType === "key" ? encryptKey(input.secret!) : { secretEnc: null, secretHint: null };
  const [row] = await db
    .insert(connectors)
    .values({
      slug: await uniqueSlug(input.name),
      name: input.name,
      galleryKey: input.galleryKey ?? null,
      url: checked.url,
      authType: input.authType,
      status: "draft",
      enabled: false,
      ...secret,
      createdBy: userId,
    })
    .returning();
  // المفتاح أو بلا دخول: نكتشف الأدوات فورًا. تسجيل الدخول يكتشفها بعد العودة من الخدمة.
  if (input.authType !== "oauth") await syncTools(row.id).catch(() => null);
  return getConnectorView(row.id);
}

export async function updateConnector(id: string, patch: z.infer<typeof connectorUpdateSchema>): Promise<ConnectorView> {
  const row = await getRow(id);
  const values: Partial<typeof connectors.$inferInsert> = { updatedAt: new Date() };
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.dailyLimit !== undefined) values.dailyLimit = patch.dailyLimit;
  if (patch.allowedAgentIds !== undefined) {
    const ids = [...new Set(patch.allowedAgentIds)];
    const known = ids.length
      ? await db.select({ id: agentStudioAgents.id }).from(agentStudioAgents).where(and(inArray(agentStudioAgents.id, ids), isNull(agentStudioAgents.deletedAt)))
      : [];
    values.allowedAgentIds = known.map((k) => k.id);
  }
  if (patch.toolModes !== undefined) {
    const names = new Set((row.tools ?? []).map((t) => t.name));
    const next: Record<string, ConnectorToolMode> = { ...((row.toolModes ?? {}) as Record<string, ConnectorToolMode>) };
    for (const [name, mode] of Object.entries(patch.toolModes)) {
      if (!names.has(name)) continue;
      const tool = row.tools.find((t) => t.name === name)!;
      next[name] = effectiveToolMode(mode, tool.readOnly);
    }
    values.toolModes = next;
  }
  if (patch.secret !== undefined) {
    if (row.authType !== "key") throw new ConnectorError(400, "هذا الموصل يعمل بتسجيل الدخول لا بمفتاح", "WRONG_AUTH");
    Object.assign(values, encryptKey(patch.secret), { consecutiveAuthFailures: 0 });
  }
  if (patch.enabled !== undefined) {
    if (patch.enabled && !row.secretEnc && row.authType !== "none") {
      throw new ConnectorError(409, "سجّل الدخول أو أضف المفتاح قبل التشغيل", "NOT_CONNECTED");
    }
    if (patch.enabled && row.status === "auth_expired") {
      throw new ConnectorError(409, "انتهى تسجيل الدخول؛ أعد تسجيل الدخول أولًا", "AUTH_EXPIRED");
    }
    values.enabled = patch.enabled;
    values.status = patch.enabled ? "active" : "paused";
  }
  await db.update(connectors).set(values).where(eq(connectors.id, id));
  if (patch.secret !== undefined) await syncTools(id).catch(() => null);
  return getConnectorView(id);
}

/** «إيقاف فوري»: لا يستخدمه أي بوت من هذه اللحظة. */
export async function stopConnector(id: string): Promise<ConnectorView> {
  await getRow(id);
  await db.update(connectors).set({ enabled: false, status: "paused", updatedAt: new Date() }).where(eq(connectors.id, id));
  return getConnectorView(id);
}

/** حذف ناعم: يختفي من الصفحة ويُمحى سره، ويبقى سجله. */
export async function deleteConnector(id: string): Promise<void> {
  await getRow(id);
  await db
    .update(connectors)
    .set({ deletedAt: new Date(), enabled: false, status: "paused", secretEnc: null, secretHint: null, oauthPendingEnc: null, oauthStateHash: null, updatedAt: new Date() })
    .where(eq(connectors.id, id));
}

// ───────── الرمز الفعلي (مع تحديث تلقائي) ─────────

async function accessToken(row: ConnectorRow, forceRefresh = false): Promise<string | null> {
  if (row.authType === "none") return null;
  const secret = decryptJson<ConnectorSecret>(row.secretEnc);
  if (!secret) throw new McpCallError("لا يوجد دخول محفوظ لهذا الموصل", null, true);
  if (secret.kind === "key") return secret.key;
  const stale = secret.expiresAt !== undefined && secret.expiresAt - Date.now() < 60_000;
  if (!forceRefresh && !stale) return secret.accessToken;
  if (!secret.refreshToken) {
    if (forceRefresh || stale) throw new McpCallError("انتهى تسجيل الدخول ولا يمكن تجديده تلقائيًا", 401, true);
    return secret.accessToken;
  }
  return refreshLocked(row.id, secret.accessToken);
}

/**
 * تجديد واحد لكل موصل في المرة: قفل الصف، ثم إعادة قراءة السر. إن جدده طلب آخر للتو
 * (رمز مختلف عما بدأنا به) نستعمل الجديد بدل صرف رمز التحديث مرتين، فمزوّد يدوّر
 * رموز التحديث لا يرفض الطلب الثاني ويوقف الموصل بلا سبب.
 */
async function refreshLocked(connectorId: string, usedAccessToken: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [fresh] = await tx.select({ secretEnc: connectors.secretEnc }).from(connectors).where(eq(connectors.id, connectorId)).for("update");
    const current = decryptJson<ConnectorSecret>(fresh?.secretEnc ?? null);
    if (!current || current.kind !== "oauth") throw new McpCallError("لا يوجد دخول محفوظ لهذا الموصل", null, true);
    const freshEnough = current.expiresAt === undefined || current.expiresAt - Date.now() >= 60_000;
    if (current.accessToken !== usedAccessToken && freshEnough) return current.accessToken;
    if (!current.refreshToken) throw new McpCallError("انتهى تسجيل الدخول ولا يمكن تجديده تلقائيًا", 401, true);
    const t = await refreshTokens({
      tokenEndpoint: current.tokenEndpoint,
      refreshToken: current.refreshToken,
      clientId: current.clientId,
      clientSecret: current.clientSecret,
      resource: current.resource,
    });
    const next: ConnectorSecret = { ...current, accessToken: t.accessToken, refreshToken: t.refreshToken ?? current.refreshToken, expiresAt: t.expiresAt };
    await tx.update(connectors).set({ secretEnc: encryptJson(next), updatedAt: new Date() }).where(eq(connectors.id, connectorId));
    return t.accessToken;
  });
}

/** ينفّذ طلبًا على الخدمة؛ إن رُفض الدخول يجدد الرمز مرة ويعيد المحاولة. */
async function withAuth<T>(row: ConnectorRow, fn: (token: string | null) => Promise<T>): Promise<T> {
  try {
    return await fn(await accessToken(row));
  } catch (err) {
    if (!(err instanceof McpCallError) || !err.authFailed || row.authType !== "oauth") throw err;
    return fn(await accessToken(row, true));
  }
}

/** رفض الدخول نهائيًا: إيقاف آلي + تنبيه واحد لمن يدير الموصلات. */
async function markAuthExpired(row: ConnectorRow, message: string): Promise<void> {
  const [updated] = await db
    .update(connectors)
    .set({
      status: "auth_expired",
      enabled: false,
      lastError: message,
      lastErrorAt: new Date(),
      consecutiveAuthFailures: sql`${connectors.consecutiveAuthFailures} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(connectors.id, row.id), sql`${connectors.status} <> 'auth_expired'`))
    .returning({ id: connectors.id });
  if (updated) void notifyManagers(row, message);
}

async function notifyManagers(row: ConnectorRow, message: string): Promise<void> {
  try {
    const [{ listStaffPermissionRecipientUserIds }, { storage }] = await Promise.all([import("../staffAppPushService"), import("../../storage")]);
    const ids = await listStaffPermissionRecipientUserIds(CONNECTORS_MANAGE_PERMISSION, null);
    await Promise.all(
      ids.slice(0, 50).map((userId) =>
        storage
          .createNotification({
            userId,
            type: "connector_stopped",
            title: `توقف موصل ${row.name}`,
            body: `أوقفته سبق تلقائيًا: ${message}. أعد تسجيل الدخول من صفحة الموصلات.`,
            deeplink: `/dashboard/connectors?c=${row.id}`,
            metadata: { connectorId: row.id },
          })
          .catch(() => null),
      ),
    );
  } catch {
    console.error("[connectors] notify managers failed");
  }
}

async function recordFailure(row: ConnectorRow, err: unknown): Promise<string> {
  const message = redactSecrets(err instanceof Error ? err.message : String(err), 300);
  if (err instanceof McpCallError && err.authFailed) {
    await markAuthExpired(row, message);
  } else {
    await db.update(connectors).set({ lastError: message, lastErrorAt: new Date(), updatedAt: new Date() }).where(eq(connectors.id, row.id));
  }
  return message;
}

/** «جرّب الاتصال» واكتشاف الأدوات. الأدوات الجديدة تبدأ «ممنوع». */
export async function syncTools(id: string, userId?: string): Promise<ConnectorView> {
  const row = await getRow(id);
  const started = Date.now();
  try {
    const tools = await withAuth(row, (token) => listTools(row.url, token));
    await db
      .update(connectors)
      .set({
        tools,
        lastSyncAt: new Date(),
        lastError: null,
        consecutiveAuthFailures: 0,
        status: row.enabled ? "active" : "paused",
        updatedAt: new Date(),
      })
      .where(eq(connectors.id, id));
    await logCall({ connectorId: id, toolName: "tools/list", kind: "test", ok: true, durationMs: Date.now() - started, requestedBy: userId ?? null });
  } catch (err) {
    const message = await recordFailure(row, err);
    await logCall({ connectorId: id, toolName: "tools/list", kind: "test", ok: false, errorAr: message, durationMs: Date.now() - started, requestedBy: userId ?? null });
    if (row.status === "draft" && !(err instanceof McpCallError && err.authFailed)) {
      await db.update(connectors).set({ status: "error" }).where(eq(connectors.id, id));
    }
    throw new ConnectorError(502, message, "SYNC_FAILED");
  }
  return getConnectorView(id);
}

async function logCall(v: {
  connectorId: string;
  agentId?: string | null;
  toolName: string;
  kind: "read" | "action" | "test";
  ok: boolean;
  errorAr?: string | null;
  durationMs: number;
  requestedBy: string | null;
}): Promise<void> {
  try {
    await db.insert(connectorCalls).values({ ...v, toolName: v.toolName.slice(0, 200), agentId: v.agentId ?? null, errorAr: v.errorAr ?? null });
  } catch {
    console.error("[connectors] call log write failed");
  }
}

// ───────── تسجيل الدخول ─────────

export function oauthRedirectUri(): string {
  const origin = (process.env.CONNECTORS_PUBLIC_ORIGIN || process.env.FRONTEND_URL || "https://sabq.org").replace(/\/$/, "");
  return `${origin}/api/admin/connectors/oauth/callback`;
}

export async function startOAuth(id: string, userId: string): Promise<{ authorizeUrl: string }> {
  const row = await getRow(id);
  if (row.authType !== "oauth") throw new ConnectorError(400, "هذا الموصل يعمل بمفتاح لا بتسجيل دخول", "WRONG_AUTH");
  if (!encryptionReady()) throw new ConnectorError(503, "مفتاح تشفير الموصلات غير مضبوط على الخادم", "NO_ENCRYPTION");
  const redirectUri = oauthRedirectUri();
  try {
    const meta = await discoverAuthServer(row.url);
    // عميل مسجل سابقًا لهذا الموصل يُعاد استخدامه
    const prev = decryptJson<ConnectorSecret>(row.secretEnc);
    let client: { clientId: string; clientSecret?: string };
    if (prev && prev.kind === "oauth" && prev.tokenEndpoint === meta.tokenEndpoint) {
      client = { clientId: prev.clientId, clientSecret: prev.clientSecret };
    } else {
      if (!meta.registrationEndpoint) throw new McpCallError("الخدمة لا تسمح بتسجيل عميل جديد تلقائيًا؛ استخدم «مفتاح أو رمز»", null);
      client = await registerClient(meta.registrationEndpoint, redirectUri);
    }
    const { verifier, challenge } = newPkce();
    const state = newState();
    const pending: OAuthPending = {
      verifier,
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      tokenEndpoint: meta.tokenEndpoint,
      redirectUri,
      resource: meta.resource,
      userId,
    };
    await db
      .update(connectors)
      .set({ oauthStateHash: sha256Hex(state), oauthPendingEnc: encryptJson(pending), oauthPendingExpiresAt: new Date(Date.now() + 10 * 60_000), updatedAt: new Date() })
      .where(eq(connectors.id, id));
    return {
      authorizeUrl: buildAuthorizeUrl({
        authorizationEndpoint: meta.authorizationEndpoint,
        clientId: client.clientId,
        redirectUri,
        challenge,
        state,
        resource: meta.resource,
        scopes: meta.scopes,
      }),
    };
  } catch (err) {
    if (err instanceof ConnectorError) throw err;
    throw new ConnectorError(502, redactSecrets(err instanceof Error ? err.message : String(err), 300), "OAUTH_START_FAILED");
  }
}

export async function finishOAuth(state: string, code: string, userId: string): Promise<string> {
  const [row] = await db
    .select()
    .from(connectors)
    .where(and(eq(connectors.oauthStateHash, sha256Hex(state)), isNull(connectors.deletedAt)))
    .limit(1);
  if (!row || !row.oauthPendingExpiresAt || row.oauthPendingExpiresAt < new Date()) {
    throw new ConnectorError(400, "انتهت مهلة تسجيل الدخول. ابدأ من جديد.", "OAUTH_EXPIRED");
  }
  const pending = decryptJson<OAuthPending>(row.oauthPendingEnc);
  // يكمل الدخولَ من بدأه فقط
  if (!pending || pending.userId !== userId) throw new ConnectorError(403, "تسجيل الدخول بدأه مستخدم آخر", "OAUTH_USER");
  await db.update(connectors).set({ oauthStateHash: null, oauthPendingEnc: null, oauthPendingExpiresAt: null }).where(eq(connectors.id, row.id));
  const tokens = await exchangeCode({
    tokenEndpoint: pending.tokenEndpoint,
    code,
    verifier: pending.verifier,
    clientId: pending.clientId,
    clientSecret: pending.clientSecret,
    redirectUri: pending.redirectUri,
    resource: pending.resource,
  }).catch((err) => {
    throw new ConnectorError(502, redactSecrets(err instanceof Error ? err.message : String(err), 300), "OAUTH_TOKEN_FAILED");
  });
  const secret: ConnectorSecret = {
    kind: "oauth",
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: tokens.expiresAt,
    clientId: pending.clientId,
    clientSecret: pending.clientSecret,
    tokenEndpoint: pending.tokenEndpoint,
    resource: pending.resource,
  };
  await db
    .update(connectors)
    .set({
      secretEnc: encryptJson(secret),
      secretHint: null,
      status: row.status === "auth_expired" || row.status === "draft" || row.status === "error" ? "paused" : row.status,
      consecutiveAuthFailures: 0,
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(connectors.id, row.id));
  await syncTools(row.id, userId).catch(() => null);
  return row.id;
}

// ───────── استدعاء أداة من بوت ─────────

export interface ConnectorCallInput {
  connectorId: string;
  toolName: string;
  args: Record<string, unknown>;
  agentId: string;
  userId: string;
  kind: "read" | "action";
}

export async function callConnectorTool(input: ConnectorCallInput): Promise<ToolCallOutput> {
  const row = await getRow(input.connectorId);
  if (!row.enabled || row.status !== "active") throw new ConnectorError(409, `موصل ${row.name} موقوف الآن`, "STOPPED");
  if (!((row.allowedAgentIds ?? []) as string[]).includes(input.agentId)) throw new ConnectorError(403, "هذا البوت غير مسموح له بهذا الموصل", "AGENT_DENIED");
  const tool = (row.tools ?? []).find((t) => t.name === input.toolName);
  const mode = effectiveToolMode(((row.toolModes ?? {}) as Record<string, ConnectorToolMode>)[input.toolName], tool?.readOnly ?? false);
  if (!tool || mode === "off") throw new ConnectorError(403, "هذه الأداة ممنوعة", "TOOL_DENIED");
  if (input.kind === "read" && mode !== "read") throw new ConnectorError(403, "هذه الأداة تحتاج موافقتك قبل التنفيذ", "NEEDS_APPROVAL");
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(connectorCalls)
    .where(and(eq(connectorCalls.connectorId, row.id), gte(connectorCalls.createdAt, riyadhDayStart()), sql`${connectorCalls.kind} <> 'test'`));
  const inFlight = inFlightCalls.get(row.id) ?? 0;
  if (n + inFlight >= row.dailyLimit) throw new ConnectorError(429, `بلغ موصل ${row.name} حده اليومي (${row.dailyLimit} استدعاء)`, "DAILY_LIMIT");
  inFlightCalls.set(row.id, inFlight + 1);

  const started = Date.now();
  try {
    const out = await withAuth(row, (token) => callTool(row.url, token, input.toolName, input.args));
    await logCall({ connectorId: row.id, agentId: input.agentId, toolName: input.toolName, kind: input.kind, ok: !out.isError, errorAr: out.isError ? redactSecrets(out.text, 300) : null, durationMs: Date.now() - started, requestedBy: input.userId });
    if (row.lastError) await db.update(connectors).set({ lastError: null, consecutiveAuthFailures: 0 }).where(eq(connectors.id, row.id));
    return out;
  } catch (err) {
    const message = await recordFailure(row, err);
    await logCall({ connectorId: row.id, agentId: input.agentId, toolName: input.toolName, kind: input.kind, ok: false, errorAr: message, durationMs: Date.now() - started, requestedBy: input.userId });
    throw new ConnectorError(502, message, "CALL_FAILED");
  } finally {
    const left = (inFlightCalls.get(row.id) ?? 1) - 1;
    if (left > 0) inFlightCalls.set(row.id, left);
    else inFlightCalls.delete(row.id);
  }
}

/**
 * نداءات جارية على هذه النسخة، تُحسب مع السجل عند فحص الحد اليومي. الحد تشغيلي مرن:
 * أقصى تجاوز ممكن = نداءات متزامنة على النسخة الأخرى في اللحظة نفسها.
 */
const inFlightCalls = new Map<string, number>();

/** موصلات يستطيع هذا البوت استخدامها الآن، مع أدواتها المسموحة. */
export async function connectorsForAgent(agentId: string): Promise<ConnectorRow[]> {
  const rows = await db
    .select()
    .from(connectors)
    .where(and(isNull(connectors.deletedAt), eq(connectors.enabled, true), eq(connectors.status, "active"), sql`${connectors.allowedAgentIds} ? ${agentId}`));
  return rows;
}
