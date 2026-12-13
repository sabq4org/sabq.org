import { and, count, eq, inArray, sql } from "drizzle-orm";
import { deskEvents, deskItems, deskSignals } from "@shared/servicePages/guideDeskSchema";
import { guidePublications, type guideDrafts } from "@shared/servicePages/guideSchema";
import type { Source, Tx } from "./serviceGuideControls";
import type { Edition } from "./serviceGuideEdition";
import { GuideError } from "./serviceGuideError";

export type DeskReference = { id: string; version: number };

// Run inside the same transaction as the public record, after checking the
// current source approval. A failed publication leaves no orphaned desk link.
export async function attachPublication(tx: Tx, actor: string, ref: DeskReference,
  source: Source & { edition?: Edition }, draft: typeof guideDrafts.$inferSelect) {
  const [item] = await tx.select().from(deskItems).where(eq(deskItems.id, ref.id)).for("update");
  if (!item || item.ownerId !== actor) throw new GuideError(403, "not_owner");
  if (item.version !== ref.version) throw new GuideError(409, "stale_version");
  if (item.state !== "draft" || item.reason || !item.proposal)
    throw new GuideError(409, "review_required");
  if (item.topic !== source.groupKey || (item.targetPath && item.targetPath !== "/services/" + source.slug &&
    item.targetPath !== "/services/guide-" + item.topic)) throw new GuideError(409, "draft_mismatch");
  if (source.edition) {
    if (item.intent !== source.edition.slug || item.cycle !== "evergreen") throw new GuideError(409, "draft_mismatch");
    const { posts, itemId, signalCount } = source.edition;
    const [total] = await tx.select({ n: count() }).from(deskSignals).where(eq(deskSignals.itemId, item.id));
    const signals = await tx.select({ handle: deskSignals.handle, id: deskSignals.postId })
      .from(deskSignals).where(and(eq(deskSignals.itemId, item.id), inArray(deskSignals.postId, posts.map(p => p.id))));
    // Legacy approvals covered all posts. New ones bind a reviewed subset and
    // the size of the append-only evidence set at the time of the decision.
    if ((itemId && itemId !== item.id) || total.n !== (signalCount ?? posts.length) ||
      posts.some(p => !signals.some(s => s.id === p.id && s.handle === (p.handle ?? "citizen_care"))))
      throw new GuideError(409, "evidence_changed");
  } else if (source.slug !== item.intent && source.id !== item.intent) {
    throw new GuideError(409, "draft_mismatch");
  }
  if (item.draftId) {
    if (!source.edition?.itemId || draft.kind !== "revision") throw new GuideError(409, "review_required");
    const [prior] = await tx.select({ version: guidePublications.version }).from(guidePublications)
      .where(and(eq(guidePublications.draftId, item.draftId), eq(guidePublications.slug, source.slug)));
    if (prior?.version !== draft.baseVersion) throw new GuideError(409, "stale_or_wrong_target");
  }
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${draft.id}, 2))`);
  const [used] = await tx.select({ id: deskItems.id }).from(deskItems).where(eq(deskItems.draftId, draft.id)).limit(1);
  if (used) throw new GuideError(409, "draft_already_linked");
  const version = item.version + 1;
  const copy = [draft.payload.summary, ...draft.payload.steps].join("\n");
  await tx.update(deskItems).set({ version, state: "linked", draftId: draft.id, updatedAt: new Date(), proposal: copy })
    .where(and(eq(deskItems.id, ref.id), eq(deskItems.version, ref.version)));
  await tx.insert(deskEvents).values({ itemId: item.id, actorId: actor, action: "published",
    note: JSON.stringify({ version, human: false, text: copy, draftId: draft.id, previousDraftId: item.draftId }) });
}
