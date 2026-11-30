import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  selects: [] as unknown[][],
  inserts: [] as Array<{ table: unknown; values: unknown }>,
  emitted: [] as Array<{ userId: string; payload: unknown }>,
}));

function query(rows: unknown[]) {
  const builder: any = {
    from: () => builder,
    innerJoin: () => builder,
    where: () => builder,
    orderBy: () => builder,
    limit: () => Promise.resolve(rows),
    then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  };
  return builder;
}

vi.mock("../../server/db", () => {
  const tx = {
    insert: (table: unknown) => ({
      values: (values: unknown) => {
        state.inserts.push({ table, values });
        return Promise.resolve();
      },
    }),
  };
  return {
    db: {
      select: () => query(state.selects.shift() ?? []),
      transaction: async (fn: (t: typeof tx) => Promise<void>) => fn(tx),
    },
  };
});
vi.mock("../../server/notificationBus", () => ({
  notificationBus: { emit: (userId: string, payload: unknown) => state.emitted.push({ userId, payload }) },
}));

import {
  TOKEN_EXPIRY_ALERT_ACTION,
  TOKEN_EXPIRY_DEEPLINK,
  buildTokenExpiryCopy,
  runPublisherTokenExpiryAlertsTick,
  tokenExpiryStage,
} from "../../server/services/publisherTokenExpiryAlertsService";

const now = new Date("2026-11-30T06:00:00.000Z"); // 09:00 Riyadh
const day = 86_400_000;

beforeEach(() => {
  state.selects = [];
  state.inserts = [];
  state.emitted = [];
});

describe("publisher token expiry alerts", () => {
  it("picks the 14-day stage, then the 3-day stage, and skips short-lived tokens at 14 days", () => {
    const created = new Date(now.getTime() - 80 * day);
    expect(tokenExpiryStage({ createdAt: created, expiresAt: new Date(now.getTime() + 20 * day) }, now)).toBeNull();
    expect(tokenExpiryStage({ createdAt: created, expiresAt: new Date(now.getTime() + 14 * day) }, now)).toBe("14d");
    expect(tokenExpiryStage({ createdAt: created, expiresAt: new Date(now.getTime() + 4 * day) }, now)).toBe("14d");
    expect(tokenExpiryStage({ createdAt: created, expiresAt: new Date(now.getTime() + 3 * day) }, now)).toBe("3d");
    expect(tokenExpiryStage({ createdAt: created, expiresAt: new Date(now.getTime() - 1000) }, now)).toBeNull();
    const shortLived = new Date(now.getTime() - 1 * day);
    expect(tokenExpiryStage({ createdAt: shortLived, expiresAt: new Date(now.getTime() + 6 * day) }, now)).toBeNull();
    expect(tokenExpiryStage({ createdAt: shortLived, expiresAt: new Date(now.getTime() + 2 * day) }, now)).toBe("3d");
  });

  it("writes Latin-digit copy that tells the issuer to rotate and the owner to ask an admin", () => {
    const expiresAt = new Date("2026-12-14T09:06:00.000Z");
    const issuer = buildTokenExpiryCopy({ label: "نشر الأخبار", accountName: "صحيفة سبق", expiresAt, now, forIssuer: true });
    expect(issuer.title).toBe("توكن «نشر الأخبار» ينتهي بعد 14 يومًا");
    expect(issuer.body).toContain("2026-12-14");
    expect(issuer.body).toContain("دوّره");
    const owner = buildTokenExpiryCopy({ label: null, accountName: "صحيفة سبق", expiresAt, now, forIssuer: false });
    expect(owner.title).toContain("بدون وصف");
    expect(owner.body).toContain("مدير النظام");
  });

  it("notifies issuer and owner once per stage and logs the stage for dedupe", async () => {
    const token = {
      id: "tok-1",
      userId: "owner-1",
      issuedBy: "admin-1",
      label: "نشر الأخبار",
      expiresAt: new Date(now.getTime() + 10 * day),
      createdAt: new Date(now.getTime() - 80 * day),
      firstName: "صحيفة",
      lastName: "سبق",
      email: "service@example.com",
    };
    state.selects.push([token], []);
    await expect(runPublisherTokenExpiryAlertsTick(now)).resolves.toBe(2);
    const log = state.inserts[0].values as Record<string, any>;
    expect(log.action).toBe(TOKEN_EXPIRY_ALERT_ACTION);
    expect(log.entityId).toBe("tok-1");
    expect(log.newValue.stage).toBe("14d");
    const inbox = state.inserts[1].values as Array<Record<string, any>>;
    expect(inbox.map((row) => row.userId)).toEqual(["admin-1", "owner-1"]);
    expect(inbox[0].deeplink).toBe(TOKEN_EXPIRY_DEEPLINK);
    expect(inbox[1].deeplink).toBeNull();
    expect(state.emitted).toHaveLength(2);

    // Same stage already logged: nothing new.
    state.inserts = [];
    state.emitted = [];
    state.selects.push([token], [{ entityId: "tok-1", newValue: { stage: "14d" } }]);
    await expect(runPublisherTokenExpiryAlertsTick(now)).resolves.toBe(0);
    expect(state.inserts).toHaveLength(0);
  });

  it("sends one alert when the owner issued their own token", async () => {
    state.selects.push([{
      id: "tok-2", userId: "u1", issuedBy: "u1", label: "x",
      expiresAt: new Date(now.getTime() + 2 * day), createdAt: new Date(now.getTime() - 60 * day),
      firstName: null, lastName: null, email: "u1@example.com",
    }], []);
    await expect(runPublisherTokenExpiryAlertsTick(now)).resolves.toBe(1);
  });
});
