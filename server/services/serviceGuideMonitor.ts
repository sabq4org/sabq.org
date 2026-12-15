import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { guideActions, guideDrafts, guidePublications as pub } from "@shared/servicePages/guideSchema";
import { deskEvents, deskItems } from "@shared/servicePages/guideDeskSchema";
import { db } from "../db";
import { accountOf, editionSchema } from "./serviceGuideEdition";
import { readDeskPost } from "./serviceGuideXEvidence";

const actorId = "service-guide-monitor";
const dayOf = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(date);
const tag = "مراجعة المصدر · ";
const dayMs = 86400000;
type Result = { status: "ok" | "changed" | "failed"; text: string };

async function liveAnswers(day: string) {
  // Match the published fingerprint even if a new approval now exists. Do
  // not inspect the unshipped draft or an older revision of the same slug.
  const latest = db.selectDistinctOn([pub.slug]).from(pub).where(isNotNull(pub.version))
    .orderBy(pub.slug, desc(pub.version)).as("latest");
  return db.select({ draftId: latest.draftId, sourceId: guideDrafts.sourceId,
    digest: latest.digest, itemId: deskItems.id }).from(latest)
    .innerJoin(guideDrafts, eq(guideDrafts.id, latest.draftId))
    .innerJoin(deskItems, eq(deskItems.draftId, latest.draftId))
    .where(and(sql`${latest.sourceUrl} LIKE 'https://x.com/%'`, sql`NOT EXISTS (
      SELECT 1 FROM service_desk_events e WHERE e.item_id = ${deskItems.id} AND e.action = 'monitor'
        AND e.created_at >= (${day}::date::timestamp AT TIME ZONE 'Asia/Riyadh')
        AND e.created_at < ((${day}::date + 1)::timestamp AT TIME ZONE 'Asia/Riyadh')
        AND e.note::jsonb->>'draftId' = ${latest.draftId})`));
}
type Live = Awaited<ReturnType<typeof liveAnswers>>[number];

async function inspect(row: Live): Promise<Result> {
  const [approval] = await db.select().from(guideActions).where(and(
    eq(guideActions.sourceId, row.sourceId), eq(guideActions.action, "approve"),
    sql`${guideActions.details}->'check'->>'digest' = ${row.digest}`)).limit(1);
  const edition = editionSchema.safeParse(approval?.details.edition);
  if (!edition.success) return { status: "failed", text: "تعذر تحديد اعتماد النشر المطابق" };
  let failure: Result | undefined;
  for (const post of edition.data.posts) {
    try {
      const found = await readDeskPost(accountOf(post).name, post.id);
      if (createHash("sha256").update(found.text).digest("hex") !== post.digest)
        return { status: "changed", text: "تغير نص المنشور " + post.id };
    } catch {
      failure = { status: "failed", text: "تعذر التحقق من المنشور " + post.id };
    }
  }
  return failure ?? { status: "ok", text: "طابقت الردود الأصلية النسخة المنشورة" };
}

async function record(row: Live, result: Result, now: Date) {
  const day = dayOf(now);
  return db.transaction(async tx => {
    const [item] = await tx.select().from(deskItems).where(eq(deskItems.id, row.itemId)).for("update");
    if (item?.draftId !== row.draftId) return false;
    const [last] = await tx.select().from(deskEvents)
      .where(and(eq(deskEvents.itemId, item.id), eq(deskEvents.action, "monitor")))
      .orderBy(desc(deskEvents.createdAt)).limit(1);
    const previous = JSON.parse(last?.note ?? "{}") as { draftId?: string; status?: string; text?: string };
    if (last && previous.draftId === row.draftId && dayOf(last.createdAt) >= day) return false;
    const repeated = previous.draftId === row.draftId && previous.status === "failed" && previous.text === result.text;
    const alert = result.status === "changed" || (result.status === "failed" && repeated);
    // Preserve escalations, an in-progress revision and prior human decisions.
    const reopen = alert && item.state === "linked";
    const version = item.version + Number(reopen);
    const detail = { version, human: false, monitor: true, draftId: row.draftId, ...result };
    await tx.insert(deskEvents).values({ itemId: item.id, actorId, createdAt: now, action: "monitor", note: JSON.stringify(detail) });
    if (reopen) {
      const reason = tag + result.text;
      await tx.update(deskItems).set({ state: "review", reason, version, updatedAt: now }).where(eq(deskItems.id, item.id));
      await tx.insert(deskEvents).values({ itemId: item.id, actorId, action: "reopened", createdAt: now,
        note: JSON.stringify({ ...detail, text: reason }) });
    }
    return true;
  });
}

export async function monitorPublishedServiceGuides(now = new Date()) {
  const rows = await liveAnswers(dayOf(now));
  const summary = { checked: 0, changed: 0, failed: 0 };
  for (const row of rows) {
    const result = await inspect(row);
    if (!await record(row, result, now)) continue;
    summary.checked++;
    if (result.status !== "ok") summary[result.status]++;
  }
  return summary;
}

// 04:30 Riyadh. A restart after the scheduled time catches up only unchecked
// answers. The daily record and row lock also protect leader handovers.
export function startServiceGuideMonitorJob(options: { isLeader: () => boolean }) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const schedule = (catchUp: boolean) => {
    const now = new Date();
    const slot = Date.parse(dayOf(now) + "T04:30:00+03:00");
    const delay = slot > now.getTime() ? slot - now.getTime() : catchUp ? 90_000 : slot + dayMs - now.getTime();
    timer = setTimeout(async () => {
      // During a rolling deploy the old pod may hold leadership beyond
      // startup. A follower checks only its local lease until elected.
      let completed = false;
      try {
        if (options.isLeader()) {
          await monitorPublishedServiceGuides();
          completed = true;
        }
      } catch { console.error("[ServiceGuideMonitor] daily check failed"); }
      if (!stopped) schedule(!completed);
    }, delay);
    timer.unref?.();
  };
  schedule(true);
  return () => { stopped = true; clearTimeout(timer); };
}
