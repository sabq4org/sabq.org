import { describe, expect, it } from "vitest";
import {
  BOT_LINES,
  EMPTY_PUBLISHER_FIELDS,
  REQUIRED_FIELDS,
  STEP_FIELDS,
  STEP_NAMES,
  botErrorLine,
  completionPercent,
  normalizePhone,
  stepOfField,
} from "../../client/src/pages/publisher-register/publisherRegisterForm";
import { publisherApplicationSchema } from "../../shared/publisherApplications";

const orgFull = {
  ...EMPTY_PUBLISHER_FIELDS,
  agencyName: "مجموعة الرواد للإعلام",
  contactPerson: "فهد القحطاني",
  email: "info@example.com",
  phoneNumber: "٠٥٥١٢٣٤٥٦٧",
  loginFirstName: "فهد",
  loginLastName: "القحطاني",
  loginEmail: "fahad@example.com",
};

describe("publisher register steps", () => {
  it("has a bot line and a field list for every step of each kind", () => {
    for (const kind of ["organization", "individual"] as const) {
      expect(STEP_FIELDS[kind]).toHaveLength(STEP_NAMES[kind].length);
      expect(BOT_LINES[kind]).toHaveLength(STEP_NAMES[kind].length);
      // every required field lives on some step, and consent sits on the last one
      for (const f of REQUIRED_FIELDS[kind]) expect(STEP_FIELDS[kind].flat()).toContain(f);
      expect(stepOfField(kind, "consent")).toBe(STEP_NAMES[kind].length - 1);
      expect(stepOfField(kind, "logo")).toBe(0);
    }
  });

  it("sends a server error on an unknown field to the last step", () => {
    expect(stepOfField("organization", "loginEmail")).toBe(2);
    expect(stepOfField("organization", "phoneNumber")).toBe(1);
    expect(stepOfField("individual", "phoneNumber")).toBe(1);
    expect(stepOfField("individual", "somethingElse")).toBe(1);
  });

  it("names the field in the red bot line with the right label per kind", () => {
    expect(botErrorLine("individual", "agencyName")).toContain("الاسم الذي يظهر تحت الخبر");
    expect(botErrorLine("organization", "agencyName")).toContain("اسم الجهة بالعربية");
  });
});

describe("publisher register phone digits", () => {
  it("turns Arabic digits into Latin ones the server accepts", () => {
    expect(normalizePhone("٠٥٥١٢٣٤٥٦٧")).toBe("0551234567");
    expect(normalizePhone(" +٩٦٦ ٥٥ ١٢٣ ٤٥٦٧ ")).toBe("+966 55 123 4567");
    const parsed = publisherApplicationSchema.safeParse({
      kind: "individual",
      agencyName: "خالد المطيري",
      email: "k@example.com",
      phoneNumber: normalizePhone("٠٥٥١٢٣٤٥٦٧"),
      consent: true,
    });
    expect(parsed.success).toBe(true);
  });
});

describe("publisher register completion meter", () => {
  it("is 0 when empty and 100 when every required item is in, for both kinds", () => {
    expect(completionPercent("organization", EMPTY_PUBLISHER_FIELDS, false, false)).toBe(0);
    expect(completionPercent("organization", orgFull, true, true)).toBe(100);
    expect(completionPercent("individual", { ...EMPTY_PUBLISHER_FIELDS, agencyName: "خالد", email: "k@example.com", phoneNumber: "0551234567" }, true, true)).toBe(100);
  });

  it("does not count a malformed login email", () => {
    expect(completionPercent("organization", { ...orgFull, loginEmail: "fahad.example" }, true, true)).toBeLessThan(100);
  });
});
