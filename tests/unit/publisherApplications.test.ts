import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/services/email", () => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));

import {
  approvePublisherApplicationSchema,
  individualApprovalProblem,
  individualPackageName,
  publisherApplicationRef,
  publisherApplicationSchema,
  publisherLogoProblem,
  splitPersonName,
} from "@shared/publisherApplications";
import {
  buildAdminNoticeEmail,
  buildApprovedEmail,
  buildReceivedEmail,
  buildRejectedEmail,
} from "../../server/services/publisherApplicationEmails";
import type { PublisherApplication } from "@shared/schema";

const valid = {
  agencyName: "وكالة مدار للإعلام",
  contactPerson: "سارة العتيبي",
  email: " Contact@Madar.example ",
  phoneNumber: "+966 55 123 4567",
  loginFirstName: "سارة",
  loginLastName: "العتيبي",
  loginEmail: "Sara@Madar.example",
  consent: "true",
};

describe("publisherApplicationSchema", () => {
  it("accepts the required fields and normalises emails", () => {
    const r = publisherApplicationSchema.parse(valid);
    expect(r.email).toBe("contact@madar.example");
    expect(r.loginEmail).toBe("sara@madar.example");
    expect(r.agencyNameEn).toBeUndefined();
  });

  it("treats blank optional fields as missing", () => {
    const r = publisherApplicationSchema.parse({ ...valid, taxNumber: "  ", address: "" });
    expect(r.taxNumber).toBeUndefined();
    expect(r.address).toBeUndefined();
  });

  it("requires consent", () => {
    const r = publisherApplicationSchema.safeParse({ ...valid, consent: "false" });
    expect(r.success).toBe(false);
  });

  it("rejects a bad phone and a bad login email", () => {
    expect(publisherApplicationSchema.safeParse({ ...valid, phoneNumber: "abc" }).success).toBe(false);
    expect(publisherApplicationSchema.safeParse({ ...valid, loginEmail: "no-at" }).success).toBe(false);
  });

  it("keeps a body without kind as an organization", () => {
    const r = publisherApplicationSchema.parse(valid);
    expect(r.kind).toBe("organization");
    expect(r.contactPerson).toBe("سارة العتيبي");
  });

  it("accepts an individual with name, email and phone only", () => {
    const r = publisherApplicationSchema.parse({
      kind: "individual",
      agencyName: "نورة السبيعي",
      email: "N.Alsubaie@Example.com",
      phoneNumber: "+966 55 418 2206",
      consent: true,
      commercialRegistration: "1010",
      taxNumber: "300",
      address: "الرياض",
    });
    expect(r.kind).toBe("individual");
    expect(r.email).toBe("n.alsubaie@example.com");
    expect(r.loginEmail).toBe("n.alsubaie@example.com");
    expect(r.loginFirstName).toBe("نورة");
    expect(r.loginLastName).toBe("السبيعي");
    expect(r.contactPerson).toBe("نورة السبيعي");
    expect(r.commercialRegistration).toBeUndefined();
    expect(r.taxNumber).toBeUndefined();
    expect(r.address).toBeUndefined();
  });

  it("uses the same word for a one-word individual name", () => {
    expect(splitPersonName("لمى")).toEqual({ firstName: "لمى", lastName: "لمى" });
    const r = publisherApplicationSchema.parse({
      kind: "individual",
      agencyName: "لمى",
      email: "l@example.com",
      phoneNumber: "+966551112233",
      consent: "true",
    });
    expect(r.loginFirstName).toBe("لمى");
    expect(r.loginLastName).toBe("لمى");
  });
});

describe("publisherLogoProblem", () => {
  it("requires a logo", () => expect(publisherLogoProblem(null)).toMatch("مطلوب"));
  it("accepts png/jpeg/webp up to 10 MB", () => {
    for (const type of ["image/png", "image/jpeg", "image/webp"]) {
      expect(publisherLogoProblem({ type, size: 10 * 1024 * 1024 })).toBeNull();
    }
  });
  it("rejects other types and bigger files", () => {
    expect(publisherLogoProblem({ type: "image/gif", size: 1000 })).toMatch("JPG");
    expect(publisherLogoProblem({ type: "application/pdf", size: 1000 })).toMatch("JPG");
    expect(publisherLogoProblem({ type: "image/png", size: 10 * 1024 * 1024 + 1 })).toMatch("10 ميجا");
  });
});

describe("approvePublisherApplicationSchema", () => {
  it("defaults to active, reviewed publishing, open window", () => {
    expect(approvePublisherApplicationSchema.parse({ publishingEndsAt: "" })).toEqual({ autoPublish: false, isActive: true });
  });
  it("rejects a malformed date", () => {
    expect(approvePublisherApplicationSchema.safeParse({ publishingEndsAt: "18/11/2027" }).success).toBe(false);
  });
  it("accepts an individual package of 10 or 15", () => {
    expect(approvePublisherApplicationSchema.parse({ packageCredits: 10 }).packageCredits).toBe(10);
    expect(approvePublisherApplicationSchema.parse({ packageCredits: "15" }).packageCredits).toBe(15);
    expect(approvePublisherApplicationSchema.safeParse({ packageCredits: 12 }).success).toBe(false);
    expect(individualApprovalProblem("individual", undefined)).toMatch("10");
    expect(individualApprovalProblem("individual", 10)).toBeNull();
    expect(individualApprovalProblem("organization", undefined)).toBeNull();
    expect(individualPackageName(10)).toBe("باقة 10 أخبار");
    expect(individualPackageName(15)).toBe("باقة 15 خبرًا");
  });
});

const app = {
  id: "4f7a91c2-0000-0000-0000-000000000000",
  agencyName: `<script>alert(1)</script> مدار`,
  contactPerson: "سارة & فريقها",
  email: "contact@madar.example",
  phoneNumber: "+966551234567",
  loginFirstName: "سارة",
  loginEmail: "sara@madar.example",
} as PublisherApplication;

describe("publisher application emails", () => {
  it("escapes applicant text in every template", () => {
    for (const mail of [
      buildReceivedEmail(app),
      buildApprovedEmail(app, "abcd-efgh-ijkl"),
      buildRejectedEmail(app, "<b>x</b>"),
      buildAdminNoticeEmail(app),
    ]) {
      expect(mail.html).not.toContain("<script>");
      expect(mail.html).toContain("&lt;script&gt;");
    }
    expect(buildRejectedEmail(app, "<b>x</b>").html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  it("puts the credentials only in the approval email", () => {
    const approved = buildApprovedEmail(app, "abcd-efgh-ijkl");
    expect(approved.html).toContain("abcd-efgh-ijkl");
    expect(approved.html).toContain("sara@madar.example");
    expect(approved.text).toContain("abcd-efgh-ijkl");
    expect(buildAdminNoticeEmail(app).html).not.toContain("كلمة المرور المؤقتة");
  });

  it("explains the change only to an applicant whose reader account was upgraded", () => {
    const upgraded = buildApprovedEmail(app, "abcd-efgh-ijkl", true);
    expect(upgraded.html).toContain("حساب قارئ");
    expect(upgraded.text).toContain("حساب قارئ");
    expect(buildApprovedEmail(app, "abcd-efgh-ijkl").html).not.toContain("حساب قارئ");
  });

  it("shows the short reference in the receipt", () => {
    expect(publisherApplicationRef(app.id)).toBe("PUB-4F7A");
    expect(buildReceivedEmail(app).html).toContain("PUB-4F7A");
  });

  it("uses individual wording for a person", () => {
    const person = { ...app, kind: "individual", agencyName: "نورة السبيعي", contactPerson: "نورة السبيعي" } as PublisherApplication;
    const received = buildReceivedEmail(person);
    expect(received.html).toContain("صورتك المقترحة");
    expect(received.html).not.toContain("شعار الوكالة");
    expect(buildApprovedEmail(person, "abcd-efgh-ijkl").html).toContain("لوحة الناشر");
    expect(buildAdminNoticeEmail(person).subject).toContain("فرد");
  });
});
