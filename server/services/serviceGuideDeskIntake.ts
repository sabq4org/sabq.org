import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { deskEvents } from "@shared/servicePages/guideDeskSchema";
import { GuideError } from "./serviceGuideError";

const ALLOWED_ACCOUNTS = new Map<string, "citizen" | "security">([
  ["citizen_care", "citizen"],
  ["citizenaccount", "citizen"],
  ["hrsd_care", "security"],
]);

function cleanText(value: string, preserveLines = false): string {
  if (preserveLines) return value.split(/\r?\n|\r/).map(line => cleanText(line)).filter(Boolean).join("\n");
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[ \t\r\n]+/g, " ")
    .trim();
}

// Free prose must not become a side channel for links, mentions, phone numbers,
// email addresses, national IDs, IBANs, or other directly identifying numbers.
const FREE_TEXT_FORBIDDEN = [
  /(?:https?:\/\/|www\.)[^\s]+/iu,
  /\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/iu,
  /(?<!\d)(?:\+?966|05)\s?\d{8,9}(?!\d)/u,
  /(?<!\d)\d{10,20}(?!\d)/u,
  /(^|\s)@[\w_]{2,50}/u,
];

/** Zod parser for bounded, normalized prose used by the desk editor. */
export function deskText(max: number, options: { preserveLines?: boolean } = {}): z.ZodType<string> {
  if (!Number.isInteger(max) || max < 1) throw new RangeError("deskText max must be positive");
  return z
    .string()
    .transform(value => cleanText(value, options.preserveLines === true))
    .superRefine((value, ctx) => {
      if (!value) ctx.addIssue({ code: z.ZodIssueCode.too_small, minimum: 1, origin: "string", inclusive: true });
      if (value.length > max) ctx.addIssue({ code: z.ZodIssueCode.too_big, maximum: max, origin: "string", inclusive: true });
      const normalized = value.normalize("NFKC").replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15));
      if (/[@<>]|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]|(?:[a-z0-9-]+\.)+[a-z]{2,}/iu.test(normalized)
          || FREE_TEXT_FORBIDDEN.some(pattern => pattern.test(normalized.replace(/[\s()-]/g, "")))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "free text contains a forbidden link, mention, or identifier" });
      }
    });
}

const topicSchema = z.enum(["citizen", "security"]);
const intentSchema = z.string().regex(/^[a-z][a-z0-9-]{2,63}$/);
const cycleSchema = z.union([z.literal("evergreen"), z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/)]);
const handleSchema = z.string().regex(/^@?[A-Za-z][A-Za-z0-9_]{2,49}$/);

const signalSchema = z.object({
  topic: topicSchema,
  intent: intentSchema,
  cycle: cycleSchema,
  question: deskText(350),
  url: z.string().trim().min(1).max(300),
  summary: deskText(1000),
  postedAt: z.string().datetime({ offset: true }),
}).strict();

const runSchema = z.object({
  runKey: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
  handle: handleSchema,
  outcome: z.enum(["ok", "empty", "failed"]),
  count: z.number().int().min(0).max(10000),
  note: deskText(500).optional(),
}).strict();

function reject(_message: string, code = "INVALID_INPUT"): never {
  throw new GuideError(400, code);
}

function resultRows<T extends Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result && Array.isArray(result.rows)) {
    return result.rows as T[];
  }
  return [];
}

function parseAccount(url: string): { handle: string; postId: string; topic: "citizen" | "security" } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    reject("url must be a canonical X status URL");
  }
  if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "x.com" || parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) {
    reject("url must be a canonical X status URL");
  }
  const match = /^\/([^/]+)\/status\/(\d{15,20})\/?$/.exec(parsed.pathname);
  if (!match) reject("url must contain an allowed handle and a 15-20 digit post id");
  const handle = match[1].toLowerCase();
  const topic = ALLOWED_ACCOUNTS.get(handle);
  if (!topic) reject("X account is not approved for service-guide intake", "ACCOUNT_NOT_ALLOWED");
  return { handle, postId: match[2], topic };
}

function parsePostedAt(raw: string): Date {
  // Require an explicit ISO timestamp and reject date-only/offset-less values.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
    reject("postedAt must be an ISO timestamp", "INVALID_DATE");
  }
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) reject("postedAt is not a valid date", "INVALID_DATE");
  const now = Date.now();
  if (date.getTime() < now - 30 * 24 * 60 * 60 * 1000 || date.getTime() > now + 5 * 60 * 1000) {
    reject("postedAt must be within the last 30 days and not materially in the future", "INVALID_DATE");
  }
  return date;
}

function parsedSignal(body: unknown) {
  const parsed = signalSchema.safeParse(body);
  if (!parsed.success) reject("invalid service-guide signal");
  const account = parseAccount(parsed.data.url);
  if (account.topic !== parsed.data.topic) reject("topic does not match the approved X account");
  return { ...parsed.data, ...account, postedDate: parsePostedAt(parsed.data.postedAt) };
}

function parsedRun(body: unknown) {
  const parsed = runSchema.safeParse(body);
  if (!parsed.success) reject("invalid service-guide run report");
  if ((parsed.data.outcome === "ok") !== (parsed.data.count > 0)) reject("invalid count for outcome");
  const handle = parsed.data.handle.replace(/^@/, "").toLowerCase();
  const topic = ALLOWED_ACCOUNTS.get(handle);
  if (!topic) reject("X account is not approved for service-guide intake", "ACCOUNT_NOT_ALLOWED");
  return { ...parsed.data, handle };
}

/** Insert one public official post, returning the stable service-desk item id. */
export async function submitSignal(actor: string, body: unknown): Promise<{ id: string; duplicate: boolean }> {
  const input = parsedSignal(body);

  return db.transaction(async (tx) => {
    // Serialize retries for the same public post before creating the item. This
    // prevents a concurrent retry with altered topic/intent from leaving an
    // orphan item while the unique post_id conflict is being resolved.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.postId}, 0))`);
    const existingSignal = await tx.execute(sql`
      SELECT item_id FROM service_desk_signals WHERE post_id = ${input.postId} LIMIT 1
    `);
    const existingItemId = String(resultRows<{ item_id: unknown }>(existingSignal)[0]?.item_id ?? "");
    if (existingItemId) return { id: existingItemId, duplicate: true };

    // A second reference changes the evidence an editor is reviewing. Invalidate
    // stale decisions while keeping ownership and previous publication intact.
    // The state and the evidence set move together even if the last
    // timeline entry was a monitor run or an edit after approval.
    const reopen = sql`service_desk_items.state IN ('linked', 'covered', 'draft')
      OR (service_desk_items.state = 'review' AND service_desk_items.reason LIKE 'مقترح تصحيح · %')`;
    const itemRows = await tx.execute(sql`
      INSERT INTO service_desk_items (topic, intent, cycle, question)
      VALUES (${input.topic}, ${input.intent}, ${input.cycle}, ${input.question})
      ON CONFLICT (topic, intent, cycle) DO UPDATE
        SET updated_at = now(),
            version = service_desk_items.version + 1,
            state = CASE
              WHEN ${reopen}
              THEN 'review' ELSE service_desk_items.state END,
            reason = CASE
              WHEN ${reopen}
              THEN 'رد جديد · ' || ${input.postId} ELSE service_desk_items.reason END
      RETURNING id, state, reason, version
    `);
    const current = resultRows<{ id: string; state: string; reason: string | null; version: number }>(itemRows)[0];
    const itemId = current?.id;
    if (!itemId) throw new GuideError(500, "ITEM_INSERT_FAILED");

    const signalRows = await tx.execute(sql`
      INSERT INTO service_desk_signals (item_id, actor_id, post_id, handle, summary, posted_at)
      VALUES (${itemId}, ${actor}, ${input.postId}, ${input.handle}, ${input.summary}, ${input.postedDate.toISOString()})
      ON CONFLICT (post_id) DO NOTHING
      RETURNING id
    `);
    const signalId = String(resultRows<{ id: unknown }>(signalRows)[0]?.id ?? "");
    if (!signalId) return { id: itemId, duplicate: true };

    await tx.execute(sql`
      INSERT INTO service_desk_events (item_id, actor_id, action, note)
      VALUES (${itemId}, ${actor}, 'signal_submitted', NULL)
    `);
    if (current?.state === "review" && current.reason === "رد جديد · " + input.postId) {
      const reason = "رد جديد · " + input.postId;
      await tx.insert(deskEvents).values({ itemId, actorId: actor, action: "reopened",
        note: JSON.stringify({ human: false, monitor: true, version: current.version, text: reason }) });
    }
    return { id: itemId, duplicate: false };
  });
}

/** Record a scout run; the unique key makes retries harmless. */
export async function reportRun(actor: string, body: unknown) {
  const input = parsedRun(body);
  const inserted = await db.execute(sql`
    INSERT INTO service_desk_runs (actor_id, run_key, handle, status, count, note)
    VALUES (${actor}, ${input.runKey}, ${input.handle}, ${input.outcome}, ${input.count}, ${input.note ?? null})
    ON CONFLICT (actor_id, run_key, handle) DO NOTHING RETURNING id
  `);
  return { duplicate: resultRows(inserted).length === 0 };
}
