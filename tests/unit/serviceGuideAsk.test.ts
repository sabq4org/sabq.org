import { describe, expect, it } from "vitest";
import {
  ASK_MAX_CHARS, buildAskContext, hasPersonalData, parseAskReply, questionKey, validateQuestion,
} from "../../shared/servicePages/guideAsk";
import type { GuideEntry } from "../../shared/servicePages/guideEntries";
import type { UpcomingDate } from "../../shared/servicePages/guideDirectory";

const entry = {
  slug: "citizen-account-eligibility",
  group: "citizen",
  title: "التحقق من أهلية حساب المواطن",
  summary: "خطوات معرفة نتيجة الأهلية.",
  steps: ["ادخل منصة حساب المواطن", "اختر الأهلية"],
} as unknown as GuideEntry;
const date: UpcomingDate = {
  href: "/services/citizen-account-date", label: "حساب المواطن", kind: "citizen_account",
  days: 28, ongoing: false, when: "الأحد 10 يناير 2027", certain: false,
};

describe("اسأل مُعين: المنطق المشترك", () => {
  it("يقبل السؤال وينظّفه ويرفض القصير والطويل", () => {
    expect(validateQuestion("  متى   ينزل\nحساب المواطن؟ ")).toEqual({ ok: true, question: "متى ينزل حساب المواطن؟" });
    expect(validateQuestion("كم").ok).toBe(false);
    expect(validateQuestion("س".repeat(ASK_MAX_CHARS + 1)).ok).toBe(false);
    expect(validateQuestion(42).ok).toBe(false);
  });

  it("يجمع صيغ السؤال الواحد في مفتاح واحد", () => {
    expect(questionKey("متى ينزل حساب المواطن؟")).toBe(questionKey("متي ينزل حساب المواطن"));
  });

  it("يكتشف الهوية والجوال والبريد بالأرقام العربية والإنجليزية", () => {
    expect(hasPersonalData("هويتي 1012345678 متى ينزل")).toBe(true);
    expect(hasPersonalData("جوالي ٠٥٥١٢٣٤٥٦٧")).toBe(true);
    expect(hasPersonalData("راسلوني a@b.co")).toBe(true);
    expect(hasPersonalData("متى ينزل حساب المواطن 2027؟")).toBe(false);
  });

  it("يبني نص الدليل برموز ويحفظ اليقين للمواعيد", () => {
    const ctx = buildAskContext([entry], [date], "13 ديسمبر 2026");
    expect(ctx.text).toContain("[D1] موعد حساب المواطن");
    expect(ctx.text).toContain("[S1] التحقق من أهلية حساب المواطن");
    expect(ctx.refs.get("D1")).toMatchObject({ href: date.href, certainty: "expected" });
    expect(ctx.refs.get("S1")).toMatchObject({ href: "/services/citizen-account-eligibility" });
  });

  it("لا يعرض إجابة إلا برمز معروف ونص صالح", () => {
    const { refs } = buildAskContext([entry], [date], "اليوم");
    const ok = parseAskReply('```json\n{"found": true, "answer": "الدفعة القادمة متوقعة الأحد 10 يناير 2027.", "ref": "[d1]"}\n```', refs);
    expect(ok).toMatchObject({ status: "answered", source: { href: date.href }, certainty: "expected" });
    expect(parseAskReply('{"found": true, "answer": "إجابة بلا مصدر معروف هنا", "ref": "S9"}', refs)).toEqual({ status: "miss" });
    expect(parseAskReply('{"found": false}', refs)).toEqual({ status: "miss" });
    expect(parseAskReply("ليس JSON", refs)).toEqual({ status: "miss" });
    expect(parseAskReply('{"found": true, "answer": "قصير", "ref": "S1"}', refs)).toEqual({ status: "miss" });
  });
});
