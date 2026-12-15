import { describe, expect, it } from "vitest";
import {
  addressComplete,
  formatAddress,
  invoiceInputSchema,
  isValidSaudiVat,
  latinDigits,
  summarizeInvoice,
  vatProblem,
} from "@shared/sabqAdsInvoice";

const address = { city: "الرياض", district: "العليا", street: "طريق الملك فهد", building: "2134", postalCode: "12211", additionalNumber: "8765" };

describe("sabqAdsInvoice", () => {
  it("converts Arabic and Persian digits and strips spaces/dashes", () => {
    expect(latinDigits("٣٠٠ ١٢٣-٤")).toBe("3001234");
    expect(latinDigits("۱۲۳")).toBe("123");
    expect(latinDigits(null)).toBe("");
  });

  it("validates the Saudi VAT number (15 digits, starts and ends with 3)", () => {
    expect(isValidSaudiVat("300000000000003")).toBe(true);
    expect(isValidSaudiVat("٣٠٠٠٠٠٠٠٠٠٠٠٠٠٣")).toBe(true);
    expect(isValidSaudiVat("100000000000003")).toBe(false);
    expect(isValidSaudiVat("30000000000003")).toBe(false);
    expect(vatProblem("")).toBeNull();
    expect(vatProblem("3000")).toContain("كتبت 4");
    expect(vatProblem("300000000000001")).toContain("ينتهي بـ 3");
    expect(vatProblem("3000a")).toContain("أرقام فقط");
  });

  it("requires city, district, street, 4-digit building and 5-digit postal code", () => {
    expect(addressComplete(address)).toBe(true);
    expect(addressComplete({ ...address, building: "213" })).toBe(false);
    expect(addressComplete({ ...address, postalCode: "١٢٢١١" })).toBe(true);
    expect(addressComplete(null)).toBe(false);
    expect(formatAddress(address)).toBe("2134 طريق الملك فهد، العليا، الرياض 12211، الرقم الإضافي 8765");
  });

  it("parses a simplified request and rejects extra fields", () => {
    expect(invoiceInputSchema.safeParse({ type: "simplified" }).success).toBe(true);
    expect(invoiceInputSchema.safeParse({ type: "simplified", vatNumber: "1" }).success).toBe(false);
  });

  it("parses a tax request, normalising digits, and rejects bad doc ids", () => {
    const ok = invoiceInputSchema.safeParse({
      type: "tax",
      legalName: "شركة مثال للتجارة",
      vatNumber: "٣٠٠٠٠٠٠٠٠٠٠٠٠٠٣",
      address: { ...address, building: "٢١٣٤" },
      vatCertificateDoc: "a".repeat(32) + ".pdf",
      nationalAddressDoc: null,
    });
    expect(ok.success).toBe(true);
    if (ok.success && ok.data.type === "tax") {
      expect(ok.data.vatNumber).toBe("300000000000003");
      expect(ok.data.address.building).toBe("2134");
    }
    const bad = invoiceInputSchema.safeParse({
      type: "tax",
      legalName: "شركة",
      vatNumber: "300000000000003",
      address,
      vatCertificateDoc: "../etc/passwd",
    });
    expect(bad.success).toBe(false);
    expect(invoiceInputSchema.safeParse({ type: "tax", legalName: "شركة مثال", vatNumber: "123", address }).success).toBe(false);
  });

  it("summarises a snapshot without exposing file keys", () => {
    expect(summarizeInvoice(null)).toMatchObject({ type: "simplified", complete: true });
    const full = summarizeInvoice({
      type: "tax",
      legalName: "شركة مثال",
      vatNumber: "300000000000003",
      address,
      vatCertificateKey: ".private/x.pdf",
      nationalAddressKey: ".private/y.jpg",
    });
    expect(full).toMatchObject({ type: "tax", complete: true, hasVatCertificate: true, hasNationalAddress: true });
    expect(JSON.stringify(full)).not.toContain(".private");
    expect(summarizeInvoice({ type: "tax", legalName: "شركة مثال", vatNumber: "300000000000003", address, vatCertificateKey: null }).complete).toBe(false);
  });
});
