import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../db";
import { getEffectiveUserPermissions, getRoleAssignmentAuthority, getUserRoleNames } from "../rbac";
import { canAssignRole } from "@shared/rbac-constants";
import { MCP_MANAGED_BOT_ID_PREFIX, isMcpManagedBotUserId } from "@shared/mcpBotsAdmin";
import {
  articles,
  enArticles,
  canUserLogin,
  botPublisherTokens,
  users,
  type User,
} from "@shared/schema";
import {
  BOT_PUBLISHER_TOKEN_DEFAULT_EXPIRY_DAYS,
  BOT_PUBLISHER_TOKEN_PREFIX,
  type BotPublisherCapability,
  type BotPublisherPrincipal,
  normalizeBotPublisherEmail,
  isBotPublisherToken,
  type IssueBotPublisherTokenInput,
} from "@shared/botPublisherTokens";
import {
  getPublishingGate,
  resolvePublisherForUser,
  trustedPublisherCanPublish,
} from "./publisherPortalService";

const DAY_MS = 24 * 60 * 60 * 1000;
/** «آخر استخدام» يُكتب مرة كل 5 دقائق على الأكثر لكل توكن بدل كل طلب، لتخفيف الكتابة على Neon. */
export const LAST_USED_TOUCH_INTERVAL_MS = 5 * 60 * 1000;
/** نافذة عدّاد المواد المنشورة عبر كل توكن في صفحة التوكنات. */
export const TOKEN_USAGE_WINDOW_DAYS = 30;
/** سقف الإبطال الجماعي في طلب واحد. */
export const MAX_BATCH_REVOKE = 50;

export function shouldTouchLastUsed(lastUsedAt: Date | null | undefined, now: Date = new Date()): boolean {
  if (!lastUsedAt) return true;
  return now.getTime() - new Date(lastUsedAt).getTime() >= LAST_USED_TOUCH_INTERVAL_MS;
}

export class BotPublisherTokenError extends Error {
  constructor(
    message: string,
    public readonly code: "USER_NOT_FOUND" | "USER_UNAVAILABLE" | "TOKEN_NOT_FOUND" | "TOKEN_REVOKED" | "INVALID_INPUT",
    public readonly status = code === "TOKEN_NOT_FOUND" || code === "TOKEN_REVOKED" ? 404 : 400,
  ) {
    super(message);
    this.name = "BotPublisherTokenError";
  }
}

export type IssuedBotPublisherToken = {
  tokenId: string;
  token: string;
  tokenPrefix: string;
  email: string;
  name: string;
  user: { id: string; email: string; name: string };
  label: string | null;
  expiresAt: Date;
};

export type BotPublisherTokenListItem = {
  id: string;
  userId: string;
  email: string;
  name: string;
  tokenPrefix: string;
  label: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  /** اسم من أصدر التوكن (null إن لم يُسجَّل أو حُذف حسابه). */
  issuedByName: string | null;
  /** المواد المنشورة عبر هذا التوكن خلال آخر 30 يومًا؛ null إن تعذر الحساب. */
  publishedLast30Days: number | null;
};

type RequiredIssuer =
  | { issuedByUserId: string; issuerUserId?: never }
  | { issuerUserId: string; issuedByUserId?: never };

type IssueOptions = IssueBotPublisherTokenInput & RequiredIssuer;

function hashBotPublisherToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function generateBotPublisherToken(): string {
  return `${BOT_PUBLISHER_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

function displayName(user: Pick<User, "id" | "firstName" | "lastName" | "email">): string {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return name || user.email || user.id;
}

/**
 * The shared login helper intentionally treats some legacy status values as
 * expired/clearable. Personal publisher credentials need a stricter boundary:
 * an explicit deleted/locked account is never a token principal, while an
 * expired temporary suspension/lock follows the existing account semantics.
 */
export function canUsePersonalTokenAccount(user: User): boolean {
  if (user.status === "deleted" || user.status === "locked") return false;
  if (user.status === "suspended" && (!user.suspendedUntil || user.suspendedUntil > new Date())) return false;
  return canUserLogin(user);
}

async function findUserByEmail(email: string): Promise<User | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalizeBotPublisherEmail(email)}`)
    .limit(1);
  return user ?? null;
}

async function findActiveToken(tokenId: string) {
  const [row] = await db
    .select({ token: botPublisherTokens, user: users })
    .from(botPublisherTokens)
    .innerJoin(users, eq(botPublisherTokens.userId, users.id))
    .where(
      and(
        eq(botPublisherTokens.id, tokenId),
        isNull(botPublisherTokens.revokedAt),
        gt(botPublisherTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function capabilitiesForUser(userId: string, knownGate?: Awaited<ReturnType<typeof getPublishingGate>>): Promise<BotPublisherCapability[]> {
  const permissions = await getEffectiveUserPermissions(userId);
  const has = (permission: string) => permissions.includes("*") || permissions.includes(permission);
  const hasEdit = has("articles.edit_own") || has("articles.edit_any");
  const capabilities: BotPublisherCapability[] = [];

  if (has("articles.create")) capabilities.push("create");
  if (hasEdit) capabilities.push("edit", "ready");
  if (has("media.upload")) capabilities.push("upload");
  if (has("articles.view")) capabilities.push("read");
  if (has("articles.publish")) capabilities.push("publish");
  else if (await trustedPublisherCanPublish(userId, knownGate)) capabilities.push("publish");
  if (has("articles.schedule") && (has("articles.publish") || capabilities.includes("publish"))) {
    capabilities.push("schedule", "reschedule", "cancelSchedule");
  }
  // The existing dashboard archive endpoint accepts either archive or delete;
  // the bot action itself only archives and never deletes permanently.
  if (has("articles.archive") || has("articles.delete")) capabilities.push("archive");
  if (has("articles.feature")) capabilities.push("featured", "unfeatured");
  if (has("articles.news_type")) capabilities.push("breaking", "regular");
  if (has("articles.hide_homepage")) capabilities.push("hide", "show");
  // اجتماعات سبق: نفس بوابة مركز الاجتماعات (meetings.view أو meetings.manage).
  // الظهور والتفريغ والمحضر تُحسم لكل اجتماع لاحقاً بقواعد meetingsService.
  if (has("meetings.view") || has("meetings.manage")) capabilities.push("meetingsRead");

  return capabilities;
}

async function principalFromTokenRow(row: Awaited<ReturnType<typeof findActiveToken>>): Promise<BotPublisherPrincipal | null> {
  if (!row || !canUsePersonalTokenAccount(row.user)) return null;

  const publisher = await resolvePublisherForUser(row.user.id);
  const gate = await getPublishingGate(row.user.id);
  // A suspended or expired agency must lose the personal bot identity as a
  // whole, including create/edit/read, until the existing portal gate opens.
  if (!gate.allowed) return null;
  const capabilities = await capabilitiesForUser(row.user.id, gate);
  return {
    userId: row.user.id,
    tokenId: row.token.id,
    tokenPrefix: row.token.tokenPrefix,
    label: row.token.label ?? null,
    email: row.user.email ?? "",
    name: displayName(row.user),
    expiresAt: row.token.expiresAt,
    capabilities,
    ...(publisher ? { publisherId: publisher.id, publisherOwnerUserId: publisher.userId } : {}),
  };
}

export { MCP_MANAGED_BOT_ID_PREFIX, isMcpManagedBotUserId };

/** Authenticate one raw botpub_* value. Never pass a shared/global bot token here. Refuses MCP-managed bot accounts. */
export async function authenticatePublisherToken(rawToken: string): Promise<BotPublisherPrincipal | null> {
  const principal = await authenticateAnyPublisherToken(rawToken);
  return principal && !isMcpManagedBotUserId(principal.userId) ? principal : null;
}

/** For POST /api/mcp only: also accepts MCP-managed bot accounts (their policy is enforced there). */
export async function authenticateMcpBotToken(rawToken: string): Promise<BotPublisherPrincipal | null> {
  return authenticateAnyPublisherToken(rawToken);
}

async function authenticateAnyPublisherToken(rawToken: string): Promise<BotPublisherPrincipal | null> {
  if (typeof rawToken !== "string" || !isBotPublisherToken(rawToken)) return null;
  const tokenHash = hashBotPublisherToken(rawToken);
  const [row] = await db
    .select({ token: botPublisherTokens, user: users })
    .from(botPublisherTokens)
    .innerJoin(users, eq(botPublisherTokens.userId, users.id))
    .where(
      and(
        eq(botPublisherTokens.tokenHash, tokenHash),
        isNull(botPublisherTokens.revokedAt),
        gt(botPublisherTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);

  const principal = await principalFromTokenRow(row ?? null);
  if (principal && shouldTouchLastUsed(row?.token.lastUsedAt)) {
    // Usage telemetry must never contain the raw credential. A failed telemetry
    // write must not turn a valid authenticated request into a 5xx response.
    // Throttled: one write per token per 5 minutes instead of one per request.
    void db
      .update(botPublisherTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(botPublisherTokens.id, principal.tokenId))
      .catch(() => undefined);
  }
  return principal;
}

/** Only a verified MCP bridge request may resolve the credential used by that call. */
export async function principalForMcpBridgeRequest(req: import("express").Request): Promise<BotPublisherPrincipal | null> {
  const bridge = (req as import("express").Request & { sabqMcpBridge?: { userId: string; tokenId?: string } }).sabqMcpBridge;
  if (!bridge?.tokenId) return null;
  const principal = await principalFromTokenRow(await findActiveToken(bridge.tokenId));
  return principal?.userId === bridge.userId ? principal : null;
}

/** Re-check an already recorded token id for scheduled/background work. */
export async function authenticatePublisherTokenId(tokenId: string): Promise<BotPublisherPrincipal | null> {
  if (!tokenId) return null;
  const principal = await principalFromTokenRow(await findActiveToken(tokenId));
  return principal && !isMcpManagedBotUserId(principal.userId) ? principal : null;
}

/** Scheduled MCP-created articles still require an active token and current MCP scheduling grant. */
export async function authenticateScheduledPublisherTokenId(tokenId: string, language: "ar" | "en"): Promise<BotPublisherPrincipal | null> {
  const principal = await principalFromTokenRow(await findActiveToken(tokenId));
  if (!principal || !isMcpManagedBotUserId(principal.userId)) return principal;
  const [{ loadMcpPolicy }, { decideMcpOperation, makeMcpOperation }] = await Promise.all([
    import("./mcp/store"), import("@shared/mcpDashboard"),
  ]);
  const policy = await loadMcpPolicy();
  const path = `/api/internal/bot-drafts${language === "en" ? "/en" : ""}/:id/schedule`;
  const operation = makeMcpOperation("POST", path);
  return policy.enabled && operation && decideMcpOperation(policy.bots[principal.userId], operation).allowed ? principal : null;
}

/** Alias used by worker integrations that speak in terms of resolving identity. */
export const resolvePublisherPrincipal = authenticatePublisherTokenId;

export async function verifyBotPublisherLogin(email: string, rawToken: string): Promise<BotPublisherPrincipal | null> {
  const principal = await authenticatePublisherToken(rawToken);
  return principal && normalizeBotPublisherEmail(principal.email) === normalizeBotPublisherEmail(email)
    ? principal
    : null;
}

function expiryDate(expiresInDays?: number): Date {
  const days = expiresInDays ?? BOT_PUBLISHER_TOKEN_DEFAULT_EXPIRY_DAYS;
  return new Date(Date.now() + days * DAY_MS);
}

function toIssuedToken(row: { id: string; label: string | null; expiresAt: Date }, user: User, rawToken: string): IssuedBotPublisherToken {
  const email = user.email ?? "";
  const name = displayName(user);
  return {
    tokenId: row.id,
    token: rawToken,
    tokenPrefix: rawToken.slice(0, 16),
    email,
    name,
    user: { id: user.id, email, name },
    label: row.label,
    expiresAt: row.expiresAt,
  };
}

async function assertTokenIssueAuthority(issuerUserId: string | undefined, targetUserId: string): Promise<void> {
  if (!issuerUserId?.trim()) {
    throw new BotPublisherTokenError("هوية مُصدر الاعتماد مطلوبة", "USER_UNAVAILABLE", 403);
  }
  const [authority, targetRoles] = await Promise.all([
    getRoleAssignmentAuthority(issuerUserId),
    getUserRoleNames(targetUserId),
  ]);
  // A token delegates the target's existing powers, so the issuer must be
  // able to assign every role the target already has. This also blocks a
  // custom system.manage_settings holder whose role-assignment authority is
  // empty, including when the target is an ordinary publisher/editor.
  if (targetRoles.length === 0 || targetRoles.some((role) => !canAssignRole(authority, role))) {
    throw new BotPublisherTokenError("لا تملك صلاحية إصدار اعتماد لهذا الحساب", "USER_UNAVAILABLE", 403);
  }
}

export async function issueBotPublisherToken(input: IssueOptions): Promise<IssuedBotPublisherToken> {
  const user = await findUserByEmail(input.email);
  if (!user) throw new BotPublisherTokenError("لا يوجد حساب بهذا البريد", "USER_NOT_FOUND");
  if (!canUsePersonalTokenAccount(user)) throw new BotPublisherTokenError("حساب المستخدم غير متاح لتسجيل الدخول", "USER_UNAVAILABLE");
  await assertTokenIssueAuthority(input.issuedByUserId ?? input.issuerUserId, user.id);

  const rawToken = generateBotPublisherToken();
  const expiresAt = expiryDate(input.expiresInDays);
  const [row] = await db
    .insert(botPublisherTokens)
    .values({
      userId: user.id,
      tokenHash: hashBotPublisherToken(rawToken),
      tokenPrefix: rawToken.slice(0, 16),
      label: input.label?.trim() || null,
      expiresAt,
      issuedBy: input.issuedByUserId ?? input.issuerUserId ?? null,
    })
    .returning({ id: botPublisherTokens.id, label: botPublisherTokens.label, expiresAt: botPublisherTokens.expiresAt });

  if (!row) throw new Error("تعذر إنشاء توكن الناشر");
  return toIssuedToken(row, user, rawToken);
}

/**
 * عدد المواد المنشورة عبر كل توكن منذ `since`، عربيًا وإنجليزيًا. المادة العربية تحفظ
 * `articles.source_metadata.publisherTokenId`، والإنجليزية `en_articles.seo_metadata.publisherTokenId`.
 * يقرأ فقط المواد المنشورة في النافذة (فهارس published_at). يعيد null عند الفشل حتى لا تُعرض «0» خاطئة.
 */
export async function countPublishedArticlesByToken(since: Date): Promise<Map<string, number> | null> {
  try {
    const arTokenId = sql<string>`${articles.sourceMetadata}->>'publisherTokenId'`;
    const enTokenId = sql<string>`${enArticles.seoMetadata}->>'publisherTokenId'`;
    const [arRows, enRows] = await Promise.all([
      db
        .select({ tokenId: arTokenId, count: sql<number>`count(*)::int` })
        .from(articles)
        .where(and(eq(articles.status, "published"), gte(articles.publishedAt, since), sql`${arTokenId} IS NOT NULL`))
        .groupBy(arTokenId),
      db
        .select({ tokenId: enTokenId, count: sql<number>`count(*)::int` })
        .from(enArticles)
        .where(and(eq(enArticles.status, "published"), gte(enArticles.publishedAt, since), sql`${enTokenId} IS NOT NULL`))
        .groupBy(enTokenId),
    ]);
    const counts = new Map<string, number>();
    for (const row of [...arRows, ...enRows]) {
      if (row.tokenId) counts.set(row.tokenId, (counts.get(row.tokenId) ?? 0) + (Number(row.count) || 0));
    }
    return counts;
  } catch {
    console.error("[BotPublisherTokens] usage count failed");
    return null;
  }
}

export async function listBotPublisherTokens(now: Date = new Date()): Promise<BotPublisherTokenListItem[]> {
  const issuer = alias(users, "issuer");
  const [rows, usage] = await Promise.all([
    db
      .select({ token: botPublisherTokens, user: users, issuer: { id: issuer.id, firstName: issuer.firstName, lastName: issuer.lastName, email: issuer.email } })
      .from(botPublisherTokens)
      .innerJoin(users, eq(botPublisherTokens.userId, users.id))
      .leftJoin(issuer, eq(botPublisherTokens.issuedBy, issuer.id))
      .orderBy(sql`${botPublisherTokens.createdAt} DESC`),
    countPublishedArticlesByToken(new Date(now.getTime() - TOKEN_USAGE_WINDOW_DAYS * DAY_MS)),
  ]);
  return rows.map(({ token, user, issuer: issuedBy }) => ({
    id: token.id,
    userId: user.id,
    email: user.email ?? "",
    name: displayName(user),
    tokenPrefix: token.tokenPrefix,
    label: token.label,
    expiresAt: token.expiresAt,
    revokedAt: token.revokedAt,
    createdAt: token.createdAt,
    lastUsedAt: token.lastUsedAt,
    issuedByName: issuedBy && issuedBy.id ? displayName({ ...issuedBy, id: issuedBy.id }) : null,
    publishedLast30Days: usage ? (usage.get(token.id) ?? 0) : null,
  }));
}

export async function revokeBotPublisherToken(tokenId: string): Promise<boolean> {
  const [row] = await db
    .update(botPublisherTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(botPublisherTokens.id, tokenId), isNull(botPublisherTokens.revokedAt)))
    .returning({ id: botPublisherTokens.id });
  return Boolean(row);
}

/** إبطال عدة توكنات نشطة دفعة واحدة؛ يعيد معرفات ما أُبطل فعلًا (المبطل مسبقًا يُتجاهل). */
export async function revokeBotPublisherTokens(tokenIds: string[]): Promise<string[]> {
  const ids = Array.from(new Set(tokenIds.filter((id) => typeof id === "string" && id.length > 0)));
  if (ids.length === 0) return [];
  if (ids.length > MAX_BATCH_REVOKE) {
    throw new BotPublisherTokenError(`الحد الأقصى ${MAX_BATCH_REVOKE} توكنًا في المرة`, "INVALID_INPUT");
  }
  const rows = await db
    .update(botPublisherTokens)
    .set({ revokedAt: new Date() })
    .where(and(inArray(botPublisherTokens.id, ids), isNull(botPublisherTokens.revokedAt)))
    .returning({ id: botPublisherTokens.id });
  return rows.map((row) => row.id);
}

export async function rotateBotPublisherToken(
  tokenId: string,
  options: Pick<IssueBotPublisherTokenInput, "label" | "expiresInDays"> & RequiredIssuer,
): Promise<IssuedBotPublisherToken> {
  const rawToken = generateBotPublisherToken();
  const newHash = hashBotPublisherToken(rawToken);
  const expiresAt = expiryDate(options.expiresInDays);

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ token: botPublisherTokens, user: users })
      .from(botPublisherTokens)
      .innerJoin(users, eq(botPublisherTokens.userId, users.id))
      .where(and(eq(botPublisherTokens.id, tokenId), isNull(botPublisherTokens.revokedAt)))
      .limit(1);
    if (!existing) throw new BotPublisherTokenError("التوكن غير موجود أو مبطل", "TOKEN_NOT_FOUND");
    if (!canUsePersonalTokenAccount(existing.user)) throw new BotPublisherTokenError("حساب المستخدم غير متاح لتسجيل الدخول", "USER_UNAVAILABLE");
    await assertTokenIssueAuthority(options.issuedByUserId ?? options.issuerUserId, existing.user.id);

    const [revoked] = await tx
      .update(botPublisherTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(botPublisherTokens.id, tokenId), isNull(botPublisherTokens.revokedAt)))
      .returning({ id: botPublisherTokens.id });
    if (!revoked) throw new BotPublisherTokenError("تعذر تدوير التوكن", "TOKEN_REVOKED");

    const [created] = await tx
      .insert(botPublisherTokens)
      .values({
        userId: existing.user.id,
        tokenHash: newHash,
        tokenPrefix: rawToken.slice(0, 16),
        label: options.label?.trim() || existing.token.label || null,
        expiresAt,
        issuedBy: options.issuedByUserId ?? options.issuerUserId ?? null,
      })
      .returning({ id: botPublisherTokens.id, label: botPublisherTokens.label, expiresAt: botPublisherTokens.expiresAt });
    if (!created) throw new Error("تعذر إنشاء التوكن الجديد");
    return toIssuedToken(created, existing.user, rawToken);
  });

  return result;
}

export function hasBotPublisherCapability(
  principal: BotPublisherPrincipal,
  capability: BotPublisherCapability,
): boolean {
  return principal.capabilities.includes(capability);
}

export { hashBotPublisherToken };

type TokenWriter = Pick<typeof db, "insert" | "update">;

/**
 * توكن لحساب بوت يديره الموصل (صفحة «صلاحيات البوتات»). لا يمر بفحص سلطة إسناد الأدوار
 * لأن من يملك mcp_bots.manage يدير بوتات الموصل تحديدًا؛ المتصل مسؤول عن التحقق من أن
 * الحساب مسجّل في سياسة الموصل وليس حساب إدارة عليا. يبطل كل توكنات الحساب النشطة أولًا.
 */
export async function issueManagedBotToken(
  writer: TokenWriter,
  input: { userId: string; issuedByUserId: string; label: string; expiresInDays?: number },
): Promise<{ tokenId: string; token: string; tokenPrefix: string; expiresAt: Date }> {
  await writer
    .update(botPublisherTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(botPublisherTokens.userId, input.userId), isNull(botPublisherTokens.revokedAt)));
  const rawToken = generateBotPublisherToken();
  const expiresAt = expiryDate(input.expiresInDays ?? 365);
  const [row] = await writer
    .insert(botPublisherTokens)
    .values({
      userId: input.userId,
      tokenHash: hashBotPublisherToken(rawToken),
      tokenPrefix: rawToken.slice(0, 16),
      label: input.label.trim().slice(0, 80) || null,
      expiresAt,
      issuedBy: input.issuedByUserId,
    })
    .returning({ id: botPublisherTokens.id, expiresAt: botPublisherTokens.expiresAt });
  if (!row) throw new Error("تعذر إنشاء توكن البوت");
  return { tokenId: row.id, token: rawToken, tokenPrefix: rawToken.slice(0, 16), expiresAt: row.expiresAt };
}

/** يبطل كل توكنات الحساب النشطة (إيقاف فوري لبوت). يعيد عددها. */
export async function revokeAllTokensForUser(userId: string): Promise<number> {
  const rows = await db
    .update(botPublisherTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(botPublisherTokens.userId, userId), isNull(botPublisherTokens.revokedAt)))
    .returning({ id: botPublisherTokens.id });
  return rows.length;
}
