import { describe, expect, it } from "vitest";
import {
  countPublisherTokenFilters,
  expiryPhrase,
  isStalePublisherToken,
  lastUsedPhrase,
  publisherTokenMatchesFilter,
  publisherTokenMatchesQuery,
  publisherTokenStatus,
  sortPublisherTokens,
  summarizePublisherTokens,
} from "../../client/src/lib/publisherTokenDisplay";

const now = new Date("2026-11-30T20:00:00.000Z");

function token(overrides: Partial<{
  revokedAt: string | null;
  expiresAt: string;
  lastUsedAt: string | null;
  createdAt: string | null;
}> = {}) {
  return {
    revokedAt: null,
    expiresAt: "2026-12-28T12:00:00.000Z",
    lastUsedAt: "2026-09-29T09:00:00.000Z",
    createdAt: "2026-09-29T08:00:00.000Z",
    ...overrides,
  };
}

describe("publisher token display", () => {
  it("phrases expiry in Riyadh calendar days and months", () => {
    expect(expiryPhrase("2026-12-12T20:00:00.000Z", now)).toBe("بعد ١٢ يومًا");
    expect(expiryPhrase("2026-12-01T20:00:00.000Z", now)).toBe("بعد يوم");
    expect(expiryPhrase("2026-12-02T20:00:00.000Z", now)).toBe("بعد يومين");
    expect(expiryPhrase("2026-12-05T20:00:00.000Z", now)).toBe("بعد ٥ أيام");
    expect(expiryPhrase("2026-11-30T20:30:00.000Z", now)).toBe("اليوم");
    expect(expiryPhrase("2026-11-30T19:00:00.000Z", now)).toBe("منتهٍ");
    expect(expiryPhrase("2027-02-28T20:00:00.000Z", now)).toBe("بعد ٣ أشهر");
  });

  it("phrases last use, and treats a missing use as unused", () => {
    expect(lastUsedPhrase(null, now)).toBe("لم يُستخدم");
    expect(lastUsedPhrase("2026-11-30T18:00:00.000Z", now)).toBe("اليوم");
    expect(lastUsedPhrase("2026-08-30T20:00:00.000Z", now)).toBe("منذ ٣ أشهر");
  });

  it("marks a live token as expiring within 14 Riyadh days", () => {
    expect(publisherTokenStatus(token({ expiresAt: "2026-12-14T20:00:00.000Z" }), now)).toBe("expiring");
    expect(publisherTokenStatus(token({ expiresAt: "2026-12-15T20:00:00.000Z" }), now)).toBe("active");
    expect(publisherTokenStatus(token({
      revokedAt: "2026-11-01T00:00:00.000Z",
      expiresAt: "2026-12-01T20:00:00.000Z",
    }), now)).toBe("revoked");
  });

  it("counts active, expiring, and stale tokens from creation when never used", () => {
    const rows = [
      token(),
      token({ expiresAt: "2026-12-10T20:00:00.000Z", lastUsedAt: "2026-11-28T20:00:00.000Z" }),
      token({ lastUsedAt: null, createdAt: "2026-11-28T20:00:00.000Z" }),
      token({ lastUsedAt: null, createdAt: "2026-10-01T20:00:00.000Z" }),
      token({ revokedAt: "2026-11-01T00:00:00.000Z" }),
    ];
    expect(summarizePublisherTokens(rows, now)).toEqual({ active: 4, expiringSoon: 1, stale: 2 });
    expect(isStalePublisherToken(rows[2], now)).toBe(false);
    expect(isStalePublisherToken(rows[3], now)).toBe(true);
  });

  it("matches name, email, label, and prefix", () => {
    const row = { name: "صحيفة سبق", email: "admin@sabq.sa", label: "نشر الأخبار", tokenPrefix: "botpub_abc123" };
    expect(publisherTokenMatchesQuery(row, "سبق")).toBe(true);
    expect(publisherTokenMatchesQuery(row, "BOTPUB_ABC")).toBe(true);
    expect(publisherTokenMatchesQuery(row, "لا يطابق")).toBe(false);
    expect(publisherTokenMatchesQuery(row, "  ")).toBe(true);
  });

  it("filters by expiring and stale states and computes filter tab counts", () => {
    const rows = [
      token({ expiresAt: "2027-02-01T12:00:00.000Z", lastUsedAt: "2026-11-29T10:00:00.000Z" }),
      token({ expiresAt: "2026-12-10T12:00:00.000Z", lastUsedAt: "2026-11-29T10:00:00.000Z" }),
      token({ expiresAt: "2027-02-01T12:00:00.000Z", lastUsedAt: "2026-09-01T10:00:00.000Z" }),
      token({ revokedAt: "2026-11-01T00:00:00.000Z" }),
    ];
    expect(countPublisherTokenFilters(rows, now)).toEqual({
      all: 4,
      active: 3,
      expiring: 1,
      stale: 1,
      other: 1,
    });
    expect(rows.filter((r) => publisherTokenMatchesFilter(r, "expiring", now))).toHaveLength(1);
    expect(rows.filter((r) => publisherTokenMatchesFilter(r, "stale", now))).toHaveLength(1);
    expect(rows.filter((r) => publisherTokenMatchesFilter(r, "other", now))).toHaveLength(1);
  });

  it("sorts tokens by createdAt, expiry, and lastUsedAt", () => {
    const a = { id: "a", ...token({ createdAt: "2026-09-01T00:00:00.000Z", expiresAt: "2027-03-01T00:00:00.000Z", lastUsedAt: "2026-11-01T00:00:00.000Z" }) };
    const b = { id: "b", ...token({ createdAt: "2026-10-01T00:00:00.000Z", expiresAt: "2026-12-15T00:00:00.000Z", lastUsedAt: null }) };
    const c = { id: "c", ...token({ createdAt: "2026-11-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z", lastUsedAt: "2026-11-29T00:00:00.000Z" }) };
    expect(sortPublisherTokens([a, b, c], "created_desc").map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(sortPublisherTokens([a, b, c], "expiry_asc").map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(sortPublisherTokens([a, b, c], "last_used_desc").map((r) => r.id)).toEqual(["c", "a", "b"]);
  });
});
