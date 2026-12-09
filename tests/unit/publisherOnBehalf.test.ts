import { describe, expect, it } from "vitest";
import {
  decidePublisherStamp,
  defaultPublisherFor,
  normalizeRequestedPublisher,
  publisherChargeLine,
  publisherMoveLine,
  publisherOptionSubtitle,
  type PublisherChoiceOption,
} from "@shared/publisherOnBehalf";

const option = (over: Partial<PublisherChoiceOption> = {}): PublisherChoiceOption => ({
  id: "pub-a",
  name: "روافد الإعلام",
  logoUrl: null,
  canPublish: true,
  blockedReason: null,
  isUnlimited: false,
  remainingCredits: 42,
  expiresAt: null,
  ...over,
});

describe("normalizeRequestedPublisher", () => {
  it("keeps missing, empty and null distinct", () => {
    expect(normalizeRequestedPublisher(undefined)).toBeUndefined();
    expect(normalizeRequestedPublisher(null)).toBeNull();
    expect(normalizeRequestedPublisher("  ")).toBeNull();
    expect(normalizeRequestedPublisher(" pub-a ")).toBe("pub-a");
    expect(normalizeRequestedPublisher(42)).toBeUndefined();
  });
});

describe("decidePublisherStamp", () => {
  const allowedA = new Set(["pub-a"]);

  it("stamps an agency account with its own agency whatever the request says", () => {
    expect(decidePublisherStamp({ agencyAccountId: "own", requested: "pub-a", existing: null, allowed: new Set() }))
      .toEqual({ kind: "set", publisherId: "own" });
  });

  it("changes nothing when the field was not sent", () => {
    expect(decidePublisherStamp({ agencyAccountId: null, requested: undefined, existing: { publisherId: "pub-b", status: "draft" }, allowed: allowedA }))
      .toEqual({ kind: "keep" });
  });

  it("lets an allowed editor stamp a publisher on a new article", () => {
    expect(decidePublisherStamp({ agencyAccountId: null, requested: "pub-a", existing: null, allowed: allowedA }))
      .toEqual({ kind: "set", publisherId: "pub-a" });
  });

  it("refuses a publisher that is not on the editor's list", () => {
    const d = decidePublisherStamp({ agencyAccountId: null, requested: "pub-b", existing: null, allowed: allowedA });
    expect(d).toMatchObject({ kind: "deny", httpStatus: 403, code: "PUBLISHER_NOT_ALLOWED" });
  });

  it("lets a system admin pick any publisher", () => {
    expect(decidePublisherStamp({ agencyAccountId: null, requested: "pub-z", existing: null, allowed: "all" }))
      .toEqual({ kind: "set", publisherId: "pub-z" });
  });

  it("clears the stamp for «خبر سبق»", () => {
    expect(decidePublisherStamp({ agencyAccountId: null, requested: null, existing: { publisherId: "pub-a", status: "draft" }, allowed: allowedA }))
      .toEqual({ kind: "clear" });
  });

  it("locks the publisher of a published article for a listed editor", () => {
    const d = decidePublisherStamp({ agencyAccountId: null, requested: null, existing: { publisherId: "pub-a", status: "published" }, allowed: allowedA });
    expect(d).toMatchObject({ kind: "deny", httpStatus: 409, code: "PUBLISHER_LOCKED" });
  });

  it("lets a system admin (or Grok on his request) move a published article to another publisher or to Sabq", () => {
    expect(decidePublisherStamp({ agencyAccountId: null, requested: "pub-b", existing: { publisherId: "pub-a", status: "published" }, allowed: "all" }))
      .toEqual({ kind: "set", publisherId: "pub-b" });
    expect(decidePublisherStamp({ agencyAccountId: null, requested: null, existing: { publisherId: "pub-a", status: "published" }, allowed: "all" }))
      .toEqual({ kind: "clear" });
  });

  it("accepts re-sending the same publisher on a published article", () => {
    expect(decidePublisherStamp({ agencyAccountId: null, requested: "pub-a", existing: { publisherId: "pub-a", status: "published" }, allowed: allowedA }))
      .toEqual({ kind: "keep" });
  });

  it("refuses moving an article away from a publisher the editor does not have", () => {
    const d = decidePublisherStamp({ agencyAccountId: null, requested: "pub-a", existing: { publisherId: "pub-b", status: "draft" }, allowed: allowedA });
    expect(d).toMatchObject({ kind: "deny", code: "PUBLISHER_NOT_ALLOWED" });
  });
});

describe("defaultPublisherFor", () => {
  it("preselects the only usable publisher", () => {
    expect(defaultPublisherFor("choose", [option()])).toBe("pub-a");
  });
  it("does not preselect when there are several, or the only one is blocked", () => {
    expect(defaultPublisherFor("choose", [option(), option({ id: "pub-b" })])).toBeNull();
    expect(defaultPublisherFor("choose", [option({ canPublish: false })])).toBeNull();
    expect(defaultPublisherFor("none", [option()])).toBeNull();
  });
});

describe("charge line and subtitle", () => {
  it("states the remaining balance after this article", () => {
    expect(publisherChargeLine(option())).toContain("يبقى 41");
    expect(publisherChargeLine(option({ isUnlimited: true }))).toContain("باقتها المفتوحة");
    expect(publisherChargeLine(option({ remainingCredits: null }))).toContain("انتهى");
  });
  it("describes a charge move on a published article", () => {
    expect(publisherMoveLine("أ", "ب")).toBe("سيُعاد الخبر إلى رصيد «أ» ويُخصم من «ب».");
    expect(publisherMoveLine("أ", null)).toContain("خبرًا لسبق");
  });
  it("shows the block reason for a suspended publisher", () => {
    expect(publisherOptionSubtitle(option({ canPublish: false, blockedReason: "موقوفة" }))).toBe("موقوفة");
    expect(publisherOptionSubtitle(option({ expiresAt: "2027-12-30T00:00:00.000Z" }))).toBe("المتبقي 42 خبرًا · تنتهي 30 ديسمبر 2027");
  });
});
