import type { AddressInfo } from "node:net";
import express, { type NextFunction, type Request, type Response } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  approve: vi.fn(),
  returnArticle: vi.fn(),
  resolveRequest: vi.fn(),
  audit: vi.fn(async () => undefined),
}));

vi.mock("../../server/services/staffPublishersService", () => {
  class StaffPublishersError extends Error {
    constructor(public status: number, public code: string, message: string) {
      super(message);
    }
  }
  return {
    StaffPublishersError,
    approveStaffPublisherArticle: h.approve,
    returnStaffPublisherArticle: h.returnArticle,
    getStaffPublisherArticle: vi.fn(),
    getStaffPublisherDetail: vi.fn(),
    getStaffPublishersHome: vi.fn(async () => ({ summary: { waiting: 0 }, queue: [], attention: {} })),
    listStaffPublisherAgencies: vi.fn(async () => []),
    listStaffPublisherRequests: vi.fn(async () => ({ requests: [], applications: [] })),
  };
});
vi.mock("../../server/services/publisherPortalService", () => ({
  notifyPublisherMembers: vi.fn(),
  resolvePublisherRequest: h.resolveRequest,
}));
vi.mock("../../server/services/publisherRenewalService", () => ({ activateRenewal: vi.fn(), sendRenewalOffer: vi.fn() }));
vi.mock("../../server/services/publisherApplicationService", () => ({
  PublisherApplicationError: class extends Error {},
  approvePublisherApplication: vi.fn(),
  rejectPublisherApplication: vi.fn(),
}));
vi.mock("../../server/services/publisherApplicationEmails", () => ({
  sendPublisherApplicationApproved: vi.fn(),
  sendPublisherApplicationRejected: vi.fn(),
}));

import {
  buildStaffQueue,
  computeStaffPublishersCapabilities,
  describeCreditImpact,
  staffPublisherReturnSchema,
} from "@shared/staffPublishers";
import { registerStaffPublishersRoutes } from "../../server/routes/staffPublishers";
import { StaffPublishersError } from "../../server/services/staffPublishersService";

describe("computeStaffPublishersCapabilities", () => {
  it("lets publisher managers read and only admins decide", () => {
    expect(computeStaffPublishersCapabilities({ roles: ["editor"], publishersManage: false, articlesReview: false })).toEqual({
      view: false,
      decide: false,
    });
    expect(computeStaffPublishersCapabilities({ roles: ["editor"], publishersManage: false, articlesReview: true })).toEqual({
      view: true,
      decide: false,
    });
    expect(computeStaffPublishersCapabilities({ roles: ["admin"], publishersManage: false, articlesReview: false })).toEqual({
      view: true,
      decide: true,
    });
    expect(computeStaffPublishersCapabilities({ roles: [null, "system_admin"], publishersManage: true, articlesReview: false })).toEqual({
      view: true,
      decide: true,
    });
  });
});

describe("describeCreditImpact", () => {
  it("states what approval does to the package", () => {
    expect(describeCreditImpact({ packageName: null, isUnlimited: false, totalCredits: 50, remainingCredits: 32, expiryDate: null }))
      .toBe("يخصم خبرًا واحدًا · يبقى 31 من 50");
    expect(describeCreditImpact({ packageName: null, isUnlimited: true, totalCredits: 0, remainingCredits: 0, expiryDate: null }))
      .toBe("باقة مفتوحة · لا حدّ للأخبار");
    expect(describeCreditImpact({ packageName: null, isUnlimited: false, totalCredits: 10, remainingCredits: 0, expiryDate: null }))
      .toMatch(/نفد/);
    expect(describeCreditImpact(null)).toMatch(/لا توجد باقة/);
  });
});

describe("buildStaffQueue", () => {
  it("merges the admin queue and join applications, oldest first, with credit impact on stories", () => {
    const queue = buildStaffQueue({
      sabq: [
        { id: "article:a1", kind: "article_review", publisherId: "p1", agencyName: "مدار", title: "خبر", detail: null, waitingSince: "2026-12-05T10:00:00.000Z" },
        { id: "tweet:t1", kind: "agency_tweet", publisherId: "p1", agencyName: "مدار", title: "تغريدة", detail: null, waitingSince: "2026-12-05T08:00:00.000Z" },
        { id: "request:r1", kind: "renewal_accepted", publisherId: "p2", agencyName: "أفق", title: "تجديد", detail: null, waitingSince: "2026-12-05T11:00:00.000Z" },
        { id: "article:x", kind: "article_returned", publisherId: "p2", agencyName: "أفق", title: "معادة", detail: null, waitingSince: "2026-12-01T11:00:00.000Z" },
      ],
      applications: [{ id: "ap1", agencyName: "لمسة", contactPerson: "سارة", createdAt: "2026-12-04T09:00:00.000Z" }],
      creditByPublisher: new Map([["p1", { packageName: null, isUnlimited: false, totalCredits: 50, remainingCredits: 32, expiryDate: null }]]),
    });
    expect(queue.map((i) => i.id)).toEqual(["application:ap1", "tweet:t1", "article:a1", "renewal_accepted:r1"]);
    expect(queue.find((i) => i.kind === "article")?.impact).toBe("يخصم خبرًا واحدًا · يبقى 31 من 50");
    expect(queue.find((i) => i.kind === "tweet")?.entityId).toBe("t1");
  });
});

describe("staff publishers routes", () => {
  let base = "";
  let server: ReturnType<express.Express["listen"]>;
  let caps: { view: boolean; decide: boolean } = { view: true, decide: true };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const router = express.Router();
    const requireStaffAuth = (req: Request, _res: Response, next: NextFunction) => {
      (req as any).staffAuth = { user: { id: "u1" }, roles: [], capabilities: { canPublishers: caps } };
      next();
    };
    registerStaffPublishersRoutes(router, {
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

  const post = (path: string, body: unknown = {}) =>
    fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("refuses readers without the capability", async () => {
    caps = { view: false, decide: false };
    expect((await fetch(`${base}/publishers/home`)).status).toBe(403);
  });

  it("lets a viewer read but not approve", async () => {
    caps = { view: true, decide: false };
    expect((await fetch(`${base}/publishers/home`)).status).toBe(200);
    expect((await post("/publishers/articles/a1/approve")).status).toBe(403);
    expect(h.approve).not.toHaveBeenCalled();
  });

  it("approves as the signed-in staff member and audits it", async () => {
    h.approve.mockResolvedValue({ article: { id: "a1", status: "draft", publisherStatus: "pending", publisherId: "p1", slug: "s" }, published: { slug: "s2" } });
    const res = await post("/publishers/articles/a1/approve");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ slug: "s2" });
    expect(h.approve).toHaveBeenCalledWith("a1", "u1");
    expect(h.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: "approve_publish", entityId: "a1" }));
  });

  it("maps a stale decision to 409", async () => {
    h.approve.mockRejectedValue(new StaffPublishersError(409, "conflict", "ليست بانتظار التعميد"));
    const res = await post("/publishers/articles/a1/approve");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "conflict" });
  });

  it("requires a real note to return a story and rejects bad ids", async () => {
    expect((await post("/publishers/articles/a1/return", { notes: " " })).status).toBe(400);
    expect(staffPublisherReturnSchema.safeParse({ notes: "أضف مصدر الأرقام" }).success).toBe(true);
    expect((await post("/publishers/articles/a%20b/approve")).status).toBe(400);
  });

  it("refuses unknown fields instead of dropping them (REVIEW.md A4)", async () => {
    const offer = { packageType: "limited", totalCredits: 20, durationMonths: 3, validUntil: "2026-12-20T20:59:00.000Z" };
    expect((await post("/publishers/requests/r1/offer", { ...offer, start_date: "2027-01-01T00:00:00.000Z" })).status).toBe(400);
    expect((await post("/publishers/applications/ap1/approve", { autoPublish: false, isActive: true, auto_publish: true })).status).toBe(400);
    expect((await post("/publishers/articles/a1/return", { notes: "أضف المصدر", extra: 1 })).status).toBe(400);
  });

  it("answers 404 when a request was already handled", async () => {
    h.resolveRequest.mockResolvedValue(false);
    expect((await post("/publishers/requests/r1/close")).status).toBe(404);
  });
});
