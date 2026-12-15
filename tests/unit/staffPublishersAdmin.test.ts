import type { AddressInfo } from "node:net";
import express, { type NextFunction, type Request, type Response } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  audit: vi.fn(async () => undefined),
  manage: vi.fn(async () => ({ profile: {}, credits: [], members: [], editors: [] })),
  update: vi.fn(async () => ({ publisher: {}, oldValue: { isActive: true } })),
  addCredit: vi.fn(async () => ({ id: "c9" })),
  updateCredit: vi.fn(async () => ({ credit: { id: "c1" }, before: { expiryDate: null, isActive: true } })),
  news: vi.fn(async () => ({ items: [], nextCursor: null })),
  link: vi.fn(async () => ({ ok: true, message: "رُبط" })),
  create: vi.fn(async () => ({ ok: true, message: "أُنشئ" })),
  remove: vi.fn(async () => ({ ok: false, status: 400, message: "لا يمكن فك ربط مالك الوكالة" })),
  grant: vi.fn(async () => ({ ok: true, status: 201, message: "أُضيف" })),
  revoke: vi.fn(async () => ({ ok: true, status: 200, message: "أُزيل" })),
}));

vi.mock("../../server/services/staffPublishersService", () => ({
  StaffPublishersError: class extends Error {
    constructor(public status: number, public code: string, message: string) {
      super(message);
    }
  },
}));
vi.mock("../../server/services/staffPublishersAdminService", () => ({
  getStaffPublisherManage: h.manage,
  updateStaffPublisher: h.update,
  addStaffPublisherCredit: h.addCredit,
  updateStaffPublisherCredit: h.updateCredit,
  listStaffPublisherNews: h.news,
}));
vi.mock("../../server/services/publisherPortalService", () => ({
  addPublisherMemberByEmail: h.link,
  createPublisherMember: h.create,
  removePublisherMember: h.remove,
}));
vi.mock("../../server/services/publisherOnBehalfService", () => ({
  PublisherAccessNotReadyError: class extends Error {},
  grantPublisherEditor: h.grant,
  revokePublisherEditor: h.revoke,
  searchEditorCandidates: vi.fn(async () => []),
}));

import {
  creditState,
  decodeNewsCursor,
  encodeNewsCursor,
  newsBucket,
  newsPeriodStart,
  staffPublisherCreditCreateSchema,
  staffPublisherUpdateSchema,
} from "@shared/staffPublishersAdmin";
import { registerStaffPublishersAdminRoutes } from "../../server/routes/staffPublishersAdmin";

describe("news archive helpers", () => {
  it("labels agency stories like the agency file", () => {
    expect(newsBucket("published", "approved")).toMatchObject({ bucket: "published", statusLabel: "نُشر" });
    expect(newsBucket("scheduled", null)).toMatchObject({ bucket: "scheduled" });
    expect(newsBucket("archived", "pending")).toMatchObject({ bucket: "deleted", statusLabel: "محذوف" });
    expect(newsBucket("draft", "pending")).toMatchObject({ bucket: "pending", statusLabel: "بانتظارك" });
    expect(newsBucket("draft", "needs_changes")).toMatchObject({ bucket: "returned" });
    expect(newsBucket("draft", "rejected")).toMatchObject({ bucket: "returned", tone: "danger" });
  });

  it("round-trips the page cursor and refuses a forged one", () => {
    const at = new Date("2026-12-06T18:57:23.228Z");
    expect(decodeNewsCursor(encodeNewsCursor(at, "a3"))).toEqual({ at, id: "a3" });
    expect(decodeNewsCursor("2026-12-06T18:57:23.228Z|a3'; drop")).toBeNull();
    expect(decodeNewsCursor("nonsense|a3")).toBeNull();
    expect(decodeNewsCursor(undefined)).toBeNull();
  });

  it("starts «اليوم» at Riyadh midnight", () => {
    const now = new Date("2026-12-07T22:30:00.000Z"); // 01:30 on Dec 8 in Riyadh
    expect(newsPeriodStart("today", now)?.toISOString()).toBe("2026-12-07T21:00:00.000Z");
    expect(newsPeriodStart("week", now)?.toISOString()).toBe("2026-12-01T21:00:00.000Z");
    expect(newsPeriodStart("all", now)).toBeNull();
  });
});

describe("agency management inputs", () => {
  it("refuses unknown keys and empty edits", () => {
    expect(staffPublisherUpdateSchema.safeParse({ logoUrl: "x" }).success).toBe(false);
    expect(staffPublisherUpdateSchema.safeParse({}).success).toBe(false);
    expect(staffPublisherUpdateSchema.safeParse({ agencyNameEn: "", publishingEndsAt: null }).success).toBe(true);
    expect(staffPublisherUpdateSchema.safeParse({ publishingEndsAt: "7/12/2026" }).success).toBe(false);
  });

  it("applies the web's package rules", () => {
    const base = { packageName: "باقة 2027", period: "yearly", startDate: "2027-01-01" };
    expect(staffPublisherCreditCreateSchema.safeParse({ ...base, totalCredits: 0 }).success).toBe(false);
    expect(staffPublisherCreditCreateSchema.safeParse({ ...base, isUnlimited: true }).success).toBe(false);
    expect(staffPublisherCreditCreateSchema.safeParse({ ...base, isUnlimited: true, expiryDate: "2027-12-31" }).success).toBe(true);
    expect(staffPublisherCreditCreateSchema.safeParse({ ...base, totalCredits: 20, expiryDate: "2026-12-31" }).success).toBe(false);
  });

  it("derives the package state", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    const c = { isActive: true, isUnlimited: false, remainingCredits: 3, startDate: new Date("2026-12-01"), expiryDate: new Date("2027-03-01") };
    expect(creditState(c, now)).toBe("active");
    expect(creditState({ ...c, isActive: false }, now)).toBe("disabled");
    expect(creditState({ ...c, remainingCredits: 0 }, now)).toBe("exhausted");
    expect(creditState({ ...c, isUnlimited: true, remainingCredits: 0 }, now)).toBe("active");
    expect(creditState({ ...c, expiryDate: new Date("2026-12-01") }, now)).toBe("expired");
    expect(creditState({ ...c, startDate: new Date("2027-01-01") }, now)).toBe("upcoming");
  });
});

describe("staff publishers admin routes", () => {
  let base = "";
  let server: ReturnType<express.Express["listen"]>;
  let caps = { view: true, decide: true };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const router = express.Router();
    const requireStaffAuth = (req: Request, _res: Response, next: NextFunction) => {
      (req as any).staffAuth = { user: { id: "u1" }, roles: [], capabilities: { canPublishers: caps } };
      next();
    };
    registerStaffPublishersAdminRoutes(router, {
      requireStaffAuth,
      sendError: (res, status, body) => res.status(status).json(body),
      audit: h.audit,
    });
    app.use("/api/v1/staff", router);
    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/staff`;
  });
  afterAll(() => server.close());
  beforeEach(() => {
    caps = { view: true, decide: true };
    vi.clearAllMocks();
  });

  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it("lets readers browse the archive but keeps management for admins", async () => {
    caps = { view: true, decide: false };
    expect((await send("GET", "/publishers/news?status=pending&period=week")).status).toBe(200);
    expect(h.news).toHaveBeenCalledWith(expect.objectContaining({ status: "pending", period: "week", limit: 30 }));
    expect((await send("GET", "/publishers/agencies/p1/manage")).status).toBe(403);
    expect((await send("PATCH", "/publishers/agencies/p1", { isActive: false })).status).toBe(403);
    expect((await send("POST", "/publishers/agencies/p1/members", { mode: "link", email: "a@b.co" })).status).toBe(403);
    expect(h.update).not.toHaveBeenCalled();
    expect(h.link).not.toHaveBeenCalled();
  });

  it("refuses a bad archive filter", async () => {
    expect((await send("GET", "/publishers/news?status=everything")).status).toBe(400);
    expect(h.news).not.toHaveBeenCalled();
  });

  it("suspends with an audit entry and the web's message", async () => {
    const res = await send("PATCH", "/publishers/agencies/p1", { isActive: false });
    expect(res.status).toBe(200);
    expect((await res.json()).message).toMatch(/عُلقت الوكالة/);
    expect(h.update).toHaveBeenCalledWith("p1", { isActive: false });
    expect(h.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: "suspend", entityId: "p1" }));
  });

  it("refuses unknown keys on edit (logo stays on the web)", async () => {
    expect((await send("PATCH", "/publishers/agencies/p1", { logoUrl: "https://x" })).status).toBe(400);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("adds, extends and disables packages", async () => {
    const add = await send("POST", "/publishers/agencies/p1/credits", {
      packageName: "باقة 2028", totalCredits: 20, period: "yearly", startDate: "2027-03-02", expiryDate: "2028-03-01",
    });
    expect(add.status).toBe(201);
    expect((await send("PATCH", "/publishers/agencies/p1/credits/c1", { expiryDate: "2027-06-01" })).status).toBe(200);
    expect((await send("PATCH", "/publishers/agencies/p1/credits/c1", { isActive: true })).status).toBe(400);
    expect(h.updateCredit).toHaveBeenCalledTimes(1);
  });

  it("links or creates members and passes service refusals through", async () => {
    expect((await send("POST", "/publishers/agencies/p1/members", { mode: "link", email: "noura@x.co" })).status).toBe(201);
    expect(h.link).toHaveBeenCalledWith("p1", "noura@x.co");
    expect((await send("POST", "/publishers/agencies/p1/members", { mode: "create", email: "n@x.co", password: "short", firstName: "نورة", lastName: "علي" })).status).toBe(400);
    const owner = await send("DELETE", "/publishers/agencies/p1/members/u-owner");
    expect(owner.status).toBe(400);
    expect((await owner.json()).message).toMatch(/مالك/);
  });

  it("grants and revokes Sabq editors", async () => {
    expect((await send("POST", "/publishers/agencies/p1/editors", { userId: "e1" })).status).toBe(201);
    expect(h.grant).toHaveBeenCalledWith("p1", "e1", "u1");
    expect((await send("DELETE", "/publishers/agencies/p1/editors/e1")).status).toBe(200);
    expect((await send("DELETE", "/publishers/agencies/p1/editors/bad%20id")).status).toBe(400);
  });
});
