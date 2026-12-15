import express from "express";
import type { Server } from "node:http";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { memoryCache } from "../../server/memoryCache";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../server/db", () => ({ get db() { return holder.db; } }));
import routes from "../../server/routes/advertiserPayments";
import { getArticleBySlugRead } from "../../server/services/articleStorageReads";

const url = process.env.SESSION_REVOCATION_TEST_URL;
const local = url && ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
describe.skipIf(!local)("public SEO projections on isolated PostgreSQL", () => {
  let pool: pg.Pool;
  let server: Server;
  let endpoint: string;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url, max: 1, options: "-c search_path=pg_temp" });
    holder.db = drizzle(pool);
    await pool.query(`
      CREATE TEMP TABLE advertiser_packages (id text, name_ar text, price_halalas int,
        impressions int, bonus_impressions int, sort_order int, is_active boolean, private_notes text);
      CREATE TEMP TABLE articles (id text, slug text, english_slug text, category_id text, author_id text,
        reporter_id text, publisher_id text, status text);
      CREATE TEMP TABLE categories (id text, name_ar text, name_en text, slug text, english_slug text, color text,
        icon text, description text, status text, display_order int, is_ifox_category boolean);
      CREATE TEMP TABLE users (id text, first_name text, last_name text, profile_image_url text, bio text, gender text);
      CREATE TEMP TABLE staff (id text, user_id text, name_ar text, slug text, profile_image text, is_verified boolean, bio_ar text);
      CREATE TEMP TABLE publishers (id text, agency_name text, agency_name_en text, logo_url text);
      CREATE TEMP TABLE comments (article_id text);
      CREATE TEMP TABLE bookmarks (article_id text, user_id text);
      CREATE TEMP TABLE reactions (article_id text, user_id text);
      INSERT INTO articles (id,slug,english_slug,category_id,status) VALUES ('a','خبر','story','c','published');
      INSERT INTO categories (id,slug,english_slug) VALUES ('c','محليات','CWtMvGT');
    `);
    const app = express();
    // جلسة معلن مصطنعة: الباقات وأسعارها للمعلن المسجل دخوله فقط (2026-12-15).
    app.use((req, _res, next) => {
      const id = req.header("x-test-advertiser");
      (req as unknown as { session: { advertiserId?: string } }).session = id ? { advertiserId: id } : {};
      next();
    });
    app.use("/api/advertiser-payments", routes);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("missing local server");
    endpoint = `http://127.0.0.1:${address.port}/api/advertiser-payments/public-packages`;
  });
  afterAll(async () => {
    server?.close();
    await pool?.end();
  });
  const signedIn = { headers: { "x-test-advertiser": "adv-1" } };
  it("hides packages and prices from visitors who are not signed in", async () => {
    await pool.query(`INSERT INTO advertiser_packages VALUES ('z','مخفية',9900,1,0,1,true,'private')`);
    const response = await fetch(endpoint);
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(JSON.stringify(await response.json())).not.toContain("9900");
    await pool.query("DELETE FROM advertiser_packages WHERE id = 'z'");
  });
  it("does not seed a missing catalogue on a signed-in GET", async () => {
    memoryCache.delete("advertiser:public-packages:v1");
    const response = await fetch(endpoint, signedIn);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ data: [] });
    expect((await pool.query("SELECT * FROM advertiser_packages")).rowCount).toBe(0);
  });
  it("returns only active offers and their public fields", async () => {
    await pool.query(`INSERT INTO advertiser_packages VALUES
      ('a','نشطة',12000,4500,500,2,true,'private'),
      ('b','معطلة',100,1,0,1,false,'private')`);
    memoryCache.delete("advertiser:public-packages:v1");
    expect(await (await fetch(endpoint, signedIn)).json()).toEqual({ data: [
      { nameAr: "نشطة", priceHalalas: 12000, impressions: 4500, bonusImpressions: 500 },
    ] });
  });
  it("returns the canonical section token through either article slug", async () => {
    for (const slug of ["story", "خبر"]) {
      const article = await getArticleBySlugRead(slug);
      expect(article?.category).toMatchObject({ slug: "محليات", englishSlug: "CWtMvGT" });
    }
    expect(await getArticleBySlugRead("missing")).toBeUndefined();
  });
});
