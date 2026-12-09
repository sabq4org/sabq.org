// من أرشف المادة: يُقرأ من السجلات القائمة بلا عمود جديد (ADR-001: الاستعلامات هنا).
// المصادر: article_events (archived|deleted)، article_versions (archived)،
// activity_logs (أرشفة فردية/جماعية، حذف رأي، رفض مادة ناشر — يُحذف بعد 90 يومًا).
// يُختار أحدث سجل أرشفة لكل مادة مؤرشفة حاليًا.

import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "../db";
import { activityLogs, articleEvents, articleVersions, articles, users } from "@shared/schema";
import { pickLatestArchiver, type ArchiveRecord, type ArchiverSummary } from "@shared/articleArchiver";

const MAX_IDS = 200;

/** null = يرى كل المواد؛ وإلا مواده (كاتبًا أو مراسلًا) ومواد ناشره المرتبط فقط. */
export type ArchiverViewerScope = { userId: string; linkedPublisherId: string | null } | null;

export async function archiversFor(articleIds: string[], scope: ArchiverViewerScope): Promise<Record<string, ArchiverSummary>> {
  const requested = Array.from(new Set(articleIds.filter((id) => typeof id === "string" && id.length > 0))).slice(0, MAX_IDS);
  if (requested.length === 0) return {};

  const archivedRows = await db
    .select({ id: articles.id })
    .from(articles)
    .where(and(
      inArray(articles.id, requested),
      eq(articles.status, "archived"),
      scope
        ? or(
          eq(articles.authorId, scope.userId),
          eq(articles.reporterId, scope.userId),
          ...(scope.linkedPublisherId ? [eq(articles.publisherId, scope.linkedPublisherId)] : []),
        )
        : undefined,
    ));
  const ids = archivedRows.map((row) => row.id);
  if (ids.length === 0) return {};
  const idArray = sql`ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::text[]`;

  const [events, versions, logs] = await Promise.all([
    db
      .select({ articleId: articleEvents.articleId, actorId: articleEvents.actorId, metadata: articleEvents.metadata, createdAt: articleEvents.createdAt })
      .from(articleEvents)
      .where(and(inArray(articleEvents.articleId, ids), inArray(articleEvents.eventType, ["archived", "deleted"]))),
    db
      .select({ articleId: articleVersions.articleId, actorId: articleVersions.actorId, createdAt: articleVersions.createdAt })
      .from(articleVersions)
      .where(and(inArray(articleVersions.articleId, ids), eq(articleVersions.action, "archived"))),
    db
      .select({ entityId: activityLogs.entityId, userId: activityLogs.userId, action: activityLogs.action, createdAt: activityLogs.createdAt })
      .from(activityLogs)
      .where(or(
        and(eq(activityLogs.entityType, "article"), inArray(activityLogs.action, ["archived", "deleted_opinion"]), inArray(activityLogs.entityId, ids)),
        and(eq(activityLogs.entityType, "publisher_article"), eq(activityLogs.action, "reject"), inArray(activityLogs.entityId, ids)),
        and(eq(activityLogs.entityType, "article"), eq(activityLogs.action, "bulk_archived"), sql`string_to_array(${activityLogs.entityId}, ',') && ${idArray}`),
      )),
  ]);

  const idSet = new Set(ids);
  const records: ArchiveRecord[] = [];
  for (const row of events) {
    const botName = typeof row.metadata?.actorName === "string" ? row.metadata.actorName : null;
    records.push({ articleId: row.articleId, actorId: row.actorId, botName, at: row.createdAt });
  }
  for (const row of versions) records.push({ articleId: row.articleId, actorId: row.actorId, botName: null, at: row.createdAt });
  for (const row of logs) {
    const targets = row.action === "bulk_archived" ? row.entityId.split(",") : [row.entityId];
    for (const target of targets) {
      const articleId = target.trim();
      if (idSet.has(articleId)) records.push({ articleId, actorId: row.userId, botName: null, at: row.createdAt });
    }
  }

  const actorIds = Array.from(new Set(records.map((r) => r.actorId).filter((id): id is string => !!id)));
  const people = actorIds.length
    ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, firstNameEn: users.firstNameEn, lastNameEn: users.lastNameEn }).from(users).where(inArray(users.id, actorIds))
    : [];
  // الاسم العربي، ثم الإنجليزي؛ لا بريد.
  const names = new Map(people.map((p) => [p.id, [p.firstName, p.lastName].filter(Boolean).join(" ").trim() || [p.firstNameEn, p.lastNameEn].filter(Boolean).join(" ").trim()]));

  return pickLatestArchiver(records, names);
}

/** يسجّل منفّذ الأرشفة في article_events للمسارات التي لم تكن تسجّله. لا يرمي. */
export async function logArchiveEvents(articleIds: string[], actorId: string | null, reason?: string | null): Promise<void> {
  const ids = Array.from(new Set(articleIds.filter(Boolean)));
  if (ids.length === 0) return;
  try {
    await db.insert(articleEvents).values(ids.map((articleId) => ({
      articleId,
      eventType: "archived",
      actorId,
      summary: "تمت أرشفة الخبر",
      metadata: reason ? { reason } : {},
    })));
  } catch (error) {
    console.error("[article-archiver] تعذر تسجيل حدث الأرشفة", error);
  }
}
