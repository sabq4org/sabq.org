import { and, eq, sql } from "drizzle-orm";
import { deskEvents, deskItems, deskSignals } from "@shared/servicePages/guideDeskSchema";
import type { guideDrafts } from "@shared/servicePages/guideSchema";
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
  if (item.state !== "draft" || item.reason || !item.proposal || item.draftId)
    throw new GuideError(409, "review_required");
  if (item.topic !== source.groupKey || (item.targetPath && item.targetPath !== "/services/" + source.slug &&
    item.targetPath !== "/services/guide-" + item.topic)) throw new GuideError(409, "draft_mismatch");
  if (source.edition) {
    if (item.intent !== source.edition.slug || item.cycle !== "evergreen") throw new GuideError(409, "draft_mismatch");
    const signals = await tx.select({ handle: deskSignals.handle, id: deskSignals.postId })
      .from(deskSignals).where(eq(deskSignals.itemId, item.id)).limit(5);
    const expected = source.edition.posts.map(p => p.id);
    if (signals.length !== expected.length || signals.some(s => s.handle !== "citizen_care" || !expected.includes(s.id)))
      throw new GuideError(409, "evidence_changed");
  } else if (source.slug !== item.intent && source.id !== item.intent) {
    throw new GuideError(409, "draft_mismatch");
  }
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${draft.id}, 2))`);
  const [used] = await tx.select({ id: deskItems.id }).from(deskItems).where(eq(deskItems.draftId, draft.id)).limit(1);
  if (used) throw new GuideError(409, "draft_already_linked");
  const version = item.version + 1;
  const copy = [draft.payload.summary, ...draft.payload.steps].join("\n");
  await tx.update(deskItems).set({ version, state: "linked", draftId: draft.id, updatedAt: new Date(), proposal: copy })
    .where(and(eq(deskItems.id, ref.id), eq(deskItems.version, ref.version)));
  await tx.insert(deskEvents).values({ itemId: item.id, actorId: actor, action: "published",
    note: JSON.stringify({ version, human: false, text: copy }) });
}
