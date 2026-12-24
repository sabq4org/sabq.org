/**
 * النشر نيابة عن الناشرين (2026-12-01).
 *
 * - قائمة الناشرين المتاحة لكل مستخدم (`listPublisherChoices`).
 * - قرار ختم الناشر عند حفظ الخبر في اللوحة (`resolvePublisherStamp`) مع
 *   التحقق من الوكالة (نشطة، نافذة النشر) ومن الرصيد قبل النشر أو الجدولة.
 * - إدارة المسموح لهم من صفحة الناشر (`listPublisherEditors` …).
 *
 * المنطق النقي في shared/publisherOnBehalf.ts. الخصم نفسه لا يتغير: يبقى في
 * publisherCreditService ويقرأ articles.publisher_id أولًا.
 */
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import {
  articles,
  publisherCreditLogs,
  publisherCredits,
  publishers,
  userPublisherAccess,
  users,
  type Publisher,
} from "@shared/schema";
import { SUPERUSER_ROLE_NAMES } from "@shared/rbac-constants";
import { SABQ_NEWSPAPER_ACCOUNT_ID } from "@shared/sabqNewspaper";
import {
  decidePublisherStamp,
  defaultPublisherFor,
  normalizeRequestedPublisher,
  PUBLISHER_NOT_ALLOWED_MESSAGE,
  type PublisherChoiceOption,
  type PublisherChoicesResponse,
} from "@shared/publisherOnBehalf";
import { getUserRoleNames } from "../rbac";
import { getPublisherGate, resolvePublisherForUser, trustedPublisherCanPublish } from "./publisherPortalService";
import { movePublishedChargeInTx, publisherHasUsableCredit, PUBLISHER_NO_CREDITS_MESSAGE, type CreditTx } from "./publisherCreditService";
import { isPublishingStatus } from "./publishGateRules";
import { mcpBotChoosesAnyPublisher } from "@shared/mcpDashboard";
import { loadMcpPolicy } from "./mcp/store";

/** الجدول لم يُنشأ بعد على هذه القاعدة (قبل تنفيذ migrations/20261201_user_publisher_access.sql). */
export class PublisherAccessNotReadyError extends Error {
  constructor() {
    super("PUBLISHER_ACCESS_NOT_READY");
  }
}

function isMissingTable(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "42P01";
}

async function isSuperuser(userId: string): Promise<boolean> {
  const roles = await getUserRoleNames(userId);
  const names = new Set<string>(SUPERUSER_ROLE_NAMES);
  return roles.some((role) => names.has(role.trim().toLowerCase()));
}

/**
 * الناشرون المسموحون: "all" لمسؤول النظام، وإلا صفوف user_publisher_access.
 * قبل إنشاء الجدول تُعامل القائمة فارغة (لا يظهر الحقل لغير مسؤول النظام).
 */
export async function allowedPublisherIds(userId: string): Promise<"all" | Set<string>> {
  if (await isSuperuser(userId)) return "all";
  // بوت موصل MCP بصلاحية كاملة (مثل Grok Bot) يختار أي وكالة ويُخصم رصيدها كما في اللوحة.
  try {
    if (mcpBotChoosesAnyPublisher(await loadMcpPolicy(), userId)) return "all";
  } catch (error) {
    if (!isMissingTable(error)) throw error;
  }
  try {
    const rows = await db
      .select({ publisherId: userPublisherAccess.publisherId })
      .from(userPublisherAccess)
      .where(eq(userPublisherAccess.userId, userId));
    return new Set(rows.map((r) => r.publisherId));
  } catch (error) {
    if (isMissingTable(error)) return new Set();
    throw error;
  }
}

/** الرصيد الصالح الآن لكل وكالة: مفتوحة؟ مجموع المتبقي، أقرب انتهاء. */
async function creditSummaries(publisherIds: string[]) {
  const out = new Map<string, { isUnlimited: boolean; remaining: number | null; expiresAt: Date | null }>();
  if (!publisherIds.length) return out;
  const now = new Date();
  const rows = await db
    .select({
      publisherId: publisherCredits.publisherId,
      isUnlimited: publisherCredits.isUnlimited,
      remaining: publisherCredits.remainingCredits,
      expiryDate: publisherCredits.expiryDate,
    })
    .from(publisherCredits)
    .where(and(
      inArray(publisherCredits.publisherId, publisherIds),
      eq(publisherCredits.isActive, true),
      lte(publisherCredits.startDate, now),
      or(isNull(publisherCredits.expiryDate), gte(publisherCredits.expiryDate, now)),
      or(eq(publisherCredits.isUnlimited, true), sql`${publisherCredits.remainingCredits} > 0`),
    ));
  for (const row of rows) {
    const cur = out.get(row.publisherId) ?? { isUnlimited: false, remaining: null, expiresAt: null };
    if (row.isUnlimited) cur.isUnlimited = true;
    else cur.remaining = (cur.remaining ?? 0) + Number(row.remaining ?? 0);
    if (row.expiryDate && (!cur.expiresAt || row.expiryDate < cur.expiresAt)) cur.expiresAt = row.expiryDate;
    out.set(row.publisherId, cur);
  }
  return out;
}

async function toChoiceOptions(rows: Publisher[]): Promise<PublisherChoiceOption[]> {
  const credits = await creditSummaries(rows.map((p) => p.id));
  const options = await Promise.all(rows.map(async (publisher): Promise<PublisherChoiceOption> => {
    const gate = await getPublisherGate(publisher);
    const credit = credits.get(publisher.id);
    return {
      id: publisher.id,
      name: publisher.agencyName,
      logoUrl: publisher.logoUrl ?? null,
      canPublish: gate.allowed,
      blockedReason: gate.allowed ? null : publisher.isActive ? "انتهت نافذة النشر" : "موقوفة، لا يمكن النشر لها",
      isUnlimited: Boolean(credit?.isUnlimited),
      remainingCredits: credit && !credit.isUnlimited ? credit.remaining : null,
      expiresAt: credit?.expiresAt ? credit.expiresAt.toISOString() : null,
    };
  }));
  // الصالحة أولًا ثم بالاسم
  return options.sort((a, b) => Number(b.canPublish) - Number(a.canPublish) || a.name.localeCompare(b.name, "ar"));
}

/** ما يعرضه حقل «الناشر» لهذا المستخدم. */
export async function listPublisherChoices(userId: string): Promise<PublisherChoicesResponse> {
  const agency = await resolvePublisherForUser(userId);
  if (agency) {
    return { mode: "agency_account", agency: { id: agency.id, name: agency.agencyName }, publishers: [], defaultPublisherId: null };
  }
  return choicesFor(await allowedPublisherIds(userId));
}

/** القائمة لقائمة مسموحة جاهزة (مسؤول النظام، زميل، أو Grok بطلب المالك = "all"). */
export async function choicesFor(allowed: "all" | Set<string>): Promise<PublisherChoicesResponse> {
  if (allowed !== "all" && allowed.size === 0) {
    return { mode: "none", agency: null, publishers: [], defaultPublisherId: null };
  }
  const rows = allowed === "all"
    ? await db.select().from(publishers).orderBy(asc(publishers.agencyName))
    : await db.select().from(publishers).where(inArray(publishers.id, [...allowed]));
  const options = await toChoiceOptions(rows);
  if (!options.length) return { mode: "none", agency: null, publishers: [], defaultPublisherId: null };
  const mode = "choose" as const;
  // مسؤول النظام لا يُختار له ناشر تلقائيًا ولو وُجدت وكالة واحدة.
  return {
    mode,
    agency: null,
    publishers: options,
    defaultPublisherId: allowed === "all" ? null : defaultPublisherFor(mode, options),
    canChangeAfterPublish: allowed === "all",
  };
}

/** هل خُصم هذا الخبر من قبل؟ (إعادة نشر مؤرشف لا تخصم ثانية، فلا تُمنع لنفاد الرصيد). */
async function articleAlreadyCharged(articleId: string): Promise<boolean> {
  const [row] = await db
    .select({
      net: sql<number>`COALESCE(SUM(CASE ${publisherCreditLogs.actionType}
        WHEN 'credit_used' THEN 1 WHEN 'credit_settled' THEN 1
        WHEN 'credit_refunded' THEN -1 ELSE 0 END), 0)::int`,
    })
    .from(publisherCreditLogs)
    .where(eq(publisherCreditLogs.articleId, articleId));
  return Number(row?.net ?? 0) > 0;
}

export type PublisherStampFields = {
  publisherId: string | null;
  isPublisherNews: boolean;
  reporterId?: string;
};

export type PublisherStampResult =
  /** moveCharge: خبر منشور تغيّر ناشره، فيُنقل خصمه داخل معاملة الحفظ (movePublishedChargeInTx). */
  | { ok: true; stamp: PublisherStampFields | null; moveCharge?: { toPublisherId: string | null } }
  | { ok: false; httpStatus: number; code: string; message: string };

/**
 * ختم الناشر عند حفظ خبر من اللوحة (إنشاء أو تحديث).
 * `stamp` = الحقول التي تُدمج في بيانات الحفظ، أو null = لا تغيير.
 * يمنع النشر/الجدولة حين لا يبقى للوكالة رصيد صالح (قرار المالك 2026-12-01).
 */
export async function resolvePublisherStamp(input: {
  userId: string;
  requested: unknown;
  existing: { id: string; publisherId: string | null; status: string } | null;
  nextStatus: unknown;
  /** «إرسال» من حساب وكالة موثوق (auto_publish) يعني النشر الفوري، فيلزمه رصيد. */
  submitForReview?: boolean;
}): Promise<PublisherStampResult> {
  const { userId, existing } = input;
  const agency = await resolvePublisherForUser(userId);
  const requested = normalizeRequestedPublisher(input.requested);
  const allowed = agency || requested === undefined ? new Set<string>() : await allowedPublisherIds(userId);
  const decision = decidePublisherStamp({
    agencyAccountId: agency?.id ?? null,
    requested,
    existing: existing ? { publisherId: existing.publisherId, status: existing.status } : null,
    allowed,
  });
  if (decision.kind === "deny") return { ok: false, httpStatus: decision.httpStatus, code: decision.code, message: decision.message };

  let stamp: PublisherStampFields | null = null;
  if (decision.kind === "clear") stamp = { publisherId: null, isPublisherNews: false };
  if (decision.kind === "set") {
    stamp = { publisherId: decision.publisherId, isPublisherNews: true, reporterId: SABQ_NEWSPAPER_ACCOUNT_ID };
    // حساب الوكالة تحرسه بوابة النشر المعتادة (denyPublish)؛ هنا وكالة يختارها محرر سبق.
    if (!agency) {
      const [publisher] = await db.select().from(publishers).where(eq(publishers.id, decision.publisherId)).limit(1);
      if (!publisher) return { ok: false, httpStatus: 422, code: "PUBLISHER_NOT_FOUND", message: "الناشر المحدد غير موجود" };
      const gate = await getPublisherGate(publisher);
      if (!gate.allowed) return { ok: false, httpStatus: 403, code: `PUBLISHER_${gate.code}`, message: `«${publisher.agencyName}»: ${gate.message ?? "لا يمكن النشر لها الآن"}` };
    }
  }

  const effectivePublisherId = stamp ? stamp.publisherId : existing?.publisherId ?? null;
  const publishesOnSubmit = Boolean(agency) && input.submitForReview === true && (await trustedPublisherCanPublish(userId));
  const nextStatus = (publishesOnSubmit ? "published" : input.nextStatus ?? existing?.status) as string | undefined;
  // الناشر المختوم سابقًا يُعاد فحصه عند الانتقال للنشر أو الجدولة: ربما أُوقفت
  // الوكالة أو انتهت نافذتها بعد حفظ المسودة. لا يُعاد فحص قائمة المسموح هنا:
  // محرر سبق ينشر أخبار وكالات أرسلتها بنفسها دون أن يكون في قائمتها.
  const releasingNow = isPublishingStatus(nextStatus) && existing?.status !== nextStatus;
  if (!agency && !stamp && releasingNow && existing?.publisherId) {
    const recheck = await assertPublisherUsable(existing.publisherId);
    if (!recheck.ok) return { ok: false, httpStatus: recheck.httpStatus, code: "PUBLISHER_UNAVAILABLE", message: recheck.message };
  }
  const publisherChanged = Boolean(stamp) && stamp!.publisherId !== (existing?.publisherId ?? null);
  const needsCredit = Boolean(effectivePublisherId)
    && isPublishingStatus(nextStatus)
    && existing?.status !== "published"
    && (existing?.status !== nextStatus || publisherChanged);
  if (needsCredit && !(existing && (await articleAlreadyCharged(existing.id)))) {
    if (!(await publisherHasUsableCredit(effectivePublisherId!))) {
      return { ok: false, httpStatus: 403, code: "NO_CREDITS", message: PUBLISHER_NO_CREDITS_MESSAGE };
    }
  }
  if (existing?.status === "published" && publisherChanged) {
    if (stamp!.publisherId && !(await publisherHasUsableCredit(stamp!.publisherId))) {
      return { ok: false, httpStatus: 403, code: "NO_CREDITS", message: PUBLISHER_NO_CREDITS_MESSAGE };
    }
    return { ok: true, stamp, moveCharge: { toPublisherId: stamp!.publisherId } };
  }
  return { ok: true, stamp };
}

export class PublisherMoveNoCreditsError extends Error {
  constructor() {
    super(PUBLISHER_NO_CREDITS_MESSAGE);
  }
}

/**
 * داخل معاملة حفظ الخبر: ينقل خصم خبر منشور تغيّر ناشره. يرمي
 * PublisherMoveNoCreditsError إن نفد رصيد الجديد في اللحظة نفسها، فتُلغى المعاملة.
 */
export async function applyPublisherMoveInTx(
  tx: unknown,
  params: { articleId: string; toPublisherId: string | null; performedBy: string | null; note?: string },
): Promise<void> {
  const outcome = await movePublishedChargeInTx(tx as CreditTx, params);
  if (outcome === "no_credits") throw new PublisherMoveNoCreditsError();
}

export class PublisherChangeError extends Error {
  constructor(public httpStatus: number, public code: string, message: string) {
    super(message);
  }
}

/**
 * تغيير ناشر خبر في أي حالة (مسودة، جاهز، مجدول، منشور) لمن يملك قائمة
 * مسموحة: Grok بطلب المالك ("all") أو صاحب توكن «نشر سبق» الشخصي.
 * المنشور يُنقل خصمه في المعاملة نفسها. لا يمس أي حقل آخر.
 */
export async function changeArticlePublisher(params: {
  articleId: string;
  requested: string | null;
  allowed: "all" | Set<string>;
  performedBy: string | null;
  actorLabel: string;
  /** شرط إضافي على الصف (ملكية التوكن الشخصي). */
  extraWhere?: SQL;
  /** يُكتب مع الختم (مثل sourceMetadata.onBehalfPublisherId). */
  extraPatch?: (row: typeof articles.$inferSelect, publisherId: string | null) => Partial<typeof articles.$inferInsert>;
  /** يتحقق فقط (الصلاحية والوكالة والرصيد) دون كتابة. */
  dryRun?: boolean;
}): Promise<{ row: typeof articles.$inferSelect; changed: boolean; previousPublisherId: string | null }> {
  const { articleId, allowed, performedBy } = params;
  const [existing] = await db.select().from(articles).where(and(eq(articles.id, articleId), params.extraWhere)).limit(1);
  if (!existing) throw new PublisherChangeError(404, "not_found", "المادة غير موجودة");
  const requested = normalizeRequestedPublisher(params.requested) ?? null;
  const decision = decidePublisherStamp({
    agencyAccountId: null,
    requested,
    existing: { publisherId: existing.publisherId, status: existing.status },
    allowed,
  });
  if (decision.kind === "deny") throw new PublisherChangeError(decision.httpStatus, decision.code, decision.message);
  if (decision.kind === "keep") return { row: existing, changed: false, previousPublisherId: existing.publisherId };

  const nextId = decision.kind === "set" ? decision.publisherId : null;
  if (nextId) {
    const [publisher] = await db.select().from(publishers).where(eq(publishers.id, nextId)).limit(1);
    if (!publisher) throw new PublisherChangeError(422, "PUBLISHER_NOT_FOUND", "الناشر المحدد غير موجود");
    const gate = await getPublisherGate(publisher);
    if (!gate.allowed) throw new PublisherChangeError(403, `PUBLISHER_${gate.code}`, `«${publisher.agencyName}»: ${gate.message ?? "لا يمكن النشر لها الآن"}`);
    const mustHaveCredit = existing.status === "published"
      || (isPublishingStatus(existing.status) && !(await articleAlreadyCharged(existing.id)));
    if (mustHaveCredit && !(await publisherHasUsableCredit(nextId))) {
      throw new PublisherChangeError(403, "NO_CREDITS", PUBLISHER_NO_CREDITS_MESSAGE);
    }
  }

  if (params.dryRun) return { row: existing, changed: false, previousPublisherId: existing.publisherId };
  const now = new Date();
  const patch: Partial<typeof articles.$inferInsert> = {
    publisherId: nextId,
    isPublisherNews: Boolean(nextId),
    ...(nextId ? { reporterId: SABQ_NEWSPAPER_ACCOUNT_ID } : {}),
    ...(params.extraPatch?.(existing, nextId) ?? {}),
    updatedAt: now,
  };
  try {
    const row = await db.transaction(async (tx) => {
      const [saved] = await tx
        .update(articles)
        .set(patch)
        .where(and(eq(articles.id, articleId), eq(articles.status, existing.status), params.extraWhere))
        .returning();
      if (!saved) throw new PublisherChangeError(409, "state_changed", "تغيّرت حالة المادة أثناء تغيير الناشر، أعد المحاولة");
      if (existing.status === "published") {
        await applyPublisherMoveInTx(tx, { articleId, toPublisherId: nextId, performedBy, note: params.actorLabel });
      }
      return saved;
    });
    return { row, changed: true, previousPublisherId: existing.publisherId };
  } catch (error) {
    if (error instanceof PublisherMoveNoCreditsError) throw new PublisherChangeError(403, "NO_CREDITS", PUBLISHER_NO_CREDITS_MESSAGE);
    throw error;
  }
}

/** للتحقق في «نشر سبق»: هل يملك هذا المستخدم اختيار هذا الناشر؟ */
export async function assertCanChoosePublisher(userId: string, publisherId: string): Promise<{ ok: true; publisher: Publisher } | { ok: false; httpStatus: number; message: string }> {
  const allowed = await allowedPublisherIds(userId);
  if (allowed !== "all" && !allowed.has(publisherId)) return { ok: false, httpStatus: 403, message: PUBLISHER_NOT_ALLOWED_MESSAGE };
  return assertPublisherUsable(publisherId);
}

/** الناشر موجود ونشط ونافذة نشره مفتوحة (بلا فحص قائمة المسموح). */
export async function assertPublisherUsable(publisherId: string): Promise<{ ok: true; publisher: Publisher } | { ok: false; httpStatus: number; message: string }> {
  const [publisher] = await db.select().from(publishers).where(eq(publishers.id, publisherId)).limit(1);
  if (!publisher) return { ok: false, httpStatus: 422, message: "الناشر المحدد غير موجود" };
  const gate = await getPublisherGate(publisher);
  if (!gate.allowed) return { ok: false, httpStatus: 403, message: `«${publisher.agencyName}»: ${gate.message ?? "لا يمكن النشر لها الآن"}` };
  return { ok: true, publisher };
}

// ============================================
// إدارة المسموح لهم (صفحة الناشر)
// ============================================

export interface PublisherEditorRow {
  id: string;
  name: string;
  role: string | null;
  profileImageUrl: string | null;
  grantedAt: string;
  /** عدد الناشرين المسموحين له إجمالًا. */
  publisherCount: number;
  /** أخباره المنشورة لهذه الوكالة هذا الشهر (بتوقيت الخادم). */
  publishedThisMonth: number;
}

function displayName(u: { firstName: string | null; lastName: string | null; email: string | null }): string {
  return [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email || "مستخدم";
}

async function withTable<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isMissingTable(error)) throw new PublisherAccessNotReadyError();
    throw error;
  }
}

export async function listPublisherEditors(publisherId: string): Promise<PublisherEditorRow[]> {
  return withTable(async () => {
    const rows = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        role: users.role,
        profileImageUrl: users.profileImageUrl,
        grantedAt: userPublisherAccess.createdAt,
      })
      .from(userPublisherAccess)
      .innerJoin(users, eq(users.id, userPublisherAccess.userId))
      .where(eq(userPublisherAccess.publisherId, publisherId))
      .orderBy(desc(userPublisherAccess.createdAt));
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [counts, published] = await Promise.all([
      db
        .select({ userId: userPublisherAccess.userId, n: sql<number>`count(*)::int` })
        .from(userPublisherAccess)
        .where(inArray(userPublisherAccess.userId, ids))
        .groupBy(userPublisherAccess.userId),
      db
        .select({ userId: articles.authorId, n: sql<number>`count(*)::int` })
        .from(articles)
        .where(and(
          eq(articles.publisherId, publisherId),
          eq(articles.status, "published"),
          inArray(articles.authorId, ids),
          gte(articles.publishedAt, monthStart),
        ))
        .groupBy(articles.authorId),
    ]);
    const countMap = new Map(counts.map((c) => [c.userId, Number(c.n)]));
    const pubMap = new Map(published.map((c) => [c.userId, Number(c.n)]));
    return rows.map((r) => ({
      id: r.id,
      name: displayName(r),
      role: r.role ?? null,
      profileImageUrl: r.profileImageUrl ?? null,
      grantedAt: r.grantedAt.toISOString(),
      publisherCount: countMap.get(r.id) ?? 1,
      publishedThisMonth: pubMap.get(r.id) ?? 0,
    }));
  });
}

/** حسابات الوكالات وقرّاء الموقع لا يُضافون: الإضافة لمحرري سبق فقط. */
const NON_STAFF_ROLES = ["reader", "publisher", "user", "subscriber"];

export async function searchEditorCandidates(publisherId: string, query: string) {
  const q = query.trim();
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const agencyOwners = db.select({ id: publishers.userId }).from(publishers);
  const rows = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      role: users.role,
      profileImageUrl: users.profileImageUrl,
    })
    .from(users)
    .where(and(
      or(
        ilike(users.firstName, pattern),
        ilike(users.lastName, pattern),
        ilike(sql`coalesce(${users.firstName}, '') || ' ' || coalesce(${users.lastName}, '')`, pattern),
        ilike(users.email, pattern),
      ),
      isNull(users.linkedPublisherId),
      notInArray(users.id, agencyOwners),
      notInArray(users.role, NON_STAFF_ROLES),
      eq(users.status, "active"),
    ))
    .limit(10);
  const existing = await withTable(() =>
    db
      .select({ userId: userPublisherAccess.userId })
      .from(userPublisherAccess)
      .where(eq(userPublisherAccess.publisherId, publisherId)),
  );
  const already = new Set(existing.map((e) => e.userId));
  return rows.map((r) => ({
    id: r.id,
    name: displayName(r),
    role: r.role ?? null,
    profileImageUrl: r.profileImageUrl ?? null,
    alreadyAdded: already.has(r.id),
  }));
}

export async function grantPublisherEditor(publisherId: string, userId: string, grantedBy: string): Promise<{ ok: boolean; status: number; message: string }> {
  const [publisher] = await db.select({ id: publishers.id, userId: publishers.userId, name: publishers.agencyName }).from(publishers).where(eq(publishers.id, publisherId)).limit(1);
  if (!publisher) return { ok: false, status: 404, message: "الوكالة غير موجودة" };
  const [user] = await db
    .select({ id: users.id, role: users.role, linkedPublisherId: users.linkedPublisherId, firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return { ok: false, status: 404, message: "المستخدم غير موجود" };
  const ownsAgency = await db.select({ id: publishers.id }).from(publishers).where(eq(publishers.userId, userId)).limit(1);
  if (user.linkedPublisherId || ownsAgency.length) {
    return { ok: false, status: 409, message: "هذا حساب وكالة، وأخباره تُحسب لوكالته تلقائيًا." };
  }
  if (NON_STAFF_ROLES.includes(user.role)) {
    return { ok: false, status: 422, message: "الإضافة لمحرري فريق سبق فقط." };
  }
  await withTable(() =>
    db.insert(userPublisherAccess).values({ userId, publisherId, grantedBy }).onConflictDoNothing(),
  );
  return { ok: true, status: 201, message: `أُضيف ${displayName(user)} إلى «${publisher.name}»` };
}

export async function revokePublisherEditor(publisherId: string, userId: string): Promise<{ ok: boolean; status: number; message: string }> {
  const removed = await withTable(() =>
    db
      .delete(userPublisherAccess)
      .where(and(eq(userPublisherAccess.publisherId, publisherId), eq(userPublisherAccess.userId, userId)))
      .returning({ userId: userPublisherAccess.userId }),
  );
  if (!removed.length) return { ok: false, status: 404, message: "المستخدم ليس في القائمة" };
  return { ok: true, status: 200, message: "أُزيل من القائمة. أخباره السابقة تبقى محسوبة على الوكالة." };
}
