import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  db: null as ReturnType<typeof drizzle> | null,
  fetchPublicImage: vi.fn(),
  upload: vi.fn(),
}));

vi.mock("../../server/db", () => ({ get db() { return state.db; } }));
vi.mock("../../server/utils/publicImageFetch", () => ({
  fetchPublicImage: state.fetchPublicImage,
}));
vi.mock("../../server/services/newsImageStorageService", () => ({
  newsImageStorageService: { upload: state.upload },
}));

import { processRelocationQueue, relocateRecentArticleImages } from "../../server/services/imageRelocationService";

const url = process.env.SESSION_REVOCATION_TEST_URL;
const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
if (url && !localHosts.has(new URL(url).hostname)) throw new Error("Local database only");
const suite = url ? describe : describe.skip;

const X_COVER = "https://pbs.twimg.com/media/video-cover.jpg?format=jpg&name=large";
const OTHER_COVER = "https://cdn.example.com/unrelated-cover.jpg";
const R2_COVER = "https://media.sabq.org/news/video-cover.webp";
const CF_COVER = "https://imagedelivery.net/abc12345/image12345678/public";

let client: pg.Client;

async function insertArticle(values: {
  id: string;
  status?: string;
  publishedAt?: Date;
  imageUrl?: string | null;
  videoThumbnailUrl?: string | null;
  liteOptimizedImageUrl?: string | null;
  isVideoTemplate?: boolean;
}) {
  await client.query(
    `INSERT INTO articles
      (id, status, published_at, image_url, video_thumbnail_url, lite_optimized_image_url, is_video_template)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      values.id,
      values.status ?? "published",
      (values.publishedAt ?? new Date()).toISOString(),
      values.imageUrl === undefined ? X_COVER : values.imageUrl,
      values.videoThumbnailUrl ?? null,
      values.liteOptimizedImageUrl ?? null,
      values.isVideoTemplate ?? true,
    ],
  );
}

async function article(id: string) {
  const result = await client.query(
    `SELECT id, image_url, video_thumbnail_url, lite_optimized_image_url
       FROM articles WHERE id = $1`,
    [id],
  );
  return result.rows[0];
}

suite("X video-cover relocation — real PostgreSQL, temporary tables only", () => {
  beforeAll(async () => {
    client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2_000 });
    await client.connect();
  });

  beforeEach(async () => {
    state.db = drizzle(client);
    state.fetchPublicImage.mockReset();
    state.fetchPublicImage.mockResolvedValue({
      buffer: Buffer.from("synthetic-image"),
      mimeType: "image/jpeg",
      finalUrl: X_COVER,
    });
    state.upload.mockReset();
    state.upload.mockResolvedValue({ success: true, deliveryUrl: R2_COVER, provider: "r2" });

    await client.query("BEGIN");
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    await client.query("SET LOCAL search_path = pg_temp");
    await client.query(`CREATE TEMP TABLE articles (
      id text PRIMARY KEY,
      status text NOT NULL,
      published_at timestamp,
      image_url text,
      video_thumbnail_url text,
      lite_optimized_image_url text,
      is_video_template boolean DEFAULT false
    ) ON COMMIT DROP`);
    await client.query(`CREATE TEMP TABLE article_edit_locks (
      article_id text NOT NULL,
      expires_at timestamp NOT NULL
    ) ON COMMIT DROP`);
    await client.query(`CREATE TEMP TABLE image_migrations (
      id serial PRIMARY KEY,
      old_url text NOT NULL UNIQUE,
      new_url text,
      cloudflare_id text,
      status text NOT NULL DEFAULT 'pending',
      articles_updated integer DEFAULT 0,
      file_size integer,
      error text,
      created_at timestamp DEFAULT now(),
      completed_at timestamp
    ) ON COMMIT DROP`);
  });

  afterEach(async () => { vi.unstubAllGlobals(); await client.query("ROLLBACK"); });
  afterAll(async () => { await client?.end(); });

  it("relocates a recent published video cover and all matching article URLs", async () => {
    await insertArticle({
      id: "matching",
      imageUrl: X_COVER,
      videoThumbnailUrl: X_COVER,
      liteOptimizedImageUrl: X_COVER,
    });

    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 1, failed: 0 });
    expect(await article("matching")).toMatchObject({
      image_url: R2_COVER,
      video_thumbnail_url: R2_COVER,
      lite_optimized_image_url: R2_COVER,
    });
    expect(state.fetchPublicImage).toHaveBeenCalledWith(X_COVER);
    expect(state.upload).toHaveBeenCalledWith(expect.objectContaining({
      forceR2: true,
      purpose: "article-relocated",
      mimeType: "image/jpeg",
    }));
    expect((await client.query(`SELECT old_url, new_url, status FROM image_migrations`)).rows).toEqual([{
      old_url: X_COVER,
      new_url: R2_COVER,
      status: "completed",
    }]);
  });

  it("keeps the X source on upload failure and handles an absent article hero", async () => {
    await insertArticle({ id: "no-hero", imageUrl: null, videoThumbnailUrl: X_COVER });
    state.upload.mockResolvedValueOnce({ success: false, error: "R2 unavailable" });
    await expect(relocateRecentArticleImages(1)).resolves.toEqual({ swapped: 0, failed: 1 });
    expect(await article("no-hero")).toMatchObject({ image_url: null, video_thumbnail_url: X_COVER });
    await client.query(`UPDATE image_migrations SET completed_at = now() - interval '7 hours' WHERE old_url = $1`, [X_COVER]);
    await expect(relocateRecentArticleImages(1)).resolves.toEqual({ swapped: 1, failed: 0 });
    expect(await article("no-hero")).toMatchObject({ image_url: null, video_thumbnail_url: R2_COVER });
  });

  it("preserves an unrelated video cover URL", async () => {
    await insertArticle({
      id: "unrelated",
      imageUrl: X_COVER,
      videoThumbnailUrl: OTHER_COVER,
      liteOptimizedImageUrl: X_COVER,
    });

    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 1, failed: 0 });
    expect(await article("unrelated")).toMatchObject({
      image_url: R2_COVER,
      video_thumbnail_url: OTHER_COVER,
      lite_optimized_image_url: R2_COVER,
    });
  });

  it("uses an X video thumbnail while preserving an unrelated hero image", async () => {
    await insertArticle({
      id: "thumbnail-cover",
      imageUrl: OTHER_COVER,
      videoThumbnailUrl: X_COVER,
      liteOptimizedImageUrl: X_COVER,
    });

    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 1, failed: 0 });
    expect(await article("thumbnail-cover")).toMatchObject({
      image_url: OTHER_COVER,
      video_thumbnail_url: R2_COVER,
      lite_optimized_image_url: R2_COVER,
    });
  });

  it("keeps the existing Cloudflare Images relocation path working without network access", async () => {
    await insertArticle({ id: "cloudflare", imageUrl: CF_COVER.replace("/public", "/large"), isVideoTemplate: false });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => "image/jpeg" },
      arrayBuffer: async () => Buffer.from("synthetic-cloudflare-image"),
    }));

    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 1, failed: 0 });
    expect((await article("cloudflare")).image_url).toBe(R2_COVER);
    expect(state.fetchPublicImage).not.toHaveBeenCalled();
  });

  it("skips drafts, old articles, and non-video articles", async () => {
    await insertArticle({ id: "draft", status: "draft" });
    await insertArticle({ id: "old", publishedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000) });
    await insertArticle({ id: "image-only", isVideoTemplate: false });

    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 0, failed: 0 });
    expect(state.fetchPublicImage).not.toHaveBeenCalled();
    for (const id of ["draft", "old", "image-only"]) expect((await article(id)).image_url).toBe(X_COVER);
  });

  it("does not swap a row locked or changed while upload is in flight", async () => {
    await insertArticle({ id: "locked" });
    await client.query(`INSERT INTO article_edit_locks(article_id, expires_at) VALUES ('locked', now() + interval '10 minutes')`);
    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 0, failed: 0 });
    expect((await article("locked")).image_url).toBe(X_COVER);

    await client.query(`DELETE FROM article_edit_locks WHERE article_id = 'locked'`);
    state.upload.mockImplementationOnce(async () => {
      await client.query(`UPDATE articles SET image_url = $1 WHERE id = 'locked'`, [OTHER_COVER]);
      return { success: true, deliveryUrl: R2_COVER, provider: "r2" };
    });
    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 0, failed: 0 });
    expect((await article("locked")).image_url).toBe(OTHER_COVER);
  });

  it("rechecks the video cover and edit lock after downloading", async () => {
    await insertArticle({ id: "changed", videoThumbnailUrl: X_COVER });
    state.upload.mockImplementationOnce(async () => {
      await client.query("UPDATE articles SET video_thumbnail_url = $1 WHERE id = 'changed'", [OTHER_COVER]);
      return { success: true, deliveryUrl: R2_COVER };
    });
    await expect(relocateRecentArticleImages(1)).resolves.toEqual({ swapped: 0, failed: 0 });
    expect((await article("changed")).video_thumbnail_url).toBe(OTHER_COVER);
    await insertArticle({ id: "editing", imageUrl: X_COVER.replace("video-cover", "editing") });
    state.upload.mockImplementationOnce(async () => {
      await client.query("INSERT INTO article_edit_locks VALUES ('editing', now() + interval '1 hour')");
      return { success: true, deliveryUrl: R2_COVER };
    });
    await relocateRecentArticleImages(2);
    expect((await article("editing")).image_url).toBe(X_COVER.replace("video-cover", "editing"));
  });

  it("records X fetch failures without changing the article, and reuses a completed migration", async () => {
    await insertArticle({ id: "failure" });
    state.fetchPublicImage.mockRejectedValueOnce(new Error("X unavailable"));
    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 0, failed: 1 });
    expect((await article("failure")).image_url).toBe(X_COVER);
    expect((await client.query(`SELECT status, error FROM image_migrations WHERE old_url = $1`, [X_COVER])).rows[0])
      .toMatchObject({ status: "failed", error: "X unavailable" });

    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 0, failed: 0 });
    expect(state.fetchPublicImage).toHaveBeenCalledTimes(1);
    await client.query(`UPDATE image_migrations SET completed_at = now() - interval '7 hours' WHERE old_url = $1`, [X_COVER]);
    await expect(processRelocationQueue(10)).resolves.toEqual({ done: 0, failed: 0 });
    state.fetchPublicImage.mockResolvedValueOnce({ buffer: Buffer.from("synthetic-image"), mimeType: "image/jpeg", finalUrl: X_COVER });
    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 1, failed: 0 });
    const uploadsAfterRecovery = state.upload.mock.calls.length;
    await insertArticle({ id: "reuse" });
    await expect(relocateRecentArticleImages(10)).resolves.toEqual({ swapped: 1, failed: 0 });
    expect(state.upload).toHaveBeenCalledTimes(uploadsAfterRecovery);
    expect((await article("reuse")).image_url).toBe(R2_COVER);
  });

  it("ignores X rows in the manual relocation queue instead of marking them failed", async () => {
    await client.query(`INSERT INTO image_migrations(old_url, status) VALUES ($1, 'pending')`, [X_COVER]);
    await expect(processRelocationQueue(10)).resolves.toEqual({ done: 0, failed: 0 });
    expect((await client.query(`SELECT status FROM image_migrations WHERE old_url = $1`, [X_COVER])).rows[0].status).toBe("pending");
    expect(state.fetchPublicImage).not.toHaveBeenCalled();
    expect(state.upload).not.toHaveBeenCalled();
  });
});
