import { and, asc, desc, eq, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "../db";
import { deskEvents, deskItems, deskRuns, deskSignals } from "@shared/servicePages/guideDeskSchema";
import { guideDrafts, guidePublications, guideSources } from "@shared/servicePages/guideSchema";
import type { DeskOverview, DeskState } from "@shared/servicePages/guideDesk";
import { presentGuide } from "@shared/servicePages/guides";
import { loadGuideEntries } from "./serviceGuideStore";
import { GuideError } from "./serviceGuideError";
import { boundedLimit, readPagination } from "../utils/pagination";
import { deskText } from "./serviceGuideDeskIntake";

const paging = z.strictObject({ offset: z.coerce.number().int().min(0).max(1000000).default(0) });
const identity = { id: z.string().uuid(), version: z.number().int().positive() };
const path = z.string().regex(/^\/services\/[a-z0-9][a-z0-9-]{0,79}$/);
const command = z.discriminatedUnion("action", [
  z.strictObject({ ...identity, action: z.literal("dispatch") }),
  z.strictObject({ ...identity, action: z.literal("claim") }),
  z.strictObject({ ...identity, action: z.literal("draft"), proposal: deskText(3500, { preserveLines: true }), targetPath: path.optional() }),
  z.strictObject({ ...identity, action: z.literal("review"), reason: deskText(500).optional() }),
  z.strictObject({ ...identity, action: z.literal("accept") }),
  z.strictObject({ ...identity, action: z.literal("escalate"), reason: deskText(500) }),
  z.strictObject({ ...identity, action: z.literal("return"), reason: deskText(500) }),
  z.strictObject({ ...identity, action: z.literal("covered"), reason: deskText(500), targetPath: path }),
  z.strictObject({ ...identity, action: z.literal("link"), draftId: z.string().uuid() }),
  z.strictObject({ ...identity, action: z.literal("retain"), reason: deskText(500) }),
]);

const NEW_REPLY = "رد جديد · ";
const SOURCE_REVIEW = "مراجعة المصدر · ";
const newerPublications = alias(guidePublications, "newer_publications");

// Bots get actionable work only. Ownership, source and publication are always server-derived.
export async function deskOverview(actor?: string, query: unknown = {}): Promise<DeskOverview> {
  const pageSize = actor ? 5 : 25;
  const config = readPagination(paging.parse(query), { defaultLimit: pageSize, maxLimit: pageSize });
  if (!config.ok) throw new GuideError(400, "invalid_pagination");
  const { offset, limit: size } = config;
  const list = await db.select({ item: deskItems, payload: guideDrafts.payload, path: guidePublications.publicPath, publishedAt: guidePublications.publishedAt })
    .from(deskItems).leftJoin(guideDrafts, eq(guideDrafts.id, deskItems.draftId))
    .leftJoin(guidePublications, eq(guidePublications.draftId, deskItems.draftId))
    .where(actor ? and(or(inArray(deskItems.state, ["new", "assigned", "draft"]),
      and(eq(deskItems.state, "review"), or(sql`${deskItems.reason} LIKE ${NEW_REPLY + "%"}`,
        sql`${deskItems.reason} LIKE ${SOURCE_REVIEW + "%"}`))),
      or(isNull(deskItems.ownerId), eq(deskItems.ownerId, actor))) : undefined)
    .orderBy(actor ? asc(deskItems.updatedAt) : desc(deskItems.updatedAt), asc(deskItems.id))
    .limit(boundedLimit(size + 1)).offset(offset);
  const page = list.slice(0, size);
  const ids = page.map(row => row.item.id);
  const rankedSignals = db.select({
    itemId: deskSignals.itemId, postId: deskSignals.postId, handle: deskSignals.handle,
    summary: deskSignals.summary, postedAt: deskSignals.postedAt,
    rank: sql<number>`row_number() over (partition by ${deskSignals.itemId} order by ${deskSignals.postedAt} desc, ${deskSignals.id})`.as("rn"),
  }).from(deskSignals).where(inArray(deskSignals.itemId, ids)).as("signals");
  const rankedEvents = db.select({
    itemId: deskEvents.itemId, action: deskEvents.action, note: deskEvents.note, createdAt: deskEvents.createdAt,
    rank: sql<number>`row_number() over (partition by ${deskEvents.itemId} order by ${deskEvents.createdAt} desc, ${deskEvents.id})`.as("rn"),
  }).from(deskEvents).where(inArray(deskEvents.itemId, ids)).as("events");
  const [signals, events, runs, standalone] = await Promise.all([
    ids.length ? db.select().from(rankedSignals).where(sql`${rankedSignals.rank} <= ${actor ? 5 : 12}`).orderBy(rankedSignals.rank) : [],
    ids.length ? db.select().from(rankedEvents).where(sql`${rankedEvents.rank} <= ${actor ? 4 : 15}`).orderBy(rankedEvents.rank) : [],
    db.select({ handle: deskRuns.handle, runKey: deskRuns.runKey, count: deskRuns.count,
      status: deskRuns.status, note: deskRuns.note, createdAt: deskRuns.createdAt })
      .from(deskRuns).orderBy(desc(deskRuns.createdAt)).limit(actor ? 6 : 60),
    actor ? [] : db.select({
      id: guideDrafts.id, title: guideSources.title, topic: guideSources.groupKey, kind: guideDrafts.kind,
      url: guideSources.url, payload: guideDrafts.payload, createdAt: guideDrafts.createdAt,
      path: guidePublications.publicPath, publishedAt: guidePublications.publishedAt, evidence: guidePublications.sourceUrl,
    }).from(guideDrafts).innerJoin(guideSources, eq(guideSources.id, guideDrafts.sourceId))
      .leftJoin(guidePublications, eq(guidePublications.draftId, guideDrafts.id))
      .leftJoin(deskItems, eq(deskItems.draftId, guideDrafts.id)).where(and(isNull(deskItems.id),
        notExists(db.select({ one: sql`1` }).from(newerPublications).where(and(
          eq(newerPublications.publicPath, guidePublications.publicPath),
          or(sql`${newerPublications.publishedAt} > ${guidePublications.publishedAt}`,
            and(eq(newerPublications.publishedAt, guidePublications.publishedAt), sql`${newerPublications.draftId} > ${guidePublications.draftId}`)),
        )))))
      .orderBy(desc(sql`coalesce(${guidePublications.publishedAt},${guideDrafts.createdAt})`), asc(guideDrafts.id))
      .limit(boundedLimit(size + 1)).offset(offset),
  ]);
  return {
    items: page.map(({ item, payload, path, publishedAt }) => ({
      id: item.id, version: item.version, topic: item.topic, intent: item.intent, cycle: item.cycle, question: item.question,
      state: item.state as DeskState, escalated: item.state === "review" && item.reason?.startsWith(ESCALATED) === true, owned: !!item.ownerId, proposal: item.proposal, reason: item.reason, targetPath: item.targetPath,
      draftId: item.draftId, path, publishedAt: publishedAt?.toISOString() ?? null,
      publishedCopy: publishedAt && payload && typeof payload.summary === "string" && Array.isArray(payload.steps)
        ? { summary: payload.summary, steps: payload.steps.filter((step): step is string => typeof step === "string") }
        : null,
      createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString(),
      signals: signals.filter(s => s.itemId === item.id).map(s =>
        ({ handle: s.handle, postId: s.postId, summary: s.summary, postedAt: s.postedAt.toISOString() })),
      events: events.filter(e => e.itemId === item.id).map(e => {
        const detail = e.note ? JSON.parse(e.note) as { version?: number; text?: string | null; human?: boolean; monitor?: boolean } : null;
        return { action: e.action, note: detail?.text ?? null, version: typeof detail?.version === "number" ? detail.version : null,
          by: (detail?.monitor ? "monitor" : !detail ? "scout" : detail.human ? "admin" : "muse") as "monitor" | "scout" | "admin" | "muse", createdAt: e.createdAt.toISOString() };
      }),
    })),
    runs: runs.map(r => ({ handle: r.handle, runKey: r.runKey, count: r.count, status: r.status as "ok" | "empty" | "failed",
      note: r.note, createdAt: r.createdAt.toISOString() })),
    outputs: standalone.slice(0, size).map(({ payload, createdAt, publishedAt, evidence, ...item }) => ({
      ...item, url: evidence ?? item.url, summary: payload.summary, steps: payload.steps,
      createdAt: createdAt.toISOString(), publishedAt: publishedAt?.toISOString() ?? null,
    })),
    next: list.length > size || standalone.length > size ? offset + size : null,
  };
}

const ESCALATED = "إلى الإدارة · ";

export async function actOnItem(actor: string, body: unknown, human: boolean, admin = false) {
  const input = command.parse(body);
  const { id, version, action } = input;
  if ((human && (action === "claim" || action === "link")) || (!human && (action === "escalate" || action === "return" || action === "accept" || action === "dispatch" || action === "retain")))
    throw new GuideError(403, "wrong_actor");
  const target = "targetPath" in input && input.targetPath
    ? presentGuide(input.targetPath.slice("/services/".length), await loadGuideEntries()) : undefined;
  return db.transaction(async tx => {
    const [item] = await tx.select().from(deskItems).where(eq(deskItems.id, id)).for("update");
    if (!item) throw new GuideError(404, "item_not_found");
    if (item.state === "review" && item.reason?.startsWith(ESCALATED) && !(human && admin))
      throw new GuideError(403, "admin_decision_required");
    if (item.version !== version) throw new GuideError(409, "stale_version");
    if (!human && action !== "claim" && item.ownerId !== actor) throw new GuideError(403, "not_owner");
    if ("targetPath" in input && input.targetPath && target?.guide.topic !== item.topic)
      throw new GuideError(400, "invalid_target");
    const invalid = () => { throw new GuideError(409, "invalid_transition"); };
    const patch: Partial<typeof deskItems.$inferInsert> = { updatedAt: new Date(), version: version + 1 };
    switch (input.action) {
      case "dispatch":
        if (item.state !== "new") invalid();
        patch.state = "assigned";
        break;
      case "claim":
        if ((item.state !== "new" && item.state !== "assigned") || item.ownerId) invalid();
        patch.ownerId = actor;
        patch.state = "assigned";
        break;
      case "draft": {
        const reopened = item.state === "review" &&
          (item.reason?.startsWith(NEW_REPLY) || item.reason?.startsWith(SOURCE_REVIEW));
        if (!item.ownerId || (!reopened && item.state !== "assigned" && item.state !== "draft")) invalid();
        patch.state = reopened ? "review" : "draft";
        patch.proposal = input.proposal;
        patch.reason = reopened ? "مقترح تصحيح · " + item.reason : null;
        if (input.targetPath) patch.targetPath = input.targetPath;
        break;
      }
      case "review":
        if (item.state !== "draft" || !item.proposal || input.reason?.startsWith(ESCALATED) ||
          input.reason?.startsWith(NEW_REPLY) || input.reason?.startsWith(SOURCE_REVIEW)) invalid();
        patch.state = "review";
        patch.reason = input.reason ?? null;
        break;
      case "escalate":
        if (item.state !== "review" || item.reason?.startsWith(ESCALATED)) invalid();
        patch.reason = ESCALATED + input.reason;
        break;
      case "accept":
        if (item.state !== "review") invalid();
        patch.state = "draft";
        patch.reason = null;
        break;
      case "return":
        if (item.state !== "review") invalid();
        patch.state = "draft";
        patch.reason = input.reason;
        break;
      case "covered":
        if (human ? item.state !== "review" : item.state !== "assigned" && item.state !== "draft") invalid();
        if (item.draftId) invalid();
        patch.state = "covered";
        patch.targetPath = input.targetPath;
        patch.reason = input.reason;
        break;
      case "link": {
        if (item.state !== "draft" || item.draftId) invalid();
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.draftId}, 2))`);
        const [draft] = await tx.select({ id: guideDrafts.id, slug: guideSources.slug, kind: guideDrafts.kind, url: guideSources.url }).from(guideDrafts)
          .innerJoin(guideSources, eq(guideSources.id, guideDrafts.sourceId))
          .where(and(eq(guideDrafts.id, input.draftId), eq(guideDrafts.actorId, actor), eq(guideSources.groupKey, item.topic)));
        if (!draft || draft.url.startsWith("https://x.com/") || (item.targetPath && draft.kind !== "news" && item.targetPath !== "/services/" + draft.slug && item.targetPath !== "/services/guide-" + item.topic))
          throw new GuideError(409, "draft_mismatch");
        const [prior] = await tx.select({ id: deskItems.id }).from(deskItems).where(eq(deskItems.draftId, input.draftId));
        if (prior) throw new GuideError(409, "draft_already_linked");
        patch.state = "linked";
        patch.draftId = draft.id;
        break;
      }
      case "retain":
        if (!human || item.state !== "review") invalid();
        if (item.draftId) patch.state = "linked";
        else if (item.targetPath) patch.state = "covered";
        else invalid();
        patch.reason = input.reason;
        break;
    }
    const [result] = await tx.update(deskItems).set(patch).where(eq(deskItems.id, id))
      .returning({ id: deskItems.id, version: deskItems.version, state: deskItems.state });
    const text = input.action === "draft" ? input.proposal : "reason" in input ? input.reason : null;
    await tx.insert(deskEvents).values({ itemId: id, actorId: actor, action,
      note: JSON.stringify({ version: result.version, human, text: text ?? null }) });
    return result;
  });
}
