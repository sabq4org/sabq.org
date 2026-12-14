import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
  uploads: [] as Array<Record<string, unknown>>,
  uploadResult: { success: true, deliveryUrl: "https://media.sabq.org/news/x/w800.webp" } as Record<string, unknown>,
}));

vi.mock("../../server/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => state.rows }) }) }),
    update: () => ({ set: (values: Record<string, unknown>) => ({ where: async () => { state.updates.push(values); } }) }),
  },
}));
vi.mock("../../server/services/newsImageStorageService", () => ({
  newsImageStorageService: {
    upload: async (input: Record<string, unknown>) => {
      state.uploads.push(input);
      return state.uploadResult;
    },
  },
}));
vi.mock("../../server/services/entityPagesService", () => ({ clearEntityPagesCache: vi.fn() }));

import { guardedLookup, isPublicIpAddress, parsePublicImageUrl, PublicImageFetchError } from "../../server/utils/publicImageFetch";
import {
  EntityImageError,
  parseEntityImageInput,
  prepareEntityImage,
  setEntityImage,
} from "../../server/services/entityImageService";
import { readEntityPageMeta } from "../../shared/entityPages";
import { makeMcpOperation, findSensitiveBodyKeys } from "../../shared/mcpDashboard";

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 30, g: 155, b: 230 } } }).png().toBuffer();
}

describe("isPublicIpAddress", () => {
  it("rejects private, loopback, metadata and mapped addresses", () => {
    for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:127.0.0.1"]) {
      expect(isPublicIpAddress(ip), ip).toBe(false);
    }
  });
  it("accepts public addresses", () => {
    for (const ip of ["8.8.8.8", "185.93.0.1", "2606:4700::1111", "::ffff:8.8.8.8"]) {
      expect(isPublicIpAddress(ip), ip).toBe(true);
    }
  });
});

describe("guardedLookup", () => {
  it("fails the connection when a name resolves to a private address", async () => {
    const error = await new Promise<Error | null>((resolve) => guardedLookup("localhost", {}, (err) => resolve(err)));
    expect(error).toBeInstanceOf(PublicImageFetchError);
  });
});

describe("parsePublicImageUrl", () => {
  it("accepts public https urls", () => {
    expect(parsePublicImageUrl("https://www.spa.gov.sa/img/a.jpg").hostname).toBe("www.spa.gov.sa");
  });
  it("rejects http, credentials, odd ports, localhost and private literals", () => {
    for (const url of ["http://spa.gov.sa/a.jpg", "https://u:p@spa.gov.sa/a.jpg", "https://spa.gov.sa:8443/a.jpg", "https://localhost/a.jpg", "https://169.254.169.254/latest", "https://[::1]/a", "file:///etc/passwd", "nonsense"]) {
      expect(() => parsePublicImageUrl(url), url).toThrow(PublicImageFetchError);
    }
  });
});

describe("parseEntityImageInput", () => {
  it("requires exactly one of url/dataBase64 and a source name", () => {
    expect(() => parseEntityImageInput({ sourceName: "واس" })).toThrow(EntityImageError);
    expect(() => parseEntityImageInput({ url: "https://a.sa/x.jpg", dataBase64: "AAAA", mimeType: "image/png", sourceName: "واس" })).toThrow(EntityImageError);
    expect(() => parseEntityImageInput({ url: "https://a.sa/x.jpg" })).toThrow(/مصدر/);
    expect(parseEntityImageInput({ url: " https://a.sa/x.jpg ", sourceName: " واس " })).toEqual({
      url: "https://a.sa/x.jpg", dataBase64: undefined, mimeType: undefined, sourceName: "واس", sourceUrl: undefined,
    });
  });
  it("rejects unknown fields and bad inline types", () => {
    expect(() => parseEntityImageInput({ url: "https://a.sa/x.jpg", sourceName: "واس", status: "active" })).toThrow(/غير معروفة/);
    expect(() => parseEntityImageInput({ dataBase64: "AAAA", mimeType: "image/gif", sourceName: "واس" })).toThrow(EntityImageError);
    expect(() => parseEntityImageInput({ url: "https://a.sa/x.jpg", sourceName: "واس", sourceUrl: "javascript:alert(1)" })).toThrow(EntityImageError);
  });
});

describe("prepareEntityImage", () => {
  it("converts to webp and caps the longest side at 800", async () => {
    const out = await prepareEntityImage(await png(1600, 1200));
    expect(out.width).toBe(800);
    expect(out.height).toBe(600);
    expect((await sharp(out.webp).metadata()).format).toBe("webp");
  });
  it("rejects tiny images and non-images", async () => {
    await expect(prepareEntityImage(await png(120, 300))).rejects.toMatchObject({ code: "image_too_small" });
    await expect(prepareEntityImage(Buffer.from("<svg></svg>"))).rejects.toMatchObject({ code: "invalid_image" });
  });
});

describe("setEntityImage", () => {
  const page = { kind: "person", role: "وزير الطاقة", lead: "..." };
  beforeEach(() => {
    state.rows = [{ id: "e1", slug: "وزير-الطاقة", imageUrl: null, metadata: { position: "x", page } }];
    state.updates = [];
    state.uploads = [];
    state.uploadResult = { success: true, deliveryUrl: "https://media.sabq.org/news/x/w800.webp" };
  });

  it("uploads a webp, sets image_url and keeps the page valid with its credit", async () => {
    const dataBase64 = (await png(900, 900)).toString("base64");
    const result = await setEntityImage("وزير-الطاقة", parseEntityImageInput({ dataBase64, mimeType: "image/png", sourceName: "واس", sourceUrl: "https://www.spa.gov.sa/" }), "muse-user");
    expect(state.uploads[0]).toMatchObject({ mimeType: "image/webp", purpose: "article-entity-image" });
    expect(result.imageUrl).toBe("https://media.sabq.org/news/x/w800.webp");
    const saved = state.updates[0] as { imageUrl: string; metadata: unknown };
    expect(saved.imageUrl).toBe(result.imageUrl);
    // metadata تُحدَّث بـjsonb_set (لا تستبدل الوصف كله)، والقيمة المحفوظة تبقي الصفحة صالحة.
    expect(saved.metadata).not.toHaveProperty("page");
    const meta = readEntityPageMeta({ page: { ...page, imageCredit: result.imageCredit } });
    expect(meta?.role).toBe("وزير الطاقة");
    expect(meta?.imageCredit).toMatchObject({ name: "واس", url: "https://www.spa.gov.sa/" });
    expect(meta?.imageCredit?.at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("404s for entities without a page and does not write on upload failure", async () => {
    state.rows = [{ id: "e2", slug: "x", imageUrl: null, metadata: { position: "x" } }];
    const input = parseEntityImageInput({ dataBase64: (await png(400, 400)).toString("base64"), mimeType: "image/png", sourceName: "واس" });
    await expect(setEntityImage("x", input, "u")).rejects.toMatchObject({ status: 404 });
    state.rows = [{ id: "e1", slug: "وزير-الطاقة", imageUrl: null, metadata: { page } }];
    state.uploadResult = { success: false, error: "boom" };
    await expect(setEntityImage("وزير-الطاقة", input, "u")).rejects.toMatchObject({ status: 502 });
    expect(state.updates).toHaveLength(0);
  });

  it("does not upload or write when the request was closed", async () => {
    const input = parseEntityImageInput({ dataBase64: (await png(400, 400)).toString("base64"), mimeType: "image/png", sourceName: "واس" });
    await expect(setEntityImage("وزير-الطاقة", input, "u", () => true)).rejects.toMatchObject({ code: "cancelled" });
    expect(state.uploads).toHaveLength(0);
    expect(state.updates).toHaveLength(0);
  });

  it("refuses urls that point inside the network before any fetch", async () => {
    await expect(setEntityImage("وزير-الطاقة", parseEntityImageInput({ url: "https://169.254.169.254/latest/meta-data", sourceName: "x" }), "u")).rejects.toMatchObject({ code: "blocked_host", status: 400 });
    expect(state.updates).toHaveLength(0);
  });
});

describe("MCP catalog", () => {
  it("exposes the image operation as a plain write, with no sensitive body keys", () => {
    const op = makeMcpOperation("post", "/api/admin/entity-pages/:slug/image");
    expect(op).toMatchObject({ tier: "write", domain: "entity-pages", pathParams: ["slug"] });
    expect(findSensitiveBodyKeys({ url: "https://a.sa/x.jpg", dataBase64: "", mimeType: "image/png", sourceName: "واس", sourceUrl: "https://a.sa" })).toEqual([]);
  });
});

describe("MCP bots page label", () => {
  it("shows the image operation in the editing area with an Arabic name", async () => {
    const { areaOfDomain, operationLabelAr } = await import("../../shared/mcpBotsAdmin");
    expect(areaOfDomain("entity-pages")).toBe("edit");
    expect(operationLabelAr("POST", "/api/admin/entity-pages/:slug/image", "entity-pages")).toBe("رفع صورة الكيان ومصدرها");
  });
});
