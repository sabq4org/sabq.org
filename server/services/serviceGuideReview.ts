import type { GuideReview, GuideWording } from "@shared/servicePages/guideAdmin";
import type { guideSources } from "@shared/servicePages/guideSchema";
import { getGuideEvidence, normalizeGuideText } from "./serviceGuideEvidence";
import { GuideError } from "./serviceGuideError";

type Subject = Pick<typeof guideSources.$inferSelect, "slug" | "title" | "url" | "kind">;
const subjects: Record<string, RegExp[]> = {
  "etimad-salary-inquiry": [/الحقوق المالية|مسير الراتب/, /استعلام|رواتب|راتب/],
  "citizen-account-eligibility": [/حساب المواطن/, /أهلية/],
  "citizen-account-calculator": [/حساب المواطن/, /الحاسبة|حاسبة الدعم/],
  "citizen-account-objection": [/حساب المواطن/, /اعتراض/, /أهلية/],
  "social-security-eligibility": [/الضمان الاجتماعي/, /معاش|أهلية/],
  "social-security-objection": [/الضمان الاجتماعي/, /اعتراض/, /الأهلية/],
  "social-security-estimator": [/الضمان الاجتماعي/, /حاسبة/],
  "school-enrollment": [/تسجيل/, /الطلاب|الطالب/, /المستجد/],
  "housing-support-eligibility": [/استحقاق/, /سكني/],
  "pension-inquiry-calculator": [/تقاعد/, /معاش/, /احتساب|حاسبة/],
  "visa-inquiry": [/تأشير/, /طلب/, /استعلام/],
  "electricity-tariff-calculator": [/الكهربا/, /تعرف|تعريف|استهلاك/],
  "water-tariff-calculator": [/المياه/, /الصرف الصحي/, /شرائح|تعريف/],
};

export const claimText = (line: string) => normalizeGuideText(line).replace(/[.!?؟؛:。！]+$/u, "").trim();
export const safeLine = (s: string) => !/[<>\p{Cc}\p{Cf}]|https?:\/\/|www\./iu.test(s) && /\p{Script=Arabic}/u.test(s);

export async function reviewSource(source: Subject): Promise<GuideReview> {
  try {
    const { units, checkedAt, digest } = await getGuideEvidence(source);
    const rules = Object.hasOwn(subjects, source.slug) && source.kind === "guide" ? subjects[source.slug] : null;
    const keys = source.title.split(/\s+/).filter(s => s.length >= 4);
    const score = (s: string) => rules ? rules.filter(r => r.test(s)).length : keys.filter(k => s.includes(k)).length;
    const seen = new Set<string>();
    const upcomingTariff = source.slug === "water-tariff-calculator" && checkedAt < new Date("2027-01-01T00:00:00+03:00") &&
      units.some(s => /اعتبار.?.? من 1 يناير 2027/.test(s));
    const preview = units.filter(s => {
      const key = claimText(s);
      if (key.length < 15 || s.length > 1200 || !safeLine(s) || seen.has(key) ||
          /الرئيسية|Skip Navigation|ةقوم|االستعالم|الذايت|املستخدم|سياسة الخصوصية|حقوق محفوظة|ملفات تعريف الارتباط|[\uE000-\uF8FF]|تقييم الصفحة|تسجيل بالنشرة|\.{3}|�/u.test(s)) return false;
      seen.add(key);
      return true;
    }).filter(s => score(s) > 0).sort((a, b) => score(b) - score(a) || b.length - a.length).slice(0, 10);
    const relevant = rules ? rules.every(r => preview.some(s => r.test(s))) : preview.some(s => score(s) >= Math.min(2, keys.length));
    const titleConfirmed = source.kind !== "news" || units.some(u => claimText(u) === claimText(source.title));
    const passed = !upcomingTariff && relevant && titleConfirmed && preview.length >= 2 && preview.some(s => s.length >= 40);
    return { passed, units: preview, checkedAt: checkedAt.toISOString(), digest,
      reason: upcomingTariff ? "التعرفة المعدّلة تسري في 1 يناير 2027" : !titleConfirmed ? "عنوان الخبر غير مطابق للإعلان الرسمي" : passed ? "اجتاز فحص النص والموضوع" : "النص المرتبط بالخدمة غير كافٍ للاعتماد" };
  } catch (err) {
    const detail = err instanceof Error && err.message.startsWith("دليل الخدمة غير موثوق: ") ? err.message.slice("دليل الخدمة غير موثوق: ".length) : "";
    return { passed: false, units: [], checkedAt: new Date().toISOString(), reason: detail || "تعذرت قراءة المصدر الرسمي" };
  }
}

// A human may approve an alternative sentence, never a bot. At publication
// its complete original is verified again, with all conditions and qualifiers.
export function validateWordings(check: GuideReview, wordings: GuideWording[]) {
  const protectedTerms = (s: string) => JSON.stringify(normalizeGuideText(s).match(
    /[+-]?[0-9]+(?:[.,٫٬:/-][0-9]+)*[%٪]?|(?<!\p{L})(?:لا|لم|لن|ليس|غير|إلا|فقط|دون|باستثناء|بشرط|إذا|حتى|قبل|بعد)(?!\p{L})/gu) ?? []);
  const seen = new Set<string>();
  for (const { original, text } of wordings) {
    const key = claimText(text);
    if (!check.units.includes(original) || !safeLine(text) || protectedTerms(original) !== protectedTerms(text)
      || seen.has(key) || check.units.some(u => claimText(u) === key)) throw new GuideError(400, "invalid_wording");
    seen.add(key);
  }
}
