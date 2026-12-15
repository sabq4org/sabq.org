import { createHash } from "node:crypto";
import { and, count, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { servicePageById } from "@shared/servicePages/catalog";
import { deskEvents, deskItems, deskSignals } from "@shared/servicePages/guideDeskSchema";
import { GUIDE_ENTRIES } from "@shared/servicePages/guideEntries";
import { isGuideHub } from "@shared/servicePages/guides";
import { guideActions, guidePublications, guideSources } from "@shared/servicePages/guideSchema";
import type { EditionPreview } from "@shared/servicePages/guideAdmin";
import { db } from "../db";
import { lockControls, revisionOf, type Tx } from "./serviceGuideControls";
import { deskText } from "./serviceGuideDeskIntake";
import { accounts, postHandle, postUrl, type Edition } from "./serviceGuideEdition";
import { GuideError } from "./serviceGuideError";
import { normalizeGuideText } from "./serviceGuideEvidence";
import { claimText, safeLine } from "./serviceGuideReview";
import { readDeskPost } from "./serviceGuideXEvidence";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const line = (min: number) => z.string().max(2000).transform(normalizeGuideText)
  .pipe(z.string().min(min).max(1200).refine(safeLine)).refine(s => deskText(1200).safeParse(s).success);
const fields = {
  id: z.string().uuid(), version: z.number().int().positive(),
  postIds: z.array(z.string().regex(/^\d{15,20}$/)).min(1).max(4),
  summary: line(20), steps: z.array(line(8)).min(1).max(10),
};
const command = z.discriminatedUnion("action", [
  z.strictObject({ ...fields, action: z.literal("previewEdition") }),
  z.strictObject({ ...fields, action: z.literal("approveEdition"), digest: z.string().regex(/^[0-9a-f]{64}$/) }),
]);
type Input = z.infer<typeof command>;

async function context(conn: typeof db | Tx, input: Input, lock = false) {
  const query = conn.select().from(deskItems).where(eq(deskItems.id, input.id));
  const [item] = await (lock ? query.for("update") : query);
  if (!item || item.version !== input.version) throw new GuideError(409, "stale_version");
  const slug = item.intent;
  if (!item.ownerId || !item.proposal || item.cycle !== "evergreen" || item.state !== "review" ||
    !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug) || slug === "guide" || isGuideHub(slug) ||
    servicePageById(slug) || GUIDE_ENTRIES.some(e => e.slug === slug) ||
    (item.targetPath && !["/services/" + slug, "/services/guide-" + item.topic].includes(item.targetPath)))
    throw new GuideError(409, "review_required");
  const [source] = await conn.select().from(guideSources).where(or(eq(guideSources.id, slug),
    and(eq(guideSources.slug, slug), eq(guideSources.kind, "guide")))).limit(1);
  const [latest] = await conn.select().from(guidePublications)
    .where(and(eq(guidePublications.slug, slug), sql`${guidePublications.version} IS NOT NULL`))
    .orderBy(desc(guidePublications.version)).limit(1);
  if ((latest?.draftId ?? null) !== item.draftId || (latest && !source) ||
    (source && (source.id !== slug || source.slug !== slug || source.kind !== "guide" ||
      source.groupKey !== item.topic || !source.url.startsWith("https://x.com/"))))
    throw new GuideError(409, "draft_mismatch");
  const copy = [input.summary, ...input.steps].map(claimText);
  if (new Set(copy).size !== copy.length) throw new GuideError(400, "repeated_text");
  if (latest?.entry && JSON.stringify(copy) === JSON.stringify([latest.entry.summary, ...latest.entry.steps].map(claimText)))
    throw new GuideError(409, "unchanged");
  const [action] = await conn.select().from(guideActions).where(eq(guideActions.sourceId, slug))
    .orderBy(desc(guideActions.createdAt), desc(guideActions.id)).limit(1);
  const revision = source ? revisionOf(source, action) : null;
  const title = source?.title ?? deskText(180).pipe(z.string().min(5).refine(safeLine)).parse(item.question);
  return { item, source, title, revision, slug };
}

// Only the existing human administration route can call this. Re-fetch on approval,
// then compare the full preview again under the same locks as final publication.
export async function reviewEdition(actorId: string, body: unknown) {
  const input = command.parse(body);
  const { item, title, revision, slug } = await context(db, input);
  const [total] = await db.select({ n: count() }).from(deskSignals).where(eq(deskSignals.itemId, item.id));
  const selected = await db.select().from(deskSignals).where(and(eq(deskSignals.itemId, item.id),
    inArray(deskSignals.postId, input.postIds)));
  if (selected.length !== input.postIds.length) throw new GuideError(409, "evidence_changed");
  const posts = input.postIds.map(id => {
    const handle = postHandle.parse(selected.find(s => s.postId === id)?.handle);
    if (accounts[handle].topic !== item.topic) throw new GuideError(409, "draft_mismatch");
    return { handle, id, digest: "" };
  });
  const originals = await Promise.all(posts.map(async p => {
    const original = await readDeskPost(accounts[p.handle].name, p.id);
    if (original.url !== postUrl(p)) throw new Error("source mismatch");
    p.digest = sha(original.text);
    return original;
  })).catch(() => { throw new GuideError(422, "evidence_unconfirmed"); });
  const { summary, steps } = input;
  const edition: Edition = { title, slug, summary, steps, itemId: item.id, signalCount: total.n, posts };
  const digest = sha(JSON.stringify([actorId, item.version, revision, edition]));
  if (input.action === "previewEdition") {
    return { digest, originals, title, summary, steps, path: "/services/" + slug } satisfies EditionPreview;
  }
  if (input.digest !== digest) throw new GuideError(409, "stale_review");
  return db.transaction(async tx => {
    await lockControls(tx);
    const now = await context(tx, input, true);
    if (now.revision !== revision || now.title !== title) throw new GuideError(409, "stale_review");
    const url = originals[0].url;
    const label = accounts[posts[0].handle].label;
    const common = { actorId, sourceId: slug };
    if (now.source) {
      await tx.update(guideSources).set({ url, label, enabled: true }).where(eq(guideSources.id, slug));
    } else {
      await tx.execute(sql`INSERT INTO service_guide_sources (id,slug,group_key,title,label,url,kind)
        VALUES (${slug},${slug},${item.topic},${title},${label},${url},'guide')`);
      await tx.update(guideSources).set({ enabled: true }).where(eq(guideSources.id, slug));
    }
    const check = { passed: true, checkedAt: new Date().toISOString(), reason: "راجع المسؤول الردود والصياغة في مكتب مُعين",
      digest: sha(JSON.stringify(edition)), units: [...originals.map(p => p.text), summary, ...steps] };
    await tx.insert(guideActions).values({ ...common, action: now.source ? "edit" : "create", details: { url, label, edition } });
    for (const action of ["check", "approve"] as const) {
      await tx.insert(guideActions).values({ ...common, action, details: { url, check, edition } });
    }
    const version = input.version + 1;
    const proposal = [summary, ...steps].join("\n");
    await tx.update(deskItems).set({ state: "draft", reason: null, version, proposal, updatedAt: new Date() })
      .where(eq(deskItems.id, item.id));
    await tx.insert(deskEvents).values({ itemId: item.id, actorId, action: "edition_approved",
      note: JSON.stringify({ human: true, version, text: proposal, postIds: input.postIds }) });
    return { ok: true, sourceId: slug, version };
  });
}
