import { describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  select: vi.fn(), insert: vi.fn(), send: vi.fn(), mail: vi.fn(), latest: vi.fn(),
  queue: vi.fn(), access: vi.fn(),
}));
vi.mock("../../server/db", () => ({ db: { select: fixtures.select, insert: fixtures.insert } }));
vi.mock("../../server/services/staffAppService", () => ({ resolveStaffCapabilitiesAndRoles: fixtures.access }));
vi.mock("../../server/services/userAppPushService", () => ({ sendPushToUserApp: fixtures.send }));
vi.mock("../../server/services/email", () => ({ sendEmailNotification: fixtures.mail }));
vi.mock("../../server/services/staffPublishersService", () => ({
  notMovedAwayFrom: vi.fn(), latestApplicationMailSent: fixtures.latest,
  StaffPublishersError: class extends Error {
    constructor(public status: number, public code: string, message: string) { super(message); }
  },
}));
vi.mock("../../server/services/staffPublisherQueue", () => ({ waitingForNotifications: fixtures.queue }));

import { retryPublisherInvite } from "../../server/services/staffPublisherInvite";
import { runPublishersAppPush, publishersPushPrefsKey } from "../../server/services/publishersAppPushService";
import type { PublishersPushState } from "@shared/staffPublishers";

function queryFor(rows: unknown[]) {
  const query = {
    from: () => query, innerJoin: () => query, where: () => query,
    orderBy: () => query, limit: () => query, then: (resolve: (rows: unknown[]) => void) => resolve(rows),
  };
  return query;
}

describe("publisher delivery", () => {
  it("only sends instructions to the original login after a confirmed failure", async () => {
    const email = "agency@example.test";
    fixtures.select.mockReturnValue(queryFor([{ email, login: email }]));
    fixtures.latest.mockResolvedValueOnce(new Map()).mockResolvedValueOnce(new Map([["a", true]]))
      .mockResolvedValue(new Map([["a", false]]));
    await expect(retryPublisherInvite("a")).rejects.toMatchObject({ status: 409 });
    await expect(retryPublisherInvite("a")).rejects.toMatchObject({ status: 409 });
    fixtures.select.mockReturnValueOnce(queryFor([{ email, login: "old@example.test" }]));
    await expect(retryPublisherInvite("a")).rejects.toMatchObject({ status: 409 });
    expect(fixtures.mail).not.toHaveBeenCalled();
    fixtures.mail.mockResolvedValueOnce({ success: true }).mockRejectedValueOnce(new Error("provider unavailable"));
    expect(await retryPublisherInvite("a")).toBe(true);
    expect(fixtures.mail).toHaveBeenCalledWith(expect.objectContaining({
      to: email, text: expect.stringContaining("https://sabq.org/forgot-password"),
    }));
    expect(await retryPublisherInvite("a")).toBe(false);
    expect(fixtures.insert).not.toHaveBeenCalled();
  });

  it("retries only failed users, including digest recipients, without repeating successful alerts", async () => {
    let state: PublishersPushState = { seen: {} };
    const now = new Date("2026-12-12T15:00:00Z");
    fixtures.access.mockResolvedValue({ capabilities: { canPublishers: { view: true } } });
    fixtures.queue.mockResolvedValue([{ kind: "article", entityId: "a", publisherId: "p",
      title: "خبر", agencyName: "وكالة", waitingSince: now.toISOString() }]);
    fixtures.select.mockImplementation((fields) => {
      if (fields.role) return queryFor(["first", "second", "digest", "muted"].map(id => ({ id, role: "admin" })));
      if (fields.key) return queryFor([
        { key: publishersPushPrefsKey("digest"), value: { dailyDigest: true } },
        { key: publishersPushPrefsKey("muted"), value: { mutedAgencyIds: ["p"] } },
      ]);
      if (fields.value) return queryFor([{ value: structuredClone(state) }]);
      return queryFor([]);
    });
    fixtures.insert.mockImplementation(() => ({
      values: ({ value }: { value: PublishersPushState }) => ({
        onConflictDoUpdate: async () => { state = structuredClone(value); },
      }),
    }));
    fixtures.send.mockImplementation(async (id: string) => id === "first" ? { sent: 1, failed: 0 } : { sent: 0, failed: 1 });
    expect(await runPublishersAppPush(now)).toMatchObject({ sent: 1, failed: 2 });
    expect(state.dailyDigestSent?.digest).toBeUndefined();
    fixtures.send.mockResolvedValue({ sent: 1, failed: 0 });
    expect(await runPublishersAppPush(new Date(now.getTime() + 60000))).toMatchObject({ sent: 2, failed: 0 });
    expect(state.dailyDigestSent?.digest).toBe("2026-12-12");
    expect(await runPublishersAppPush(new Date(now.getTime() + 120000))).toMatchObject({ sent: 0, failed: 0 });
    expect(fixtures.send.mock.calls.map(([id]) => id)).toEqual(["first", "second", "digest", "second", "digest"]);
  });
});
