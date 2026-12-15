import { randomUUID } from "node:crypto";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// قائمة «موادي» في لوحة الوكالة: socialPostLive يخفي زر «نشر اجتماعي» عن خبر له
// تغريدة منشورة أو مجدولة (نفس حالة live التي يرفض عندها الخادم أي طلب جديد).
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../server/db", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("../../server/services/publisherInsightsService", () => ({
  withUsualComparison: async (rows: unknown[]) => rows.map((row) => ({ ...(row as object), vsUsual: null })),
  getArticlePlacements: async () => new Map(),
  getPublisherBenchmark: async () => null,
}));

import { articles, categories, socialPosts, users, type Publisher } from "@shared/schema";
import { getPortalArticles } from "../../server/services/publisherPortalService";

const url = process.env.EDITORIAL_LIST_TEST_DATABASE_URL ?? process.env.SESSION_REVOCATION_TEST_URL;
const local = url && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(url).hostname);
const schema = `test_portal_social_${randomUUID().replaceAll("-", "")}`;
let admin: pg.Pool;
let pool: pg.Pool;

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

(local ? describe : describe.skip)("publisher portal articles — social button state, actual PostgreSQL", () => {
  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 2000 });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 4 });
    for (const t of [articles, categories, socialPosts, users]) await pool.query(ddl(t));
    holder.db = drizzle(pool);
    await pool.query(
      `INSERT INTO articles (id, title, slug, content, publisher_id, status, published_at) VALUES
        ('tweeted', 'غُرّد', 'tweeted', 'c', 'agency', 'published', now() - interval '2 hours'),
        ('scheduled', 'مجدول', 'scheduled', 'c', 'agency', 'published', now() - interval '2 hours'),
        ('pending', 'بانتظار المكتب', 'pending', 'c', 'agency', 'published', now() - interval '2 hours'),
        ('rejected', 'اعتذر المكتب', 'rejected', 'c', 'agency', 'published', now() - interval '2 hours'),
        ('fresh', 'بلا تغريدة', 'fresh', 'c', 'agency', 'published', now() - interval '2 hours'),
        ('other', 'وكالة أخرى', 'other', 'c', 'other-agency', 'published', now() - interval '2 hours')`,
    );
    // تغريدة منشورة لخبر الوكالة قد ينشرها مكتب سبق نفسه (publisher_id فارغ): تُغلق الطلب أيضًا.
    await pool.query(
      `INSERT INTO social_posts (id, article_id, platform, text, text_source, status, publisher_id) VALUES
        ('p1', 'tweeted', 'x', 't', 'custom', 'published', NULL),
        ('p2', 'scheduled', 'x', 't', 'custom', 'scheduled', 'agency'),
        ('p3', 'pending', 'x', 't', 'custom', 'draft', 'agency'),
        ('p4', 'rejected', 'x', 't', 'custom', 'canceled', 'agency'),
        ('p5', 'other', 'x', 't', 'custom', 'published', 'other-agency')`,
    );
  });
  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin?.end();
  });

  it("flags only stories with a published or scheduled tweet", async () => {
    const { articles: list } = await getPortalArticles({ id: "agency" } as Publisher, { limit: 50 });
    const flags = Object.fromEntries(list.map((a) => [a.id, a.socialPostLive]));
    expect(flags).toEqual({
      tweeted: true,
      scheduled: true,
      pending: false,
      rejected: false,
      fresh: false,
    });
  });
});
