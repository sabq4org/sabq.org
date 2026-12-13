import { articleGuides, articleTopicHub, type ArticleGuideLink } from "./articleGuides";
/**
 * يربط الخبر بصفحة موعده في سبق: خبر عن حساب المواطن، أو صرف الضمان أو المعاشات،
 * أو رواتب موظفي الدولة، أو إجازات المدارس، يحمل سطرًا إلى صفحة الخدمة.
 * المطابقة على العنوان وحده لأن المحرر يكتبه بقصد، والمتن يذكر كلمات كثيرة عرضًا.
 * حيث تكثر الأخبار غير المتعلقة بالصرف (الضمان، التأمينات) تُشترط كلمة صرف.
 */

import { servicePageById } from "./catalog";

export type ArticleServiceLink = {
  id: string;
  path: string;
  /** Empty for a topic-only story that has no corresponding payment/calendar date. */
  seriesSlug?: string;
  /** نص السطر قبل التاريخ: «موعد صرف حساب المواطن القادم». */
  label: string;
  /** Direct contextual question/topic link, shown beside the date when one exists. */
  topicHub?: ArticleGuideLink;
  /** True when the main link is the topic hub rather than a date page. */
  guideOnly?: boolean;
};

/** أخبار العالم والرياضة لا تخص مواعيد الصرف والإجازات في السعودية. */
const EXCLUDED_CATEGORIES = new Set(["world", "sports"]);

/** «column» نوع قديم يُعامل كمقال رأي في بقية الموقع (وسم «مقال رأي» في edgeMeta). */
const OPINION_TYPES = new Set(["opinion", "column"]);

/**
 * كلمة صرف في أول الكلمة، مع سوابقها («يُصرف»، «بصرف»، «سيودع»، «الدفعة»)،
 * حتى لا تطابق «المصرفية» أو «مستودع».
 */
const PAYMENT = /(^|[^ء-ي])(ال|وال|بال|[بولفيتس]{0,2})(صرف|ايداع|يودع|تودع|موعد|دفعة|معونة)/;

/** Match only titles with a concrete service question; broad institutional mentions are excluded. */
const TOPIC_RULES: { topic: string; test: (title: string) => boolean }[] = [
  { topic: "citizen", test: (t) => /حساب المواطن/.test(t) },
  {
    topic: "housing",
    test: (t) =>
      /الدعم السكني|استحقاق.*الدعم.*(?:السكن|الاسكان)|(?:سكني|الاسكان).*(?:دعم|استحقاق|حاسبة|مستفيد|مستحق|تمويل)/.test(t),
  },
  {
    topic: "security",
    test: (t) =>
      /الضمان (?:الاجتماعي|المطور)/.test(t) &&
      /اهلية|استحقاق|معاش|دفعة|الدعم|اعتراض|التقديم|طلب|مستفيد|مستحق|(^|[^ء-ي])صرف/.test(t),
  },
  {
    topic: "pensions",
    test: (t) => {
      if (/التامينات الاجتماعية/.test(t)) {
        return /معاش|منافع|استعلام|تعريف|حاسبة|(^|[^ء-ي])تقاعد|(^|[^ء-ي])متقاعد/.test(t);
      }
      return /(?:ال)?معاش(?:ات)? التقاعد|(^|[^ء-ي])التقاعد|(^|[^ء-ي])المتقاعد/.test(t) &&
        /معاش|دفعة|استعلام|تعريف|حاسبة|استحقاق|(^|[^ء-ي])صرف/.test(t);
    },
  },
  {
    topic: "salaries",
    test: (t) =>
      /(^|[^ء-ي])(?:راتب|رواتب|مسير|الحقوق المالية)/.test(t) && /موظفي الدولة|الحكومي|وزارة المالية|اعتماد|القطاع الحكومي/.test(t),
  },
  {
    topic: "education",
    test: (t) =>
      !/جامع|تقاعد/.test(t) &&
      (/التقويم الدراسي|اجاز(?:ة|ات).{0,30}(?:مدرس|طلاب|تعليم)|(?:تسجيل|قبول).{0,30}(?:طلاب|مدارس|نور)|(?:مدارس|طلاب|نور).{0,30}(?:تسجيل|قبول)|عودة.{0,25}(?:الطلاب|المدارس)|تعليم.{0,30}(?:اجاز|التسجيل|التقويم الدراسي)/.test(t)),
  },
  {
    topic: "government",
    test: (t) => /تاشير/.test(t) && /استعلام|طلب|وزارة الخارجية|منصة/.test(t) && !/الخروج والعودة/.test(t),
  },
  {
    topic: "bills",
    test: (t) => /الكهرباء|المياه/.test(t) && /فاتورة|فواتير|حاسبة|استهلاك|تعرفة|سداد/.test(t),
  },
];

const RULES: { id: string; label: string; test: (title: string) => boolean }[] = [
  {
    id: "citizen-account-date",
    label: "موعد صرف حساب المواطن القادم",
    test: (t) => /حساب المواطن/.test(t),
  },
  {
    id: "social-security-date",
    label: "موعد صرف الضمان الاجتماعي القادم",
    test: (t) =>
      /الضمان (الاجتماعي|المطور)|(معاش|معاشات|مستفيدي|دعم) الضمان|["«“]الضمان["»”]/.test(t) &&
      (PAYMENT.test(t) || /معاش/.test(t)),
  },
  {
    id: "pensions-date",
    label: "موعد صرف معاشات التقاعد القادم",
    test: (t) => (/التامينات|التقاعد|المتقاعد/.test(t) && PAYMENT.test(t)) || /صرف (ال)?معاشات/.test(t),
  },
  {
    id: "government-salaries-date",
    label: "موعد صرف رواتب موظفي الدولة القادم",
    test: (t) => /رواتب|الراتب/.test(t) && /موظفي الدولة|الحكومي|وزارة المالية/.test(t),
  },
  {
    id: "school-calendar-date",
    label: "موعد الإجازة المدرسية القادمة",
    test: (t) =>
      !/جامع|تقاعد/.test(t) &&
      (/التقويم الدراسي/.test(t) || (/اجاز/.test(t) && /مدارس|مدرس|طلاب|طالب|دراس|معلم|تقويم|تعليم/.test(t))),
  },
];

/** تشكيل وتطويل وهمزات: «يُودِع» و«إيداع» تطابقان «يودع» و«ايداع». */
export function normalizeArabicTitle(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

export type ArticleServiceLinkInput = {
  title: string | null | undefined;
  categorySlug?: string | null;
  articleType?: string | null;
};

function eligibleArticleTitle(input: ArticleServiceLinkInput): string | null {
  if (input.articleType && OPINION_TYPES.has(input.articleType)) return null;
  if (input.categorySlug && EXCLUDED_CATEGORIES.has(input.categorySlug)) return null;
  const title = normalizeArabicTitle(input.title || "");
  return title || null;
}

export function articleTopicHubForArticle(input: ArticleServiceLinkInput): ArticleGuideLink | null {
  const title = eligibleArticleTitle(input);
  if (!title) return null;
  const match = TOPIC_RULES.find((rule) => rule.test(title));
  return match ? articleTopicHub(match.topic) : null;
}

/**
 * المطابقة العكسية لصفحات الخدمة: لا يكفي أن يحتوي الخبر كلمة عامة مثل
 * «رواتب»؛ يجب أن يمر بالقاعدة نفسها التي تضيف رابط الخدمة داخل الخبر.
 */
export function articleMatchesService(input: ArticleServiceLinkInput, serviceId: string): boolean {
  const link = serviceLinkForArticle(input);
  return Boolean(link && !link.guideOnly && link.id === serviceId);
}

export function serviceLinkForArticle(input: ArticleServiceLinkInput): ArticleServiceLink | null {
  const title = eligibleArticleTitle(input);
  if (!title) return null;
  const topicHub = articleTopicHubForArticle(input);
  const rule = RULES.find((item) => item.test(title));
  const spec = rule ? servicePageById(rule.id) : undefined;
  if (rule && spec) {
    return { id: spec.id, path: spec.path, seriesSlug: spec.source.seriesSlug, label: rule.label, topicHub: topicHub ?? undefined };
  }
  if (!topicHub) return null;
  const id = topicHub.href.split("/").pop()!;
  return { id, path: topicHub.href, label: topicHub.title, topicHub, guideOnly: true };
}

/**
 * نسخة محركات البحث (seo-bundle): الرابط نفسه نصًا في آخر المتن.
 * بلا تاريخ لأن النسخة تُخزَّن مؤقتًا، والتاريخ الحي في صفحة الخدمة.
 */
export function withServiceLinkHtml(html: string, input: ArticleServiceLinkInput): string {
  const link = serviceLinkForArticle(input);
  if (!link) return html;
  const targets = [
    { href: link.path, title: link.label },
    ...(link.topicHub && !link.guideOnly ? [link.topicHub] : []),
    ...articleGuides(link.id),
  ];
  const links = targets.filter(({ href }) => !html.includes(`href="${href}"`) && !html.includes(`href='${href}'`))
    .map(({ href, title }) => `<a href="${href}">${title}</a>`).join(" · ");
  return links ? `${html}\n<p>${links}</p>` : html;
}
