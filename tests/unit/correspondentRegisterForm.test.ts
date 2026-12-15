import { describe, expect, it } from "vitest";
import {
  completionPercent,
  formatLicenseDate,
  normalizeNumberInput,
  registrationSchema,
  stepOf,
  toLatinDigits,
} from "../../client/src/pages/correspondent/correspondentRegisterForm";

const valid = {
  arabicName: "فيصل العتيبي",
  englishName: "Faisal Alotaibi",
  email: "faisal@example.com",
  phone: "0551234567",
  nationalId: "1023456789",
  region: "الرياض",
  city: "الخرج",
  jobTitle: "مراسل صحفي",
  licenseNumber: "GMR-2026-48213",
  licenseExpiresAt: "2099-08-30",
  specializations: ["محليات"],
  consent: true,
};

describe("correspondent register form", () => {
  it("turns Arabic and Persian digits into the ASCII digits the server checks", () => {
    expect(toLatinDigits("١٠٢٣٤٥٦٧٨٩")).toBe("1023456789");
    expect(toLatinDigits("۰۵۵")).toBe("055");
    expect(normalizeNumberInput("١٠٢ ٣٤٥-٦٧٨٩")).toBe("1023456789");
    expect(normalizeNumberInput("+٩٦٦ ٥٥ ١٢٣", true)).toBe("+96655123");
  });

  it("keeps the old validation rules", () => {
    expect(registrationSchema.safeParse(valid).success).toBe(true);
    expect(registrationSchema.safeParse({ ...valid, nationalId: "3023456789" }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...valid, licenseExpiresAt: "2000-01-01" }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...valid, specializations: [] }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...valid, consent: false }).success).toBe(false);
  });

  it("maps each field and file to its step", () => {
    expect(stepOf("email")).toBe(1);
    expect(stepOf("photo")).toBe(1);
    expect(stepOf("licenseExpiresAt")).toBe(2);
    expect(stepOf("license")).toBe(2);
    expect(stepOf("consent")).toBe(3);
    expect(stepOf("cv")).toBe(3);
  });

  it("counts completion from required items only", () => {
    expect(completionPercent({}, { photo: false, license: false, cv: false })).toBe(0);
    expect(completionPercent(valid, { photo: true, license: true, cv: true })).toBe(100);
    expect(completionPercent({ ...valid, bio: "" }, { photo: true, license: true, cv: false })).toBe(93);
  });

  it("formats the licence date in Gregorian with Latin digits", () => {
    expect(formatLicenseDate("2027-08-30")).toBe("30 أغسطس 2027");
    expect(formatLicenseDate("")).toBe("");
  });
});
