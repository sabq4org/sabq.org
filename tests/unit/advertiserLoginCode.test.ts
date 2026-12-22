import { beforeEach, describe, expect, it, vi } from "vitest";

const emails: Array<{ to: string; text?: string }> = [];
let profile: { id: string; name: string; isActive: boolean } | null = { id: "adv-1", name: "موطن الحلول", isActive: true };

vi.mock("../../server/redis", () => ({ getRedisClient: () => null }));
vi.mock("../../server/services/authCodeTable", async () => (await import("./helpers/missingAuthCodeTable")).default);
vi.mock("../../server/services/email", () => ({
  sendEmailNotification: async (o: { to: string; text?: string }) => {
    emails.push(o);
    return { success: true };
  },
}));
const inserted: Array<Record<string, unknown>> = [];
vi.mock("../../server/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (profile ? [profile] : []) }) }) }),
    insert: () => ({
      values: (v: Record<string, unknown>) => {
        inserted.push(v);
        return {
          onConflictDoNothing: () => ({
            returning: async () => {
              profile = { id: "adv-new", name: String(v.name), isActive: true };
              return [{ id: "adv-new" }];
            },
          }),
        };
      },
    }),
  },
}));

import {
  ADV_CODE_MAX_ATTEMPTS,
  __resetAdvertiserCodeMemory,
  normalizeAdvertiserEmail,
  sendAdvertiserLoginCode,
  sendAdvertiserSignupCode,
  verifyAdvertiserLoginCode,
} from "../../server/services/advertiserLoginCode";
import { maskChargeRef, receiptNumber, splitReceiptAmounts, weekChangePercent } from "../../shared/advertiserPortal";

const EMAIL = "name@company.sa";
const lastCode = () => emails.at(-1)!.text!.match(/(\d{6})/)![1];

describe("advertiser login code", () => {
  beforeEach(() => {
    emails.length = 0;
    inserted.length = 0;
    profile = { id: "adv-1", name: "موطن الحلول", isActive: true };
    __resetAdvertiserCodeMemory();
  });

  it("normalizes emails", () => {
    expect(normalizeAdvertiserEmail(" Name@Company.SA ")).toBe(EMAIL);
    expect(normalizeAdvertiserEmail("nope")).toBeNull();
  });

  it("sends a code and signs in once with it", async () => {
    const r = await sendAdvertiserLoginCode(EMAIL);
    expect(r.ok).toBe(true);
    expect(emails).toHaveLength(1);
    const code = lastCode();
    expect(await verifyAdvertiserLoginCode(EMAIL, code)).toEqual({ ok: true, advertiserId: "adv-1" });
    // استخدام واحد
    expect((await verifyAdvertiserLoginCode(EMAIL, code)).ok).toBe(false);
  });

  it("keeps the code in the body, never in the subject, and lets only one of two parallel verifies in", async () => {
    await sendAdvertiserLoginCode(EMAIL);
    const code = lastCode();
    expect(emails.at(-1)!.subject).not.toContain(code);
    const both = await Promise.all([verifyAdvertiserLoginCode(EMAIL, code), verifyAdvertiserLoginCode(EMAIL, code)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });

  it("accepts Arabic-Indic digits", async () => {
    await sendAdvertiserLoginCode(EMAIL);
    const ar = lastCode().replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
    expect((await verifyAdvertiserLoginCode(EMAIL, ar)).ok).toBe(true);
  });

  it("answers the same for unknown emails without sending anything", async () => {
    profile = null;
    const r = await sendAdvertiserLoginCode("ghost@x.sa");
    expect(r.ok).toBe(true);
    expect(emails).toHaveLength(0);
    expect((await verifyAdvertiserLoginCode("ghost@x.sa", "123456")).ok).toBe(false);
  });

  it("enforces the resend cooldown", async () => {
    await sendAdvertiserLoginCode(EMAIL);
    const again = await sendAdvertiserLoginCode(EMAIL);
    expect(again.ok).toBe(false);
    expect(emails).toHaveLength(1);
  });

  it("burns the code after too many wrong attempts", async () => {
    await sendAdvertiserLoginCode(EMAIL);
    const code = lastCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < ADV_CODE_MAX_ATTEMPTS; i++) expect((await verifyAdvertiserLoginCode(EMAIL, wrong)).ok).toBe(false);
    expect((await verifyAdvertiserLoginCode(EMAIL, code)).ok).toBe(false);
  });

  it("refuses a disabled account even with the right code", async () => {
    await sendAdvertiserLoginCode(EMAIL);
    const code = lastCode();
    profile = { id: "adv-1", name: "x", isActive: false };
    expect((await verifyAdvertiserLoginCode(EMAIL, code)).ok).toBe(false);
  });
});

describe("advertiser portal helpers", () => {
  it("week change", () => {
    expect(weekChangePercent(118, 100)).toBe(18);
    expect(weekChangePercent(50, 100)).toBe(-50);
    expect(weekChangePercent(10, 0)).toBeNull();
  });
  it("splits VAT, preferring the stored amounts", () => {
    expect(splitReceiptAmounts(23000, { baseAmount: 20000, vatAmount: 3000 })).toEqual({ base: 20000, vat: 3000, total: 23000 });
    expect(splitReceiptAmounts(5750, null)).toEqual({ base: 5000, vat: 750, total: 5750 });
    // مبالغ محفوظة لا تساوي الإجمالي تُتجاهل
    expect(splitReceiptAmounts(5750, { baseAmount: 1, vatAmount: 1 })).toEqual({ base: 5000, vat: 750, total: 5750 });
  });
  it("receipt number and charge mask", () => {
    expect(receiptNumber("abcdef12-3456", "2026-12-13T10:00:00Z")).toBe("SQ-20261213-ABCDEF");
    expect(maskChargeRef("chg_TS0123456789")).toBe("•••456789");
    expect(maskChargeRef(null)).toBeNull();
  });
});

describe("advertiser signup code", () => {
  const INFO = { name: "عبدالله", company: "شركة مثال", phone: "+966501234567" };
  beforeEach(() => {
    emails.length = 0;
    inserted.length = 0;
    profile = { id: "adv-1", name: "موطن الحلول", isActive: true };
    __resetAdvertiserCodeMemory();
  });

  it("creates the account only after the right code, verified", async () => {
    profile = null;
    const sent = await sendAdvertiserSignupCode(EMAIL, INFO);
    expect(sent.ok).toBe(true);
    expect(emails).toHaveLength(1);
    expect(inserted).toHaveLength(0);
    const wrong = lastCode() === "000000" ? "111111" : "000000";
    expect((await verifyAdvertiserLoginCode(EMAIL, wrong)).ok).toBe(false);
    expect(inserted).toHaveLength(0);
    const r = await verifyAdvertiserLoginCode(EMAIL, lastCode());
    expect(r).toEqual({ ok: true, advertiserId: "adv-new" });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ email: EMAIL, name: "عبدالله", company: "شركة مثال", phone: "+966501234567", isVerified: true });
  });

  it("an existing email gets a plain login code and no new account", async () => {
    const sent = await sendAdvertiserSignupCode(EMAIL, INFO);
    expect(sent.ok).toBe(true);
    const r = await verifyAdvertiserLoginCode(EMAIL, lastCode());
    expect(r).toEqual({ ok: true, advertiserId: "adv-1" });
    expect(inserted).toHaveLength(0);
  });

  it("a suspended account gets no code, with the same reply", async () => {
    profile = { id: "adv-1", name: "x", isActive: false };
    const sent = await sendAdvertiserSignupCode(EMAIL, INFO);
    expect(sent.ok).toBe(true);
    expect(emails).toHaveLength(0);
  });

  it("shares the per-email send limit with login codes", async () => {
    profile = null;
    await sendAdvertiserSignupCode(EMAIL, INFO);
    const again = await sendAdvertiserLoginCode(EMAIL);
    expect(again.ok).toBe(false);
    expect(emails).toHaveLength(1);
  });
});
