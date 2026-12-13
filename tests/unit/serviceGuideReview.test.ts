import { afterEach, describe, expect, it, vi } from "vitest";
import { reviewSource, validateWordings } from "../../server/services/serviceGuideReview";

const source = { kind: "guide" as const, slug: "citizen-account-eligibility", title: "أهلية حساب المواطن", url: "https://portal.ca.gov.sa/" };
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
const mockPage = (lines: string[]) => vi.spyOn(globalThis, "fetch").mockResolvedValue(
  new Response(lines.map(s => "<p>" + s + "</p>").join("")));

describe("guide source review", () => {
  it("rejects an unrelated registration page even if it mentions an unrelated أهلي centre", async () => {
    mockPage(["التسجيل في برنامج حساب المواطن", "يحمي حساب المواطن الأسر من الأثر المتوقع من الإصلاحات الاقتصادية.", "تسجيل المركز الأهلي في برنامج تحمل الدولة للرسوم"]);
    expect((await reviewSource(source)).passed).toBe(false);
  });

  it("keeps a future water tariff out of current recommendations", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date("2026-12-13T09:30:00+03:00"));
    mockPage(["تعريفة خدمات المياه والصرف الصحي المعدّلة اعتبارًا من 1 يناير 2027م سيتم تطبيق التعريفة المعدّلة.", "تعديل عدد شرائح الاستهلاك إلى أربع شرائح."]);
    const result = await reviewSource({ ...source, slug: "water-tariff-calculator" });
    expect(result.passed).toBe(false);
    expect(result.reason).toContain("2027");
  });

  it("requires the whole headline for a news event", async () => {
    mockPage(["توضح الجهة تفاصيل أهلية حساب المواطن وطريقة التحقق من النتيجة.", "يمكن للمستفيد مراجعة أهلية حساب المواطن لمعرفة حالته."]);
    expect((await reviewSource({ ...source, kind: "news" })).passed).toBe(false);
  });

  it("retains qualifiers and numbers in editor-proposed sentences", () => {
    const original = "لا يبدأ التسجيل قبل ١٥ يناير.";
    const review = { passed: true, reason: "", units: [original], checkedAt: new Date().toISOString() };
    expect(() => validateWordings(review, [{ original, text: "يبدأ التسجيل في 15 يناير." }])).toThrow("invalid_wording");
    expect(() => validateWordings(review, [{ original, text: "لا يتاح التسجيل قبل 16 يناير." }])).toThrow("invalid_wording");
    expect(() => validateWordings(review, [{ original, text: "لا يتاح التسجيل قبل 15 يناير." }])).not.toThrow();
  });
});
