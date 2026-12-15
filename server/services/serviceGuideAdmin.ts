import { and, asc, count, desc, eq, gte, isNotNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { categories } from "@shared/schema";
import { servicePageById } from "@shared/servicePages/catalog";
import { isGuideHub } from "@shared/servicePages/guides";
import { GUIDE_ENTRIES } from "@shared/servicePages/guideEntries";
import { guideActions as actions, guideSources as sources, guideDrafts as drafts, guidePublications as pub } from "@shared/servicePages/guideSchema";
import type { GuideOverview } from "@shared/servicePages/guideAdmin";
import { db } from "../db";
import { controlState, lockControls, revisionOf, type Source, type Tx } from "./serviceGuideControls";
import { GuideError } from "./serviceGuideError";
import { reviewEdition } from "./serviceGuideEditionReview";
import { registeredEdition, matchingEdition, checkEdition } from "./serviceGuideEdition";
import { validateSource } from "./serviceGuideEvidence";
import { reviewSource, safeLine, validateWordings } from "./serviceGuideReview";

const slug = z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = (min: number, max: number) => z.string().trim().min(min).max(max).refine(safeLine);
const link = { url: z.string().trim().max(1500).regex(/^https:\/\/[^\s<>]+$/), label: text(2, 120) };
const target = { sourceId: z.string().max(80).regex(/^[a-z0-9][a-z0-9-]*$/), revision: z.string().length(64) };
const command = z.union([
  z.strictObject({ action: z.literal("create"), ...link, id: slug, slug, title: text(5, 180),
    groupKey: z.enum(["salaries","citizen","security","pensions","education","housing","government","bills"]),
    kind: z.enum(["news","guide"]), categoryId: z.string().min(1).max(128).optional(),
    eventKey: z.string().trim().min(1).max(150).optional(), expiresAt: z.string().datetime({ offset: true }).optional() }),
  z.strictObject({ action: z.literal("edit"), ...target, ...link }),
  z.strictObject({ action: z.literal("check"), ...target }),
  z.strictObject({ action: z.literal("disable"), ...target }),
  z.strictObject({ action: z.literal("approve"), ...target, wordings: z.array(
    z.strictObject({ original: text(8,1200), text: text(8,1200) })).max(10).default([]) }),
  z.strictObject({ action: z.literal("pause"), controlId: z.string().uuid().nullable() }),
  z.strictObject({ action: z.literal("resume"), controlId: z.string().uuid().nullable() }),
]);
const activeCategories = and(eq(categories.status, "active"), eq(categories.isIfoxCategory, false));
const today = sql`(date_trunc('day', now() AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')`;
const order = [desc(actions.createdAt), desc(actions.id)];

export async function guideOverview(): Promise<GuideOverview> {
  const [state, list, latest, decisions, log, publications, groups, [stats], [created], counts] = await Promise.all([
    controlState(db), db.select().from(sources).orderBy(asc(sources.title)),
    db.selectDistinctOn([actions.sourceId]).from(actions).where(isNotNull(actions.sourceId)).orderBy(actions.sourceId, ...order),
    db.selectDistinctOn([actions.sourceId]).from(actions).where(and(isNotNull(actions.sourceId), ne(actions.action, "check")))
      .orderBy(actions.sourceId, ...order),
    db.select().from(actions).orderBy(...order).limit(100),
    db.select({ kind: drafts.kind, title: sources.title, version: pub.version, path: pub.publicPath,
      publishedAt: pub.publishedAt, sourceUrl: pub.sourceUrl, actorId: drafts.actorId })
      .from(pub).innerJoin(drafts, eq(pub.draftId, drafts.id)).innerJoin(sources, eq(sources.id, drafts.sourceId))
      .orderBy(desc(pub.publishedAt)).limit(100),
    db.select({ id: categories.id, name: categories.nameAr }).from(categories).where(activeCategories).orderBy(categories.nameAr),
    db.select({ checks: count(), failures: sql<number>`count(*) filter (where details->'check'->>'passed' = 'false')`.mapWith(Number) })
      .from(actions).where(and(eq(actions.action, "check"), gte(actions.createdAt, today))),
    db.select({ total: count() }).from(drafts).where(gte(drafts.createdAt, today)),
    db.select({ kind: drafts.kind, total: count() }).from(pub).innerJoin(drafts, eq(drafts.id, pub.draftId))
      .where(gte(pub.publishedAt, today)).groupBy(drafts.kind),
  ]);
  const totals = (kind: string) => counts.find(row => row.kind === kind)?.total ?? 0;
  return { ...state, categories: groups, today: { ...stats, drafts: created.total, news: totals("news"),
    answers: totals("answer"), revisions: totals("revision") },
    sources: list.map(s => {
      const last = latest.find(a => a.sourceId === s.id);
      const decision = decisions.find(a => a.sourceId === s.id);
      return { ...s, expiresAt: s.expiresAt?.toISOString() ?? null, revision: revisionOf(s, last),
        check: last?.details.check ?? null, wordings: decision?.details.wordings ?? [] };
    }),
    history: log.map(({ actorId, action, sourceId, details, createdAt }) =>
      ({ actorId, action, sourceId, createdAt: createdAt.toISOString(), reason: details.check?.reason })),
    publications: publications.map(p => ({ ...p, publishedAt: p.publishedAt.toISOString() })),
  };
}

async function selected(conn: typeof db | Tx, input: { sourceId: string; revision: string }) {
  const [source] = await conn.select().from(sources).where(eq(sources.id, input.sourceId));
  const [last] = await conn.select().from(actions).where(eq(actions.sourceId, input.sourceId)).orderBy(...order).limit(1);
  if (!source || revisionOf(source, last) !== input.revision) throw new GuideError(409, "stale_review");
  return { source, last };
}

export async function manageGuide(actorId: string, body: unknown) {
  if (body && typeof body === "object" && "action" in body &&
    (body.action === "previewEdition" || body.action === "approveEdition")) return reviewEdition(actorId, body);
  const input = command.parse(body);
  if ("url" in input) {
    try { validateSource(input); } catch { throw new GuideError(400, "invalid_source"); }
  }
  const check = async (source: Source) => {
    if (!source.url.startsWith("https://x.com/")) return { check: await reviewSource(source) };
    try {
      const edition = matchingEdition(source, await registeredEdition(source));
      const evidence = await checkEdition(edition);
      return { edition, check: { passed: true, reason: "طابق النص الأصلي وبصمة الصياغة",
        units: [...evidence.originals, edition.summary, ...edition.steps],
        checkedAt: evidence.checkedAt.toISOString(), digest: evidence.digest } };
    } catch {
      return { check: { passed: false, reason: "تعذّرت مطابقة المنشور الرسمي أو تغيّر محتواه",
        units: [], checkedAt: new Date().toISOString() } };
    }
  };
  const result = input.action === "check" ? await check((await selected(db, input)).source) : null;
  await db.transaction(async tx => {
    await lockControls(tx);
    const action = input.action;
    if (input.action === "pause" || input.action === "resume") {
      const state = await controlState(tx);
      if (state.controlId !== input.controlId || state.paused === (action === "pause")) throw new GuideError(409, "stale_review");
      await tx.insert(actions).values({ actorId, action });
      return;
    }
    if (input.action === "create") {
      const { id, slug, title, groupKey, label, url, kind, eventKey, categoryId } = input;
      const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
      const entry = GUIDE_ENTRIES.find(g => g.slug === slug);
      if (slug === "guide" || isGuideHub(slug) || servicePageById(slug) || (entry && entry.group !== groupKey)
        || (expiresAt && expiresAt.getTime() <= Date.now()) || (kind === "guide" && (eventKey || categoryId)))
        throw new GuideError(400, "invalid_source");
      if (kind === "news") {
        if (!eventKey || !categoryId || !expiresAt) throw new GuideError(400, "invalid_source");
        const [category] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.id, categoryId), activeCategories));
        if (!category) throw new GuideError(400, "category_unavailable");
      }
      // Explicit column list keeps enabled and valid_from owner-defaulted.
      const saved = await tx.execute(sql`INSERT INTO service_guide_sources
        (id, slug, group_key, title, label, url, kind, category_id, event_key, expires_at)
        VALUES (${id}, ${slug}, ${groupKey}, ${title}, ${label}, ${url}, ${kind}, ${categoryId ?? null}, ${eventKey ?? null}, ${expiresAt?.toISOString() ?? null})
        ON CONFLICT DO NOTHING RETURNING id`);
      if (!saved.rows.length) throw new GuideError(409, "source_exists");
      await tx.insert(actions).values({ actorId, sourceId: id, action, details: { label, url } });
      return;
    }
    const { source, last } = await selected(tx, input);
    const where = eq(sources.id, source.id);
    const audit = { actorId, action, sourceId: source.id };
    if (input.action === "edit") {
      if (source.url.startsWith("https://x.com/")) throw new GuideError(409, "desk_required");
      const { label, url } = input;
      await tx.update(sources).set({ label, url, enabled: false }).where(where);
      await tx.insert(actions).values({ ...audit, details: { label, url, before: { label: source.label, url: source.url } } });
    } else if (input.action === "check" && result) {
      if (source.enabled) await tx.update(sources).set({ enabled: false }).where(where);
      await tx.insert(actions).values({ ...audit, details: { ...result, url: source.url } });
    } else if (input.action === "approve") {
      const check = last?.details.check;
      if (last?.action !== "check" || !check?.passed || !check.digest || last.details.url !== source.url ||
        Date.now() - Date.parse(check.checkedAt) > 1800000) throw new GuideError(409, "check_required");
      if (source.expiresAt && source.expiresAt.getTime() <= Date.now()) throw new GuideError(409, "source_unavailable");
      if (last.details.edition && input.wordings.length) throw new GuideError(400, "invalid_wording");
      validateWordings(check, input.wordings);
      await tx.update(sources).set({ enabled: true }).where(where);
      await tx.insert(actions).values({ ...audit, details: { check, edition: last.details.edition, wordings: input.wordings, url: source.url } });
    } else if (input.action === "disable") {
      await tx.update(sources).set({ enabled: false }).where(where);
      await tx.insert(actions).values(audit);
    }
  });
  return { ok: true };
}
