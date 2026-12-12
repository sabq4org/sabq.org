import { PgDialect } from "drizzle-orm/pg-core";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  roles: vi.fn(),
  audit: vi.fn(),
  report: vi.fn(),
  duplicates: vi.fn(),
  personalAuth: vi.fn(),
  create: vi.fn(),
  get: vi.fn(),
  history: vi.fn(),
  update: vi.fn(),
  ready: vi.fn(),
  publish: vi.fn(),
  getOperation: vi.fn(),
  schedule: vi.fn(),
  reschedule: vi.fn(),
  unschedule: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
  visibility: vi.fn(),
  verdict: vi.fn(),
  regenerate: vi.fn(),
  byPublicId: vi.fn(),
  invalidate: vi.fn(),
  uploadImage: vi.fn(),
  isUploadAvailable: vi.fn(() => true),
  isR2Configured: vi.fn(() => true),
}));
vi.mock("../../server/services/botPublisherTokenService", () => ({ authenticatePublisherToken: state.personalAuth }));
vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/rbac", () => ({
  logActivity: vi.fn().mockResolvedValue(undefined),
  getUserRoleNames: state.roles,
  userHasPermission: state.audit,
}));
vi.mock("../../server/services/publisherOnBehalfService", async (original) => ({
  ...(await original<typeof import("../../server/services/publisherOnBehalfService")>()),
  listPublisherChoices: async () => ({ mode: "choose", publishers: [], canChangeAfterPublish: true }),
}));
vi.mock("../../server/services/botDraftReportingService", async (original) => ({
  ...(await original<typeof import("../../server/services/botDraftReportingService")>()),
  getBotDraftAdminReport: state.report,
  findBotDraftDuplicates: state.duplicates,
}));
vi.mock("../../server/memoryCache", () => ({ memoryCache: { invalidatePattern: state.invalidate }, CACHE_TTL: {} }));
vi.mock("../../server/services/articleEventsService", () => ({ logArticleEvent: vi.fn().mockResolvedValue([]) }));
vi.mock("../../server/services/newsImageStorageService", async (original) => {
  const actual = await original<typeof import("../../server/services/newsImageStorageService")>();
  return {
    ...actual,
    newsImageStorageService: {
      upload: (...args: unknown[]) => state.uploadImage(...args),
      isUploadAvailable: () => state.isUploadAvailable(),
      isR2Configured: () => state.isR2Configured(),
    },
  };
});
vi.mock("../../server/services/botDraftsService", async (original) => ({
  ...(await original<typeof import("../../server/services/botDraftsService")>()),
  createBotDraft: state.create,
  getBotDraft: state.get,
  getBotDraftHistory: state.history,
  updateBotDraft: state.update,
  markBotDraftReady: state.ready,
  publishBotDraft: state.publish,
  getBotDraftPublishOperation: state.getOperation,
  scheduleBotDraft: state.schedule,
  rescheduleBotDraft: state.reschedule,
  unscheduleBotDraft: state.unschedule,
  archiveBotDraft: state.archive,
  restoreBotDraft: state.restore,
  updateBotDraftVisibility: state.visibility,
  recordBotReviewerVerdict: state.verdict,
  regenerateBotDraftExtras: state.regenerate,
  findPublishedArticleByPublicId: state.byPublicId,
}));

import router from "../../server/routes/botDrafts";
import {
  BotDraftError,
  DEFAULT_PUBLISHER_CHOICE_BOTS,
  sharedBotsWithPublisherChoice,
  botAllowedPublishers,
  attributionForBotDraftCreate,
  authenticateBotToken,
  generateArabicSlug,
  isAssignableBotCategoryStatus,
  isMissingBotDraftReporter,
  normalizeBotDraftPublicId,
  isPersonalBotNewspaperNews,
  appendBotDraftBodyImages,
  normalizeDraftContent,
  botDraftContentBlockedMessage,
  botDraftContentEditBlock,
  buildBotDraftSeoPatch,
  buildPublishedBotContentPatch,
  botDraftPublicUrl,
  botDraftPublishBlockedMessage,
  botDraftPublishedBlock,
  botDraftArchivedBlock,
  botDraftReadyBlockedMessage,
  botDraftReleaseBlock,
  botDraftScheduledBlock,
  buildBotDraftArchiveUpdate,
  buildBotDraftPublishUpdate,
  buildBotDraftRescheduleUpdate,
  buildBotDraftRestoreUpdate,
  buildBotDraftScheduleUpdate,
  buildBotDraftUnscheduleUpdate,
  buildBotDraftVisibilityUpdate,
  parseBotDraftTokens,
  reporterIdForBotDraftUpdate,
  toBotDraftResponse,
} from "../../server/services/botDraftsService";
import {
  BOT_DRAFT_BODY_IMAGE_LIMIT,
  BOT_DRAFT_FORBIDDEN_FIELDS,
  BOT_DRAFT_READY_STATUS,
  BOT_DRAFT_SOURCE,
  findDisallowedPublishedContentFields,
  BOT_DRAFTS_IMAGE_FIELD,
  parseBotDraftPublishAt,
  BOT_DRAFTS_IMAGE_MAX_BYTES,
  BOT_DRAFTS_IMAGE_PURPOSE,
  BOT_DRAFTS_IMAGES_PATH,
  findForbiddenBotDraftFields,
  botDraftCreateSchema,
  botDraftUpdateSchema,
} from "../../shared/botDrafts";
import { SABQ_NEWSPAPER_ACCOUNT_ID } from "../../shared/sabqNewspaper";
import { isCsrfExemptRequest } from "../../server/csrf";
import sharp from "sharp";

describe("shared bot publisher choice", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, ""])("keeps both defaults when the env is %s", (value) => {
    vi.stubEnv("BOT_DRAFTS_PUBLISHER_CHOICE_BOTS", value);
    expect([...sharedBotsWithPublisherChoice()]).toEqual(["grok-bot", "nashr-sabq"]);
    expect([...DEFAULT_PUBLISHER_CHOICE_BOTS]).toEqual(["grok-bot", "nashr-sabq"]);
  });

  it("adds trimmed names without removing defaults or including empty entries", () => {
    vi.stubEnv("BOT_DRAFTS_PUBLISHER_CHOICE_BOTS", "  extra-bot  , , grok-bot , ");
    expect([...sharedBotsWithPublisherChoice()]).toEqual(["grok-bot", "nashr-sabq", "extra-bot"]);
  });

  it("allows defaults and added bots while denying other shared bots", async () => {
    vi.stubEnv("BOT_DRAFTS_PUBLISHER_CHOICE_BOTS", " extra-bot ");
    for (const name of ["grok-bot", "nashr-sabq", "extra-bot"]) {
      expect(await botAllowedPublishers({ name })).toBe("all");
    }
    expect(await botAllowedPublishers({ name: "other-bot" })).toBeNull();
  });
});

const NASHR = "nashr-secret-token-0123456789abcdef-XYZ";
const GROK = "grok-secret-token-0123456789abcdef-QWERTY";
const TOKENS = `legacy-bot:${NASHR}, grok-bot:${GROK}`;

const app = express();
app.use(express.json({ limit: "25mb" }));
app.use(router);
const server = createServer(app);
let base = "";

const draft = (over: Partial<Record<string, unknown>> = {}) => ({
  id: "art-1",
  status: "draft",
  updatable: true,
  title: "عنوان تجريبي",
  slug: "عنوان-تجريبي",
  editUrl: "https://sabq.org/dashboard/articles/art-1/edit",
  ...over,
});

function call(method: string, path: string, body?: unknown, token: string | null = NASHR) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function tinyJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 2, height: 2, channels: 3, background: { r: 200, g: 40, b: 40 } },
  })
    .jpeg()
    .toBuffer();
}

function uploadCall(
  file: Blob | undefined,
  filename = "cover.jpg",
  token: string | null = NASHR,
  fieldName = BOT_DRAFTS_IMAGE_FIELD,
) {
  const form = new FormData();
  if (file) form.append(fieldName, file, filename);
  return fetch(`${base}${BOT_DRAFTS_IMAGES_PATH}`, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: form,
  });
}

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
beforeEach(() => {
  vi.resetAllMocks();
  state.isUploadAvailable.mockReturnValue(true);
  state.isR2Configured.mockReturnValue(true);
  vi.stubEnv("BOT_DRAFTS_API_TOKENS", TOKENS);
  vi.stubEnv("BOT_DRAFTS_WRITE_RATE_LIMIT", "1000");
  vi.stubEnv("BOT_DRAFTS_FAILED_RATE_LIMIT", "1000");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("bot token parsing and authentication", () => {
  it("parses name:token entries, ignoring malformed, short and duplicate ones", () => {
    const bots = parseBotDraftTokens(`legacy-bot:${NASHR},broken-entry,Bad Name:${GROK},short:abc,legacy-bot:${GROK},grok-bot:${GROK}`);
    expect(bots.map((b) => b.name)).toEqual(["legacy-bot", "grok-bot"]);
  });
  it("identifies each bot by its own token and rejects everything else", () => {
    expect(authenticateBotToken(`Bearer ${NASHR}`)).toEqual({ name: "legacy-bot" });
    expect(authenticateBotToken(`bearer ${GROK}`)).toEqual({ name: "grok-bot" });
    expect(authenticateBotToken(`Bearer ${NASHR}x`)).toBeNull();
    expect(authenticateBotToken(NASHR)).toBeNull();
    expect(authenticateBotToken("Bearer short")).toBeNull();
    expect(authenticateBotToken(undefined)).toBeNull();
  });
});

describe("HTTP gate", () => {
  it("returns 503 when no tokens are configured and never reaches the service", async () => {
    vi.stubEnv("BOT_DRAFTS_API_TOKENS", "");
    const response = await call("POST", "/api/internal/bot-drafts", { title: "عنوان", content: "x".repeat(30) });
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("not_configured");
    expect(state.create).not.toHaveBeenCalled();
  });
  it("returns 401 with no-store for a missing or wrong token", async () => {
    for (const token of [null, "wrong-token-that-is-long-enough-0123456789"]) {
      const response = await call("GET", "/api/internal/bot-drafts/art-1", undefined, token);
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("www-authenticate")).toContain("Bearer");
      const body = await response.json();
      expect(body.code).toBe("unauthorized");
      expect(JSON.stringify(body)).not.toContain(NASHR);
    }
    expect(state.get).not.toHaveBeenCalled();
  });
  it("is CSRF-exempt through the existing /api/internal/ prefix", () => {
    expect(isCsrfExemptRequest("POST", "/internal/bot-drafts", "/api/internal/bot-drafts")).toBe(true);
    expect(isCsrfExemptRequest("PATCH", "/internal/bot-drafts/art-1", "/api/internal/bot-drafts/art-1")).toBe(true);
    expect(isCsrfExemptRequest("POST", "/internal/bot-drafts/images", "/api/internal/bot-drafts/images")).toBe(true);
    expect(isCsrfExemptRequest("POST", "/internal/bot-drafts/art-1/publish", "/api/internal/bot-drafts/art-1/publish")).toBe(true);
    expect(isCsrfExemptRequest("POST", "/internal/bot-drafts/art-1/schedule", "/api/internal/bot-drafts/art-1/schedule")).toBe(true);
  });
});

describe("POST /api/internal/bot-drafts", () => {
  it("creates a draft with the bot identity and returns 201", async () => {
    state.create.mockResolvedValue(draft());
    const payload = { title: "عنوان تجريبي", content: "نص الخبر التجريبي الذي يتجاوز عشرين حرفاً.", categorySlug: "local", clientReference: "grok-42" };
    const response = await call("POST", "/api/internal/bot-drafts", payload);
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({ id: "art-1", status: "draft", updatable: true });
    expect(state.create).toHaveBeenCalledWith({ name: "legacy-bot" }, payload, expect.objectContaining({ ip: expect.any(String) }));
  });
  it.each(BOT_DRAFT_FORBIDDEN_FIELDS)("rejects forbidden field %s with 422 before validation", async (field) => {
    const response = await call("POST", "/api/internal/bot-drafts", { title: "عنوان تجريبي", content: "x".repeat(30), [field]: "published" });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: "forbidden_fields", details: { fields: [field] } });
    expect(state.create).not.toHaveBeenCalled();
  });
  it("rejects unknown keys and invalid values with 400", async () => {
    const missing = await call("POST", "/api/internal/bot-drafts", { title: "عنوان" });
    expect(missing.status).toBe(400);
    expect((await missing.json()).code).toBe("validation_error");
    const unknown = await call("POST", "/api/internal/bot-drafts", { title: "عنوان تجريبي", content: "x".repeat(30), publishNow: true });
    expect(unknown.status).toBe(400);
    const http = await call("POST", "/api/internal/bot-drafts", { title: "عنوان تجريبي", content: "x".repeat(30), imageUrl: "http://insecure.example/a.jpg" });
    expect(http.status).toBe(400);
    const bodyHttp = await call("POST", "/api/internal/bot-drafts", {
      title: "عنوان تجريبي",
      content: "x".repeat(30),
      imageUrls: ["http://insecure.example/a.jpg"],
    });
    expect(bodyHttp.status).toBe(400);
    const tooMany = await call("POST", "/api/internal/bot-drafts", {
      title: "عنوان تجريبي",
      content: "x".repeat(30),
      imageUrls: Array.from({ length: BOT_DRAFT_BODY_IMAGE_LIMIT + 1 }, (_, i) => `https://media.sabq.org/news/${i}.webp`),
    });
    expect(tooMany.status).toBe(400);
    expect(state.create).not.toHaveBeenCalled();
  });
  it("accepts body image URLs without treating them as a cover", async () => {
    state.create.mockResolvedValue(draft());
    const imageUrls = ["https://media.sabq.org/news/body.webp"];
    const response = await call("POST", "/api/internal/bot-drafts", {
      title: "عنوان تجريبي",
      content: "نص الخبر التجريبي الذي يتجاوز عشرين حرفاً.",
      imageUrls,
    });
    expect(response.status).toBe(201);
    expect(state.create).toHaveBeenCalledWith(
      { name: "legacy-bot" },
      expect.objectContaining({ imageUrls }),
      expect.anything(),
    );
  });
  it("maps service errors to their status and code, and hides internal errors", async () => {
    state.create.mockRejectedValueOnce(new BotDraftError(422, "category_not_found", "التصنيف غير موجود", { categorySlug: "nope" }));
    const known = await call("POST", "/api/internal/bot-drafts", { title: "عنوان تجريبي", content: "x".repeat(30), categorySlug: "nope" });
    expect(known.status).toBe(422);
    expect(await known.json()).toMatchObject({ code: "category_not_found", details: { categorySlug: "nope" } });
    state.create.mockRejectedValueOnce(new Error(`db down for token ${NASHR}`));
    const unknown = await call("POST", "/api/internal/bot-drafts", { title: "عنوان تجريبي", content: "x".repeat(30) });
    expect(unknown.status).toBe(500);
    const body = await unknown.text();
    expect(body).not.toContain(NASHR);
    expect(body).not.toContain("db down");
  });
});

describe("POST /api/internal/bot-drafts/images", () => {
  it("accepts a JSON image through the same storage path and rejects invalid inputs", async () => {
    state.uploadImage.mockResolvedValue({ success: true, provider: "r2", deliveryUrl: "https://media.sabq.org/news/test.jpg" });
    const send = (body: unknown) => fetch(`${base}${BOT_DRAFTS_IMAGES_PATH}/inline`, {
      method: "POST", headers: { authorization: `Bearer ${NASHR}`, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const jpeg = await tinyJpeg();
    const response = await send({ dataBase64: jpeg.toString("base64"), mimeType: "image/jpeg", filename: "a.jpg" });
    expect(response.status).toBe(201);
    expect(state.uploadImage).toHaveBeenCalledWith(expect.objectContaining({ buffer: jpeg, filename: "a.jpg", forceR2: true }));
    state.uploadImage.mockClear();
    expect((await send({ dataBase64: "%%%", mimeType: "image/jpeg" })).status).toBe(400);
    expect((await send({ dataBase64: jpeg.toString("base64"), mimeType: "application/pdf" })).status).toBe(400);
    expect((await send({ dataBase64: Buffer.alloc(BOT_DRAFTS_IMAGE_MAX_BYTES + 1).toString("base64"), mimeType: "image/jpeg" })).status).toBe(400);
    expect(state.uploadImage).not.toHaveBeenCalled();
  });

  it("returns 401 and never reaches storage when the token is missing or wrong", async () => {
    const jpeg = new Blob([await tinyJpeg()], { type: "image/jpeg" });
    for (const token of [null, "wrong-token-that-is-long-enough-0123456789"]) {
      const response = await uploadCall(jpeg, "cover.jpg", token);
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect((await response.json()).code).toBe("unauthorized");
    }
    expect(state.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects a missing file, a non-image, and forged jpeg bytes", async () => {
    const missing = await uploadCall(undefined);
    expect(missing.status).toBe(400);
    expect((await missing.json()).code).toBe("validation_error");

    const pdf = await uploadCall(new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: "application/pdf" }), "doc.pdf");
    expect(pdf.status).toBe(400);
    expect((await pdf.json()).code).toBe("invalid_image");

    const forged = await uploadCall(new Blob([Buffer.from("not-an-image")], { type: "image/jpeg" }), "fake.jpg");
    expect(forged.status).toBe(400);
    expect((await forged.json()).code).toBe("invalid_image");
    expect(state.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects files larger than the editorial 10MB cap", async () => {
    const huge = new Blob([new Uint8Array(BOT_DRAFTS_IMAGE_MAX_BYTES + 1)], { type: "image/jpeg" });
    const response = await uploadCall(huge, "huge.jpg");
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("file_too_large");
    expect(state.uploadImage).not.toHaveBeenCalled();
  });

  it("stores via newsImageStorageService and returns an https deliveryUrl", async () => {
    state.uploadImage.mockResolvedValue({
      success: true,
      deliveryUrl: "https://media.sabq.org/news/2026/09/abc/w1600.webp",
      imageId: "img-42",
      filename: "cover.jpg",
      provider: "r2",
      thumbnailUrl: "https://media.sabq.org/news/2026/09/abc/w480.webp",
      width: 1600,
      height: 900,
    });
    const jpeg = await tinyJpeg();
    const response = await uploadCall(new Blob([jpeg], { type: "image/jpeg" }), "غلاف.jpg");
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      deliveryUrl: "https://media.sabq.org/news/2026/09/abc/w1600.webp",
      imageId: "img-42",
      filename: "cover.jpg",
      provider: "r2",
      thumbnailUrl: "https://media.sabq.org/news/2026/09/abc/w480.webp",
      width: 1600,
      height: 900,
      purpose: BOT_DRAFTS_IMAGE_PURPOSE,
    });
    expect(state.uploadImage).toHaveBeenCalledWith(
      expect.objectContaining({
        mimeType: "image/jpeg",
        purpose: BOT_DRAFTS_IMAGE_PURPOSE,
        forceR2: true,
        metadata: { source: "bot-drafts", bot: "legacy-bot" },
      }),
    );
    const uploaded = state.uploadImage.mock.calls[0][0] as { buffer: Buffer };
    expect(Buffer.isBuffer(uploaded.buffer)).toBe(true);
    expect(uploaded.buffer.length).toBe(jpeg.length);
  });

  it("accepts a GIF by magic bytes and stores it", async () => {
    state.uploadImage.mockResolvedValue({
      success: true,
      deliveryUrl: "https://media.sabq.org/news/2026/09/gif/original.gif",
      imageId: "gif-1",
      filename: "anim.gif",
      provider: "r2",
    });
    const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(16, 0)]);
    const response = await uploadCall(new Blob([gif], { type: "image/gif" }), "anim.gif");
    expect(response.status).toBe(201);
    expect(state.uploadImage).toHaveBeenCalledWith(expect.objectContaining({ mimeType: "image/gif", purpose: BOT_DRAFTS_IMAGE_PURPOSE }));
  });

  it("returns 503 when R2 news-image storage is not configured", async () => {
    state.isR2Configured.mockReturnValue(false);
    const response = await uploadCall(new Blob([await tinyJpeg()], { type: "image/jpeg" }));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("storage_unavailable");
    expect(state.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects a Cloudflare Images URL so bot covers stay on R2 / media.sabq.org", async () => {
    state.uploadImage.mockResolvedValue({
      success: true,
      deliveryUrl: "https://imagedelivery.net/hash/img/public",
      imageId: "cf-1",
      provider: "cloudflare-images",
    });
    const response = await uploadCall(new Blob([await tinyJpeg()], { type: "image/jpeg" }));
    expect(response.status).toBe(502);
    expect((await response.json()).code).toBe("upload_failed");
  });

  it("rejects a non-https delivery URL from storage", async () => {
    state.uploadImage.mockResolvedValue({
      success: true,
      deliveryUrl: "http://insecure.example/cover.jpg",
      imageId: "img-1",
    });
    const response = await uploadCall(new Blob([await tinyJpeg()], { type: "image/jpeg" }));
    expect(response.status).toBe(502);
    expect((await response.json()).code).toBe("upload_failed");
  });
});

describe("GET and PATCH /api/internal/bot-drafts/:id", () => {
  it("returns the draft or 404", async () => {
    state.get.mockResolvedValueOnce(draft({ status: "published", updatable: false }));
    const found = await call("GET", "/api/internal/bot-drafts/art-1");
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({ status: "published", updatable: false });
    state.get.mockResolvedValueOnce(null);
    expect((await call("GET", "/api/internal/bot-drafts/missing")).status).toBe(404);
  });
  it("keeps content out of the default response and returns canonical HTML only with includeContent=1", async () => {
    state.get.mockResolvedValueOnce(draft()).mockResolvedValueOnce(draft({ content: '<p>النص كما خُزّن</p><img src="https://media.sabq.org/news/a.webp">', contentFormat: "html" }));
    const withoutContent = await call("GET", "/api/internal/bot-drafts/art-1");
    expect(withoutContent.status).toBe(200);
    expect(await withoutContent.json()).not.toHaveProperty("content");

    const withContent = await call("GET", "/api/internal/bot-drafts/art-1?includeContent=1");
    expect(withContent.status).toBe(200);
    expect(await withContent.json()).toMatchObject({
      content: '<p>النص كما خُزّن</p><img src="https://media.sabq.org/news/a.webp">',
      contentFormat: "html",
    });
    expect(state.get).toHaveBeenLastCalledWith("art-1", { name: "legacy-bot" }, { includeContent: true });
  });
  it.each(["0", "true", "", "1&includeContent=1"]) ("rejects invalid includeContent query %s", async (value) => {
    const response = await call("GET", `/api/internal/bot-drafts/art-1?includeContent=${value}`);
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("validation_error");
    expect(state.get).not.toHaveBeenCalled();
  });
  it("updates only allowed fields and surfaces 409 when the article is no longer a draft", async () => {
    state.update.mockResolvedValueOnce(draft({ title: "عنوان محدث" }));
    const ok = await call("PATCH", "/api/internal/bot-drafts/art-1", { title: "عنوان محدث" });
    expect(ok.status).toBe(200);
    expect(state.update).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", { title: "عنوان محدث" }, expect.anything());
    state.update.mockRejectedValueOnce(new BotDraftError(409, "not_a_draft", "لم تعد مسودة", { status: "published" }));
    const conflict = await call("PATCH", "/api/internal/bot-drafts/art-1", { excerpt: "مقدمة" });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: "not_a_draft", details: { status: "published" } });
  });
  it("accepts a body-image append without resending content", async () => {
    state.update.mockResolvedValue(draft());
    const imageUrls = ["https://media.sabq.org/news/extra.webp"];
    const response = await call("PATCH", "/api/internal/bot-drafts/art-1", { imageUrls });
    expect(response.status).toBe(200);
    expect(state.update).toHaveBeenCalledWith(
      { name: "legacy-bot" },
      "art-1",
      { imageUrls },
      expect.anything(),
    );
  });
  it("rejects an empty patch and any status change attempt", async () => {
    expect((await call("PATCH", "/api/internal/bot-drafts/art-1", {})).status).toBe(400);
    const publish = await call("PATCH", "/api/internal/bot-drafts/art-1", { status: "published" });
    expect(publish.status).toBe(422);
    expect(state.update).not.toHaveBeenCalled();
  });
  it("throttles writes per bot with its own limiter (the global write limiter skips /api/internal)", async () => {
    vi.stubEnv("BOT_DRAFTS_WRITE_RATE_LIMIT", "1");
    state.update.mockResolvedValue(draft());
    // مفتاح المحدد هو اسم البوت؛ نستخدم grok-bot حتى لا يتأثر بعدّاد legacy-bot من الاختبارات السابقة
    expect((await call("PATCH", "/api/internal/bot-drafts/art-1", { title: "عنوان أول" }, GROK)).status).toBe(200);
    const limited = await call("PATCH", "/api/internal/bot-drafts/art-1", { title: "عنوان ثانٍ" }, GROK);
    expect(limited.status).toBe(429);
    expect((await limited.json()).code).toBe("rate_limited");
    expect((await call("GET", "/api/internal/bot-drafts/art-1", undefined, GROK)).status).not.toBe(429);
  });
  it("routes POST /regenerate-extras with an optional fields list", async () => {
    const result = { draft: draft({ status: "published" }), regenerated: { fields: ["summary", "keywords", "seo"] } };
    state.regenerate.mockResolvedValue(result);
    const all = await call("POST", "/api/internal/bot-drafts/art-1/regenerate-extras", {});
    expect(all.status).toBe(200);
    expect(await all.json()).toEqual(result);
    expect(state.regenerate).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", {}, expect.anything());

    const some = await call("POST", "/api/internal/bot-drafts/art-1/regenerate-extras", { fields: ["seo"] });
    expect(some.status).toBe(200);
    expect(state.regenerate).toHaveBeenLastCalledWith({ name: "legacy-bot" }, "art-1", { fields: ["seo"] }, expect.anything());
  });
  it("validates regenerate-extras bodies and surfaces service errors", async () => {
    const bad = await call("POST", "/api/internal/bot-drafts/art-1/regenerate-extras", { fields: ["title"] });
    expect(bad.status).toBe(400);
    expect((await bad.json()).code).toBe("validation_error");
    const forbidden = await call("POST", "/api/internal/bot-drafts/art-1/regenerate-extras", { status: "published" });
    expect(forbidden.status).toBe(422);
    expect((await forbidden.json()).code).toBe("forbidden_fields");
    expect(state.regenerate).not.toHaveBeenCalled();

    state.regenerate.mockRejectedValueOnce(new BotDraftError(502, "generation_failed", "تعذر توليد الملحقات"));
    const failed = await call("POST", "/api/internal/bot-drafts/art-1/regenerate-extras", {});
    expect(failed.status).toBe(502);
    expect((await failed.json()).code).toBe("generation_failed");
    expect((await call("GET", "/api/internal/bot-drafts/art-1/regenerate-extras")).status).toBe(403);
  });
  it("refuses unknown sub-actions and non-POST verbs on publish", async () => {
    for (const action of ["submit-review", "delete"]) {
      const response = await call("POST", `/api/internal/bot-drafts/art-1/${action}`, {});
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe("forbidden_action");
    }
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const response = await call(method, "/api/internal/bot-drafts/art-1/publish", {});
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe("forbidden_action");
    }
    expect(state.publish).not.toHaveBeenCalled();
    const del = await call("DELETE", "/api/internal/bot-drafts/art-1");
    expect(del.status).toBe(405);
    expect(del.headers.get("allow")).toBe("GET, PATCH");
    const put = await call("PUT", "/api/internal/bot-drafts/art-1", { title: "x" });
    expect(put.status).toBe(405);
  });
});

describe("GET /api/internal/bot-drafts/by-public-id/:publicId", () => {
  const lookup = {
    id: "art-7",
    status: "published",
    title: "خبر منشور من المحرر",
    slug: "خبر-منشور",
    englishSlug: "abc12xy",
    source: "manual",
    categorySlug: "local",
    publishedAt: "2026-10-01T12:00:00.000Z",
    updatedAt: "2026-10-01T12:30:00.000Z",
    publicUrl: "https://sabq.org/article/abc12xy",
    updatable: true,
  };

  it("returns the published article for an english slug", async () => {
    state.byPublicId.mockResolvedValueOnce(lookup);
    const response = await call("GET", "/api/internal/bot-drafts/by-public-id/abc12xy");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual(lookup);
    expect(state.byPublicId).toHaveBeenCalledWith("abc12xy", { name: "legacy-bot" });
    expect(state.get).not.toHaveBeenCalled();
  });

  it("decodes and trims an Arabic slug before lookup", async () => {
    state.byPublicId.mockResolvedValueOnce(lookup);
    const response = await call("GET", `/api/internal/bot-drafts/by-public-id/${encodeURIComponent(" خبر-منشور ")}`);
    expect(response.status).toBe(200);
    expect(state.byPublicId).toHaveBeenCalledWith("خبر-منشور", { name: "legacy-bot" });
  });

  it("returns 404 when no published article matches", async () => {
    state.byPublicId.mockResolvedValueOnce(null);
    const response = await call("GET", "/api/internal/bot-drafts/by-public-id/missing-slug");
    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe("not_found");
  });

  it("rejects an empty or over-long publicId with 400 before querying", async () => {
    for (const value of ["%20%20", "x".repeat(301)]) {
      const response = await call("GET", `/api/internal/bot-drafts/by-public-id/${value}`);
      expect(response.status).toBe(400);
      expect((await response.json()).code).toBe("validation_error");
    }
    expect(state.byPublicId).not.toHaveBeenCalled();
  });

  it("returns 401 without a valid token", async () => {
    for (const token of [null, "wrong-token-that-is-long-enough-0123456789"]) {
      const response = await call("GET", "/api/internal/bot-drafts/by-public-id/abc12xy", undefined, token);
      expect(response.status).toBe(401);
      expect((await response.json()).code).toBe("unauthorized");
    }
    expect(state.byPublicId).not.toHaveBeenCalled();
  });

  it("passes the personal identity so ownership applies, and maps a missing read capability to 403", async () => {
    const principal = { userId: "u-1", tokenId: "t-1", email: "one@example.test", name: "ناشر", expiresAt: new Date("2027-01-01"), capabilities: ["edit"] };
    state.personalAuth.mockResolvedValue(principal);
    state.byPublicId.mockRejectedValueOnce(new BotDraftError(403, "forbidden_action", "حسابك لا يملك صلاحية هذه العملية"));
    const response = await call("GET", "/api/internal/bot-drafts/by-public-id/abc12xy", undefined, "botpub_valid_personal_credential");
    expect(response.status).toBe(403);
    expect(state.byPublicId).toHaveBeenCalledWith("abc12xy", { name: "publisher-u-1", personal: principal });
  });

  it("normalizes publicId safely", () => {
    expect(normalizeBotDraftPublicId("abc12xy")).toBe("abc12xy");
    expect(normalizeBotDraftPublicId("  abc  ")).toBe("abc");
    expect(normalizeBotDraftPublicId("%E0%A4%A")).toBe("%E0%A4%A");
    expect(normalizeBotDraftPublicId("%D8%AE")).toBe("%D8%AE"); // لا فك ثانٍ: Express فكّ الترميز مسبقاً
    expect(normalizeBotDraftPublicId(" خبر ")).toBe("خبر");
    expect(normalizeBotDraftPublicId("   ")).toBeNull();
    expect(normalizeBotDraftPublicId("x".repeat(300))).toHaveLength(300);
    expect(normalizeBotDraftPublicId("x".repeat(301))).toBeNull();
    expect(normalizeBotDraftPublicId(undefined)).toBeNull();
  });
});

describe("PATCH /api/internal/bot-drafts/:id/ready", () => {
  it("marks a draft ready with the same bearer token and an empty body", async () => {
    state.ready.mockResolvedValueOnce(draft({ status: BOT_DRAFT_READY_STATUS, updatable: false }));
    const response = await call("PATCH", "/api/internal/bot-drafts/art-1/ready", {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: BOT_DRAFT_READY_STATUS, updatable: false });
    expect(state.ready).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", expect.anything());
    expect(state.update).not.toHaveBeenCalled();
  });
  it("rejects missing auth, content fields, and a status smuggled in the body", async () => {
    expect((await call("PATCH", "/api/internal/bot-drafts/art-1/ready", {}, null)).status).toBe(401);
    const content = await call("PATCH", "/api/internal/bot-drafts/art-1/ready", { title: "عنوان جديد" });
    expect(content.status).toBe(400);
    expect((await content.json()).code).toBe("validation_error");
    const forbidden = await call("PATCH", "/api/internal/bot-drafts/art-1/ready", { status: "published" });
    expect(forbidden.status).toBe(422);
    expect((await forbidden.json()).code).toBe("forbidden_fields");
    expect(state.ready).not.toHaveBeenCalled();
  });
  it("maps lock and not-a-draft conflicts to 409 without a publish path", async () => {
    state.ready.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "محرر يعمل على المسودة الآن", { editor: "علي" }));
    const locked = await call("PATCH", "/api/internal/bot-drafts/art-1/ready", {});
    expect(locked.status).toBe(409);
    expect(await locked.json()).toMatchObject({ code: "locked_by_editor" });
    state.ready.mockRejectedValueOnce(new BotDraftError(409, "not_a_draft", "ليست مسودة", { status: "published" }));
    const published = await call("PATCH", "/api/internal/bot-drafts/art-1/ready", {});
    expect(published.status).toBe(409);
    expect(await published.json()).toMatchObject({ code: "not_a_draft", details: { status: "published" } });
  });
});

describe("POST /api/internal/bot-drafts/:id/publish", () => {
  it("publishes a draft or ready row with an empty body and returns the public URL", async () => {
    state.publish.mockResolvedValueOnce(
      draft({
        status: "published",
        updatable: false,
        editUrl: "https://sabq.org/dashboard/articles/art-1/edit",
        publicUrl: "https://sabq.org/article/abc12xy",
        publishedAt: "2026-09-24T12:00:00.000Z",
        scheduledAt: null,
      }),
    );
    const response = await call("POST", "/api/internal/bot-drafts/art-1/publish", {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "published",
      updatable: false,
      editUrl: "https://sabq.org/dashboard/articles/art-1/edit",
      publicUrl: "https://sabq.org/article/abc12xy",
    });
    expect(state.publish).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", expect.anything(), {});
    expect(state.update).not.toHaveBeenCalled();
    expect(state.ready).not.toHaveBeenCalled();
  });
  it("accepts and ignores the legacy sensitive-override fields from older bot builds", async () => {
    state.publish.mockResolvedValueOnce(draft({ status: "published", updatable: false, scheduledAt: null }));
    const legacy = await call("POST", "/api/internal/bot-drafts/art-1/publish", { sensitiveOverride: true, overrideReason: "خبر عاجل" });
    expect(legacy.status).toBe(200);
    state.publish.mockResolvedValueOnce(draft({ status: "published", updatable: false, scheduledAt: null }));
    const bare = await call("POST", "/api/internal/bot-drafts/art-1/publish", { sensitiveOverride: true });
    expect(bare.status).toBe(200);
  });
  it("rejects a non-empty body and a smuggled status before publishing", async () => {
    const extra = await call("POST", "/api/internal/bot-drafts/art-1/publish", { title: "عنوان جديد" });
    expect(extra.status).toBe(400);
    expect((await extra.json()).code).toBe("validation_error");
    const forbidden = await call("POST", "/api/internal/bot-drafts/art-1/publish", { status: "published" });
    expect(forbidden.status).toBe(422);
    expect((await forbidden.json()).code).toBe("forbidden_fields");
    expect(state.publish).not.toHaveBeenCalled();
  });
  it("returns a durable operation envelope and exposes the same receipt by GET", async () => {
    const operationId = "11111111-1111-4111-8111-111111111111";
    state.publish.mockResolvedValueOnce({ operationId, articleId: "art-1", action: "publish", status: "processing" });
    const pending = await call("POST", "/api/internal/bot-drafts/art-1/publish", { operationId });
    expect(pending.status).toBe(202);
    expect(await pending.json()).toMatchObject({ operationId, articleId: "art-1", action: "publish", status: "processing" });
    expect(state.publish).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", expect.anything(), { operationId });

    state.getOperation.mockResolvedValueOnce({ operationId, articleId: "art-1", action: "publish", status: "failed", error: { code: "locked_by_editor", message: "محرر يعمل" }, executionOutcome: "not_applied" });
    const receipt = await call("GET", `/api/internal/bot-drafts/art-1/operations/${operationId}`);
    expect(receipt.status).toBe(200);
    expect(await receipt.json()).toMatchObject({ status: "failed", executionOutcome: "not_applied", error: { code: "locked_by_editor" } });
  });
  it("preserves collision errors from the receipt service", async () => {
    state.publish.mockRejectedValueOnce(new BotDraftError(409, "operation_id_collision", "operationId مستخدم لطلب مختلف"));
    const response = await call("POST", "/api/internal/bot-drafts/art-1/publish", { operationId: "22222222-2222-4222-8222-222222222222" });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "operation_id_collision" });
  });
  it("maps lock, already published, and a non-bot row", async () => {
    state.publish.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "محرر يعمل على المسودة الآن", { editor: "علي" }));
    const locked = await call("POST", "/api/internal/bot-drafts/art-1/publish", {});
    expect(locked.status).toBe(409);
    expect(await locked.json()).toMatchObject({ code: "locked_by_editor" });

    state.publish.mockRejectedValueOnce(new BotDraftError(409, "not_a_draft", "المادة منشورة بالفعل", { status: "published" }));
    const published = await call("POST", "/api/internal/bot-drafts/art-1/publish", {});
    expect(published.status).toBe(409);
    expect(await published.json()).toMatchObject({ code: "not_a_draft", details: { status: "published" } });

    state.publish.mockRejectedValueOnce(new BotDraftError(404, "not_found", "المسودة غير موجودة"));
    const foreign = await call("POST", "/api/internal/bot-drafts/editor-row/publish", {});
    expect(foreign.status).toBe(404);
    expect((await foreign.json()).code).toBe("not_found");
  });
});

describe("POST /api/internal/bot-drafts/:id/verdict", () => {
  it("stores a reviewer verdict with the same bot token", async () => {
    state.verdict.mockResolvedValueOnce({ id: "v1", verdict: "ok", reviewerName: "نورة" });
    const response = await call("POST", "/api/internal/bot-drafts/art-1/verdict", {
      verdict: "ok",
      reviewerName: "نورة",
      note: "مناسبة",
    });
    expect(response.status).toBe(201);
    expect(state.verdict).toHaveBeenCalledWith("art-1", expect.objectContaining({
      verdict: "ok",
      reviewerName: "نورة",
      note: "مناسبة",
    }));
  });

  it("rejects a client-supplied verdict timestamp", async () => {
    const response = await call("POST", "/api/internal/bot-drafts/art-1/verdict", {
      verdict: "minor",
      reviewerName: "نورة",
      verdictAt: "2020-01-01T00:00:00.000Z",
    });
    expect(response.status).toBe(422);
    expect(state.verdict).not.toHaveBeenCalled();
  });
});

describe("POST /api/internal/bot-drafts/:id/schedule", () => {
  const future = "2099-12-01T18:30:00+03:00";

  it("schedules with a timezone-aware publishAt and confirms the time", async () => {
    state.schedule.mockResolvedValueOnce(
      draft({
        status: "scheduled",
        updatable: false,
        scheduledAt: "2099-12-01T15:30:00.000Z",
        editUrl: "https://sabq.org/dashboard/articles/art-1/edit",
        publicUrl: "https://sabq.org/article/abc12xy",
      }),
    );
    const response = await call("POST", "/api/internal/bot-drafts/art-1/schedule", { publishAt: future });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "scheduled",
      updatable: false,
      scheduledAt: "2099-12-01T15:30:00.000Z",
      editUrl: "https://sabq.org/dashboard/articles/art-1/edit",
    });
    expect(state.schedule).toHaveBeenCalledWith(
      { name: "legacy-bot" },
      "art-1",
      new Date(future),
      expect.anything(),
    );
    expect(state.publish).not.toHaveBeenCalled();
  });
  it("rejects an empty body, a past time, and a timestamp without an offset", async () => {
    const empty = await call("POST", "/api/internal/bot-drafts/art-1/schedule", {});
    expect(empty.status).toBe(400);
    expect((await empty.json()).code).toBe("validation_error");

    const past = await call("POST", "/api/internal/bot-drafts/art-1/schedule", { publishAt: "2020-01-01T00:00:00Z" });
    expect(past.status).toBe(400);
    expect((await past.json()).message).toContain("الماضي");

    const naive = await call("POST", "/api/internal/bot-drafts/art-1/schedule", { publishAt: "2099-12-01T18:30:00" });
    expect(naive.status).toBe(400);
    expect((await naive.json()).message).toContain("+03:00");

    const forbidden = await call("POST", "/api/internal/bot-drafts/art-1/schedule", {
      publishAt: future,
      status: "scheduled",
    });
    expect(forbidden.status).toBe(422);
    expect((await forbidden.json()).code).toBe("forbidden_fields");
    expect(state.schedule).not.toHaveBeenCalled();
  });
  it("maps an editor lock and an already published row", async () => {
    state.schedule.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "مقفل", { editor: "علي" }));
    const locked = await call("POST", "/api/internal/bot-drafts/art-1/schedule", { publishAt: future });
    expect(locked.status).toBe(409);
    expect((await locked.json()).code).toBe("locked_by_editor");

    state.schedule.mockRejectedValueOnce(new BotDraftError(409, "not_a_draft", "منشورة", { status: "published" }));
    const published = await call("POST", "/api/internal/bot-drafts/art-1/schedule", { publishAt: future });
    expect(published.status).toBe(409);
    expect(await published.json()).toMatchObject({ code: "not_a_draft", details: { status: "published" } });
  });
});

describe("post-publish bot draft controls", () => {
  const future = "2099-12-01T18:30:00+03:00";
  const published = () =>
    draft({
      status: "published",
      updatable: false,
      isFeatured: false,
      newsType: "regular",
      hideFromHomepage: false,
      publicUrl: "https://sabq.org/article/abc12xy",
    });

  it("archives a published bot article without a hard delete", async () => {
    state.archive.mockResolvedValueOnce(published());
    const response = await call("POST", "/api/internal/bot-drafts/art-1/archive", { reason: "خبر مكرر" });
    expect(response.status).toBe(200);
    expect(state.archive).toHaveBeenCalledWith(
      { name: "legacy-bot" },
      "art-1",
      { reason: "خبر مكرر" },
      expect.anything(),
    );
    const gone = await call("DELETE", "/api/internal/bot-drafts/art-1");
    expect(gone.status).toBe(405);
    expect(state.archive).toHaveBeenCalledTimes(1);
  });

  it("rejects archive of a locked, unpublished, or non-bot row", async () => {
    state.archive.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "مقفل", { editor: "علي" }));
    expect((await call("POST", "/api/internal/bot-drafts/art-1/archive", {})).status).toBe(409);

    state.archive.mockRejectedValueOnce(new BotDraftError(409, "not_published", "ليست منشورة", { status: "scheduled" }));
    const scheduled = await call("POST", "/api/internal/bot-drafts/art-1/archive", {});
    expect(scheduled.status).toBe(409);
    expect(await scheduled.json()).toMatchObject({ code: "not_published", details: { status: "scheduled" } });

    state.archive.mockRejectedValueOnce(new BotDraftError(404, "not_found", "غير موجودة"));
    expect((await call("POST", "/api/internal/bot-drafts/editor-1/archive", {})).status).toBe(404);

    const forbidden = await call("POST", "/api/internal/bot-drafts/art-1/archive", { status: "archived" });
    expect(forbidden.status).toBe(422);
    expect((await forbidden.json()).code).toBe("forbidden_fields");
    expect(state.archive).toHaveBeenCalledTimes(3);
  });

  it("reschedules with the same publishAt rules as the first schedule", async () => {
    state.reschedule.mockResolvedValueOnce(
      draft({ status: "scheduled", updatable: false, scheduledAt: "2099-12-01T15:30:00.000Z" }),
    );
    const response = await call("PATCH", "/api/internal/bot-drafts/art-1/schedule", { publishAt: future });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "scheduled", scheduledAt: "2099-12-01T15:30:00.000Z" });
    expect(state.reschedule).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", new Date(future), expect.anything());
    expect(state.schedule).not.toHaveBeenCalled();

    const past = await call("PATCH", "/api/internal/bot-drafts/art-1/schedule", { publishAt: "2020-01-01T00:00:00Z" });
    expect(past.status).toBe(400);
    const naive = await call("PATCH", "/api/internal/bot-drafts/art-1/schedule", { publishAt: "2099-12-01T18:30:00" });
    expect(naive.status).toBe(400);
    expect((await naive.json()).message).toContain("+03:00");
    const smuggled = await call("PATCH", "/api/internal/bot-drafts/art-1/schedule", { publishAt: future, scheduledAt: future });
    expect(smuggled.status).toBe(422);
    expect(state.reschedule).toHaveBeenCalledTimes(1);
  });

  it("maps reschedule conflicts for a lock and a row that is not scheduled", async () => {
    state.reschedule.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "مقفل", { editor: "علي" }));
    expect((await (await call("PATCH", "/api/internal/bot-drafts/art-1/schedule", { publishAt: future })).json()).code).toBe(
      "locked_by_editor",
    );
    state.reschedule.mockRejectedValueOnce(new BotDraftError(409, "not_scheduled", "ليست مجدولة", { status: "published" }));
    const publishedRow = await call("PATCH", "/api/internal/bot-drafts/art-1/schedule", { publishAt: future });
    expect(publishedRow.status).toBe(409);
    expect(await publishedRow.json()).toMatchObject({ code: "not_scheduled", details: { status: "published" } });
    state.reschedule.mockRejectedValueOnce(new BotDraftError(404, "not_found", "غير موجودة"));
    expect((await call("PATCH", "/api/internal/bot-drafts/editor-1/schedule", { publishAt: future })).status).toBe(404);
  });

  it("cancels a schedule back to a draft and does not delete the row", async () => {
    state.unschedule.mockResolvedValueOnce(draft({ status: "draft", updatable: true, scheduledAt: null }));
    const response = await call("DELETE", "/api/internal/bot-drafts/art-1/schedule", {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "draft", updatable: true, scheduledAt: null });
    expect(state.unschedule).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", expect.anything());
    expect(state.archive).not.toHaveBeenCalled();
  });

  it("rejects unscheduling a locked or published row and a smuggled status", async () => {
    state.unschedule.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "مقفل", { editor: "علي" }));
    expect((await call("DELETE", "/api/internal/bot-drafts/art-1/schedule", {})).status).toBe(409);
    state.unschedule.mockRejectedValueOnce(new BotDraftError(409, "not_scheduled", "منشورة", { status: "published" }));
    const publishedRow = await call("DELETE", "/api/internal/bot-drafts/art-1/schedule", {});
    expect(publishedRow.status).toBe(409);
    expect(await publishedRow.json()).toMatchObject({ code: "not_scheduled" });
    const forbidden = await call("DELETE", "/api/internal/bot-drafts/art-1/schedule", { status: "draft" });
    expect(forbidden.status).toBe(422);
    expect(state.unschedule).toHaveBeenCalledTimes(2);
  });

  it("restores an archived bot article to a draft without publishing it", async () => {
    state.restore.mockResolvedValueOnce(draft({ status: "draft", updatable: true, scheduledAt: null }));
    const response = await call("POST", "/api/internal/bot-drafts/art-1/restore", {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "draft", updatable: true });
    expect(state.restore).toHaveBeenCalledWith({ name: "legacy-bot" }, "art-1", expect.anything());
    expect(state.publish).not.toHaveBeenCalled();
  });

  it("rejects restoring a row that is not archived, a locked row, and a smuggled status", async () => {
    state.restore.mockRejectedValueOnce(new BotDraftError(409, "not_archived", "ليست مؤرشفة", { status: "published" }));
    const publishedRow = await call("POST", "/api/internal/bot-drafts/art-1/restore", {});
    expect(publishedRow.status).toBe(409);
    expect(await publishedRow.json()).toMatchObject({ code: "not_archived", details: { status: "published" } });
    state.restore.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "مقفل", { editor: "علي" }));
    expect((await call("POST", "/api/internal/bot-drafts/art-1/restore", {})).status).toBe(409);
    state.restore.mockRejectedValueOnce(new BotDraftError(404, "not_found", "غير موجودة"));
    expect((await call("POST", "/api/internal/bot-drafts/editor-1/restore", {})).status).toBe(404);
    const forbidden = await call("POST", "/api/internal/bot-drafts/art-1/restore", { status: "published" });
    expect(forbidden.status).toBe(422);
    const extra = await call("POST", "/api/internal/bot-drafts/art-1/restore", { note: "x" });
    expect(extra.status).toBe(400);
    expect(state.restore).toHaveBeenCalledTimes(3);
  });

  it("sets featured, breaking, and homepage visibility on a published article", async () => {
    state.visibility.mockResolvedValueOnce(
      published(),
    );
    const response = await call("PATCH", "/api/internal/bot-drafts/art-1/visibility", {
      isFeatured: true,
      newsType: "breaking",
      hideFromHomepage: true,
    });
    expect(response.status).toBe(200);
    expect(state.visibility).toHaveBeenCalledWith(
      { name: "legacy-bot" },
      "art-1",
      { isFeatured: true, newsType: "breaking", hideFromHomepage: true },
      expect.anything(),
    );
    const unmark = await call("PATCH", "/api/internal/bot-drafts/art-1/visibility", {
      isFeatured: false,
      newsType: "regular",
      hideFromHomepage: false,
    });
    expect(unmark.status).toBe(200);
  });

  it("rejects an empty visibility body, a featured newsType, and fields outside the CMS toggles", async () => {
    const empty = await call("PATCH", "/api/internal/bot-drafts/art-1/visibility", {});
    expect(empty.status).toBe(400);
    expect((await empty.json()).code).toBe("validation_error");
    const featuredType = await call("PATCH", "/api/internal/bot-drafts/art-1/visibility", { newsType: "featured" });
    expect(featuredType.status).toBe(400);
    const forbidden = await call("PATCH", "/api/internal/bot-drafts/art-1/visibility", { isFeatured: true, status: "published" });
    expect(forbidden.status).toBe(422);
    expect((await forbidden.json()).code).toBe("forbidden_fields");
    expect(state.visibility).not.toHaveBeenCalled();
  });

  it("maps visibility conflicts for a lock, a draft, and an editor row", async () => {
    state.visibility.mockRejectedValueOnce(new BotDraftError(409, "locked_by_editor", "مقفل", { editor: "علي" }));
    expect((await call("PATCH", "/api/internal/bot-drafts/art-1/visibility", { isFeatured: true })).status).toBe(409);
    state.visibility.mockRejectedValueOnce(new BotDraftError(409, "not_published", "مسودة", { status: "draft" }));
    const draftRow = await call("PATCH", "/api/internal/bot-drafts/art-1/visibility", { hideFromHomepage: true });
    expect(draftRow.status).toBe(409);
    expect(await draftRow.json()).toMatchObject({ code: "not_published", details: { status: "draft" } });
    state.visibility.mockRejectedValueOnce(new BotDraftError(404, "not_found", "غير موجودة"));
    expect((await call("PATCH", "/api/internal/bot-drafts/editor-1/visibility", { newsType: "breaking" })).status).toBe(404);
  });
});

describe("pure helpers", () => {
  it("lists forbidden fields present in a body", () => {
    expect(findForbiddenBotDraftFields({ title: "x", status: "draft", scheduledAt: "now" })).toEqual(["status", "scheduledAt"]);
    expect(findForbiddenBotDraftFields(null)).toEqual([]);
    expect(findForbiddenBotDraftFields([1])).toEqual([]);
    expect(BOT_DRAFT_FORBIDDEN_FIELDS).toEqual(expect.arrayContaining(["authorId", "reporterId"]));
    expect(findForbiddenBotDraftFields({ title: "x", authorId: "u1", reporterId: "u2" })).toEqual(["authorId", "reporterId"]);
  });
  it("attributes create as author+reporter = صحيفة سبق and fills reporter only when null", () => {
    const sabq = "RnP7eDOAl5T5rGpib9_8d";
    expect(attributionForBotDraftCreate(sabq)).toEqual({ authorId: sabq, reporterId: sabq });
    expect(isMissingBotDraftReporter(null)).toBe(true);
    expect(isMissingBotDraftReporter(undefined)).toBe(true);
    expect(isMissingBotDraftReporter("")).toBe(true);
    expect(isMissingBotDraftReporter("editor-choice")).toBe(false);
    expect(reporterIdForBotDraftUpdate(null, sabq)).toBe(sabq);
    expect(reporterIdForBotDraftUpdate(undefined, sabq)).toBe(sabq);
    expect(reporterIdForBotDraftUpdate("", sabq)).toBe(sabq);
    expect(reporterIdForBotDraftUpdate("editor-choice", sabq)).toBeUndefined();
  });
  it("exempts only personal bot news with the server-owned newspaper byline", () => {
    const personal = { name: "publisher-u", personal: { userId: "u", capabilities: [] } } as any;
    const legacy = { name: "legacy-bot" };
    const newspaper = "RnP7eDOAl5T5rGpib9_8d";
    expect(isPersonalBotNewspaperNews(personal, { articleType: "news", authorId: newspaper, reporterId: newspaper })).toBe(true);
    expect(isPersonalBotNewspaperNews(legacy, { articleType: "news", authorId: newspaper, reporterId: newspaper })).toBe(false);
    expect(isPersonalBotNewspaperNews(personal, { articleType: "opinion", authorId: newspaper, reporterId: newspaper })).toBe(false);
    expect(isPersonalBotNewspaperNews(personal, { articleType: "news", authorId: "custom", reporterId: "custom" })).toBe(false);
  });
  it("wraps plain text into escaped paragraphs and passes HTML through the sanitizer", () => {
    expect(normalizeDraftContent("فقرة أولى a < b & c\n\nفقرة ثانية\nسطر")).toBe("<p>فقرة أولى a &lt; b &amp; c</p>\n<p>فقرة ثانية<br>سطر</p>");
    expect(normalizeDraftContent("<p>مرحبا</p>")).toBe("<p>مرحبا</p>");
    expect(normalizeDraftContent("<p>نص</p>", "text")).toBe("<p>&lt;p&gt;نص&lt;/p&gt;</p>");
  });
  it("appends imageUrls under the body as editor images, not raw URL text", async () => {
    const { sanitize } = await import("isomorphic-dompurify");
    const first = "https://media.sabq.org/news/body-1.webp";
    const second = "https://media.sabq.org/news/body-2.webp";
    const html = normalizeDraftContent("فقرة أولى من الخبر.\n\nفقرة ثانية تكمل المتن.", undefined, [first, second, first]);
    expect(html.startsWith("<p>فقرة أولى من الخبر.</p>")).toBe(true);
    expect(html.indexOf("</p>")).toBeLessThan(html.indexOf("<img"));
    expect(html.match(/<img\b/g)).toHaveLength(2);
    for (const url of [first, second]) {
      expect(html).toContain(
        `<img src="${url}" alt="صورة" data-align="center" data-width="100%" class="sabq-article-image sabq-image--center" style="width: 100%; float: none; margin: 1.5rem auto; max-width: 100%; height: auto;">`,
      );
    }
    const visible = sanitize(html, {
      ADD_TAGS: ["iframe", "blockquote", "img", "figure", "figcaption"],
      ADD_ATTR: ["src", "class", "data-align", "data-width", "data-caption", "alt", "style"],
    }).replace(/\ssrc="[^"]*"/g, "");
    expect(visible).not.toContain(first);
    expect(visible).not.toContain(second);
  });
  it("keeps article text when HTML contains a closed img and drops handlers", async () => {
    const { sanitizeArticleHtml } = await import("../../server/utils/sanitizeHtml");
    const url = "https://media.sabq.org/news/inline.webp";
    const html = normalizeDraftContent(
      `<p>متن الخبر التجريبي الطويل.</p><img src="${url}" alt="ملعب" onerror="alert(1)">`,
      "html",
    );
    expect(html).toContain("<p>متن الخبر التجريبي الطويل.</p>");
    expect(html).toContain(`src="${url}"`);
    expect(html).toContain('alt="ملعب"');
    expect(html).toContain('class="sabq-article-image sabq-image--center"');
    expect(html).not.toContain("onerror");
    const published = sanitizeArticleHtml(html);
    expect(published).toContain(`src="${url}"`);
    expect(published).toContain('data-width="100%"');
    expect(published).toContain('data-align="center"');
    expect(published).not.toMatch(/onerror/i);
    const stripped = normalizeDraftContent(
      '<p>متن كافٍ للخبر التجريبي هنا.</p><img src="javascript:alert(1)">',
      "html",
    );
    expect(stripped).toContain("متن كافٍ للخبر التجريبي هنا.");
    expect(stripped).not.toContain("javascript:");
    expect(stripped).not.toContain("<img");
  });
  it("drops an unclosed img tag instead of swallowing the following paragraphs", () => {
    const html = normalizeDraftContent(
      '<img src="https://media.sabq.org/news/broken.webp"\n<p>متن الخبر الذي يجب أن يبقى ظاهراً في المعاينة.</p>',
      "html",
    );
    expect(html).toContain("<p>متن الخبر الذي يجب أن يبقى ظاهراً في المعاينة.</p>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("broken.webp");
  });
  it("turns a standalone media.sabq.org paragraph into an image and leaves URLs inside sentences as text", () => {
    const url = "https://media.sabq.org/news/line.webp";
    const fromLine = normalizeDraftContent(`فقرة الخبر التجريبي الأولى.\n\n${url}`);
    expect(fromLine).toContain("<p>فقرة الخبر التجريبي الأولى.</p>");
    expect(fromLine).toContain(`src="${url}"`);
    expect(fromLine).not.toContain(`<p>${url}</p>`);
    const sentence = normalizeDraftContent(`انظر ${url} داخل الخبر التجريبي الطويل.`);
    expect(sentence).not.toContain("<img");
    expect(sentence).toContain(url);
  });
  it("appends new body images without rewriting an editor image already in the draft", () => {
    const existing =
      '<p>محرر</p>\n<img src="https://media.sabq.org/news/old.webp" alt="قديم" data-width="25%" class="sabq-article-image sabq-image--left">';
    const next = appendBotDraftBodyImages(existing, [
      "https://media.sabq.org/news/old.webp",
      "https://media.sabq.org/news/new.webp",
    ]);
    expect(next).toContain('data-width="25%"');
    expect(next).toContain("sabq-image--left");
    expect(next.indexOf("old.webp")).toBeLessThan(next.indexOf("new.webp"));
    expect(next.match(/<img\b/g)).toHaveLength(2);
    expect(appendBotDraftBodyImages(existing, ["https://media.sabq.org/news/old.webp"])).toBe(existing);
  });
  it("builds Arabic slugs like the dashboard does", () => {
    expect(generateArabicSlug("  خبر: عاجل!! من الرياض  ")).toBe("خبر-عاجل-من-الرياض");
    expect(generateArabicSlug("Hello World 2026")).toBe("hello-world-2026");
  });
  it("accepts publishable category statuses visible and historical active", () => {
    expect(isAssignableBotCategoryStatus("visible")).toBe(true);
    expect(isAssignableBotCategoryStatus("active")).toBe(true);
    expect(isAssignableBotCategoryStatus("inactive")).toBe(false);
    expect(isAssignableBotCategoryStatus("deleted")).toBe(false);
    expect(isAssignableBotCategoryStatus(null)).toBe(false);
    expect(isAssignableBotCategoryStatus(undefined)).toBe(false);
    expect(isAssignableBotCategoryStatus("")).toBe(false);
  });
  it("explains why a ready or published row cannot be updated or marked ready again", () => {
    expect(botDraftContentBlockedMessage(BOT_DRAFT_READY_STATUS)).toContain("جاهزة للنشر");
    expect(botDraftReadyBlockedMessage(BOT_DRAFT_READY_STATUS)).toContain("بالفعل");
    expect(botDraftReadyBlockedMessage("published")).toContain("لم تعد مسودة");
    expect(botDraftContentBlockedMessage("archived")).toContain("لم تعد مسودة");
  });
  it("marks a published article (any source) and a bot draft as updatable and other states as not", () => {
    vi.stubEnv("PUBLIC_SITE_URL", "https://sabq.org/");
    const now = new Date("2026-09-20T10:00:00Z");
    const row = {
      id: "art-9", status: "published", title: "ت", subtitle: null, slug: "ت", excerpt: null, categoryId: null, imageUrl: null,
      sourceUrl: null, seo: { metaTitle: "عنوان SEO", metaDescription: "وصف SEO", keywords: ["أ"] }, source: "bot", sourceMetadata: { type: "bot", bot: "grok-bot", clientReference: "g-1" },
      createdAt: now, updatedAt: now,
    } as any;
    expect(toBotDraftResponse({ ...row, englishSlug: "abc12xy" }, "local")).toMatchObject({
      status: "published", updatable: true, bot: "grok-bot", clientReference: "g-1", keywords: ["أ"], seoTitle: "عنوان SEO", seoDescription: "وصف SEO", categorySlug: "local",
      editUrl: "https://sabq.org/dashboard/articles/art-9/edit", createdAt: now.toISOString(),
      bodyImageUrls: [],
      publicUrl: "https://sabq.org/article/abc12xy",
      publishedAt: null,
      scheduledAt: null,
      isFeatured: false,
      newsType: "regular",
      hideFromHomepage: false,
    });
    const ready = toBotDraftResponse({ ...row, status: BOT_DRAFT_READY_STATUS }, "local");
    expect(ready).toMatchObject({ status: BOT_DRAFT_READY_STATUS, updatable: false, editUrl: ready.editUrl, previewUrl: expect.stringContaining("/preview") });
    expect(toBotDraftResponse({ ...row, status: "archived" }, "local").updatable).toBe(false);
    expect(toBotDraftResponse({ ...row, status: "scheduled" }, "local").updatable).toBe(false);
    expect(toBotDraftResponse({ ...row, source: "manual", sourceMetadata: null }, "local")).toMatchObject({
      updatable: true, source: "manual", bot: null, clientReference: null,
    });
    expect(toBotDraftResponse({ ...row, source: "manual", status: "draft" }, "local").updatable).toBe(false);
    expect(toBotDraftResponse({ ...row, source: "manual", status: "scheduled" }, "local").updatable).toBe(false);
    expect(toBotDraftResponse({ ...row, source: "manual", status: "archived" }, "local").updatable).toBe(false);
    expect(toBotDraftResponse({ ...row, status: "draft" }, "local").updatable).toBe(true);
  });
  it("returns body image URLs and keeps the article text out of the response", () => {
    const now = new Date("2026-09-22T10:00:00Z");
    const row = {
      id: "art-9", status: "draft", title: "ت", subtitle: null, slug: "ت", excerpt: null, categoryId: null,
      imageUrl: "https://media.sabq.org/news/cover.webp",
      content: normalizeDraftContent("متن تجريبي طويل بما يكفي.", undefined, ["https://media.sabq.org/news/body.webp"]),
      sourceUrl: null, seo: null, source: "bot", sourceMetadata: { type: "bot" },
      createdAt: now, updatedAt: now,
    } as any;
    const response = toBotDraftResponse(row, null);
    expect(response.bodyImageUrls).toEqual(["https://media.sabq.org/news/body.webp"]);
    expect(response.imageUrl).toBe("https://media.sabq.org/news/cover.webp");
    expect(JSON.stringify(response)).not.toContain("متن تجريبي");
    expect(toBotDraftResponse(row, null, { includeContent: true })).toMatchObject({
      content: row.content,
      contentFormat: "html",
    });
  });
  it("parses future Riyadh offsets and rejects past or naive times", () => {
    const now = new Date("2026-09-24T12:00:00.000Z");
    const riyadh = parseBotDraftPublishAt("2026-09-24T18:30:00+03:00", now);
    expect(riyadh.ok).toBe(true);
    if (riyadh.ok) expect(riyadh.publishAt.toISOString()).toBe("2026-09-24T15:30:00.000Z");
    const utc = parseBotDraftPublishAt("2026-09-24T15:30:00Z", now);
    expect(utc.ok).toBe(true);
    expect(parseBotDraftPublishAt("2020-01-01T00:00:00Z", now).ok).toBe(false);
    expect(parseBotDraftPublishAt("2026-09-24T12:00:00.000Z", now).ok).toBe(false);
    expect(parseBotDraftPublishAt("2026-09-24T18:30:00", now).ok).toBe(false);
    expect(parseBotDraftPublishAt("not-a-date", now).ok).toBe(false);
  });
  it("hides editor rows and blocks publish of published, scheduled, and archived rows", () => {
    expect(botDraftReleaseBlock(null)).toMatchObject({ httpStatus: 404, code: "not_found" });
    expect(botDraftReleaseBlock({ source: "dashboard", status: "draft" })).toMatchObject({ httpStatus: 404, code: "not_found" });
    expect(botDraftReleaseBlock({ source: BOT_DRAFT_SOURCE, status: "draft" })).toBeNull();
    expect(botDraftReleaseBlock({ source: BOT_DRAFT_SOURCE, status: BOT_DRAFT_READY_STATUS })).toBeNull();
    expect(botDraftReleaseBlock({ source: BOT_DRAFT_SOURCE, status: "published" })).toMatchObject({
      httpStatus: 409,
      code: "not_a_draft",
      details: { status: "published" },
    });
    expect(botDraftPublishBlockedMessage("scheduled")).toContain("مجدولة");
    expect(botDraftPublishBlockedMessage("archived")).toContain("مؤرشفة");
  });
  it("builds publish and schedule writes without touching attribution", () => {
    vi.stubEnv("PUBLIC_SITE_URL", "https://sabq.org");
    const now = new Date("2026-09-24T12:00:00.000Z");
    const publish = buildBotDraftPublishUpdate(now, null);
    expect(publish).toEqual({
      status: "published",
      publishType: "instant",
      publishedAt: now,
      scheduledAt: null,
      updatedAt: now,
      displayOrder: Math.floor(now.getTime() / 1000),
    });
    expect(publish).not.toHaveProperty("authorId");
    expect(publish).not.toHaveProperty("reporterId");
    const when = new Date("2026-09-24T15:30:00.000Z");
    const schedule = buildBotDraftScheduleUpdate(when, now);
    expect(schedule).toEqual({
      status: "scheduled",
      publishType: "scheduled",
      scheduledAt: when,
      updatedAt: now,
    });
    expect(schedule).not.toHaveProperty("authorId");
    const archived = buildBotDraftArchiveUpdate(now, "  خبر مكرر  ");
    expect(archived).toEqual({
      status: "archived",
      reviewStatus: null,
      updatedAt: now,
      reviewNotes: "خبر مكرر",
    });
    expect(buildBotDraftArchiveUpdate(now, "   ")).not.toHaveProperty("reviewNotes");
    expect(archived).not.toHaveProperty("authorId");
    const rescheduled = buildBotDraftRescheduleUpdate(when, now);
    expect(rescheduled).toMatchObject({ status: "scheduled", publishType: "scheduled", scheduledAt: when });
    expect(rescheduled).not.toHaveProperty("authorId");
    const draftAgain = buildBotDraftUnscheduleUpdate(now);
    expect(draftAgain).toEqual({
      status: "draft",
      publishType: "instant",
      scheduledAt: null,
      updatedAt: now,
    });
    expect(draftAgain).not.toHaveProperty("id");
    const restored = buildBotDraftRestoreUpdate(now);
    expect(restored).toEqual({ status: "draft", publishType: "instant", scheduledAt: null, updatedAt: now });
    expect(restored).not.toHaveProperty("publishedAt");
    expect(botDraftArchivedBlock({ source: BOT_DRAFT_SOURCE, status: "archived" })).toBeNull();
    expect(botDraftArchivedBlock({ source: BOT_DRAFT_SOURCE, status: "published" })).toMatchObject({
      httpStatus: 409,
      code: "not_archived",
      details: { status: "published" },
    });
    expect(botDraftArchivedBlock(undefined)).toMatchObject({ httpStatus: 404, code: "not_found" });
    expect(buildBotDraftVisibilityUpdate({ isFeatured: true, newsType: "breaking" }, now)).toEqual({
      updatedAt: now,
      isFeatured: true,
      newsType: "breaking",
    });
    expect(buildBotDraftVisibilityUpdate({ hideFromHomepage: false }, now)).not.toHaveProperty("newsType");
    expect(botDraftPublishedBlock(null)).toMatchObject({ code: "not_found" });
    expect(botDraftPublishedBlock({ source: "dashboard", status: "published" })).toMatchObject({ code: "not_found" });
    expect(botDraftPublishedBlock({ source: BOT_DRAFT_SOURCE, status: "published" })).toBeNull();
    expect(botDraftPublishedBlock({ source: BOT_DRAFT_SOURCE, status: "scheduled" })).toMatchObject({
      code: "not_published",
      details: { status: "scheduled" },
    });
    expect(botDraftScheduledBlock({ source: BOT_DRAFT_SOURCE, status: "published" })).toMatchObject({
      code: "not_scheduled",
      details: { status: "published" },
    });
    expect(botDraftScheduledBlock({ source: BOT_DRAFT_SOURCE, status: "scheduled" })).toBeNull();
    expect(botDraftPublicUrl("abc12xy", "عنوان")).toBe("https://sabq.org/article/abc12xy");
    expect(botDraftPublicUrl(null, "عنوان")).toBe(`https://sabq.org/article/${encodeURIComponent("عنوان")}`);
    expect(botDraftPublicUrl("", "")).toBeNull();
  });
});

describe("published bot content edit rules", () => {
  const dialect = new PgDialect();

  it("allows any published row and a bot draft, and rejects archived, deleted, and non-bot unpublished rows", () => {
    expect(botDraftContentEditBlock({ source: BOT_DRAFT_SOURCE, status: "published" })).toBeNull();
    expect(botDraftContentEditBlock({ source: BOT_DRAFT_SOURCE, status: "draft" })).toBeNull();
    expect(botDraftContentEditBlock({ source: "manual", status: "published" })).toBeNull();
    expect(botDraftContentEditBlock({ source: "email", status: "published" })).toBeNull();
    expect(botDraftContentEditBlock({ source: null, status: "published" })).toBeNull();
    expect(botDraftContentEditBlock({ source: BOT_DRAFT_SOURCE, status: "archived" })).toMatchObject({
      httpStatus: 409,
      code: "not_a_draft",
      details: { status: "archived" },
    });
    expect(botDraftContentEditBlock({ source: BOT_DRAFT_SOURCE, status: "deleted" })).toMatchObject({
      httpStatus: 409,
      code: "not_a_draft",
      details: { status: "deleted" },
    });
    expect(botDraftContentEditBlock({ source: "manual", status: "draft" })).toMatchObject({
      httpStatus: 404,
      code: "not_found",
    });
    for (const status of ["scheduled", "archived", BOT_DRAFT_READY_STATUS]) {
      expect(botDraftContentEditBlock({ source: "manual", status })).toMatchObject({ httpStatus: 404, code: "not_found" });
    }
    expect(botDraftContentEditBlock(null)).toMatchObject({ httpStatus: 404, code: "not_found" });
  });

  it("rejects only bot-reference fields on a published article and keeps the public identity", () => {
    expect(findDisallowedPublishedContentFields({ title: "عنوان جديد للخبر", categorySlug: "local", imageUrls: [] })).toEqual([]);
    expect(findDisallowedPublishedContentFields({ categoryId: "cat-1", notes: "ملاحظة", clientReference: "r" })).toEqual([
      "clientReference",
      "notes",
    ]);
    expect(findDisallowedPublishedContentFields({ title: "عنوان جديد للخبر", keywords: ["سبق"] })).toEqual([]);
    expect(findDisallowedPublishedContentFields({ title: "عنوان جديد للخبر", seoTitle: "عنوان SEO" })).toEqual([]);
    expect(findDisallowedPublishedContentFields({
      title: "عنوان جديد للخبر",
      riskLabel: "needs_look",
      updateReason: "تصحيح رقم",
    })).toEqual([]);

    const now = new Date("2026-09-26T08:00:00.000Z");
    const patch = buildPublishedBotContentPatch(
      { seo: { metaTitle: "قديم", keywords: ["قديم"] } },
      {
        title: "عنوان محدّث للخبر المنشور",
        excerpt: "موجز جديد",
        keywords: ["جديد"],
        seoTitle: "عنوان SEO جديد",
        seoDescription: "وصف SEO جديد",
        content: "<p>متن الخبر المنشور بعد التعديل يكفي للحد الأدنى.</p>",
        contentFormat: "html",
      },
      now,
    );
    expect(patch.title).toBe("عنوان محدّث للخبر المنشور");
    expect(patch.excerpt).toBe("موجز جديد");
    expect(patch.aiSummary).toBe("موجز جديد");
    expect(patch.aiBullets).toBeNull();
    expect(patch.updatedAt).toEqual(now);
    expect(patch.seo).toEqual({ metaTitle: "عنوان SEO جديد", metaDescription: "وصف SEO جديد", keywords: ["جديد"] });
    expect(buildBotDraftSeoPatch({ metaTitle: "قديم", metaDescription: "قديم", keywords: ["ك"] }, { seoTitle: null })).toEqual({
      metaDescription: "قديم",
      keywords: ["ك"],
    });
    expect(patch.content).toContain("متن الخبر المنشور");
    for (const key of ["status", "publishedAt", "slug", "englishSlug", "authorId", "reporterId", "categoryId", "scheduledAt"]) {
      expect(patch).not.toHaveProperty(key);
    }
    const seoSql = patch.seoMetadata as { queryChunks?: unknown } | undefined;
    expect(seoSql).toBeTruthy();
    const query = dialect.sqlToQuery(patch.seoMetadata as never);
    expect(query.sql).toContain("editorialModifiedAt");
    expect(query.sql).not.toContain("slug");
  });
});


describe("personal publisher token routing", () => {
  const principal = { userId: "u-1", tokenId: "t-1", email: "one@example.test", name: "ناشر", expiresAt: new Date("2027-01-01"), capabilities: ["read"] };
  it("accepts personal identity even when the legacy token service is unconfigured", async () => {
    vi.stubEnv("BOT_DRAFTS_API_TOKENS", "");
    state.personalAuth.mockResolvedValue(principal);
    const res = await call("GET", "/api/internal/bot-drafts/me", undefined, "botpub_valid_personal_credential");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user.id).toBe("u-1");
    expect(body).not.toHaveProperty("sensitiveOverride");
    expect(state.personalAuth).toHaveBeenCalledWith("botpub_valid_personal_credential");
  });
  it("rejects revoked personal tokens without legacy fallback", async () => {
    state.personalAuth.mockResolvedValue(null);
    expect((await call("GET", "/api/internal/bot-drafts/me", undefined, "botpub_revoked_credential")).status).toBe(401);
  });
  it("passes personal ownership context to the read service", async () => {
    state.personalAuth.mockResolvedValue(principal);
    state.get.mockResolvedValue(null);
    expect((await call("GET", "/api/internal/bot-drafts/other-id", undefined, "botpub_valid_personal_credential")).status).toBe(404);
    expect(state.get).toHaveBeenCalledWith("other-id", { name: "publisher-u-1", personal: principal });
  });
  it("advertises report access separately and keeps the picker available on audit failure", async () => {
    state.personalAuth.mockResolvedValue(principal);
    state.roles.mockResolvedValue(["system_admin"]);
    state.audit.mockResolvedValue(true);
    const choices = () => call("GET", "/api/internal/bot-drafts/publishers", undefined, "botpub_valid_personal_credential");
    expect(await (await choices()).json()).toMatchObject({ canViewReport: true });
    state.audit.mockRejectedValueOnce(new Error("audit unavailable"));
    expect(await (await choices()).json()).toMatchObject({ canChangeAfterPublish: true, canViewReport: false });
  });
  it("serves private reports only after checking current roles and audit access", async () => {
    const path = "/api/internal/bot-drafts/admin/report?from=2026-12-10T21:00:00Z&limit=50";
    const token = "botpub_valid_personal_credential";
    state.personalAuth.mockResolvedValue(principal);
    state.roles.mockResolvedValue(["system_admin"]);
    state.audit.mockResolvedValue(false);
    expect((await call("GET", path, undefined, NASHR)).status).toBe(403);
    expect((await call("GET", path, undefined, token)).status).toBe(403);
    expect(state.report).not.toHaveBeenCalled();
    state.audit.mockResolvedValue(true);
    state.report.mockResolvedValue({ schemaVersion: 1 });
    const response = await call("GET", path, undefined, token);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(state.audit).toHaveBeenCalledWith(principal.userId, "system.view_audit");
    expect(state.report).toHaveBeenCalledWith(expect.objectContaining({ from: new Date("2026-12-10T21:00:00Z"), limit: 50 }));
    state.roles.mockResolvedValue(["editor"]);
    expect((await call("GET", path, undefined, token)).status).toBe(403);
    expect(state.report).toHaveBeenCalledTimes(1);
  });
  it("scopes similar stories to the personal publisher and omits agency metadata", async () => {
    state.personalAuth.mockResolvedValue(principal);
    state.roles.mockResolvedValue(["editor"]);
    state.audit.mockResolvedValue(false);
    state.duplicates.mockResolvedValue([{ id: "story", status: "scheduled", agency: { name: "وكالة" } }]);
    const path = "/api/internal/bot-drafts/duplicates";
    const body = { title: "سبق تعلن إطلاق منتدى الإعلام", excludeId: "current" };
    const response = await call("POST", path, body, "botpub_valid_personal_credential");
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.scope).toBe("personal");
    expect(data.items[0]).not.toHaveProperty("agency");
    expect(state.duplicates).toHaveBeenCalledWith(expect.objectContaining(body), "personal", expect.anything());
    expect((await call("POST", path, body, NASHR)).status).toBe(403);
  });
  it("returns bounded history through the personal token only", async () => {
    state.personalAuth.mockResolvedValue(principal);
    state.history.mockResolvedValue({
      items: [{ id: "art-1", status: "published", publishedAt: "2026-10-01T12:00:00.000Z", publisherName: "محرر" }],
      canViewPublisherNames: true,
    });
    const response = await call("GET", "/api/internal/bot-drafts/history?ids=art-1,art-1,art_2", undefined, "botpub_valid_personal_credential");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ canViewPublisherNames: true });
    expect(state.history).toHaveBeenCalledWith(["art-1", "art_2"], { name: "publisher-u-1", personal: principal });
    expect((await call("GET", "/api/internal/bot-drafts/history?ids=art-1", undefined, NASHR)).status).toBe(403);
  });
  it("rejects invalid or oversized history id lists before querying", async () => {
    state.personalAuth.mockResolvedValue(principal);
    expect((await call("GET", "/api/internal/bot-drafts/history?ids=bad.id", undefined, "botpub_valid_personal_credential")).status).toBe(400);
    expect((await call("GET", "/api/internal/bot-drafts/history?ids=,%20,%20", undefined, "botpub_valid_personal_credential")).status).toBe(400);
    const ids = Array.from({ length: 101 }, (_, index) => `id-${index}`).join(",");
    expect((await call("GET", `/api/internal/bot-drafts/history?ids=${ids}`, undefined, "botpub_valid_personal_credential")).status).toBe(400);
    expect(state.history).not.toHaveBeenCalled();
  });
  it("rejects reviewer verdicts and unauthorized uploads before performing work", async () => {
    state.personalAuth.mockResolvedValue(principal);
    expect((await call("POST", "/api/internal/bot-drafts/a/verdict", { verdict: "ok", reviewerName: "fake" }, "botpub_valid_personal_credential")).status).toBe(403);
    expect(state.verdict).not.toHaveBeenCalled();
    expect((await uploadCall(undefined, "a.jpg", "botpub_valid_personal_credential")).status).toBe(403);
    expect(state.uploadImage).not.toHaveBeenCalled();
  });
});

describe("infographic drafts", () => {
  it("accepts the infographic flag and a 16:9 banner, keeps articleType forbidden", () => {
    const body = {
      title: "إنفوجرافيك| ثلاثة شواهين في مزاد الصقور",
      content: "بيعت ثلاثة صقور بمبلغ 310 آلاف ريال في الليلة الـ19.",
      imageUrl: "https://media.sabq.org/news/vertical.webp",
      infographic: true,
      infographicBannerUrl: "https://media.sabq.org/news/banner.webp",
    };
    expect(botDraftCreateSchema.safeParse(body).success).toBe(true);
    expect(botDraftUpdateSchema.safeParse({ infographic: false }).success).toBe(true);
    expect(botDraftCreateSchema.safeParse({ ...body, infographicBannerUrl: "http://x.test/a.png" }).success).toBe(false);
    expect(findForbiddenBotDraftFields({ ...body, articleType: "infographic" })).toEqual(["articleType"]);
  });

  it("lets a published row change only the banner, not the type", () => {
    expect(findDisallowedPublishedContentFields({ infographicBannerUrl: null })).toEqual([]);
    expect(findDisallowedPublishedContentFields({ infographic: true })).toEqual(["infographic"]);
    const patch = buildPublishedBotContentPatch(
      { seo: null },
      { infographicBannerUrl: "https://media.sabq.org/news/banner.webp" },
      new Date("2026-11-07T12:00:00.000Z"),
    );
    expect(patch.infographicBannerUrl).toBe("https://media.sabq.org/news/banner.webp");
    expect(patch).not.toHaveProperty("articleType");
  });

  it("treats a personal-token infographic with the newspaper byline like news", () => {
    const bot = { name: "p", personal: { userId: "u", tokenId: "t" } } as any;
    const row = { authorId: SABQ_NEWSPAPER_ACCOUNT_ID, reporterId: SABQ_NEWSPAPER_ACCOUNT_ID };
    expect(isPersonalBotNewspaperNews(bot, { ...row, articleType: "infographic" })).toBe(true);
    expect(isPersonalBotNewspaperNews(bot, { ...row, articleType: "opinion" })).toBe(false);
  });
});
