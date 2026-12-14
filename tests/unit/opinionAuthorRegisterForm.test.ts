import { describe, expect, it } from "vitest";
import {
  BIO_MAX_LENGTH,
  STEP_FIELDS,
  completionPercent,
  normalizeNumberInput,
  registrationSchema,
  specializationsText,
  stepOf,
} from "../../client/src/pages/opinion-author/opinionAuthorRegisterForm";

const valid = {
  arabicName: "نورة السالم",
  englishName: "Noura Alsalem",
  email: "noura@example.com",
  phone: "0551234567",
  city: "الرياض",
  jobTitle: "كاتب رأي",
  licenseNumber: "GMR-2026-51730",
  licenseExpiresAt: "2099-08-30",
  specializations: [],
  consent: true,
};

describe("opinion author register form", () => {
  it("accepts the fields the server requires, with specializations and bio optional", () => {
    expect(registrationSchema.safeParse(valid).success).toBe(true);
  });

  it("turns a phone typed in Arabic digits into the ASCII digits the server stores", () => {
    expect(normalizeNumberInput("٠٥٥ ١٢٣ ٤٥٦٧", true)).toBe("0551234567");
    expect(normalizeNumberInput("+٩٦٦٥٥١٢٣٤٥٦٧", true)).toBe("+966551234567");
  });

  it("rejects an expired license, missing consent and a bio over the limit", () => {
    expect(registrationSchema.safeParse({ ...valid, licenseExpiresAt: "2020-01-01" }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...valid, consent: false }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...valid, bio: "ب".repeat(BIO_MAX_LENGTH + 1) }).success).toBe(false);
  });

  it("sends picked specializations as the single comma-joined string the server takes", () => {
    expect(specializationsText(["تعليم", "مجتمع"])).toBe("تعليم، مجتمع");
    expect(specializationsText([])).toBe("");
  });

  it("puts every server-required field in a step and jumps back to the right one", () => {
    const all = Object.values(STEP_FIELDS).flat();
    for (const f of ["arabicName", "englishName", "email", "phone", "city", "licenseNumber", "licenseExpiresAt", "consent"]) {
      expect(all).toContain(f);
    }
    expect(stepOf("phone")).toBe(1);
    expect(stepOf("photo")).toBe(1);
    expect(stepOf("license")).toBe(2);
    expect(stepOf("consent")).toBe(3);
  });

  it("fills the writer card bar only as required items are done", () => {
    expect(completionPercent({}, { photo: false, license: false })).toBe(0);
    expect(completionPercent(valid, { photo: true, license: true })).toBe(100);
    expect(completionPercent(valid, { photo: true, license: false })).toBe(90);
  });
});
