import type { GuideEntry } from "./guideEntries";

type Link = GuideEntry["sources"][number];
export type GuideCase = { label: string; title: string; steps: string[]; links: Link[] };
export type GuideAnswer = { question: string; answer: string; links: Link[] };

// Topic names and connective words are deliberately ignored when selecting
// neighbours for a detail page.  A shared topic alone is not evidence that an
// answer is useful to the reader's current question.
const RELEVANCE_STOP_WORDS = new Set([
  "حساب", "المواطن", "الضمان", "الاجتماعي", "المطور", "التقاعد", "التأمينات",
  "الخدمات", "خدمة", "خدمات", "عبر", "من", "في", "على", "إلى", "عن", "كيف",
  "هل", "ما", "ماذا", "أين", "لدى", "مع", "قبل", "بعد", "عند", "منصة", "بوابة",
  "تغيير", "يمكن", "يتم", "التي", "هناك", "إذا", "هذا", "هذه", "عند", "للمستفيد", "توضح", "وذلك",
  "التحقق", "استخدام", "التقديم", "الاستعلام", "المتابعة", "الدعم", "الرسمي",
].map(normalizeTerm));

function normalizeTerm(term: string): string {
  return term
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Stable, explainable terms shared by FAQ and article relevance matching. */
export function guideRelevanceTerms(entry: Pick<GuideEntry, "title" | "summary">): string[] {
  return [...new Set((entry.title + " " + entry.summary).split(/\s+/)
    .map(normalizeTerm)
    .filter((term) => term.length >= 3 && !RELEVANCE_STOP_WORDS.has(term)))];
}

function overlapScore(left: string[], right: string[]): number {
  const other = new Set(right);
  return left.filter((term) => other.has(term)).length;
}

// The PDF has a cover. URL fragments use the viewer page, not the printed number.
const handbook = (page: number): Link => ({
  label: "دليل الوزارة 2024 · صفحة الملف " + page,
  href: "https://www.hrsd.gov.sa/sites/default/files/2024-12/دليل%20المستخدم%20التسجيل%20في%20برنامج%20حساب%20المواطن.pdf#page=" + page,
});
const portal = { label: "بوابة حساب المواطن", href: "https://portal.ca.gov.sa/" };
const labels: Record<string, string> = {
  "etimad-salary-inquiry": "كيف أراجع مسير راتبي عبر اعتماد؟",
  "citizen-account-eligibility": "كيف أتحقق من أهليتي في حساب المواطن؟",
  "citizen-account-objection": "كيف أعترض على نتيجة الأهلية؟",
  "citizen-account-calculator": "كيف أقدّر مبلغ الدعم؟",
  "social-security-eligibility": "كيف أقدّم على الضمان المطوّر وأتابع الأهلية؟",
  "social-security-objection": "ماذا أفعل إذا ظهرت نتيجة غير مؤهل في الضمان؟",
  "social-security-estimator": "كيف أقدّر معاش الضمان قبل التقديم؟",
  "pension-inquiry-calculator": "كيف أحسب معاشي التقاعدي المتوقع؟",
  "school-enrollment": "كيف أسجّل طالبًا مستجدًا؟",
  "housing-support-eligibility": "كيف أتحقق من استحقاقي للدعم السكني؟",
  "visa-inquiry": "كيف أتابع طلب تأشيرة قدّمته للخارجية؟",
  "electricity-tariff-calculator": "كيف أقدّر فاتورة الكهرباء؟",
  "water-tariff-calculator": "كيف أقدّر تكلفة المياه والصرف الصحي؟",
};

const missingTransferLinks = [
  { label: "صوتك مسموع", href: "https://portal.ca.gov.sa/#/landing/unregistered-ticket/create" },
  { label: "رد خدمة المستفيدين · 13 ديسمبر 2026", href: "https://x.com/Citizen_care/status/2131984830195724414" },
];

const citizenCases: GuideCase[] = [
  {
    label: "الدفعة ناقصة أو صفر", title: "راجع قيمة الدفعة",
    steps: ["افتح ملخص الدفعات المالية وحدّد الدفعة المعنية.",
      "إذا كانت المشكلة في القيمة، راجع خيار الشكوى المالية عن دفعة ناقصة أو صفر.",
      "يمكنك متابعة الشكوى من قائمة الشكاوى المالية."],
    links: [handbook(51), portal],
  },
  {
    label: "الدفعة ما وصلت لحسابي", title: "تظهر الدفعة «مدفوعة» ولم تصل؟",
    steps: ["تحقّق من حالة الدفعة في حساب المواطن. إذا ظهرت «مدفوعة»، راجع البنك أولًا للتأكد من أن المبلغ لم يُودع.",
      "إذا أكّد البنك عدم الإيداع، افتح «صوتك مسموع» وارفع تذكرة ضمن «المدفوعات».",
      "اختر «عدم استلام دفعة سابقة» وأكمل البيانات المطلوبة في البوابة الرسمية."],
    links: missingTransferLinks,
  },
  {
    label: "قدّمت اعتراض وأبي أتابعه", title: "استعرض الاعتراض السابق",
    steps: ["سجّل الدخول إلى حسابك في بوابة البرنامج.",
      "افتح «اعتراضات الأهلية» لمراجعة تفاصيل الاعتراض الذي قدمته.",
      "إذا كان الطلب عن مبلغ الدفعة، راجع قائمة الشكاوى المالية."],
    links: [handbook(54), handbook(56), portal],
  },
];

const citizenAnswers: GuideAnswer[] = [
  { question: "ما الفرق بين اعتراض الأهلية والشكوى المالية؟",
    answer: "اعتراض الأهلية يتعلق بسبب عدم التأهل. إذا كانت الدفعة ناقصة أو صفرًا فراجع الشكاوى المالية. أما إذا ظهرت «مدفوعة» ولم تصل، فابدأ بمراجعة البنك.",
    links: [handbook(44), handbook(51), ...missingTransferLinks] },
  { question: "غيّرت الآيبان، هل تُحوَّل الدفعة التالية إلى الحساب الجديد؟",
    answer: "يستمر صرف الدعم للمستحق على الآيبان السابق حتى التحقق من الجديد. في ردّ 10 ديسمبر 2026، حدّد البرنامج دورة يناير للتحقق من التغيير بعد 10 نوفمبر في تلك الحالة فقط. تصلك رسالة نصية عند التحقق من الآيبان الجديد.",
    links: [{ label: "رد البرنامج عن الحساب السابق", href: "https://x.com/Citizen_care/status/2130917999540347177" },
      { label: "إشعار التحقق من الآيبان", href: "https://x.com/Citizen_care/status/2130329839378768219" }] },
  { question: "هل يشمل تمديد الدعم الإضافي عام 2027؟",
    answer: "نعم. شمل توجيه 25 نوفمبر 2026 استمرار الدعم الإضافي حتى نهاية عام 2027 مع بقاء التسجيل مفتوحًا.",
    links: [{ label: "نص التوجيه عبر واس", href: "https://www.spa.gov.sa/en/N2736195" },
      { label: "تغطية سبق للتوجيه", href: "/article/xe7bfld" }] },
  { question: "أين أجد تفاصيل الدفعات السابقة؟",
    answer: "من الصفحة الرئيسية لحسابك اختر «ملخص الدفعات المالية» للاطلاع على سجل الدفعات.",
    links: [handbook(52), portal] },
];

export function guideAnswers(key: GuideEntry["group"], entries: readonly GuideEntry[], current?: string) {
  const all = entries.filter(entry => entry.group === key);
  const faq: GuideAnswer[] = current ? [] : key === "citizen" ? [...citizenAnswers] : [];
  const cases: GuideCase[] = [];

  if (current) {
    const selected = all.find((entry) => entry.slug === current);
    if (!selected) return { cases, faq: [] };
    const selectedTerms = guideRelevanceTerms(selected);
    const neighbours = all
      .filter((entry) => entry.slug !== current)
      .map((entry) => ({ entry, score: overlapScore(selectedTerms, guideRelevanceTerms(entry)) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || a.entry.slug.localeCompare(b.entry.slug))
      .slice(0, 3);

    // Detail pages get only evidenced neighbours.  In particular, do not
    // carry the current entry's follow-up answer or topic-wide boilerplate.
    for (const { entry } of neighbours) {
      const link = { href: "/services/" + entry.slug, label: entry.title };
      const followUp = entry.followUp;
      faq.push(followUp
        ? { ...followUp, links: [link, ...entry.sources] }
        : { question: labels[entry.slug] ?? (/[؟?]$/.test(entry.title) ? entry.title : "ما خطوات " + entry.title + "؟"),
            answer: entry.summary, links: [link, ...entry.sources] });
    }
    return { cases, faq };
  }

  for (const entry of all) {
    const link = { href: "/services/" + entry.slug, label: entry.title };
    // New approved titles can be questions. Project the latest published answer,
    // never a draft or a second copy that has to be edited independently.
    const question = labels[entry.slug] ?? (/[؟?]$/.test(entry.title) ? entry.title : "ما خطوات " + entry.title + "؟");
    faq.push({ question, answer: entry.summary, links: [link, ...entry.sources] });
    if (entry.followUp) faq.push({ ...entry.followUp, links: entry.sources });
    if (current) continue;
    if (key === "citizen") {
      if (entry.slug === "citizen-account-objection") {
        cases.push({ label: "ظهرت لي «غير مؤهل»", title: "ابدأ بسبب عدم الأهلية", steps: entry.steps, links: [link, ...entry.sources] });
      }
    } else if (all.length > 1) {
      cases.push({ label: question, title: entry.title, steps: entry.steps, links: [link, ...entry.sources] });
    }
  }
  if (!current && key === "citizen") cases.push(...citizenCases);
  return { cases, faq };
}
