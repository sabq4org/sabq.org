import { sql, type SQL } from "drizzle-orm";
import { db } from "../db";

const DAY_MS = 86_400_000;
const RIYADH_TIME_ZONE = "Asia/Riyadh";
const DEFAULT_HISTORY_DAYS = 30;
const MAX_HISTORY_LIMIT = 100;
const MAX_CREDIT_LOG_LIMIT = 100;
const MAX_DUPLICATE_LIMIT = 20;
const UNUSUAL_VOLUME_THRESHOLD = 10;

export function canAccessBotDraftAdminReport(roles: string[], hasAuditPermission: boolean): boolean {
  return hasAuditPermission && roles.some((role) => ["system_admin", "system.admin", "superadmin"].includes(role.trim().toLowerCase()));
}

export type BotDraftReportFilters = {
  from: Date;
  to: Date;
  agencyId?: string;
  editorId?: string;
  status?: string;
  limit?: number;
  offset?: number;
};

export type BotDraftDuplicateFilters = {
  title: string;
  from: Date;
  to: Date;
  agencyId?: string;
  excludeId?: string;
  limit?: number;
};

export type BotDraftDuplicateScope = "admin" | "personal";

type QueryResult<T> = { rows: T[] };

function rowsOf<T>(result: unknown): T[] {
  const rows = (result as QueryResult<T> | undefined)?.rows;
  return Array.isArray(rows) ? rows : [];
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function displayName(firstName: unknown, lastName: unknown): string | null {
  const value = [firstName, lastName].filter((part): part is string => typeof part === "string" && part.trim().length > 0).join(" ").trim();
  return value || null;
}

export function riyadhDayWindow(now = new Date()): { from: Date; to: Date } {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: RIYADH_TIME_ZONE }).format(now);
  const from = new Date(`${day}T00:00:00+03:00`);
  return { from, to: new Date(from.getTime() + DAY_MS) };
}

export function defaultBotDraftReportFilters(now = new Date()): BotDraftReportFilters {
  const today = riyadhDayWindow(now);
  return {
    from: new Date(today.to.getTime() - DEFAULT_HISTORY_DAYS * DAY_MS),
    to: now,
    limit: 50,
    offset: 0,
  };
}

function reportWhere(filters: BotDraftReportFilters, includeLatestEditor = false): SQL {
  const clauses: SQL[] = [sql`a.source = 'bot'`, sql`a.updated_at >= ${filters.from}`, sql`a.updated_at < ${filters.to}`];
  if (filters.agencyId) clauses.push(sql`a.publisher_id = ${filters.agencyId}`);
  if (filters.editorId) clauses.push(includeLatestEditor ? sql`COALESCE(latest.actor_id, a.submitter_id) = ${filters.editorId}` : sql`a.submitter_id = ${filters.editorId}`);
  if (filters.status) clauses.push(sql`a.status = ${filters.status}`);
  return sql.join(clauses, sql` AND `);
}

/** Read-only operational report. Every section is sourced from existing rows; no counters are inferred from package balances. */
export async function getBotDraftAdminReport(filters: BotDraftReportFilters) {
  const limit = Math.min(MAX_HISTORY_LIMIT, Math.max(1, filters.limit ?? 50));
  const offset = Math.max(0, filters.offset ?? 0);
  const { from: todayFrom, to: todayTo } = riyadhDayWindow();
  const calendarFrom = new Date();
  const calendarTo = filters.to.getTime() > calendarFrom.getTime() ? filters.to : new Date(calendarFrom.getTime() + 30 * DAY_MS);
  const where = reportWhere(filters, true);
  const agencyPredicate = filters.agencyId ? sql`AND a.publisher_id = ${filters.agencyId}` : sql``;

  const [countResult, historyResult, calendarResult, creditResult, alertResult, unusualResult] = await Promise.all([
    db.execute(sql`
      SELECT COALESCE(p.id, 'sabq') AS "agencyId", COALESCE(p.agency_name, 'سبق') AS "agencyName",
        COUNT(*) FILTER (WHERE a.status = 'published' AND a.published_at >= ${todayFrom} AND a.published_at < ${todayTo})::int AS "publishedToday",
        COUNT(*) FILTER (WHERE a.status = 'scheduled' AND a.scheduled_at >= ${todayFrom} AND a.scheduled_at < ${todayTo})::int AS "scheduledToday"
      FROM articles a LEFT JOIN publishers p ON p.id = a.publisher_id
      WHERE a.source = 'bot' ${agencyPredicate}
        AND ((a.status = 'published' AND a.published_at >= ${todayFrom} AND a.published_at < ${todayTo})
          OR (a.status = 'scheduled' AND a.scheduled_at >= ${todayFrom} AND a.scheduled_at < ${todayTo}))
      GROUP BY p.id, p.agency_name ORDER BY "publishedToday" DESC, "scheduledToday" DESC, "agencyName"
    `),
    db.execute(sql`
      SELECT a.id, a.title, a.status, a.created_at AS "createdAt", a.updated_at AS "updatedAt",
        a.published_at AS "publishedAt", a.scheduled_at AS "scheduledAt", a.slug, a.english_slug AS "englishSlug",
        COALESCE(p.id, 'sabq') AS "agencyId", COALESCE(p.agency_name, 'سبق') AS "agencyName",
        COALESCE(latest.actor_id, a.submitter_id) AS "editorId", u.first_name AS "editorFirstName", u.last_name AS "editorLastName"
      FROM articles a
      LEFT JOIN publishers p ON p.id = a.publisher_id
      LEFT JOIN LATERAL (
        SELECT e.actor_id FROM article_events e
        WHERE e.article_id = a.id ORDER BY e.created_at DESC, e.id DESC LIMIT 1
      ) latest ON TRUE
      LEFT JOIN users u ON u.id = COALESCE(latest.actor_id, a.submitter_id)
      WHERE ${where}
      ORDER BY a.updated_at DESC, a.id DESC LIMIT ${limit + 1} OFFSET ${offset}
    `),
    db.execute(sql`
      SELECT a.id, a.title, a.status, a.scheduled_at AS "scheduledAt", a.slug, a.english_slug AS "englishSlug",
        COALESCE(p.id, 'sabq') AS "agencyId", COALESCE(p.agency_name, 'سبق') AS "agencyName"
      FROM articles a LEFT JOIN publishers p ON p.id = a.publisher_id
      WHERE a.source = 'bot' AND a.status = 'scheduled' AND a.scheduled_at >= ${calendarFrom} AND a.scheduled_at < ${calendarTo}
        ${filters.agencyId ? sql`AND a.publisher_id = ${filters.agencyId}` : sql``}
      ORDER BY a.scheduled_at ASC, a.id ASC LIMIT ${limit}
    `),
    db.execute(sql`
      SELECT l.id, l.action_type AS "actionType", l.credits_before AS "creditsBefore", l.credits_changed AS "creditsChanged",
        l.credits_after AS "creditsAfter", l.created_at AS "createdAt", l.notes,
        l.publisher_id AS "agencyId", p.agency_name AS "agencyName", l.article_id AS "articleId", a.title AS "articleTitle", a.status AS "articleStatus",
        a.slug, a.english_slug AS "englishSlug", l.performed_by AS "actorId", u.first_name AS "actorFirstName", u.last_name AS "actorLastName"
      FROM publisher_credit_logs l
      JOIN publishers p ON p.id = l.publisher_id
      LEFT JOIN articles a ON a.id = l.article_id AND a.source = 'bot'
      LEFT JOIN users u ON u.id = l.performed_by
      WHERE l.created_at >= ${filters.from} AND l.created_at < ${filters.to}
        ${filters.agencyId ? sql`AND l.publisher_id = ${filters.agencyId}` : sql``}
        AND (l.article_id IS NULL OR a.id IS NOT NULL)
      ORDER BY l.created_at DESC, l.id DESC LIMIT ${MAX_CREDIT_LOG_LIMIT}
    `),
    db.execute(sql`
      SELECT c.id AS "packageId", c.publisher_id AS "agencyId", p.agency_name AS "agencyName", c.package_name AS "packageName",
        c.remaining_credits AS "remainingCredits", c.total_credits AS "totalCredits", c.used_credits AS "usedCredits",
        c.expiry_date AS "expiryDate", CASE WHEN c.expiry_date IS NOT NULL AND c.expiry_date <= now() + interval '7 days' THEN 'expiring' ELSE 'low_balance' END AS reason
      FROM publisher_credits c JOIN publishers p ON p.id = c.publisher_id
      WHERE c.is_active = true AND (c.expiry_date IS NULL OR c.expiry_date >= now())
        AND ((NOT c.is_unlimited AND (c.remaining_credits <= 3 OR c.used_credits::numeric / NULLIF(c.total_credits, 0) >= 0.8))
          OR (c.expiry_date IS NOT NULL AND c.expiry_date <= now() + interval '7 days'))
        ${filters.agencyId ? sql`AND c.publisher_id = ${filters.agencyId}` : sql``}
      ORDER BY c.expiry_date ASC NULLS LAST, c.remaining_credits ASC
      LIMIT 100
    `),
    db.execute(sql`
      SELECT COALESCE(p.id, 'sabq') AS "agencyId", COALESCE(p.agency_name, 'سبق') AS "agencyName", COUNT(*)::int AS count,
        max(COALESCE(a.published_at, a.updated_at)) AS "lastAt"
      FROM articles a LEFT JOIN publishers p ON p.id = a.publisher_id
      WHERE a.source = 'bot' AND a.publisher_id IS NOT NULL AND a.status = 'published' AND COALESCE(a.published_at, a.updated_at) >= now() - interval '24 hours'
        ${filters.agencyId ? sql`AND a.publisher_id = ${filters.agencyId}` : sql``}
      GROUP BY p.id, p.agency_name HAVING COUNT(*) > ${UNUSUAL_VOLUME_THRESHOLD}
      ORDER BY count DESC
    `),
  ]);

  const countRows = rowsOf<{ agencyId: string; agencyName: string; publishedToday: number; scheduledToday: number }>(countResult);
  const historyRows = rowsOf<Record<string, unknown>>(historyResult);
  const calendarRows = rowsOf<Record<string, unknown>>(calendarResult);
  const creditRows = rowsOf<Record<string, unknown>>(creditResult);
  const alertRows = rowsOf<Record<string, unknown>>(alertResult);
  const unusualRows = rowsOf<Record<string, unknown>>(unusualResult);
  const today = countRows.reduce((out, row) => ({ publishedToday: out.publishedToday + Number(row.publishedToday || 0), scheduledToday: out.scheduledToday + Number(row.scheduledToday || 0) }), { publishedToday: 0, scheduledToday: 0 });
  const credits = creditRows.reduce<{ used: number; refunded: number; added: number }>((out, row) => {
    const amount = Number(row.creditsChanged || 0);
    if (row.actionType === "credit_used" || row.actionType === "credit_settled") out.used += Math.abs(amount);
    if (row.actionType === "credit_refunded") out.refunded += Math.abs(amount);
    if (row.actionType === "credit_added") out.added += Math.abs(amount);
    return out;
  }, { used: 0, refunded: 0, added: 0 });

  const formatArticle = (row: Record<string, unknown>) => ({
    id: String(row.id), title: String(row.title ?? ""), status: String(row.status),
    agency: { id: String(row.agencyId), name: String(row.agencyName) },
    editor: row.editorId ? { id: String(row.editorId), name: displayName(row.editorFirstName, row.editorLastName) } : null,
    createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt), publishedAt: iso(row.publishedAt), scheduledAt: iso(row.scheduledAt),
    publicUrl: row.status === "published" ? publicUrl(row.englishSlug, row.slug) : null,
  });
  const history = historyRows.slice(0, limit).map(formatArticle);
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(), timezone: RIYADH_TIME_ZONE,
    range: { from: filters.from.toISOString(), to: filters.to.toISOString() },
    today: { from: todayFrom.toISOString(), to: todayTo.toISOString(), ...today, byAgency: countRows.map((row) => ({ agencyId: row.agencyId, agencyName: row.agencyName, published: Number(row.publishedToday || 0), scheduled: Number(row.scheduledToday || 0) })) },
    history: { items: history, limit, offset, hasMore: historyRows.length > limit },
    calendar: calendarRows.map((row) => ({ id: String(row.id), title: String(row.title ?? ""), status: String(row.status), scheduledAt: iso(row.scheduledAt), agency: { id: String(row.agencyId), name: String(row.agencyName) }, publicUrl: null })),
    credits: { recentSummary: credits, logs: creditRows.map((row) => ({ id: String(row.id), actionType: String(row.actionType), creditsBefore: Number(row.creditsBefore), creditsChanged: Number(row.creditsChanged), creditsAfter: Number(row.creditsAfter), createdAt: iso(row.createdAt), notes: row.notes ?? null, agency: { id: String(row.agencyId), name: String(row.agencyName) }, actor: row.actorId ? { id: String(row.actorId), name: displayName(row.actorFirstName, row.actorLastName) } : null, article: row.articleId ? { id: String(row.articleId), title: row.articleTitle ?? null, publicUrl: row.articleStatus === "published" ? publicUrl(row.englishSlug, row.slug) : null } : null })) },
    alerts: { packages: alertRows.map((row) => ({ packageId: String(row.packageId), agency: { id: String(row.agencyId), name: String(row.agencyName) }, packageName: String(row.packageName), remainingCredits: Number(row.remainingCredits), totalCredits: Number(row.totalCredits), usedCredits: Number(row.usedCredits), expiryDate: iso(row.expiryDate), reason: String(row.reason) })), unusualVolume: unusualRows.map((row) => ({ agency: { id: String(row.agencyId), name: String(row.agencyName) }, count: Number(row.count), lastAt: iso(row.lastAt) })) },
  };
}

function publicUrl(englishSlug: unknown, slug: unknown): string | null {
  const value = String(englishSlug || slug || "").trim();
  return value ? `https://sabq.org/article/${encodeURIComponent(value)}` : null;
}

function normalizeTitle(value: string): string[] {
  return value.toLocaleLowerCase().normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter((token) => token.length >= 2);
}

export function titleSimilarity(left: string, right: string): number {
  const a = new Set(normalizeTitle(left));
  const b = new Set(normalizeTitle(right));
  if (!a.size || !b.size) return 0;
  const common = [...a].filter((token) => b.has(token)).length;
  return Math.round((common / new Set([...a, ...b]).size) * 100) / 100;
}

/** Duplicate check deliberately returns only published links; scheduled rows never expose a guessed/public URL. */
export async function findBotDraftDuplicates(filters: BotDraftDuplicateFilters, scope: BotDraftDuplicateScope, personalWhere?: SQL) {
  if (scope === "personal" && !personalWhere) return [];
  const tokens = normalizeTitle(filters.title).sort((a, b) => b.length - a.length);
  const needle = tokens[0] || filters.title.trim();
  const pattern = `%${needle.replace(/[\\%_]/g, "\\$&")}%`;
  const limit = Math.min(MAX_DUPLICATE_LIMIT, Math.max(1, filters.limit ?? 10));
  const visibility = scope === "admin"
    ? sql`articles.status IN ('published', 'scheduled')`
    : sql`((articles.status = 'published') OR (articles.status = 'scheduled' AND articles.source = 'bot' ${personalWhere ? sql`AND ${personalWhere}` : sql``}))`;
  const clauses: SQL[] = [visibility, sql`((articles.status = 'published' AND articles.published_at >= ${filters.from} AND articles.published_at < ${filters.to}) OR (articles.status = 'scheduled' AND articles.scheduled_at >= ${filters.from} AND articles.scheduled_at < ${filters.to}))`, sql`articles.title ILIKE ${pattern} ESCAPE '\\'`];
  if (filters.agencyId) clauses.push(sql`articles.publisher_id = ${filters.agencyId}`);
  if (filters.excludeId) clauses.push(sql`articles.id <> ${filters.excludeId}`);
  const rows = rowsOf<Record<string, unknown>>(await db.execute(sql`SELECT articles.id, articles.title, articles.status, articles.published_at AS "publishedAt", articles.scheduled_at AS "scheduledAt", articles.slug, articles.english_slug AS "englishSlug", COALESCE(p.id, 'sabq') AS "agencyId", COALESCE(p.agency_name, 'سبق') AS "agencyName" FROM articles LEFT JOIN publishers p ON p.id = articles.publisher_id WHERE ${sql.join(clauses, sql` AND `)} ORDER BY COALESCE(articles.published_at, articles.scheduled_at) DESC, articles.id DESC LIMIT 80`));
  return rows.map((row) => ({ id: String(row.id), title: String(row.title), status: String(row.status), similarity: titleSimilarity(filters.title, String(row.title)), agency: { id: String(row.agencyId), name: String(row.agencyName) }, publishedAt: iso(row.publishedAt), scheduledAt: iso(row.scheduledAt), publicUrl: row.status === "published" ? publicUrl(row.englishSlug, row.slug) : null })).filter((row) => row.similarity >= 0.34).sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}
