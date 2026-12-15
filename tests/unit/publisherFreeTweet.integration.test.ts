import { randomUUID } from "node:crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// التغريدة المفردة (بلا خبر) على قاعدة حقيقية. الخدمة تستورد db التطبيق؛ نسلّمها اتصالًا بمخطط اختبار معزول.
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../server/db", () => ({
  get db() {
    return holder.db;
  },
}));
const portal = vi.hoisted(() => ({
  notifyAdmins: vi.fn(async () => {}),
  notifyPublisherMembers: vi.fn(async () => {}),
  listPublisherMembers: vi.fn(async () => [{ id: "member-1" }]),
}));
vi.mock("../../server/services/publisherPortalService", () => portal);
const email = vi.hoisted(() => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));
vi.mock("../../server/services/email", () => email);
const editorAlerts = vi.hoisted(() => ({ sendEditorWhatsAppNotice: vi.fn(async () => 1) }));
vi.mock("../../server/services/editorAlerts", () => editorAlerts);
vi.mock("../../server/services/editorialNotifications", () => ({ notifyAuthorOfSocialPostStatus: vi.fn(async () => {}) }));
vi.mock("../../server/services/socialPublishing/suggestService", () => ({ suggestSocialPostForArticle: vi.fn() }));

import { articles, publishers, socialPlatformAccounts, socialPosts, users, type Publisher } from "@shared/schema";
import { listAgencySocialPosts, withdrawAgencySocialPost } from "../../server/services/publisherSocialService";
import {
  getAgencyFreeTweetStatus,
  saveAgencyFreeTweet,
  type FreeTweetInput,
} from "../../server/services/publisherFreeTweetService";
import { updateEditablePost } from "../../server/services/socialPublishing/socialPublishingService";

const url = process.env.EDITORIAL_LIST_TEST_DATABASE_URL ?? process.env.SESSION_REVOCATION_TEST_URL;
const local = url && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(url).hostname);
const schema = `test_publisher_free_tweet_${randomUUID().replaceAll("-", "")}`;
let admin: pg.Pool;
let pool: pg.Pool;

/** جدول بأعمدة المخطط الحقيقي (أنواع وافتراضيات فقط) — يبقى متزامنًا مع schema.ts تلقائيًا. */
function ddl(table: PgTable): string {
  const { name, columns } = getTableConfig(table);
  const cols = columns.map((c) => {
    let def = "";
    if (c.name === "id") def = " PRIMARY KEY DEFAULT gen_random_uuid()::text";
    else if (c.hasDefault && c.default !== undefined && typeof c.default !== "object") {
      def = ` DEFAULT ${typeof c.default === "string" ? `'${c.default.replaceAll("'", "''")}'` : String(c.default)}`;
    } else if (c.hasDefault && c.getSQLType().startsWith("timestamp")) def = " DEFAULT now()";
    else if (c.hasDefault && c.getSQLType() === "jsonb") def = " DEFAULT '[]'::jsonb";
    return `"${c.name}" ${c.getSQLType()}${def}`;
  });
  return `CREATE TABLE "${name}" (${cols.join(", ")})`;
}

async function agency(freeMode: string, socialMode = "approval"): Promise<Publisher> {
  await pool.query(`UPDATE publishers SET free_tweet_mode = $1, social_publish_mode = $2`, [freeMode, socialMode]);
  const [row] = await drizzle(pool).select().from(publishers);
  return row;
}

const tweet = (over: Partial<FreeTweetInput> = {}): FreeTweetInput => ({
  text: "تنظّم الوكالة رحلة إعلامية إلى وادي صبيا يوم الخميس",
  linkUrl: null,
  media: "none",
  mediaUrls: [],
  requestedAt: null,
  action: "submit",
  ...over,
});

(local ? describe : describe.skip)("agency free tweet — actual PostgreSQL", () => {
  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 2000 });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 4 });
    for (const t of [publishers, articles, socialPosts, socialPlatformAccounts, users]) {
      await pool.query(ddl(t));
    }
    holder.db = drizzle(pool);
  });
  beforeEach(async () => {
    await pool.query("TRUNCATE publishers, articles, social_posts, social_platform_accounts, users");
    await pool.query(
      `INSERT INTO publishers (id, user_id, agency_name, contact_person, phone_number, email)
       VALUES ('agency', 'owner', 'روافد الإعلام', 'أحمد', '05', 'a@example.test')`,
    );
    await pool.query(
      `INSERT INTO social_platform_accounts (id, platform, handle, status, connected_by_user_id)
       VALUES ('acct', 'x', 'sabqorg', 'connected', 'admin')`,
    );
    vi.clearAllMocks();
  });
  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin?.end();
  });

  it("is off by default for every agency, even when story tweets are open", async () => {
    const [row] = await drizzle(pool).select().from(publishers);
    expect(row.freeTweetMode).toBe("off");
    expect((await getAgencyFreeTweetStatus(row)).mode).toBe("off");
    await expect(saveAgencyFreeTweet(await agency("off", "direct"), "member-1", tweet())).rejects.toMatchObject({ status: 403 });
    expect((await pool.query("SELECT count(*)::int AS n FROM social_posts")).rows[0].n).toBe(0);
  });

  it("submits a tweet with no story for approval, tells Sabq with the tweet text, and edits stay one post", async () => {
    const pub = await agency("approval");
    const at = new Date(Date.now() + 3 * 3600_000);
    const first = await saveAgencyFreeTweet(pub, "member-1", tweet({ linkUrl: "https://example.com/trip", requestedAt: at }));
    expect(first.outcome).toBe("submitted");
    expect(first.post).toMatchObject({
      status: "draft",
      publisherId: "agency",
      articleId: null,
      textSource: "custom",
      linkUrl: "https://example.com/trip",
      scheduledAt: null,
    });
    expect(first.post.requestedAt?.getTime()).toBe(at.getTime());
    expect(portal.notifyAdmins).toHaveBeenCalledOnce();
    expect(portal.notifyAdmins.mock.calls[0][0]).toMatchObject({ title: "تغريدة مفردة من روافد الإعلام" });
    const whatsapp = editorAlerts.sendEditorWhatsAppNotice.mock.calls[0][0];
    expect(whatsapp).toContain("تغريدة مفردة");
    expect(whatsapp).toContain("وادي صبيا");

    const second = await saveAgencyFreeTweet(pub, "member-1", tweet({ text: "نص معدل", linkUrl: null }), first.post.id);
    expect(second.outcome).toBe("updated");
    expect(second.post).toMatchObject({ id: first.post.id, text: "نص معدل", linkUrl: null, requestedAt: null });
    expect(portal.notifyAdmins).toHaveBeenCalledOnce();
    expect((await pool.query("SELECT count(*)::int AS n FROM social_posts")).rows[0].n).toBe(1);

    const [row] = await listAgencySocialPosts(pub);
    expect(row).toMatchObject({ id: first.post.id, free: true, articleId: null, articleTitle: null });
  });

  it("follows its own mode, not the story tweets mode", async () => {
    await expect(saveAgencyFreeTweet(await agency("approval", "direct"), "m", tweet({ action: "publish_now" }))).rejects.toMatchObject({ status: 403 });
    await expect(saveAgencyFreeTweet(await agency("direct", "off"), "m", tweet())).rejects.toMatchObject({ status: 403 });

    const at = new Date(Date.now() + 3600_000);
    const res = await saveAgencyFreeTweet(await agency("direct", "off"), "member-1", tweet({ action: "schedule", requestedAt: at }));
    expect(res.outcome).toBe("scheduled");
    expect(res.post).toMatchObject({ status: "scheduled", articleId: null, publisherId: "agency" });
    expect(portal.notifyAdmins).not.toHaveBeenCalled();
  });

  it("refuses bad links, missing media and other agencies' tweets", async () => {
    const pub = await agency("approval");
    await expect(saveAgencyFreeTweet(pub, "m", tweet({ linkUrl: "javascript:alert(1)" }))).rejects.toMatchObject({ status: 400 });
    await expect(saveAgencyFreeTweet(pub, "m", tweet({ linkUrl: "not a link" }))).rejects.toMatchObject({ status: 400 });
    await expect(saveAgencyFreeTweet(pub, "m", tweet({ media: "images", mediaUrls: [] }))).rejects.toMatchObject({ status: 400 });

    await pool.query(
      `INSERT INTO social_posts (id, text, status, created_by_user_id, account_id, publisher_id)
       VALUES ('other', 'تغريدة وكالة أخرى', 'draft', 'x', 'acct', 'someone-else')`,
    );
    await expect(saveAgencyFreeTweet(pub, "m", tweet(), "other")).rejects.toMatchObject({ status: 409 });
    await expect(getAgencyFreeTweetStatus(pub, "other")).rejects.toMatchObject({ status: 404 });
  });

  it("lets the agency withdraw a pending tweet, after which it can no longer be edited", async () => {
    const pub = await agency("approval");
    const { post } = await saveAgencyFreeTweet(pub, "member-1", tweet());
    await withdrawAgencySocialPost(pub, "member-1", post.id);
    const [row] = await listAgencySocialPosts(pub);
    expect(row).toMatchObject({ status: "canceled", withdrawn: true, free: true });
    await expect(saveAgencyFreeTweet(pub, "member-1", tweet(), post.id)).rejects.toMatchObject({ status: 409 });
  });

  it("never rewrites a tweet Sabq already scheduled, even if the agency edit raced the approval", async () => {
    const pub = await agency("approval");
    const { post } = await saveAgencyFreeTweet(pub, "member-1", tweet());
    // سبق جدولها بعد أن قرأتها الوكالة: التحديث المقيّد بـ draft/failed يرفض دون أن يكتب شيئًا
    await pool.query(`UPDATE social_posts SET status = 'scheduled' WHERE id = $1`, [post.id]);
    await expect(updateEditablePost(post.id, { text: "نص الوكالة الجديد" }, ["draft", "failed"])).rejects.toMatchObject({ status: 409 });
    const { rows } = await pool.query(`SELECT text, status FROM social_posts WHERE id = $1`, [post.id]);
    expect(rows[0]).toEqual({ text: tweet().text, status: "scheduled" });
  });
});
