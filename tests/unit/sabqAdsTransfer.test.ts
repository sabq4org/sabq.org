import { describe, expect, it } from "vitest";
import {
  bankDetailsComplete,
  effectivePaymentMethod,
  formatIban,
  isValidSaudiIban,
  normalizeIban,
  parsePaymentSettings,
  transferMessageLines,
  transferStageOf,
} from "@shared/sabqAdsTransfer";

const IBAN = "SA0380000000608010167519";

describe("sabq ads bank transfer", () => {
  it("validates Saudi IBANs with the mod-97 check", () => {
    expect(isValidSaudiIban(IBAN)).toBe(true);
    expect(isValidSaudiIban("sa03 8000 0000 6080 1016 7519")).toBe(true);
    expect(isValidSaudiIban("SA0380000000608010167518")).toBe(false);
    expect(isValidSaudiIban("GB82WEST12345698765432")).toBe(false);
    expect(isValidSaudiIban("SA03")).toBe(false);
  });

  it("normalizes and formats IBANs, including Arabic digits", () => {
    expect(normalizeIban("sa٠٣ 8000-0000")).toBe("SA0380000000");
    expect(formatIban(IBAN)).toBe("SA03 8000 0000 6080 1016 7519");
  });

  it("uses Tap only when enabled and configured", () => {
    expect(effectivePaymentMethod({ tapEnabled: true }, true)).toBe("tap");
    expect(effectivePaymentMethod({ tapEnabled: true }, false)).toBe("bank");
    expect(effectivePaymentMethod({ tapEnabled: false }, true)).toBe("bank");
  });

  it("parses partial or junk settings safely", () => {
    expect(parsePaymentSettings(null)).toEqual({ tapEnabled: false, bank: { beneficiary: "", bankName: "", iban: "" }, alertEmail: "" });
    const s = parsePaymentSettings({ tapEnabled: "yes", bank: { iban: " sa03 8000 0000 6080 1016 7519 ", beneficiary: "سبق", bankName: "بنك" }, alertEmail: "ADS@X.SA" });
    expect(s.tapEnabled).toBe(false);
    expect(s.bank.iban).toBe(IBAN);
    expect(s.alertEmail).toBe("ads@x.sa");
    expect(bankDetailsComplete(s.bank)).toBe(true);
    expect(bankDetailsComplete({ ...s.bank, bankName: "" })).toBe(false);
  });

  it("derives the transfer stage", () => {
    expect(transferStageOf(null)).toBe("new");
    expect(transferStageOf({ transferSentAt: "x" })).toBe("sent");
    expect(transferStageOf({ transferSentAt: "x", receiptAt: "y" })).toBe("receipt");
  });

  it("writes the transfer message with amount, IBAN and order number", () => {
    const text = transferMessageLines({
      advertiserName: "خالد العمري",
      orderNumber: "SQ-20261213-ABC123",
      totalHalalas: 23000,
      bank: { beneficiary: "مؤسسة سبق", bankName: "بنك", iban: IBAN },
      orderUrl: "https://sabq.org/advertise/done?order=t",
      note: "ملاحظة",
    }).join("\n");
    expect(text).toContain("مرحبًا خالد،");
    expect(text).toContain("230.00 ر.س");
    expect(text).toContain("SA03 8000 0000 6080 1016 7519");
    expect(text).toContain("SQ-20261213-ABC123");
    expect(text).toContain("ملاحظة");
  });
});

describe("orderStatusOf cancelled", () => {
  it("shows a cancelled order as cancelled, not live", async () => {
    const { orderStatusOf } = await import("@shared/sabqAds");
    expect(orderStatusOf({ status: "cancelled", isActive: false, startDate: null, endDate: null } as never)).toBe("cancelled");
  });
});
