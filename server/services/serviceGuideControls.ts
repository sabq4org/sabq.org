import { createHash } from "node:crypto";
import { desc, eq, isNull, sql } from "drizzle-orm";
import { guideActions as actions, guideSources as sources } from "@shared/servicePages/guideSchema";
import type { db } from "../db";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Source = typeof sources.$inferSelect;
export type Action = typeof actions.$inferSelect;
export const revisionOf = (source: Source, latest?: Action) => createHash("sha256")
  .update(JSON.stringify([source, latest?.id])).digest("hex");

// Same transaction barrier for source decisions, pause and the final publication.
// Network I/O for official sources is always done before taking the lock.
export async function lockControls(tx: Tx, shared = false) {
  await tx.execute(shared ? sql`select pg_advisory_xact_lock_shared(73139421)` : sql`select pg_advisory_xact_lock(73139421)`);
}

export async function controlState(conn: Tx | typeof db) {
  const [last] = await conn.select().from(actions).where(isNull(actions.sourceId)).orderBy(desc(actions.createdAt), desc(actions.id)).limit(1);
  return { paused: last?.action === "pause", controlId: last?.id ?? null };
}

export async function decisionFor(conn: Tx | typeof db, id: string) {
  const [last] = await conn.select().from(actions).where(eq(actions.sourceId, id))
    .orderBy(desc(actions.createdAt), desc(actions.id)).limit(1);
  return last?.action === "approve" ? last : undefined;
}
