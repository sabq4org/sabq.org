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

export type ArticleGuideLink = { href: string; title: string };

/**
 * روابط الموضوعات التي تجيب عن سؤال القارئ. هذه ليست بديلًا عن قائمة
 * articleGuides الخاصة بصفحات المواعيد؛ الأخبار التي تحمل موعدًا تعرض الاثنين.
 */
const topicHubs: Record<string, ArticleGuideLink> = {
  citizen: { href: "/services/guide-citizen", title: "دليل حساب المواطن وأسئلته" },
  housing: { href: "/services/guide-housing", title: "دليل الإسكان وأسئلته" },
  security: { href: "/services/guide-security", title: "دليل الضمان الاجتماعي المطوّر وأسئلته" },
  pensions: { href: "/services/guide-pensions", title: "دليل التقاعد والتأمينات وأسئلته" },
  government: { href: "/services/guide-government", title: "دليل الخدمات الحكومية وأسئلته" },
  salaries: { href: "/services/guide-salaries", title: "دليل رواتب موظفي الدولة وأسئلته" },
  education: { href: "/services/guide-education", title: "دليل التعليم وأسئلته" },
  bills: { href: "/services/guide-bills", title: "دليل فواتير الخدمات وأسئلته" },
};

export function articleGuides(id: string) {
  return (procedures[id] ?? []).map(([slug, title]) => ({ href: `/services/${slug}`, title }));
}

export function articleTopicHub(topic: string): ArticleGuideLink | null {
  return topicHubs[topic] ?? null;
}
