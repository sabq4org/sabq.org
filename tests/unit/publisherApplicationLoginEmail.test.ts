// 2026-12-02: a publisher application whose login email already belongs to a Sabq account could
// never be approved (approval creates a new account with that email). The form now refuses it at
// submit time, on the login-email field, before the logo is stored or anything is saved.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";

const service = vi.hoisted(() => ({
  isLoginEmailRegistered: vi.fn(async (_email: string) => false),
  hasPendingPublisherApplication: vi.fn(async () => false),
  createPublisherApplication: vi.fn(async (data: Record<string, unknown>) => ({ id: "f7c1aaaa-0000-0000-0000-000000000000", ...data })),
}));
const store = vi.hoisted(() => ({ upload: vi.fn(async () => ({ success: true, deliveryUrl: "https://img.example/logo" })) }));

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/rbac", () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  logActivity: vi.fn(),
}));
vi.mock("../../server/services/publisherApplicationService", () => ({
  PublisherApplicationError: class extends Error {},
  approvePublisherApplication: vi.fn(),
  listPublisherApplications: vi.fn(),
  rejectPublisherApplication: vi.fn(),
  ...service,
}));
vi.mock("../../server/services/publisherApplicationEmails", () => ({
  sendPublisherApplicationAdminNotice: vi.fn(async () => undefined),
  sendPublisherApplicationApproved: vi.fn(async () => undefined),
  sendPublisherApplicationReceived: vi.fn(async () => undefined),
  sendPublisherApplicationRejected: vi.fn(async () => undefined),
}));
vi.mock("../../server/services/publisherPortalService", () => ({ notifyAdmins: vi.fn(async () => undefined) }));
vi.mock("../../server/services/cloudflareImagesService", () => ({
  cloudflareImagesService: { isCloudflareConfigured: () => true, uploadToCloudflare: store.upload },
}));

import express from "express";
import sharp from "sharp";
import router from "../../server/routes/publisherApplications";

let server: Server;
let base = "";
let png: Buffer;

beforeAll(async () => {
  png = await sharp({ create: { width: 400, height: 400, channels: 3, background: "#1E9BE6" } }).png().toBuffer();
  const app = express();
  app.use(express.json());
  app.use(router);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  service.isLoginEmailRegistered.mockClear();
  service.createPublisherApplication.mockClear();
  store.upload.mockClear();
});

function submit(loginEmail: string) {
  const body = new FormData();
  const fields: Record<string, string> = {
    agencyName: "وكالة مدار للإعلام",
    contactPerson: "سارة العتيبي",
    email: "contact@madar.example",
    phoneNumber: "+966 55 123 4567",
    loginFirstName: "سارة",
    loginLastName: "العتيبي",
    loginEmail,
    consent: "true",
  };
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  body.append("logo", new Blob([new Uint8Array(png)], { type: "image/png" }), "logo.png");
  return fetch(`${base}/api/publisher-applications`, { method: "POST", body });
}

const check = (body: unknown) =>
  fetch(`${base}/api/publisher-applications/check-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /api/publisher-applications/check-email", () => {
  it("warns before submit when the email is registered, and stays quiet otherwise", async () => {
    service.isLoginEmailRegistered.mockResolvedValueOnce(true);
    const taken = await check({ email: " Sara@Madar.example ", kind: "individual" });
    expect(taken.headers.get("cache-control")).toContain("no-store");
    expect(await taken.json()).toEqual({ registered: true, message: expect.stringContaining("مسجّل لحساب في سبق") });
    expect(service.isLoginEmailRegistered).toHaveBeenCalledWith("sara@madar.example");
    expect(await (await check({ email: "new@madar.example" })).json()).toEqual({ registered: false });
  });

  it("refuses a malformed email without a lookup, and limits repeated checks", async () => {
    expect((await check({ email: "nope" })).status).toBe(400);
    expect(service.isLoginEmailRegistered).not.toHaveBeenCalled();
    let last = 0;
    for (let i = 0; i < 16; i++) last = (await check({ email: "a@b.example" })).status;
    expect(last).toBe(429);
  });
});

describe("POST /api/publisher-applications login email", () => {
  it("refuses a login email that already has a Sabq account, on that field, before saving", async () => {
    service.isLoginEmailRegistered.mockResolvedValueOnce(true);
    const res = await submit("Taken@Example.com");
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.field).toBe("loginEmail");
    expect(data.message).toMatch("مسجّل");
    expect(service.isLoginEmailRegistered).toHaveBeenCalledWith("taken@example.com");
    expect(store.upload).not.toHaveBeenCalled();
    expect(service.createPublisherApplication).not.toHaveBeenCalled();
  });

  it("still accepts a free login email", async () => {
    const res = await submit("new@madar.example");
    expect(service.isLoginEmailRegistered).toHaveBeenCalledWith("new@madar.example");
    expect(res.status).not.toBe(409);
  });
});
