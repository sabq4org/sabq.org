import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { userInfo } from "node:os";
import { getTableColumns } from "drizzle-orm";
import { Pool } from "pg";
import express, { type NextFunction, type Request, type Response as ExpressResponse } from "express";
import type { AddressInfo } from "node:net";
import { createBridgeIdentityMiddleware, issueBridgeNonce, MCP_BRIDGE_HEADER } from "../../server/services/mcp/bridge";
const localFetch = globalThis.fetch;
import { SABQ_NEWSPAPER_ACCOUNT_ID } from "@shared/sabqNewspaper";
import { articles } from "@shared/schema";
import { collectOperations } from "../../server/services/mcp/catalog";

// Opt in only on an isolated, socket-only local cluster. Never use DATABASE_URL.
const socketHint = process.env.GUIDE_TEST_SOCKET;
const socket = socketHint ? (() => {
  try { return readFileSync(socketHint, "utf8").trim() || socketHint; } catch { return socketHint; }
})() : undefined;
const local = !!socket && /^\/tmp\/mueen-int\.[a-zA-Z0-9]+$/.test(socket);
const connection = { host: socket, port: 56478, user: userInfo().username, database: "postgres", ssl: false };
const mocks = vi.hoisted(() => ({
  effects: vi.fn(), blocked: vi.fn(), license: vi.fn(), requireRole: vi.fn(), requirePermission: vi.fn(), deskPost: vi.fn(),
}));
vi.mock("../../server/db", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { db: drizzle(runtime) };
});
vi.mock("../../server/rbac", () => ({
  requireAuth: (_req: Request, _res: ExpressResponse, next: NextFunction) => next(),
  requireRole: mocks.requireRole, requirePermission: mocks.requirePermission,
  getUserPermissionData: async () => ({ permissions: ["service_guides.publish_news"], deniedPermissionCodes: [] }),
}));
vi.mock("../../server/services/publisherPortalService", () => ({ getPublishingGate: async () => ({ allowed: true, publisher: null }) }));
vi.mock("../../server/services/mediaLicenseService", () => ({ assertMediaLicenseAllowsSubmission: mocks.license }));
vi.mock("../../server/services/publishBannedWordsService", () => ({ denyBannedWords: mocks.blocked }));
vi.mock("../../server/services/botDraftPublishEffects", () => ({ queueBotDraftPublishEffects: mocks.effects }));
vi.mock("../../server/services/serviceGuideXEvidence", async () => {
  const actual = await vi.importActual<typeof import("../../server/services/serviceGuideXEvidence")>("../../server/services/serviceGuideXEvidence");
  return { ...actual, readDeskPost: mocks.deskPost };
});

let runtime: Pool;
let owner: Pool;
const schema = "guide_test_" + process.pid + "_" + Date.now();
const actor = "guide-editor";
const title = "إعلان رسمي عن خدمة الاستعلام";
const summary = "هذه إجابة موثقة من الجهة الرسمية عن خدمة الاستعلام.";
const steps = ["اختر الخدمة من القائمة."];
const updated = "تتوفر خدمة الاستعلام للمستفيدين من خلال المنصة الرسمية.";
const answer = { kind: "answer", sourceId: "new", baseVersion: 0, summary, steps };
const html = [title, summary, ...steps, updated, "افتح قائمة الخدمات."].map(t => "<p>" + t + "</p>").join("");
const evidence = () => Promise.resolve(new Response(html, { headers: { "content-type": "text/html" } }));

describe.skipIf(!local)("local PostgreSQL guide workflow", () => {
  let flow: typeof import("../../server/services/serviceGuideWorkflow");
  beforeAll(async () => {
    owner = new Pool({ ...connection, options: "-c search_path=" + schema });
    runtime = new Pool({ ...connection, options: "-c search_path=" + schema + " -c role=sabq_runtime" });
    await owner.query("CREATE SCHEMA " + schema + "; GRANT USAGE ON SCHEMA " + schema + " TO sabq_runtime");
    await owner.query(readFileSync("migrations/20261213_service_guides.sql", "utf8"));
    await owner.query(readFileSync("migrations/20261213_service_guides_management.sql", "utf8"));
    await owner.query("CREATE TABLE users (id varchar primary key, status text); GRANT SELECT ON users TO sabq_runtime");
    await owner.query("INSERT INTO users VALUES ($1,'inactive')", [SABQ_NEWSPAPER_ACCOUNT_ID]);
    const columns = Object.values(getTableColumns(articles)).map(c => '"' + c.name + '" ' +
      (c.name === "id" ? "varchar primary key default gen_random_uuid()::text" :
        c.name === "source_metadata" ? "jsonb" : c.name === "published_at" ? "timestamp" : "text"));
    await owner.query("CREATE TABLE articles (" + columns.join(",") + ")");
    await owner.query("CREATE TABLE categories (id varchar, status text, is_ifox_category boolean, name_ar text, slug text); INSERT INTO categories VALUES ('services','active',false,'الخدمات','services'),('world','active',false,'العالم','world'); GRANT SELECT ON categories TO sabq_runtime; GRANT SELECT, INSERT ON articles TO sabq_runtime");
    // Keep the desk fixture isolated from the production users table. The desk
    // workflow only needs these append-only records and does not need RBAC rows.
    await owner.query(`CREATE TABLE service_desk_items (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text, topic text NOT NULL, intent text NOT NULL,
      cycle text NOT NULL, question text NOT NULL, state text NOT NULL DEFAULT 'new', version integer NOT NULL DEFAULT 1,
      owner_id varchar, proposal text, reason text, target_path text, draft_id varchar UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(topic,intent,cycle));
      CREATE TABLE service_desk_signals (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text, item_id varchar NOT NULL REFERENCES service_desk_items(id),
        actor_id varchar NOT NULL, post_id text NOT NULL UNIQUE, handle text NOT NULL, summary text NOT NULL,
        posted_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE service_desk_events (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text, item_id varchar NOT NULL REFERENCES service_desk_items(id),
        actor_id varchar NOT NULL, action text NOT NULL, note text, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE service_desk_runs (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text, actor_id varchar NOT NULL, run_key text NOT NULL,
        handle text NOT NULL, status text NOT NULL, count integer NOT NULL, note text, created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE(actor_id,run_key,handle));
      GRANT SELECT, INSERT, UPDATE ON service_desk_items TO sabq_runtime;
      GRANT SELECT, INSERT ON service_desk_signals, service_desk_events, service_desk_runs TO sabq_runtime`);
    for (const [id, slug] of [["new","new-guide"],["news","new-guide"],["off","off"],["static","citizen-account-eligibility"],["lock","lock"]]) {
      await owner.query(`INSERT INTO service_guide_sources(id,slug,group_key,title,label,url,kind,enabled,category_id,event_key,expires_at)
        VALUES ($1,$2,'citizen',$3,'الجهة الرسمية',$4,$5,$6,$7,$8, now() + interval '1 day')`,
      [id, slug, title, "https://portal.ca.gov.sa/" + id, id === "news" ? "news" : "guide", id !== "off",
        id === "news" ? "services" : null, id === "news" ? "event-1" : null]);
    }
    await owner.query(`INSERT INTO service_guide_actions(source_id, actor_id, action, details)
      SELECT id, 'admin', 'approve', jsonb_build_object('url',url,'check',jsonb_build_object('passed', true))
      FROM service_guide_sources WHERE enabled`);
    vi.spyOn(globalThis, "fetch").mockImplementation(evidence);
    mocks.license.mockResolvedValue({ ok: true });
    mocks.deskPost.mockImplementation(async (handle: string, postId: string) => ({
      url: "https://x.com/HRSD_Care/status/" + postId,
      text: postId === "18000000000000001"
        ? "توضح وزارة الموارد البشرية طريقة التحقق من أهلية الضمان الاجتماعي المطور."
        : "توضح وزارة الموارد البشرية تحديث طريقة التحقق من أهلية الضمان الاجتماعي المطور بعد إضافة المستندات.",
    }));
    flow = await import("../../server/services/serviceGuideWorkflow");
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await Promise.all([owner?.end(), runtime?.end()]);
  });

  it("registers exactly the five scoped operations and three sensitive publications", async () => {
    const next = () => (_req: Request, _res: ExpressResponse, done: NextFunction) => done();
    mocks.requirePermission.mockImplementation(next);
    mocks.requireRole.mockImplementation(next);
    const { default: router } = await import("../../server/routes/serviceGuides");
    const ops = [...collectOperations(router.stack).values()];
    expect(ops.map(o => o.tier)).toEqual(["read", "write", "sensitive", "sensitive", "sensitive"]);
    expect(mocks.requirePermission.mock.calls.flat()).toEqual(["read","prepare","publish_news","publish_answer","update_answer"].map(p => "service_guides." + p));
    expect(mocks.requireRole.mock.calls.flat()).toEqual(Array(5).fill("service_guides_bot"));
  });

  it("requires the connector identity and reads the scoped brief over local HTTP", async () => {
    const app = express();
    const { default: router } = await import("../../server/routes/serviceGuides");
    app.use(createBridgeIdentityMiddleware(async userId => ({ id: userId })));
    app.use(router);
    const server = app.listen(0, "127.0.0.1");
    try {
      await new Promise<void>(resolve => server.once("listening", resolve));
      const path = "/api/service-guides/brief";
      const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + path;
      expect((await localFetch(url)).status).toBe(403);
      const nonce = issueBridgeNonce({ userId: actor, method: "GET", path, botName: "guide-test" });
      const response = await localFetch(url, { headers: { [MCP_BRIDGE_HEADER]: nonce } });
      expect(response.status).toBe(200);
      expect((await response.json()).items.length).toBeGreaterThan(0);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("restricts source changes, excludes disabled items, rejects overrides and preserves static guides", async () => {
    const brief = await flow.guideBrief(actor, {});
    expect(brief.items.map(s => s.sourceId)).not.toContain("off");
    expect(brief.items.find(s => s.sourceId === "static")?.kind).toBe("revision");
    expect((await runtime.query("SELECT has_table_privilege(current_user,'service_guide_sources','UPDATE') AS allowed")).rows[0].allowed).toBe(false);
    await expect(flow.prepareGuideDraft(actor, { ...answer, sourceId: "off" })).rejects.toThrow("source_unavailable");
    await expect(flow.prepareGuideDraft(actor, { ...answer, url: "https://example.com" })).rejects.toThrow();
    await expect(flow.prepareGuideDraft(actor, { ...answer, sourceId: "static" })).rejects.toThrow("stale_or_wrong_target");
  });

  it("makes concurrent creates and releases idempotent, rejects stale, wrong and unchanged revisions", async () => {
    const { loadGuideEntries } = await import("../../server/services/serviceGuideStore");
    const [a,b] = await Promise.all([1,2].map(() => flow.prepareGuideDraft(actor, answer)));
    expect(a.draftId).toBe(b.draftId);
    expect((await loadGuideEntries()).some(g => g.slug === "new-guide")).toBe(false);
    const { presentGuide } = await import("@shared/servicePages/guides");
    const liveAnswers = async () => presentGuide("guide-citizen", await loadGuideEntries())!.guide.faq!.map(item => item.answer);
    expect(await liveAnswers()).not.toContain(summary);
    await expect(flow.publishGuideDraft("other",a.draftId,"answer")).rejects.toThrow("draft_not_found");
    await expect(flow.publishGuideDraft(actor,a.draftId,"news")).rejects.toThrow("draft_not_found");
    const results = await Promise.all([1,2].map(() => flow.publishGuideDraft(actor,a.draftId,"answer")));
    expect(results[0]).toEqual(results[1]);
    expect(results[0].version).toBe(1);
    expect(await liveAnswers()).toContain(summary);
    const revision = { ...answer, baseVersion: 1, kind: "revision" };
    await expect(flow.prepareGuideDraft(actor, revision)).rejects.toThrow("unchanged");
    await expect(flow.prepareGuideDraft(actor, { ...revision, summary: summary.slice(0, -1) })).rejects.toThrow("unchanged");
    const next = await flow.prepareGuideDraft(actor, { ...revision, summary: updated });
    const stale = await flow.prepareGuideDraft(actor, { ...revision, steps: ["افتح قائمة الخدمات."] });
    await expect(flow.publishGuideDraft(actor,next.draftId,"revision","wrong")).rejects.toThrow("draft_not_found");
    expect((await flow.publishGuideDraft(actor,next.draftId,"revision","new-guide")).version).toBe(2);
    await expect(flow.publishGuideDraft(actor,stale.draftId,"revision","new-guide")).rejects.toThrow("stale_or_wrong_target");
    expect((await loadGuideEntries()).filter(g => g.slug === "new-guide").map(g => g.summary)).toEqual([updated]);
    expect(await liveAnswers()).toContain(updated);
    expect(await liveAnswers()).not.toContain(summary);
    expect((await flow.guideBrief("other", {})).recent).toHaveLength(0);
  });

  it("rejects missing proof or a source stopped while fetching", async () => {
    const bad = await flow.prepareGuideDraft(actor, { ...answer, sourceId: "lock", steps: ["هذه خطوة غير موجودة."] });
    await expect(flow.publishGuideDraft(actor,bad.draftId,"answer")).rejects.toThrow("evidence_unconfirmed");
    const item = await flow.prepareGuideDraft(actor, { ...answer, sourceId: "lock" });
    vi.mocked(fetch).mockImplementationOnce(async () => {
      await owner.query("UPDATE service_guide_sources SET enabled=false WHERE id='lock'");
      return evidence();
    });
    await expect(flow.publishGuideDraft(actor,item.draftId,"answer")).rejects.toThrow("source_unavailable");
  });

  it("publishes one article only after editorial checks, with one post-commit effect", async () => {
    const news = { ...answer, sourceId: "news", kind: "news" };
    await expect(flow.prepareGuideDraft(actor, { ...news, authorId: actor })).rejects.toThrow();
    const item = await flow.prepareGuideDraft(actor, news);
    const run = () => flow.publishGuideDraft(actor, item.draftId, "news");
    mocks.blocked.mockResolvedValueOnce({ code: "blocked" });
    await expect(run()).rejects.toThrow("editorial_review_required");
    await expect(run()).rejects.toThrow("institutional_byline_unavailable");
    await owner.query("UPDATE users SET status='active' WHERE id=$1", [SABQ_NEWSPAPER_ACCOUNT_ID]);
    mocks.license.mockResolvedValueOnce({ ok: false });
    await expect(run()).rejects.toThrow("license_required");
    expect(mocks.effects).not.toHaveBeenCalled();
    const [a,b] = await Promise.all([run(), run()]);
    expect(a).toEqual(b);
    expect(a.path).toMatch(/^\/article\//);
    await vi.waitFor(() => expect(mocks.effects).toHaveBeenCalledTimes(1));
    const rows = await owner.query("SELECT author_id,submitter_id,content,display_order FROM articles");
    expect(rows.rows).toHaveLength(1);
    expect(Number(rows.rows[0].display_order)).toBeGreaterThan(0);
    expect(rows.rows[0].author_id).toBe(SABQ_NEWSPAPER_ACCOUNT_ID);
    expect(rows.rows[0].submitter_id).toBe(actor);
    expect(mocks.license).toHaveBeenCalledWith(SABQ_NEWSPAPER_ACCOUNT_ID);
    expect(rows.rows[0].content).toContain("/services/new-guide");
    await expect(flow.prepareGuideDraft(actor, { ...news, summary: updated })).rejects.toThrow("event_already_published");
  });

  it("previews and publishes a desk edition, rejects drift/foreign evidence, then publishes its revision", async () => {
    const { manageGuide } = await import("../../server/services/serviceGuideAdmin");
    const { submitSignal } = await import("../../server/services/serviceGuideDeskIntake");
    const intent = "security-eligibility-desk";
    const firstPost = "18000000000000001";
    const secondPost = "18000000000000002";
    const thirdPost = "18000000000000003";
    const firstSummary = "توضح الجهة الرسمية طريقة التحقق من أهلية الضمان الاجتماعي المطور.";
    const firstSteps = ["افتح منصة الدعم والحماية الاجتماعية.", "راجع نتيجة الأهلية في حسابك."];
    const secondSummary = "توضح الجهة الرسمية طريقة التحقق من أهلية الضمان الاجتماعي المطور بعد تحديث المستندات.";
    const secondSteps = [...firstSteps, "أرفق المستندات التي يطلبها النظام."];
    const signal = (postId: string, summary: string, handle = "HRSD_Care") => submitSignal("scout", {
      topic: "security", intent, cycle: "evergreen", question: "كيف أتحقق من أهلية الضمان؟",
      url: "https://x.com/" + handle + "/status/" + postId, summary,
      postedAt: new Date().toISOString(),
    });
    const first = await signal(firstPost, "إشارة أولى من الجهة الرسمية.");
    const { actOnItem } = await import("../../server/services/serviceGuideDesk");
    const claimed = await actOnItem("muse", { id: first.id, version: 1, action: "claim" }, false);
    const drafted = await actOnItem("muse", { id: first.id, version: claimed.version, action: "draft", proposal: [firstSummary, ...firstSteps].join("\n"), targetPath: "/services/guide-security" }, false);
    const reviewed = await actOnItem("muse", { id: first.id, version: drafted.version, action: "review" }, false);
    const previewInput = { action: "previewEdition", id: first.id, version: reviewed.version, postIds: [firstPost], summary: firstSummary, steps: firstSteps };
    const preview = await manageGuide("admin", previewInput) as { digest: string; originals: { text: string; url: string }[] };
    expect(preview.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(preview.originals).toEqual([{ text: "توضح وزارة الموارد البشرية طريقة التحقق من أهلية الضمان الاجتماعي المطور.", url: "https://x.com/HRSD_Care/status/18000000000000001" }]);
    await expect(manageGuide("admin", { ...previewInput, postIds: [secondPost] })).rejects.toThrow();
    await expect(signal("18000000000000003", "رد دخيل.", "foreign_account")).rejects.toThrow("ACCOUNT_NOT_ALLOWED");

    const approved = await manageGuide("admin", { ...previewInput, action: "approveEdition", digest: preview.digest }) as { ok: true; sourceId: string; version: number };
    expect(approved).toMatchObject({ ok: true, sourceId: intent, version: reviewed.version + 1 });
    const afterApproval = (await owner.query("SELECT state, owner_id, version, proposal FROM service_desk_items WHERE id=$1", [first.id])).rows[0];
    expect(afterApproval).toMatchObject({ state: "draft", owner_id: "muse", version: approved.version });
    expect(afterApproval.proposal).toContain(firstSummary);

    const firstDraft = await flow.prepareGuideDraft("muse", { sourceId: intent, kind: "answer", baseVersion: 0, useApprovedCopy: true });
    const firstPublished = await flow.publishGuideDraft("muse", firstDraft.draftId, "answer", undefined, { id: first.id, version: approved.version });
    expect(firstPublished.version).toBe(1);
    const linked = (await owner.query("SELECT state, version, draft_id FROM service_desk_items WHERE id=$1", [first.id])).rows[0];
    expect(linked).toMatchObject({ state: "linked", version: approved.version + 1, draft_id: firstDraft.draftId });

    const { monitorPublishedServiceGuides } = await import("../../server/services/serviceGuideMonitor");
    expect(await monitorPublishedServiceGuides(new Date("2026-12-13T02:00:00.000Z"))).toMatchObject({ checked: 1, changed: 0, failed: 0 });
    expect(await monitorPublishedServiceGuides(new Date("2026-12-13T03:00:00.000Z"))).toMatchObject({ checked: 0, changed: 0, failed: 0 });
    mocks.deskPost.mockResolvedValueOnce({ url: "https://x.com/HRSD_Care/status/" + firstPost, text: "نص مختلف بعد اعتماد النسخة المنشورة." });
    expect(await monitorPublishedServiceGuides(new Date("2026-12-14T02:00:00.000Z"))).toMatchObject({ checked: 1, changed: 1, failed: 0 });
    const changedDesk = (await owner.query("SELECT state, version, draft_id FROM service_desk_items WHERE id=$1", [first.id])).rows[0];
    expect(changedDesk).toMatchObject({ state: "review", draft_id: firstDraft.draftId });
    const retained = await actOnItem("admin", { id: first.id, version: Number(changedDesk.version), action: "retain", reason: "اعتماد النسخة المنشورة بعد مراجعة بشرية." }, true, true);
    expect(retained.state).toBe("linked");

    const second = await signal(secondPost, "إشارة إضافية من الجهة الرسمية.");
    expect(second.id).toBe(first.id);
    const afterSignal = (await owner.query("SELECT state, version FROM service_desk_items WHERE id=$1", [first.id])).rows[0];
    expect(afterSignal.state).toBe("review");
    const revisionPreview = { action: "previewEdition", id: first.id, version: Number(afterSignal.version), postIds: [firstPost, secondPost], summary: secondSummary, steps: secondSteps };
    const revision = await manageGuide("admin", revisionPreview) as { digest: string };
    await expect(manageGuide("admin", { ...revisionPreview, summary: firstSummary, digest: revision.digest, action: "approveEdition" })).rejects.toThrow();
    const revisionApproval = await manageGuide("admin", { ...revisionPreview, action: "approveEdition", digest: revision.digest }) as { ok: true; sourceId: string; version: number };
    expect(revisionApproval.sourceId).toBe(intent);
    expect(revisionApproval.version).toBe(Number(revisionPreview.version) + 1);
    const secondDraft = await flow.prepareGuideDraft("muse", { sourceId: intent, kind: "revision", baseVersion: 1, useApprovedCopy: true });
    const third = await signal("18000000000000003", "إشارة جديدة بعد اعتماد النسخة الثانية.");
    expect(third.id).toBe(first.id);
    const currentDesk = (await owner.query("SELECT version FROM service_desk_items WHERE id=$1", [first.id])).rows[0];
    await expect(flow.publishGuideDraft("muse", secondDraft.draftId, "revision", intent, { id: first.id, version: revisionApproval.version })).rejects.toThrow();
    const thirdSummary = secondSummary + " مع التحديث الثالث.";
    const thirdSteps = [...secondSteps, "تابع حالة الطلب بعد التحديث."];
    const thirdDrafted = await actOnItem("muse", { id: first.id, version: Number(currentDesk.version), action: "draft", proposal: [thirdSummary, ...thirdSteps].join("\n"), targetPath: "/services/guide-security" }, false);
    expect(thirdDrafted.state).toBe("review");
    const thirdPreviewInput = { action: "previewEdition", id: first.id, version: thirdDrafted.version, postIds: [secondPost, thirdPost], summary: thirdSummary, steps: thirdSteps };
    const thirdPreview = await manageGuide("admin", thirdPreviewInput) as { digest: string };
    const thirdApproval = await manageGuide("admin", { ...thirdPreviewInput, action: "approveEdition", digest: thirdPreview.digest }) as { version: number };
    const finalDraft = await flow.prepareGuideDraft("muse", { sourceId: intent, kind: "revision", baseVersion: 1, useApprovedCopy: true });
    const secondPublished = await flow.publishGuideDraft("muse", finalDraft.draftId, "revision", intent, { id: first.id, version: thirdApproval.version });
    expect(secondPublished.version).toBe(2);
    expect(secondPublished.path).toBe(firstPublished.path);
    const { deskOverview } = await import("../../server/services/serviceGuideDesk");
    expect((await deskOverview()).outputs.some(o => o.id === firstDraft.draftId)).toBe(false);
    // A single transient failure followed by success must not trigger an alert.
    for (const [day, fail] of [[15, true], [16, false], [17, true], [18, true]] as const) {
      if (fail) mocks.deskPost.mockRejectedValueOnce(new Error("unavailable"));
      const report = await monitorPublishedServiceGuides(new Date(Date.UTC(2026, 11, day, 2)));
      expect(report).toMatchObject({ checked: 1, changed: 0, failed: Number(fail) });
      const live = (await deskOverview()).items.find(i => i.id === first.id)!;
      expect(live.state).toBe(day === 18 ? "review" : "linked");
      expect(live.draftId).toBe(finalDraft.draftId);
    }
    const latest = (await owner.query("SELECT version, entry->>'summary' AS summary FROM service_guide_publications WHERE slug=$1 ORDER BY version DESC LIMIT 1", [intent])).rows[0];
    expect(latest).toMatchObject({ version: 2, summary: thirdSummary });
  });

  it("excludes the human admin routes from the connector and refuses bridged requests", async () => {
    const { default: router } = await import("../../server/routes/serviceGuideAdmin");
    expect([...collectOperations(router.stack).values()]).toHaveLength(0);
    expect(mocks.requireRole).toHaveBeenCalledWith("admin");
    const app = express();
    app.use(createBridgeIdentityMiddleware(async userId => ({ id: userId })));
    app.use(router);
    const server = app.listen(0, "127.0.0.1");
    try {
      await new Promise<void>(resolve => server.once("listening", resolve));
      const path = "/api/admin/service-guides";
      const nonce = issueBridgeNonce({ userId: actor, method: "GET", path, botName: "guide-test" });
      const response = await localFetch("http://127.0.0.1:" + (server.address() as AddressInfo).port + path,
        { headers: { [MCP_BRIDGE_HEADER]: nonce } });
      expect(response.status).toBe(403);
    } finally { server.closeAllConnections(); server.close(); }
  });

  it("checks, approves specific phrasing, pauses during fetch, and invalidates edits and stale approvals", async () => {
    const { guideOverview, manageGuide } = await import("../../server/services/serviceGuideAdmin");
    const manage = (body: unknown) => manageGuide("admin", body);
    const sourceId = "independent";
    const add = { action: "create", kind: "guide", id: sourceId, title: "خدمة الاستعلام", slug: sourceId,
      groupKey: "government", label: "الخدمات الرسمية", url: "https://portal.ca.gov.sa/example" };
    const read = async () => (await guideOverview()).sources.find(row => row.id === sourceId)!;
    const cmd = async (action: string) => ({ action, sourceId, revision: (await read()).revision });
    await expect(manage({ ...add, url: "https://example.com/" })).rejects.toThrow("invalid_source");
    await expect(manage({ ...add, enabled: true })).rejects.toThrow();
    await manage(add);
    expect((await read()).enabled).toBe(false);
    await expect(manage(add)).rejects.toThrow("source_exists");
    const stale = await cmd("approve");
    await expect(manage(stale)).rejects.toThrow("check_required");
    await manage(await cmd("check"));
    expect((await read()).check?.passed).toBe(true);
    await expect(manage(stale)).rejects.toThrow("stale_review");
    const text = "توضح الجهة الرسمية للمستفيدين إجابة موثقة عن خدمة الاستعلام.";
    const wording = { original: summary, text };
    const approve = await cmd("approve");
    await expect(manage({ ...approve, wordings: [{ original: summary, text: text + " ٣٠" }] })).rejects.toThrow("invalid_wording");
    await manage({ ...approve, wordings: [wording] });
    const brief = await flow.guideBrief(actor, { sourceId });
    expect(brief.items[0].approvedWordings).toEqual([wording]);
    const item = await flow.prepareGuideDraft(actor, { ...answer, sourceId, summary: text, steps: ["اختر الخدمة من القائمة."] });
    const publish = () => flow.publishGuideDraft(actor, item.draftId, "answer");
    vi.mocked(fetch).mockImplementationOnce(async () => {
      await manage({ action: "pause", controlId: null });
      return evidence();
    });
    await expect(publish()).rejects.toThrow("publishing_paused");
    const state = await guideOverview();
    expect(state.paused).toBe(true);
    await expect(manage({ action: "resume", controlId: null })).rejects.toThrow("stale_review");
    await manage({ action: "resume", controlId: state.controlId });
    vi.mocked(fetch).mockImplementationOnce(async () => new Response(html.replace(summary, "اختفى النص المعتمد.")));
    await expect(publish()).rejects.toThrow("evidence_unconfirmed");
    expect((await publish()).version).toBe(1);
    const stats = await guideOverview();
    expect(stats.today.checks).toBeGreaterThan(0);
    expect(stats.today.answers).toBeGreaterThan(0);
    expect(stats.publications.some(p => p.path.endsWith(sourceId))).toBe(true);
    await manage({ ...await cmd("edit"), url: add.url + "/new", label: add.label });
    expect((await read()).enabled).toBe(false);
    expect((await read()).check).toBeNull();
    await manage(await cmd("check"));
    await manage(await cmd("approve"));
    await expect(publish()).rejects.toThrow("approval_changed");
    await manage(await cmd("check"));
    expect((await read()).check?.passed).toBe(true);
    expect((await flow.guideBrief(actor, { sourceId })).items).toEqual([]);
    await manage(await cmd("approve"));
    vi.mocked(fetch).mockImplementationOnce(async () => new Response("<nav>خدمة الاستعلام</nav>"));
    await manage(await cmd("check"));
    expect((await read()).enabled).toBe(false);
    await expect(manage(await cmd("approve"))).rejects.toThrow("check_required");
    await expect(runtime.query("UPDATE service_guide_actions SET actor_id='new' WHERE actor_id='admin'")).rejects.toThrow(/permission denied/);
  });

  it("shows only live news matching the topic from the article table", async () => {
    const { presentGuide } = await import("@shared/servicePages/guides");
    const { withGuideCoverage } = await import("../../server/services/serviceGuideCoverage");
    await owner.query(`INSERT INTO articles(title, english_slug, article_type, status, published_at) VALUES
      ('نظام نور وتسجيل الطلاب المستجدين', 'noor-now', 'news', 'published', now()),
      ('نظام نور غدًا', 'noor-soon', 'news', 'published', now() + interval '1 day'),
      ('نظام نور', 'noor-draft', 'news', 'draft', now()),
      ('نظام نور', 'noor-opinion', 'opinion', 'published', now()),
      ('الطقس', 'weather', 'news', 'published', now())`);
    await owner.query(`INSERT INTO articles(title, slug, category_id, article_type, status, published_at) VALUES
      ('تسجيل الطلاب في نظام نور', 'noor-intl', 'world', 'news', 'published', now()),
      ('تسجيل الطلاب في نظام نور', 'noor-local', 'services', 'news', 'published', now() - interval '1 hour')`);
    const model = await withGuideCoverage(presentGuide("guide-education"));
    expect(model?.guide.news?.map(item => item.href)).toEqual(["/article/noor-now", "/article/noor-local"]);
  });
});
