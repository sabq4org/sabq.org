import { beforeEach, describe, expect, it, vi } from "vitest";

// «جدول» مشترك واحد تراه كل نسخ الـAPI، مقابل وحدة مخزن مستقلة لكل نسخة.
const rows = new Map<string, string>();
let failure: Error | null = null;
const guard = () => { if (failure) throw failure; };

vi.mock("../../server/redis", () => ({ getRedisClient: () => null }));
vi.mock("../../server/services/authCodeTable", () => ({
  tableGet: async (k: string) => { guard(); return rows.get(k) ?? null; },
  tableSet: async (k: string, v: string) => { guard(); rows.set(k, v); },
  tableSetIfAbsent: async (k: string, v: string) => {
    guard();
    if (rows.has(k)) return false;
    rows.set(k, v);
    return true;
  },
  tableDelete: async (k: string) => { guard(); rows.delete(k); },
}));
const sent: string[] = [];
vi.mock("../../server/services/sms/smsRouter", () => ({
  maskPhone: (p: string) => p,
  sendSms: async (_to: string, body: string) => {
    sent.push(body);
    return { ok: true, configured: true, provider: "bevatel", attempts: [] };
  },
}));

/** نسخة API جديدة: وحدات وذاكرة مستقلة، والجدول وحده مشترك. */
async function newReplica() {
  vi.resetModules();
  return {
    otp: await import("../../server/services/otpService"),
    twoFactor: await import("../../server/services/mobileTwoFactorChallenge"),
    store: await import("../../server/services/authCodeStore"),
  };
}
const PHONE = "+966501234567";
const lastCode = () => sent.at(-1)!.match(/#(\d{6})/)![1];

describe("authCodeStore across API replicas", () => {
  beforeEach(() => {
    rows.clear();
    sent.length = 0;
    failure = null;
  });

  it("a code sent by one replica verifies on the other, once", async () => {
    const a = await newReplica();
    const b = await newReplica();
    expect((await a.otp.sendOtp(PHONE, "login")).success).toBe(true);
    expect((await b.otp.verifyOtp(PHONE, lastCode(), "login")).valid).toBe(true);
    expect((await a.otp.verifyOtp(PHONE, lastCode(), "login")).valid).toBe(false);
  });

  it("the attempt limit and resend cooldown are shared, not per replica", async () => {
    const a = await newReplica();
    const b = await newReplica();
    await a.otp.sendOtp(PHONE, "login");
    expect((await b.otp.sendOtp(PHONE, "login")).success).toBe(false);
    const code = lastCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < a.otp.OTP_MAX_ATTEMPTS; i++) await (i % 2 ? a : b).otp.verifyOtp(PHONE, wrong, "login");
    expect((await a.otp.verifyOtp(PHONE, code, "login")).valid).toBe(false);
  });

  it("a mobile 2FA challenge resolves on the other replica until consumed", async () => {
    const a = await newReplica();
    const b = await newReplica();
    const token = await a.twoFactor.createTwoFactorChallenge("user-1");
    expect(await b.twoFactor.resolveTwoFactorChallenge(token)).toBe("user-1");
    await b.twoFactor.consumeTwoFactorChallenge(token);
    expect(await a.twoFactor.resolveTwoFactorChallenge(token)).toBeNull();
  });

  it("falls back to memory only when the table is missing or not granted", async () => {
    const { store } = await newReplica();
    for (const code of ["42P01", "42501"]) {
      // Drizzle يلف خطأ Postgres في cause
      failure = Object.assign(new Error("query failed"), { cause: { code } });
      await store.authCodeSet(`k:${code}`, "v", 60);
      expect(await store.authCodeGet(`k:${code}`)).toBe("v");
      expect(await store.authCodeClaim(`c:${code}`, 60)).toBe(true);
      expect(await store.authCodeClaim(`c:${code}`, 60)).toBe(false);
    }
    failure = new Error("timeout exceeded when trying to connect");
    await expect(store.authCodeGet("k:42P01")).rejects.toThrow("timeout");
  });
});
