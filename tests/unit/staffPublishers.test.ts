import type { AddressInfo } from "node:net";
import express, { type NextFunction, type Request, type Response } from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  approve: vi.fn(),
  returnArticle: vi.fn(),
  resolveRequest: vi.fn(),
  audit: vi.fn(async () => undefined),
  getPrefs: vi.fn(),
  savePrefs: vi.fn(),
  listRequests: vi.fn(async () => ({ requests: [], applications: [] })),
  listHistory: vi.fn(async () => ({ items: [{ id: "r1", kind: "request", status: "rejected" }] })),
  queuePage: vi.fn(async () => ({ items: [], total: 0, nextCursor: null, oldestWaitingSince: null })),
  approveApplication: vi.fn(),
  sendApproved: vi.fn(),
}));

vi.mock("../../server/services/publishersAppPushService", () => ({
  getPublishersPushPrefs: h.getPrefs,
  savePublishersPushPrefs: h.savePrefs,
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
    getStaffPublishersQueuePage: h.queuePage,
    listStaffPublisherRequests: h.listRequests,
    listStaffPublisherHistory: h.listHistory,
  };
});
vi.mock("../../server/services/publisherPortalService", () => ({
  notifyPublisherMembers: vi.fn(),
  resolvePublisherRequest: h.resolveRequest,
}));
vi.mock("../../server/services/publisherRenewalService", () => ({ activateRenewal: vi.fn(), sendRenewalOffer: vi.fn() }));
vi.mock("../../server/services/staffPublisherPulse", () => ({
  loadAgencyPulses: vi.fn(async () => new Map()),
  loadDailyThisMonth: vi.fn(async () => []),
}));
vi.mock("../../server/services/publisherApplicationService", () => ({
  PublisherApplicationError: class extends Error {},
  approvePublisherApplication: h.approveApplication,
  rejectPublisherApplication: vi.fn(),
}));
vi.mock("../../server/services/publisherApplicationEmails", () => ({
  sendPublisherApplicationApproved: h.sendApproved,
  sendPublisherApplicationRejected: vi.fn(),
}));

import {
  applicationHistoryStatus,
  requestHistoryStatus,
  buildPublishersPushEvents,
  buildStaffQueue,
  computeStaffPublishersCapabilities,
  diffPublishersPushEvents,
  normalizePublishersPushPrefs,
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

describe("requests history status", () => {
  it("keeps what still waits for Sabq out of the history", () => {
    expect(requestHistoryStatus("open", null)).toBeNull();
    expect(requestHistoryStatus("accepted", null)).toBeNull();
    expect(requestHistoryStatus("offered", "contact")).toBeNull();
    expect(requestHistoryStatus("offered", null)).toMatchObject({ tone: "info" });
    expect(requestHistoryStatus("rejected", null)).toEqual({ statusLabel: "مرفوض", tone: "danger" });
    expect(requestHistoryStatus("closed", null)).toMatchObject({ tone: "success" });
    expect(applicationHistoryStatus("pending")).toBeNull();
    expect(applicationHistoryStatus("rejected")).toMatchObject({ tone: "danger" });
  });
});

describe("publishers push events", () => {
  const now = new Date("2026-12-05T12:00:00.000Z");
  const events = () =>
    buildPublishersPushEvents({
      published: [{ id: "a9", title: "افتتاح المعرض", agencyName: "مدار", publishedAt: "2026-12-05T11:59:00.000Z" }],
      queue: buildStaffQueue({
        sabq: [
          { id: "article:a1", kind: "article_review", publisherId: "p1", agencyName: "مدار", title: "خبر", detail: null, waitingSince: "2026-12-05T11:00:00.000Z" },
          { id: "tweet:t1", kind: "agency_tweet", publisherId: "p1", agencyName: "مدار", title: "تغريدة", detail: null, waitingSince: "2026-12-05T11:30:00.000Z" },
          { id: "request:r1", kind: "request_open", publisherId: "p2", agencyName: "أفق", title: "تصوير", detail: null, waitingSince: "2026-12-01T11:00:00.000Z" },
        ],
        applications: [{ id: "ap1", agencyName: "لمسة", contactPerson: "سارة", createdAt: "2026-12-05T11:50:00.000Z" }],
        creditByPublisher: new Map(),
      }),
    });

  it("names the agency and the story, and maps each event to its switch", () => {
    const list = events();
    const published = list.find((e) => e.kind === "published")!;
    expect(published).toMatchObject({ pref: "published", articleId: "a9", title: "نُشر خبر من مدار", body: "افتتاح المعرض" });
    expect(list.find((e) => e.kind === "article")).toMatchObject({ pref: "pending", articleId: "a1" });
    expect(list.find((e) => e.kind === "tweet")).toMatchObject({ pref: "tweets", articleId: null });
    expect(list.find((e) => e.kind === "application")).toMatchObject({ pref: "requests", body: "لمسة" });
  });

  it("sends nothing on the first run, then only new and recent events, once", () => {
    const first = diffPublishersPushEvents(events(), null, now);
    expect(first.fresh).toEqual([]);
    expect(Object.keys(first.next.seen)).toHaveLength(5);

    const withNew = [
      ...events(),
      ...buildPublishersPushEvents({
        published: [{ id: "b1", title: "خبر ثان", agencyName: "أفق", publishedAt: "2026-12-05T12:00:00.000Z" }],
        queue: [],
      }),
    ];
    const second = diffPublishersPushEvents(withNew, first.next, now);
    expect(second.fresh.map((e) => e.key)).toEqual(["published:b1"]);
    expect(diffPublishersPushEvents(withNew, second.next, now).fresh).toEqual([]);

    // طلب عمره أيام لم يُرَ من قبل: يُسجَّل ولا يُرسل.
    const stale = diffPublishersPushEvents(events(), { seen: {} }, now);
    expect(stale.fresh.map((e) => e.kind).sort()).toEqual(["application", "article", "published", "tweet"]);
  });

  it("notifies again when a returned story is resubmitted", () => {
    const seen = diffPublishersPushEvents(events(), null, now).next;
    const resubmitted = buildPublishersPushEvents({
      published: [],
      queue: buildStaffQueue({
        sabq: [{ id: "article:a1", kind: "article_review", publisherId: "p1", agencyName: "مدار", title: "خبر", detail: null, waitingSince: "2026-12-05T11:58:00.000Z" }],
        applications: [],
        creditByPublisher: new Map(),
      }),
    });
    expect(diffPublishersPushEvents(resubmitted, seen, now).fresh).toHaveLength(1);
  });

  it("forgets old keys and defaults every switch to on", () => {
    const old = { seen: { "published:z": "2026-11-20T00:00:00.000Z" } };
    expect(diffPublishersPushEvents([], old, now).next.seen).toEqual({});
    expect(normalizePublishersPushPrefs(null)).toEqual({ published: true, pending: true, tweets: true, requests: true, mutedAgencyIds: [], dailyDigest: false });
    expect(normalizePublishersPushPrefs({ tweets: false, pending: "no" })).toEqual({ published: true, pending: true, tweets: false, requests: true, mutedAgencyIds: [], dailyDigest: false });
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

  it("reads and saves the notification switches for the signed-in member only", async () => {
    h.getPrefs.mockResolvedValue({ published: true, pending: true, tweets: true, requests: true });
    const read = await fetch(`${base}/publishers/prefs`);
    expect(read.status).toBe(200);
    expect(h.getPrefs).toHaveBeenCalledWith("u1");

    h.savePrefs.mockResolvedValue({ published: true, pending: true, tweets: false, requests: true });
    const put = (body: unknown) =>
      fetch(`${base}/publishers/prefs`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const saved = await put({ tweets: false });
    expect(saved.status).toBe(200);
    expect((await saved.json()).prefs.tweets).toBe(false);
    expect(h.savePrefs).toHaveBeenCalledWith("u1", { tweets: false });

    expect((await put({ tweets: "off" })).status).toBe(400);
    expect((await put({ userId: "u2" })).status).toBe(400);
  });

  it("serves the requests history to readers", async () => {
    const res = await fetch(`${base}/publishers/requests/history`);
    expect(res.status).toBe(200);
    expect((await res.json()).items[0].status).toBe("rejected");
    expect(h.listHistory).toHaveBeenCalledWith(undefined);
    caps = { view: false, decide: false };
    expect((await fetch(`${base}/publishers/requests/history`)).status).toBe(403);
  });

  it("validates and forwards an optional target request id", async () => {
    expect((await fetch(`${base}/publishers/requests?targetId=bad.id`)).status).toBe(400);
    expect(h.listRequests).not.toHaveBeenCalled();
    const response = await fetch(`${base}/publishers/requests?targetId=old_request-1`);
    expect(response.status).toBe(200);
    expect(h.listRequests).toHaveBeenCalledWith("old_request-1");

    const history = await fetch(`${base}/publishers/requests/history?targetId=old_request-1`);
    expect(history.status).toBe(200);
    expect(h.listHistory).toHaveBeenCalledWith("old_request-1");
  });

  it("keeps the queue page bounded at the route boundary", async () => {
    expect((await fetch(`${base}/publishers/queue?limit=0`)).status).toBe(400);
    expect((await fetch(`${base}/publishers/queue?limit=12&cursor=abc_123`)).status).toBe(200);
    expect(h.queuePage).toHaveBeenCalledWith({ limit: 12, cursor: "abc_123" });
  });

  it("returns and audits the welcome-mail result without exposing credentials", async () => {
    h.approveApplication.mockResolvedValue({
      application: { id: "ap1" },
      publisher: { id: "p1" },
      temporaryPassword: "secret",
    });
    h.sendApproved.mockResolvedValue({ success: true });
    const response = await post("/publishers/applications/ap1/approve", { autoPublish: false, isActive: true });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ publisherId: "p1", mailSent: true });
    expect(h.sendApproved).toHaveBeenCalledWith({ id: "ap1" }, "secret", undefined);
    expect(h.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      newValue: expect.objectContaining({ mailSent: true }),
    }));
    expect(JSON.stringify(h.audit.mock.calls.at(-1)?.[1])).not.toContain("secret");
  });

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
