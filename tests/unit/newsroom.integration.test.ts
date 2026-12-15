import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { userInfo } from "node:os";
import { Pool } from "pg";

// Share CI's temporary Unix socket only. Never discover a database URL.
const socket = process.env.GUIDE_TEST_SOCKET;
const local = !!socket && /^\/tmp\/mueen-int\.[A-Za-z0-9]+$/.test(socket);
let pool: Pool;
let news: typeof import("../../server/services/newsroom/news");
vi.mock("../../server/db", async () => {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  return { db: drizzle(pool) };
});

describe.skipIf(!local)("newsroom against isolated PostgreSQL", () => {
  beforeAll(async () => {
    const schema = "newsroom_" + process.pid + "_" + Date.now();
    pool = new Pool({ host: socket, port: 56478, user: userInfo().username, database: "postgres",
      ssl: false, options: "-c timezone=UTC -c search_path=" + schema });
    await pool.query("CREATE SCHEMA " + schema);
    await pool.query(
      "CREATE TABLE users(id text, first_name text, last_name text, first_name_en text, last_name_en text, deleted_at timestamp);" +
      "INSERT INTO users(id, first_name) VALUES ('wire', 'واس'), ('editor', 'محرر');" +
      "CREATE TABLE categories(id text, slug text, english_slug text, name text, name_ar text, name_en text, status text, is_ifox_category boolean, display_order int);" +
      "CREATE TABLE articles(id text primary key, slug text, english_slug text, title text, excerpt text, content text, image_url text, news_type text, article_type text default 'news'," +
      "status text default 'published', published_at timestamp default now() - interval '1 hour', updated_at timestamp, " +
      "category_id text, author_id text, reporter_id text, is_paid boolean, is_publisher_content boolean, is_publisher_news boolean, " +
      "publisher_id text, source text default 'manual', seo_metadata jsonb);" +
      "INSERT INTO articles(id, slug, title, author_id, is_paid, status) VALUES " +
      "('ok','ok','تعادل الأهلي','editor',false,'published'), ('paid','paid','خبر مدفوع','editor',true,'published')," +
      "('wire','wire','تغطية وكالة','wire',false,'published'), ('old','old','مسحوب','editor',false,'archived');" +
      "INSERT INTO articles(id, slug, title, published_at) VALUES ('future','future','مجدول',now()+interval '1 day');" +
      "INSERT INTO articles(id, slug, title, article_type) VALUES ('column','column','رأي','opinion');"
    );
    for (const prefix of ["en", "ur"]) {
      await pool.query("CREATE TABLE " + prefix + "_categories (LIKE categories);" +
        "CREATE TABLE " + prefix + "_articles (LIKE articles INCLUDING DEFAULTS);" +
        "INSERT INTO " + prefix + "_articles(id, slug, title, seo_metadata) " +
        "SELECT id, slug, title, jsonb_build_object('sourceArticleId', id) FROM articles;" +
        "INSERT INTO " + prefix + "_articles(id,slug,title,seo_metadata) VALUES ('missing','missing','Missing',jsonb_build_object('sourceArticleId','unknown'));");
    }
    news = await import("../../server/services/newsroom/news");
  });
  afterAll(async () => { await pool?.end(); });

  it("lists visible Arabic sections alongside active sections without hidden or iFox entries", async () => {
    await pool.query("INSERT INTO categories(slug, name_ar, status, is_ifox_category, display_order) VALUES " +
      "('saudi','محليات','visible',false,4), ('sport','رياضة','active',false,3)," +
      "('hidden','خاص','hidden',false,2), ('ifox','فوكس','visible',true,1)");
    expect(await news.listSections({ lang: "ar" })).toMatchObject([
      { slug: "saudi", name: "محليات" }, { slug: "sport", name: "رياضة" },
    ]);
  });

  it("checks the Arabic original for every translation at read time", async () => {
    const languages = ["ar", "en", "ur"] as const;
    for (const lang of languages) {
      expect((await news.listNews({ lang, limit: 20 })).map(row => row.slug), lang).toEqual(["ok"]);
      expect((await news.listNews({ lang, limit: 2, q: "الأهلي" }))[0].slug).toBe("ok");
      expect(await news.getArticle({ lang, slug: "ok" })).not.toHaveProperty("body");
    }
    await pool.query("UPDATE articles SET status = 'archived' WHERE id = 'ok'");
    for (const lang of languages) {
      expect(await news.getArticle({ lang, slug: "ok" })).toBeNull();
      expect(await news.listNews({ lang, limit: 20 })).toEqual([]);
    }
  });
});
