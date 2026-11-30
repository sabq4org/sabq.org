// ترجمة الأوردو على PostgreSQL محلي: الزر والدورة الآلية يكتبان ur_articles فعلاً،
// والنموذج مستبدل بردود ثابتة. UR_TRANSLATION_TEST_URL يجب أن يكون localhost.
// المخطط يبقى بعد التشغيل (نفس أسلوب بقية *.integration.test.ts) ولا يُحذف شيء.
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig, PgDialect, type PgTable } from "drizzle-orm/pg-core";
import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { articles, categories, enArticles, enCategories, urArticles, urCategories, users } from "@shared/schema";

const state = vi.hoisted(() => ({ db: null as any, calls: [] as string[] }));

vi.mock("../../server/db", () => ({ get db() { return state.db; } }));
vi.mock("../../server/rbac", () => ({
  logActivity: vi.fn().mockResolvedValue(undefined),
  requireAuth: (req: any, _res: any, next: any) => { req.user = { id: "editor-1" }; next(); },
  requirePermission: () => (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../server/storage", () => ({ storage: { getSystemSetting: vi.fn().mockResolvedValue(null) } }));
vi.mock("../../server/memoryCache", () => ({ memoryCache: { invalidatePattern: vi.fn(), delete: vi.fn() }, CACHE_TTL: {} }));
vi.mock("../../server/indexNow", () => ({ notifySearchEngines: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../server/services/sitemapCacheService", () => ({ invalidateSitemapXmlCache: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../server/services/contentInvalidation", () => ({
  invalidatePublishedContent: vi.fn(),
  invalidateArticleWrite: vi.fn(),
}));
vi.mock("../../server/services/cloudflarePurge", () => ({
  purgeUrls: vi.fn().mockResolvedValue({ ok: true }),
  purgeArticle: vi.fn().mockResolvedValue({ ok: true }),
  purgeBreakingNews: vi.fn().mockResolvedValue({ ok: true }),
  purgeHomepage: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("../../server/ai/gateway", () => ({
  aiGateway: {
    complete: vi.fn(async (req: any) => {
      state.calls.push(req.feature);
      if (req.feature === "en-auto-translate-select") {
        return {
          content: JSON.stringify({ items: [
            { id: "ar-cabinet", score: 9, reason: "national decision" },
            { id: "ar-rain", score: 2, reason: "local weather" },
          ] }),
          provider: "test", modelId: "test", truncated: false,
        };
      }
      if (req.feature === "en-translate") {
        return {
          content: JSON.stringify({ title: "Saudi Cabinet Approves New Investment Law", content: "<p>The cabinet approved it.</p>", excerpt: "Approved." }),
          provider: "test", modelId: "test", truncated: false,
        };
      }
      const prompt = String(req.messages?.[1]?.content || "");
      const title = prompt.includes("مجلس الوزراء")
        ? "سعودی کابینہ نے نئے سرمایہ کاری قانون کی منظوری دے دی"
        : "ولی عہد نے ریاض میں پاکستانی وزیر اعظم کا استقبال کیا";
      return {
        content: "```json\n" + JSON.stringify({ title, subtitle: null, content: "<p>ریاض میں ملاقات ہوئی۔</p>", excerpt: "مختصر خبر۔", seoKeywords: ["سعودی عرب"] }) + "\n```",
        provider: "anthropic", modelId: "claude-sonnet-5-5", truncated: false,
      };
    }),
  },
}));

import translationsRouter from "../../server/routes/articleTranslations";
import { translateArticleToUrdu, UrTranslationError } from "../../server/services/urArticleTranslationService";
import { runEnAutoTranslate } from "../../server/services/enAutoTranslateService";

const url = process.env.UR_TRANSLATION_TEST_URL;
if (url && !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
  throw new Error("Local database only");
}

const dialect = new PgDialect();
function ddlFor(table: PgTable): string {
  const config = getTableConfig(table);
  const columns = config.columns.map((col) => {
    let def = "";
    if (col.hasDefault && col.default !== undefined) {
      const value = col.default as any;
      if (value && typeof value === "object" && "queryChunks" in value) def = ` DEFAULT ${dialect.sqlToQuery(value).sql}`;
      else if (typeof value === "string") def = ` DEFAULT '${value.replace(/'/g, "''")}'`;
      else if (typeof value === "number" || typeof value === "boolean") def = ` DEFAULT ${value}`;
      else if (col.getSQLType() === "jsonb") def = ` DEFAULT '${JSON.stringify(value)}'::jsonb`;
    }
    return `"${col.name}" ${col.getSQLType()}${col.primary ? " PRIMARY KEY" : ""}${def}`;
  });
  return `CREATE TABLE "${config.name}" (${columns.join(", ")})`;
}

describe.skipIf(!url)("Urdu translation against PostgreSQL", () => {
  let pool: Pool;
  let base = "";
  const server = createServer();

  beforeAll(async () => {
    const schema = `ur_translation_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const admin = new Pool({ connectionString: url, max: 1 });
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
    } finally {
      await admin.end();
    }
    pool = new Pool({ connectionString: url, options: `-c search_path=${schema} -c timezone=UTC`, max: 4 });
    for (const table of [users, categories, articles, enCategories, enArticles, urCategories, urArticles]) {
      await pool.query(ddlFor(table));
    }
    await pool.query(`CREATE UNIQUE INDEX ur_articles_slug_key ON ur_articles (slug)`);
    state.db = drizzle(pool);

    await pool.query(`INSERT INTO users (id, email, status, first_name) VALUES ('sabq', 'admin@sabq.org', 'active', 'سبق')`);
    await pool.query(`INSERT INTO categories (id, name_ar, slug, english_slug, status) VALUES
      ('c-econ', 'اقتصاد', 'economy', 'economy', 'active'),
      ('c-local', 'محليات', 'local', 'local', 'active')`);
    await pool.query(`INSERT INTO ur_categories (id, name, slug, status, type) VALUES ('u-econ', 'معیشت', 'economy', 'active', 'regular')`);
    await pool.query(`INSERT INTO articles (id, title, slug, english_slug, content, status, article_type, news_type, category_id, author_id, published_at) VALUES
      ('ar-visit', 'ولي العهد يستقبل رئيس وزراء باكستان', 'ar-visit', 'visit01', '<p>استقبل</p>', 'published', 'news', 'regular', 'c-local', 'sabq', now() - interval '30 minutes'),
      ('ar-cabinet', 'مجلس الوزراء يوافق على نظام الاستثمار', 'ar-cabinet', 'cabin01', '<p>وافق</p>', 'published', 'news', 'regular', 'c-econ', 'sabq', now() - interval '40 minutes'),
      ('ar-rain', 'أمطار على الرياض', 'ar-rain', 'rain001', '<p>أمطار</p>', 'published', 'news', 'regular', 'c-local', 'sabq', now() - interval '50 minutes'),
      ('ar-draft', 'مسودة', 'ar-draft', 'draft01', '<p>مسودة</p>', 'draft', 'news', 'regular', NULL, 'sabq', NULL)`);

    const app = express();
    app.use(express.json());
    app.use(translationsRouter);
    server.on("request", app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool?.end();
  });

  it("button: translates a published story into an Urdu row linked to the Arabic source", async () => {
    const res = await fetch(`${base}/api/admin/articles/ar-visit/translate-to-urdu`, { method: "POST" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.url).toBe("/ur/article/visit01");

    const { rows } = await pool.query(`SELECT * FROM ur_articles WHERE id = $1`, [body.urArticleId]);
    const row = rows[0];
    expect(row.title).toBe("ولی عہد نے ریاض میں پاکستانی وزیر اعظم کا استقبال کیا");
    expect(row.slug).toBe("ولی-عہد-نے-ریاض-میں-پاکستانی-وزیر-اعظم-کا-استقبال-کیا");
    expect(row.english_slug).toBe("visit01");
    expect(row.status).toBe("published");
    expect(row.published_at).not.toBeNull();
    expect(row.author_id).toBe("sabq");
    expect(row.category_id).toBeNull(); // no Urdu "local" section yet
    expect(row.seo_metadata.sourceArticleId).toBe("ar-visit");
    expect(row.seo_metadata.trigger).toBe("manual");
    expect(row.seo.keywords).toEqual(["سعودی عرب"]);

    // إبطال الكاش محصور في هذا الخبر، لا مسح شامل لكل الأخبار.
    const { invalidatePublishedContent } = await import("../../server/services/contentInvalidation");
    const call = (invalidatePublishedContent as any).mock.calls.at(-1)[0];
    expect(call.reason).toBe("ur-translate");
    expect(call.articleTokens).toEqual(expect.arrayContaining([body.urArticleId, "ar-visit", "visit01"]));
  });

  it("button: a second Urdu translation of the same story is refused with 409", async () => {
    const res = await fetch(`${base}/api/admin/articles/ar-visit/translate-to-urdu`, { method: "POST" });
    expect(res.status).toBe(409);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ur_articles WHERE seo_metadata->>'sourceArticleId' = 'ar-visit'`);
    expect(rows[0].n).toBe(1);
  });

  it("refuses an unpublished Arabic story", async () => {
    await expect(translateArticleToUrdu({ articleId: "ar-draft", actorUserId: "sabq" }))
      .rejects.toMatchObject({ code: "NOT_PUBLISHED" } satisfies Partial<UrTranslationError>);
  });

  it("dialog status: shows the Urdu edition with its reader link and no English yet", async () => {
    const res = await fetch(`${base}/api/admin/articles/ar-visit/translations`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.en).toBeNull();
    expect(body.ur).toMatchObject({ status: "published", url: "/ur/article/visit01" });
  });

  it("auto cycle: the story picked for English is translated to Urdu in the same run", async () => {
    state.calls.length = 0;
    const result = await runEnAutoTranslate();
    expect(result.status).toBe("done");
    expect(result.translated.map((t) => t.articleId)).toEqual(["ar-cabinet"]);
    expect(result.translatedUr.map((t) => t.articleId)).toEqual(["ar-cabinet"]);
    expect(state.calls.filter((f) => f === "en-auto-translate-select")).toHaveLength(1);

    const { rows } = await pool.query(`SELECT title, category_id, status, seo_metadata FROM ur_articles WHERE seo_metadata->>'sourceArticleId' = 'ar-cabinet'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].category_id).toBe("u-econ");
    expect(rows[0].status).toBe("published");
    expect(rows[0].seo_metadata.trigger).toBe("auto");
    const rain = await pool.query(`SELECT count(*)::int AS n FROM ur_articles WHERE seo_metadata->>'sourceArticleId' = 'ar-rain'`);
    expect(rain.rows[0].n).toBe(0);
  });

  it("auto cycle: UR_AUTO_TRANSLATE=off keeps English and skips Urdu", async () => {
    await pool.query(`INSERT INTO articles (id, title, slug, english_slug, content, status, article_type, news_type, category_id, author_id, published_at) VALUES
      ('ar-cabinet2', 'مجلس الوزراء يقر تنظيمًا جديدًا', 'ar-cabinet2', 'cabin02', '<p>أقر</p>', 'published', 'news', 'regular', 'c-econ', 'sabq', now() - interval '35 minutes')`);
    const { aiGateway } = await import("../../server/ai/gateway");
    (aiGateway.complete as any).mockImplementationOnce(async () => ({
      content: JSON.stringify({ items: [{ id: "ar-cabinet2", score: 9, reason: "national" }, { id: "ar-rain", score: 1, reason: "local" }] }),
      provider: "test", modelId: "test", truncated: false,
    }));
    process.env.UR_AUTO_TRANSLATE = "off";
    try {
      const result = await runEnAutoTranslate();
      expect(result.translated.map((t) => t.articleId)).toEqual(["ar-cabinet2"]);
      expect(result.translatedUr).toEqual([]);
    } finally {
      delete process.env.UR_AUTO_TRANSLATE;
    }
  });

  it("auto cycle: a story whose Urdu leg was skipped earlier is completed in the next run", async () => {
    // ar-cabinet2 has an auto English row from the previous test and no Urdu row.
    const result = await runEnAutoTranslate();
    expect(result.translated).toEqual([]);
    expect(result.translatedUr.map((t) => t.articleId)).toEqual(["ar-cabinet2"]);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ur_articles WHERE seo_metadata->>'sourceArticleId' = 'ar-cabinet2'`);
    expect(rows[0].n).toBe(1);

    // Nothing is left to complete, so a further run translates nothing.
    const again = await runEnAutoTranslate();
    expect(again.translatedUr).toEqual([]);
  });
});
