import { createHash } from "node:crypto";
import { and, asc, desc, eq, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { servicePageById } from "@shared/servicePages/catalog";
import { isGuideHub } from "@shared/servicePages/guides";
import { GUIDE_ENTRIES, type GuideEntry } from "@shared/servicePages/guideEntries";
import { guideDrafts as drafts, guideSources as sources, guidePublications as pub, type GuideKind } from "@shared/servicePages/guideSchema";
import { GuideError } from "./serviceGuideError";
import { db } from "../db";
import { controlState, decisionFor, lockControls } from "./serviceGuideControls";
import { claimText, safeLine } from "./serviceGuideReview";
import { normalizeGuideText, verifyGuideEvidence } from "./serviceGuideEvidence";
import { checkEdition, editionLinks, matchingEdition } from "./serviceGuideEdition";
import { attachPublication, type DeskReference } from "./serviceGuideAttach";
import { publishServiceNews, type NewsRelease } from "./serviceGuideNews";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Source = typeof sources.$inferSelect;
type Draft = typeof drafts.$inferSelect;
export { GuideError };

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const line = (min: number) => z.string().max(2000).transform(normalizeGuideText)
  .pipe(z.string().min(min).max(1200).refine(safeLine));
const draftInput = z.strictObject({
  sourceId: id, kind: z.enum(["answer", "revision", "news"]),
  baseVersion: z.number().int().min(0).max(2147483646),
  summary: line(20), steps: z.array(line(8)).min(1).max(10),
});
const approvedInput = draftInput.omit({ summary: true, steps: true }).extend({ useApprovedCopy: z.literal(true) });
const briefQuery = z.strictObject({ after: id.optional(), sourceId: id.optional() });
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const active = () => and(eq(sources.enabled, true), lte(sources.validFrom, sql`clock_timestamp()`),
  or(isNull(sources.expiresAt), gt(sources.expiresAt, sql`clock_timestamp()`)));
const comparable = claimText;
const sourceHash = (source: Source) => hash([source, GUIDE_ENTRIES.find(g => g.slug === source.slug)]);
const publicResult = (row: typeof pub.$inferSelect) => ({
  draftId: row.draftId, version: row.version, path: row.publicPath, publishedAt: row.publishedAt, checkedAt: row.checkedAt,
});

async function getSource(conn: Tx | typeof db, sourceId: string) {
  const [source] = await conn.select().from(sources).where(and(eq(sources.id, sourceId), active()));
  if (!source || servicePageById(source.slug) || source.slug === "guide" || isGuideHub(source.slug)) throw new GuideError(409, "source_unavailable");
  const approval = await decisionFor(conn, sourceId);
  if (!approval || approval.details.url !== source.url || !approval.details.check?.passed)
    throw new GuideError(409, "source_unavailable");
  const edition = source.url.startsWith("https://x.com/") ? matchingEdition(source, approval.details.edition) : undefined;
  return { ...source, ...(edition ? { edition } : {}), approvalId: approval.id, wordings: approval.details.wordings ?? [] };
}

async function current(conn: Tx | typeof db, slug: string) {
  const [latest] = await conn.select({ version: pub.version, entry: pub.entry }).from(pub)
    .where(and(eq(pub.slug, slug), isNotNull(pub.version))).orderBy(desc(pub.version)).limit(1);
  return { version: latest?.version ?? 0, entry: latest?.entry ?? GUIDE_ENTRIES.find(g => g.slug === slug) };
}

async function checkTarget(conn: Tx | typeof db, source: Source, draft: Pick<Draft, "kind" | "baseVersion" | "payload">) {
  const { version, entry } = await current(conn, source.slug);
  if (source.kind === "news") {
    if (draft.kind !== "news" || draft.baseVersion !== 0 || !source.eventKey || !source.categoryId)
      throw new GuideError(409, "wrong_target");
    const [event] = await conn.select({ id: pub.draftId }).from(pub).where(eq(pub.eventKey, source.eventKey));
    if (event) throw new GuideError(409, "event_already_published");
  } else {
    if (version !== draft.baseVersion || draft.kind !== (entry ? "revision" : "answer") || (entry && entry.group !== source.groupKey))
      throw new GuideError(409, "stale_or_wrong_target");
    if (entry && hash([entry.summary, ...entry.steps].map(comparable)) === hash([draft.payload.summary, ...draft.payload.steps].map(comparable)))
      throw new GuideError(409, "unchanged");
  }
  return entry;
}

export async function guideBrief(actor: string, query: unknown) {
  const { after, sourceId } = briefQuery.parse(query);
  const list = await db.select().from(sources).where(and(active(), after ? gt(sources.id, after) : undefined,
    sourceId ? eq(sources.id, sourceId) : undefined)).orderBy(asc(sources.id)).limit(11);
  const items = [];
  for (const s of list.slice(0, 10)) {
    if (s.slug === "guide" || isGuideHub(s.slug) || servicePageById(s.slug)) continue;
    const approval = await decisionFor(db, s.id);
    if (!approval?.details.check?.passed || approval.details.url !== s.url) continue;
    const { entry, version } = await current(db, s.slug);
    const [event] = s.eventKey ? await db.select({ path: pub.publicPath }).from(pub).where(eq(pub.eventKey, s.eventKey)) : [];
    const edition = s.url.startsWith("https://x.com/") ? matchingEdition(s, approval.details.edition) : undefined;
    items.push({ deskIntent: edition?.slug, approvedCopy: edition ? {summary: edition.summary, steps: edition.steps} : undefined,
      evidenceUnits: sourceId && !edition ? approval.details.check.units : undefined,
      sourceId: s.id, slug: s.slug, title: s.title, label: s.label, url: s.url, expiresAt: s.expiresAt,
      kind: s.kind === "news" ? "news" : entry ? "revision" : "answer", baseVersion: s.kind === "news" ? 0 : version,
      approvedWordings: sourceId ? approval.details.wordings ?? [] : undefined,
      guidePath: entry ? "/services/" + s.slug : null, publishedNews: event?.path, current: sourceId ? entry : undefined });
  }
  const recent = await db.select({ draftId: drafts.id, sourceId: drafts.sourceId, kind: drafts.kind,
    createdAt: drafts.createdAt, path: pub.publicPath, publishedAt: pub.publishedAt })
    .from(drafts).leftJoin(pub, eq(pub.draftId, drafts.id))
    .where(and(eq(drafts.actorId, actor), sourceId ? eq(drafts.sourceId, sourceId) : undefined))
    .orderBy(desc(drafts.createdAt)).limit(20);
  return { paused: (await controlState(db)).paused, items, recent, next: list.length > 10 ? list[9].id : null };
}

export async function prepareGuideDraft(actor: string, body: unknown) {
  const input = z.union([approvedInput, draftInput]).parse(body);
  const { sourceId, kind, baseVersion } = input;
  const source = await getSource(db, sourceId);
  if ("useApprovedCopy" in input && !source.edition) throw new GuideError(409, "approval_changed");
  const { summary, steps } = "useApprovedCopy" in input
    ? draftInput.parse({ sourceId, kind, baseVersion, summary: source.edition?.summary, steps: source.edition?.steps })
    : input;
  if (new Set([summary, ...steps].map(comparable)).size !== steps.length + 1) throw new GuideError(400, "repeated_text");
  const payload = { summary, steps };
  if (source.edition && (source.edition.summary !== summary || JSON.stringify(source.edition.steps) !== JSON.stringify(steps)))
    throw new GuideError(409, "approval_changed");
  const values = { actorId: actor, sourceId, sourceHash: sourceHash(source), kind, baseVersion, payload };
  const fingerprint = hash(values);
  const lookup = async () => (await db.select({ draftId: drafts.id }).from(drafts)
    .where(and(eq(drafts.actorId, actor), eq(drafts.fingerprint, fingerprint))))[0];
  const previous = await lookup();
  if (previous) return previous;
  await checkTarget(db, source, values);
  const [saved] = await db.insert(drafts).values({ ...values, fingerprint }).onConflictDoNothing().returning({ draftId: drafts.id });
  return saved ?? await lookup();
}

async function published(conn: Tx | typeof db, draftId: string) {
  const [row] = await conn.select().from(pub).where(eq(pub.draftId, draftId));
  return row && publicResult(row);
}

export async function publishGuideDraft(actor: string, draftId: string, kind: GuideKind, slug?: string, desk?: DeskReference) {
  const [draft] = await db.select().from(drafts).where(and(eq(drafts.id, draftId), eq(drafts.actorId, actor), eq(drafts.kind, kind)));
  if (!draft) throw new GuideError(404, "draft_not_found");
  const source = await getSource(db, draft.sourceId);
  if (kind === "revision" && slug !== source.slug) throw new GuideError(404, "draft_not_found");
  if (sourceHash(source) !== draft.sourceHash) throw new GuideError(409, "approval_changed");
  const done = await published(db, draftId);
  if (done) return done;
  if (source.edition && !desk) throw new GuideError(409, "desk_required");
  if ((await controlState(db)).paused) throw new GuideError(409, "publishing_paused");
  const { summary, steps } = draft.payload;
  const claims = [summary, ...steps].map(text =>
    source.wordings.find(w => comparable(w.text) === comparable(text))?.original ?? text);
  if (new Set(claims.map(comparable)).size !== claims.length) throw new GuideError(400, "repeated_text");
  if (kind === "news") claims.unshift(source.title);
  const { digest, checkedAt } = await (source.edition
    ? checkEdition(source.edition, draft.payload)
    : verifyGuideEvidence(source, claims)).catch(() => { throw new GuideError(422, "evidence_unconfirmed"); });
  const evidence = { digest, checkedAt };

  let release: NewsRelease | undefined;
  const result = await db.transaction(async tx => {
    // Distinct event keys can still refer to the same source URL or headline.
    const key = source.eventKey ? "service-news" : "service-guide:" + source.slug;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const previous = await published(tx, draftId);
    if (previous) return previous;
    await lockControls(tx, true);
    if ((await controlState(tx)).paused) throw new GuideError(409, "publishing_paused");
    const fresh = await getSource(tx, draft.sourceId);
    if (sourceHash(fresh) !== draft.sourceHash) throw new GuideError(409, "approval_changed");
    const existing = await checkTarget(tx, fresh, draft);
    if (desk) await attachPublication(tx, actor, desk, fresh, draft);
    const base = { draftId, slug: fresh.slug, sourceUrl: fresh.url, ...evidence };
    let record: typeof pub.$inferInsert;
    if (kind === "news" && fresh.eventKey && fresh.categoryId) {
      const article = await publishServiceNews(tx, { actorId: actor, title: fresh.title, summary, paragraphs: steps,
        label: fresh.label, url: fresh.url, categoryId: fresh.categoryId, eventKey: fresh.eventKey, guideSlug: existing?.slug ?? null });
      release = article.release;
      record = { ...base, eventKey: fresh.eventKey, articleId: article.articleId, publicPath: article.publicPath };
    } else {
      const reviewedAt = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Riyadh" }).format(evidence.checkedAt);
      const entry: GuideEntry = { slug: fresh.slug, group: fresh.groupKey, title: fresh.title, summary, steps,
        sources: fresh.edition ? editionLinks(fresh.edition) : [{ label: fresh.label, href: fresh.url }], reviewedAt };
      record = { ...base, version: draft.baseVersion + 1, entry, publicPath: "/services/" + fresh.slug };
    }
    const [saved] = await tx.insert(pub).values(record).returning();
    if (sourceHash(await getSource(tx, draft.sourceId)) !== draft.sourceHash) throw new GuideError(409, "approval_changed");
    return publicResult(saved);
  });
  if (release) release();
  return result;
}
