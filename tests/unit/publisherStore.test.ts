import { describe, expect, it } from "vitest";
import {
  audienceAllows,
  freeTweetAccess,
  grantLabel,
  grantOf,
  priceLines,
  storeItemSaveSchema,
  storeJourneyStep,
  storeOrderCreateSchema,
  storeOrderNumber,
  vatOf,
} from "@shared/publisherStore";
import { classifyMcpTier, isDeniedMcpPath, makeMcpOperation } from "@shared/mcpDashboard";
import { STORE_ACCOUNTANT_READ_OPS, STORE_ACCOUNTANT_WRITE_OPS } from "@shared/publisherStore";
import { ACCOUNTANT_READ_OPS, ACCOUNTANT_WRITE_OPS } from "@shared/sabqAdsAccounting";

const line = (o: Partial<Parameters<typeof priceLines>[0][number]> = {}) => ({
  itemId: "item-1",
  name: "خبر",
  kind: "product" as const,
  unitPriceHalalas: 500_000,
  quantity: 1,
  newsCredits: 1,
  newsUnlimited: false,
  tweetCredits: 0,
  validityMonths: 12,
  ...o,
});

describe("متجر الناشرين: الأسعار", () => {
  it("adds 15% VAT on the subtotal, rounded to the halala", () => {
    expect(vatOf(500_000)).toBe(75_000);
    expect(vatOf(333)).toBe(50);
    const { lines, totals } = priceLines([line({ quantity: 2 }), line({ itemId: "t", unitPriceHalalas: 400_000, newsCredits: 0, tweetCredits: 1 })]);
    expect(lines[0].lineTotalHalalas).toBe(1_000_000);
    expect(totals).toEqual({ subtotalHalalas: 1_400_000, vatHalalas: 210_000, totalHalalas: 1_610_000 });
  });

  it("order numbers are short and dated", () => {
    expect(storeOrderNumber(new Date("2026-12-21T10:00:00Z"), 42)).toBe("ST-261221-0042");
  });
});

describe("متجر الناشرين: ما يُفتح بعد السداد", () => {
  it("news opens news only: buying news gives no standalone tweets", () => {
    const g = grantOf([line({ newsCredits: 10, quantity: 1 })]);
    expect(g).toMatchObject({ newsCredits: 10, newsUnlimited: false, tweetCredits: 0 });
    expect(grantLabel(g)).toBe("10 أخبار");
  });

  it("standalone tweets are their own balance, multiplied by quantity", () => {
    const g = grantOf([line({ newsCredits: 0, tweetCredits: 1, quantity: 5, validityMonths: 3 })]);
    expect(g).toMatchObject({ newsCredits: 0, tweetCredits: 5, validityMonths: 3 });
  });

  it("an open package wins over counted news; validity is the longest line", () => {
    const g = grantOf([line({ newsCredits: 5, validityMonths: 3 }), line({ newsUnlimited: true, newsCredits: 0, validityMonths: 6 })]);
    expect(g).toMatchObject({ newsUnlimited: true, newsCredits: 0, validityMonths: 6 });
  });
});

describe("متجر الناشرين: قاعدة التغريدة المفردة", () => {
  const base = { storeTweetsRemaining: 0, hasActiveStoreTweetPackage: false, hasOpenNewsPackage: false };

  it("manual team setting stays as is and is never counted", () => {
    expect(freeTweetAccess({ ...base, manualMode: "direct", storeTweetsRemaining: 3, hasActiveStoreTweetPackage: true })).toEqual({ mode: "direct", metered: false, source: "manual" });
  });

  it("bought tweets open them with Sabq approval and count each one on a limited package", () => {
    expect(freeTweetAccess({ ...base, manualMode: "off", storeTweetsRemaining: 2, hasActiveStoreTweetPackage: true })).toEqual({ mode: "approval", metered: true, source: "store" });
  });

  it("not counted while the news package is open", () => {
    expect(freeTweetAccess({ ...base, manualMode: "off", storeTweetsRemaining: 0, hasActiveStoreTweetPackage: true, hasOpenNewsPackage: true })).toEqual({ mode: "approval", metered: false, source: "store" });
  });

  it("an open news package alone does not open standalone tweets", () => {
    expect(freeTweetAccess({ ...base, manualMode: "off", hasOpenNewsPackage: true }).mode).toBe("off");
  });

  it("used-up balance closes them", () => {
    expect(freeTweetAccess({ ...base, manualMode: "off", storeTweetsRemaining: 0, hasActiveStoreTweetPackage: true }).mode).toBe("off");
  });
});

describe("متجر الناشرين: الجمهور والمدخلات", () => {
  it("audience filter: individuals, organizations, or both", () => {
    expect(audienceAllows("all", "individual")).toBe(true);
    expect(audienceAllows("individual", "individual")).toBe(true);
    expect(audienceAllows("individual", "organization")).toBe(false);
    expect(audienceAllows("organization", null)).toBe(true);
  });

  it("an item must open something", () => {
    const base = { kind: "product", name: "فارغ", newsCredits: 0, newsUnlimited: false, tweetCredits: 0, validityMonths: 12, priceHalalas: 100 };
    expect(storeItemSaveSchema.safeParse(base).success).toBe(false);
    expect(storeItemSaveSchema.safeParse({ ...base, tweetCredits: 1 }).success).toBe(true);
    expect(storeItemSaveSchema.safeParse({ ...base, tweetCredits: 1, priceHalalas: 0 }).success).toBe(false);
  });

  it("cart lines are bounded", () => {
    expect(storeOrderCreateSchema.safeParse({ lines: [] }).success).toBe(false);
    expect(storeOrderCreateSchema.safeParse({ lines: [{ itemId: "abcdef12", quantity: 51 }] }).success).toBe(false);
    expect(storeOrderCreateSchema.safeParse({ lines: [{ itemId: "abcdef12", quantity: 2 }] }).success).toBe(true);
  });

  it("journey step follows status and documents", () => {
    expect(storeJourneyStep({ status: "pending_review", hasQuote: false, hasInvoice: false })).toBe(0);
    expect(storeJourneyStep({ status: "awaiting_payment", hasQuote: false, hasInvoice: false })).toBe(1);
    expect(storeJourneyStep({ status: "awaiting_payment", hasQuote: true, hasInvoice: false })).toBe(2);
    expect(storeJourneyStep({ status: "paid", hasQuote: true, hasInvoice: false })).toBe(3);
    expect(storeJourneyStep({ status: "paid", hasQuote: true, hasInvoice: true })).toBe(4);
  });
});

describe("محاسب سبق: عمليات المتجر في الموصل", () => {
  it("store ops are reachable through MCP and granted with the accountant ops", () => {
    for (const id of [...STORE_ACCOUNTANT_READ_OPS, ...STORE_ACCOUNTANT_WRITE_OPS]) {
      const [method, path] = id.split(" ");
      expect(isDeniedMcpPath(path)).toBe(false);
      expect(makeMcpOperation(method, path)?.id).toBe(id);
    }
    expect(classifyMcpTier("GET", "/api/publisher-store/accounting/queue")).toBe("read");
    expect(classifyMcpTier("POST", "/api/publisher-store/accounting/orders/:id/documents")).toBe("write");
    for (const id of STORE_ACCOUNTANT_READ_OPS) expect(ACCOUNTANT_READ_OPS as readonly string[]).toContain(id);
    for (const id of STORE_ACCOUNTANT_WRITE_OPS) expect(ACCOUNTANT_WRITE_OPS as readonly string[]).toContain(id);
  });
});
