import { describe, expect, it } from "vitest";
import { composeEditRequestNote, looksLikeEditInstructions } from "../../shared/articleEditRequests";

describe("looksLikeEditInstructions", () => {
  it("flags notes that ask the admin to make the edit", () => {
    expect(looksLikeEditInstructions("عدّلوا العنوان إلى كذا")).toBe(true);
    expect(looksLikeEditInstructions("عدلوا الرقم")).toBe(true);
    expect(looksLikeEditInstructions("الرجاء تعديل الفقرة الثانية")).toBe(true);
    expect(looksLikeEditInstructions("أضيفوا الصورة")).toBe(true);
  });

  it("accepts a plain reason or source", () => {
    expect(looksLikeEditInstructions("المصدر بيان وزارة الصحة")).toBe(false);
    expect(looksLikeEditInstructions("الرقم تغيّر بعد الإعلان الرسمي")).toBe(false);
    expect(looksLikeEditInstructions("")).toBe(false);
  });
});

describe("composeEditRequestNote", () => {
  it("joins chosen reasons in fixed order with the free note", () => {
    expect(composeEditRequestNote(["خطأ لغوي", "تصحيح رقم أو اسم"], " المصدر البيان ")).toBe("تصحيح رقم أو اسم، خطأ لغوي — المصدر البيان");
  });
  it("works with reasons only or note only", () => {
    expect(composeEditRequestNote(["معلومة جديدة"], "")).toBe("معلومة جديدة");
    expect(composeEditRequestNote([], "سبب")).toBe("سبب");
    expect(composeEditRequestNote(["غير معروف"], "")).toBe("");
  });
});
