import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ACCOUNTANT_READ_OPS,
  ACCOUNTANT_WRITE_OPS,
  ACCOUNTANT_LATE_MS,
  DEFAULT_ACCOUNTING_SETTINGS,
  accountingDocUploadSchema,
  accountingSettingsSaveSchema,
  isAccountantLate,
  looksLikePdf,
  parseAccountingSettings,
  settingsView,
  webhookSignedPayload,
} from "@shared/sabqAdsAccounting";
import { classifyMcpTier, isDeniedMcpPath, makeMcpOperation } from "@shared/mcpDashboard";

const pdfB64 = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n").toString("base64");

describe("محاسب سبق: الإعدادات", () => {
  it("returns safe defaults for junk input", () => {
    expect(parseAccountingSettings(null)).toEqual(DEFAULT_ACCOUNTING_SETTINGS);
    expect(parseAccountingSettings("x")).toEqual(DEFAULT_ACCOUNTING_SETTINGS);
    expect(parseAccountingSettings({ enabled: "yes", autoSendQuote: 1 }).enabled).toBe(false);
  });

  it("never exposes the webhook key, only its last 4 characters", () => {
    const fakeKey = ["whsec", "x".repeat(8) + "1234"].join("_");
    const s = parseAccountingSettings({ enabled: true, botUserId: "u1", webhookKey: fakeKey });
    const v = settingsView(s);
    expect(v).not.toHaveProperty("webhookKey");
    expect(v.webhookKeyHint).toBe("••••1234");
    expect(JSON.stringify(v)).not.toContain("xxxxxxxx");
    expect(settingsView(DEFAULT_ACCOUNTING_SETTINGS).webhookKeyHint).toBeNull();
  });

  it("save schema rejects unknown keys (the key cannot be set from the form)", () => {
    const base = { enabled: true, botUserId: "u1", botEmail: "", emailAlerts: true, webhookUrl: "", autoSendQuote: false, autoSendInvoice: false };
    expect(accountingSettingsSaveSchema.safeParse(base).success).toBe(true);
    expect(accountingSettingsSaveSchema.safeParse({ ...base, webhookKey: "x" }).success).toBe(false);
    expect(accountingSettingsSaveSchema.safeParse({ ...base, botEmail: "not-mail" }).success).toBe(false);
    expect(accountingSettingsSaveSchema.safeParse({ ...base, webhookUrl: "nope" }).success).toBe(false);
  });
});

describe("محاسب سبق: رفع المستند", () => {
  const ok = { kind: "quote", number: "Q-2026-0142", totalSar: 575, vatSar: 75, pdfBase64: pdfB64 };
  it("accepts a normal quote and invoice", () => {
    expect(accountingDocUploadSchema.safeParse(ok).success).toBe(true);
    expect(accountingDocUploadSchema.safeParse({ ...ok, kind: "invoice", number: "INV/2026/0388" }).success).toBe(true);
  });
  it("rejects bad numbers, kinds, amounts and extra fields", () => {
    expect(accountingDocUploadSchema.safeParse({ ...ok, number: "../x y" }).success).toBe(false);
    expect(accountingDocUploadSchema.safeParse({ ...ok, kind: "receipt" }).success).toBe(false);
    expect(accountingDocUploadSchema.safeParse({ ...ok, totalSar: 0 }).success).toBe(false);
    expect(accountingDocUploadSchema.safeParse({ ...ok, adId: "other" }).success).toBe(false);
  });
  it("recognises PDF bytes only", () => {
    expect(looksLikePdf(Buffer.from(pdfB64, "base64"))).toBe(true);
    expect(looksLikePdf(Buffer.from("<html>%PDF-</html>"))).toBe(false);
    expect(looksLikePdf(new Uint8Array([0x25, 0x50]))).toBe(false);
  });
});

describe("محاسب سبق: التأخر والتوقيع", () => {
  it("flags late only after 30 minutes without a document", () => {
    const now = Date.parse("2026-12-14T10:00:00Z");
    const at = (ms: number) => new Date(now - ms).toISOString();
    expect(isAccountantLate(at(ACCOUNTANT_LATE_MS + 1000), false, now)).toBe(true);
    expect(isAccountantLate(at(ACCOUNTANT_LATE_MS - 1000), false, now)).toBe(false);
    expect(isAccountantLate(at(ACCOUNTANT_LATE_MS + 1000), true, now)).toBe(false);
    expect(isAccountantLate(null, false, now)).toBe(false);
  });

  it("signs `${t}.${body}` so the receiver can verify with the shared key", () => {
    const body = JSON.stringify({ event: "test" });
    const sig = createHmac("sha256", "k").update(webhookSignedPayload(1700000000, body)).digest("hex");
    expect(webhookSignedPayload(1700000000, body)).toBe(`1700000000.${body}`);
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("محاسب سبق: عمليات الموصل", () => {
  it("bot ops are allowed through MCP with the expected tiers", () => {
    for (const id of [...ACCOUNTANT_READ_OPS, ...ACCOUNTANT_WRITE_OPS]) {
      const [method, path] = id.split(" ");
      expect(isDeniedMcpPath(path)).toBe(false);
      expect(makeMcpOperation(method, path)?.id).toBe(id);
    }
    expect(classifyMcpTier("GET", "/api/sabq-ads/accounting/queue")).toBe("read");
    expect(classifyMcpTier("GET", "/api/sabq-ads/accounting/orders/:id")).toBe("read");
    expect(classifyMcpTier("POST", "/api/sabq-ads/accounting/orders/:id/documents")).toBe("write");
  });

  it("staff send to the advertiser stays sensitive for any bot", () => {
    expect(classifyMcpTier("POST", "/api/sabq-ads/accounting/docs/:id/send")).toBe("sensitive");
  });
});
