/** Short, editorial link text for article pages. Keep the full guides out of the news bundle. */
const procedures: Record<string, [string, string][]> = {
  "government-salaries-date": [["etimad-salary-inquiry", "الاستعلام عن الراتب عبر اعتماد"]],
  "citizen-account-date": [
    ["citizen-account-eligibility", "أهلية حساب المواطن"],
    ["citizen-account-objection", "تقديم اعتراض"],
    ["citizen-account-calculator", "حاسبة الدعم"],
  ],
  "social-security-date": [
    ["social-security-eligibility", "أهلية الضمان"],
    ["social-security-objection", "الاعتراض على النتيجة"],
    ["social-security-estimator", "تقدير المعاش"],
  ],
  "pensions-date": [["pension-inquiry-calculator", "الاستعلام عن المعاش وحسابه"]],
  "school-calendar-date": [["school-enrollment", "تسجيل الطلاب المستجدين"]],
};

export function articleGuides(id: string) {
  return (procedures[id] ?? []).map(([slug, title]) => ({ href: `/services/${slug}`, title }));
}
