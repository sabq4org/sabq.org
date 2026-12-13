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
const socket = process.env.GUIDE_TEST_SOCKET;
const local = !!socket && /^\/tmp\/mueen-int\.[a-zA-Z0-9]+$/.test(socket);
const connection = { host: socket, port: 56478, user: userInfo().username, database: "postgres", ssl: false };
const mocks = vi.hoisted(() => ({
  effects: vi.fn(), blocked: vi.fn(), license: vi.fn(), requireRole: vi.fn(), requirePermission: vi.fn(),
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
