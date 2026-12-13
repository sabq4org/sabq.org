import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { userInfo } from "node:os";
import { Pool } from "pg";

// This suite is deliberately opt-in.  GUIDE_TEST_SOCKET is a unix socket
// created by the local integration harness; a normal developer or CI run must
// never discover or use DATABASE_URL/Neon by accident.
const socket = process.env.GUIDE_TEST_SOCKET;
const local = !!socket && /^\/tmp\/mueen-int\.[A-Za-z0-9]+$/.test(socket);
const connection = { host: socket, port: 56478, user: userInfo().username, database: "postgres", ssl: false };

const schema = "guide_desk_test_" + process.pid + "_" + Date.now();
const scout = "scout-2466";
const muse = "muse-2466";
const otherMuse = "other-muse-2466";
const admin = "admin-2466";
const topic = "citizen";
const intent = "citizen-account-eligibility";
const cycle = "evergreen";

let owner: Pool;
let runtime: Pool;
let intake: typeof import("../../server/services/serviceGuideDeskIntake");
let desk: typeof import("../../server/services/serviceGuideDesk");

vi.mock("../../server/db", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { db: drizzle(runtime) };
});

describe.skipIf(!local)("local PostgreSQL service-guide desk", () => {
  beforeAll(async () => {
    owner = new Pool({ ...connection, options: "-c search_path=" + schema });
    runtime = new Pool({ ...connection, options: "-c search_path=" + schema + " -c role=sabq_runtime" });
    await owner.query("CREATE SCHEMA " + schema + "; GRANT USAGE ON SCHEMA " + schema + " TO sabq_runtime");

    // The desk migration adds grants to the existing RBAC tables.  Keep this
    // fixture intentionally small while retaining the columns used by the
    // production joins and seed statements.
    await owner.query(`
      CREATE TABLE roles (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text, name text NOT NULL UNIQUE,
        name_ar text NOT NULL, description text, is_system boolean NOT NULL DEFAULT false
      );
      CREATE TABLE permissions (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid()::text, code text NOT NULL UNIQUE, label text NOT NULL,
        label_ar text NOT NULL, module text NOT NULL, description text
      );
      CREATE TABLE role_permissions (
        role_id varchar NOT NULL, permission_id varchar NOT NULL, PRIMARY KEY(role_id, permission_id)
      );
    `);

    await owner.query(readFileSync("migrations/20261213_service_guides.sql", "utf8"));
    await owner.query(readFileSync("migrations/20261213_service_guide_desk.sql", "utf8"));
    await owner.query(`
      INSERT INTO service_guide_sources(id,slug,group_key,title,label,url,kind,enabled)
      VALUES ('citizen-account','citizen-account','citizen','حساب المواطن','الجهة الرسمية',
        'https://portal.ca.gov.sa/citizen-account','guide',true);
      GRANT SELECT ON service_guide_sources, service_guide_drafts, service_guide_publications TO sabq_runtime;
    `);

    intake = await import("../../server/services/serviceGuideDeskIntake");
    desk = await import("../../server/services/serviceGuideDesk");
  });

  afterAll(async () => {
    await Promise.allSettled([owner?.end(), runtime?.end()]);
  });

  it("deduplicates concurrent signals, preserves repost identity, and records reports", async () => {
    const body = {
      topic, intent, cycle,
      question: "كيف أتحقق من أهلية حساب المواطن؟",
      url: "https://x.com/Citizen_care/status/123456789012345",
      summary: "توضح الجهة الرسمية طريقة التحقق من الأهلية.",
      postedAt: new Date().toISOString(),
    };
    const [first, second] = await Promise.all([
      intake.submitSignal(scout, body), intake.submitSignal(scout, body),
    ]);
    expect(first.id).toBe(second.id);
    expect([first.duplicate, second.duplicate].sort()).toEqual([false, true]);
    const changed = await intake.submitSignal(scout, { ...body, summary: "نص مختلف لا يستبدل المنشور الأصلي." });
    expect(changed.duplicate).toBe(true);
    await intake.reportRun(scout, {
      runKey: "run-2466", handle: "Citizen_care", outcome: "ok", count: 1,
      note: "تمت القراءة بنجاح.",
    });
    for (const invalid of [{ topic: "security" }, { summary: "رقمي ٠٥٥١٢٣٤٥٦٧" }, { postedAt: "2020-01-01T00:00:00Z" },
      { url: "https://x.com/other/status/123456789012345" }, { actor: muse }]) {
      await expect(intake.submitSignal(scout, { ...body, ...invalid })).rejects.toMatchObject({ status: 400 });
    }
    const extra = await intake.submitSignal(scout, { ...body, url: "https://x.com/Citizen_care/status/123456789012346" });
    expect(extra).toEqual({ id: first.id, duplicate: false });
    expect((await desk.deskOverview()).items[0].version).toBe(2);
    await expect(intake.reportRun(scout, { runKey: "run-2", handle: "Citizen_care", outcome: "empty", count: 1 }))
      .rejects.toMatchObject({ status: 400 });
    const counts = await owner.query("SELECT count(*)::int AS n FROM service_desk_signals");
    expect(counts.rows[0].n).toBe(2);
    expect((await owner.query("SELECT count(*)::int AS n FROM service_desk_runs")).rows[0].n).toBe(1);
  });

  it("enforces optimistic editor transitions and owner/admin boundaries", async () => {
    const overview = () => desk.deskOverview();
    const item = (await overview()).items.find(row => row.topic === topic && row.intent === intent);
    expect(item).toBeDefined();
    const id = item!.id;
    const version = item!.version;
    const claimed = await desk.actOnItem(muse, { id, version, action: "claim" }, false);
    await expect(desk.actOnItem(otherMuse, { id, version: claimed.version, action: "draft", proposal: "مقترح" }, false)).rejects.toMatchObject({ status: 403 });
    expect(claimed.state).toBe("assigned");
    await expect(desk.actOnItem(muse, { id, version, action: "claim" }, false)).rejects.toThrow();
    const drafted = await desk.actOnItem(muse, {
      id, version: claimed.version, action: "draft",
      proposal: "توضح الجهة الرسمية طريقة التحقق من أهلية الحساب.",
    }, false);
    expect(drafted.state).toBe("draft");
    await expect(desk.actOnItem(muse, { id, version: claimed.version, action: "review" }, false)).rejects.toThrow();
    const reviewed = await desk.actOnItem(muse, { id, version: drafted.version, action: "review" }, false);
    expect(reviewed.state).toBe("review");
    await expect(desk.actOnItem(muse, {
      id, version: reviewed.version, action: "return", reason: "صياغة تحتاج توضيحاً.",
    }, false)).rejects.toThrow();
    const returned = await desk.actOnItem(admin, {
      id, version: reviewed.version, action: "return", reason: "صياغة تحتاج توضيحاً.",
    }, true);
    expect(returned.state).toBe("draft");
    const amended = await desk.actOnItem(muse, { id, version: returned.version, action: "draft", proposal: "صياغة منقحة." }, false);
    const itemAfter = (await overview()).items[0];
    expect(itemAfter.reason).toBeNull();
    expect(itemAfter.events.filter(e => e.action === "draft").map(e => e.note)).toEqual([
      "صياغة منقحة.", "توضح الجهة الرسمية طريقة التحقق من أهلية الحساب.",
    ]);
    const recheck = await desk.actOnItem(muse, { id, version: amended.version, action: "review" }, false);
    await expect(desk.actOnItem(muse, { id, version: recheck.version, action: "accept" }, false)).rejects.toMatchObject({ status: 403 });
    const accepted = await desk.actOnItem(admin, { id, version: recheck.version, action: "accept" }, true);
    expect(accepted.state).toBe("draft");
    expect((await overview()).items[0].path).toBeNull();
    await expect(desk.actOnItem(muse, { id, version: version + 99, action: "review" }, false)).rejects.toThrow();
  });

  it("joins desk output to the real service draft/publication path and reports events", async () => {
    const row = (await desk.deskOverview()).items.find(item => item.intent === intent)!;
    const proposal = "توضح الجهة الرسمية طريقة التحقق من أهلية الحساب.";
    const draft = await owner.query(
      `INSERT INTO service_guide_drafts(actor_id,source_id,source_hash,fingerprint,kind,base_version,payload)
       VALUES ($1,'citizen-account','hash-2466','fingerprint-2466','answer',0,$2::jsonb) RETURNING id`,
      [muse, JSON.stringify({ summary: proposal, steps: [] })],
    );
    await owner.query(
      `INSERT INTO service_guide_publications(draft_id,slug,version,entry,public_path,source_url,digest,checked_at)
       VALUES ($1,'citizen-account',1,$2::jsonb,'/services/citizen-account',
         'https://portal.ca.gov.sa/citizen-account','digest-2466',now())`,
      [draft.rows[0].id, JSON.stringify({ summary: proposal })],
    );
    expect((await desk.deskOverview()).outputs[0].path).toBe("/services/citizen-account");
    expect((await desk.deskOverview(muse)).outputs).toEqual([]);
    const linked = await desk.actOnItem(muse, {
      id: row.id, version: row.version, action: "link", draftId: draft.rows[0].id,
    }, false);
    expect(linked.state).toBe("linked");
    const after = (await desk.deskOverview()).items.find(item => item.id === row.id)!;
    expect((await desk.deskOverview()).outputs).toEqual([]);
    expect(after.path).toBe("/services/citizen-account");
    expect(after.signals).toHaveLength(2);
    expect(after.events.map(event => event.action)).toEqual(expect.arrayContaining(["claim", "draft", "review", "return", "link"]));
    expect((await desk.deskOverview()).runs).toEqual(expect.arrayContaining([
      expect.objectContaining({ runKey: "run-2466", handle: "citizen_care", count: 1 }),
    ]));
  });
});
