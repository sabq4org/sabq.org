import { describe, expect, it } from "vitest";
import { cleanReferralNote, referralScheduleError, REFERRAL_NOTE_MAX_LENGTH } from "../../shared/publishBannedWords";

describe("referralScheduleError", () => {
  const now = new Date("2026-12-10T06:00:00Z");
  it("accepts publish now without a date", () => {
    expect(referralScheduleError("published", null, now)).toBeNull();
  });
  it("accepts a future schedule", () => {
    expect(referralScheduleError("scheduled", "2026-12-10T09:30:00Z", now)).toBeNull();
  });
  it("rejects a past or missing schedule", () => {
    expect(referralScheduleError("scheduled", "2026-12-10T05:00:00Z", now)).toMatch(/مضى/);
    expect(referralScheduleError("scheduled", null, now)).toMatch(/حدّد موعد/);
    expect(referralScheduleError("scheduled", "not a date", now)).toMatch(/حدّد موعد/);
  });
  it("rejects unknown statuses", () => {
    expect(referralScheduleError("draft", null, now)).not.toBeNull();
    expect(referralScheduleError(undefined, null, now)).not.toBeNull();
  });
});

describe("cleanReferralNote", () => {
  it("trims and collapses whitespace, empty becomes null", () => {
    expect(cleanReferralNote("  الخبر   جاهز \n للنشر ")).toBe("الخبر جاهز للنشر");
    expect(cleanReferralNote("   ")).toBeNull();
    expect(cleanReferralNote(42)).toBeNull();
  });
  it("caps the length", () => {
    expect(cleanReferralNote("ا".repeat(900))?.length).toBe(REFERRAL_NOTE_MAX_LENGTH);
  });
});
