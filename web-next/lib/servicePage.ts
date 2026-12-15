/**
 * عقد JSON لصفحة الخدمة داخل web-next.
 * الصورة تطابق shared/servicePages/present.ts، والفرز يطابق shared/servicePages/related.ts.
 * النسخة هنا لأن صورة Docker تُبنى من مجلد web-next وحده ولا ترى shared/.
 */

export type RelatedArticleLink = { title: string; href: string; publishedAt: string | null };
export type PaymentChange = {
  from: string;
  to: string;
  reason: string;
  sourceUrl: string;
  sourceTitle: string;
};

export const RELATED_ARCHIVE_DAYS = 45;
/** نطلب أكثر من أربعة لأن البحث يرتب بالصلة لا بالتاريخ، ثم نأخذ الأحدث بعد إزالة التكرار. */
export const RELATED_FETCH_LIMIT = 12;
/** يوسّع بحث الرواتب فقط؛ المطابقة الصارمة أدناه تمنع الأخبار العامة من الظهور. */
const RELATED_QUERY_OVERRIDES: Record<string, string> = {
  "government-salaries-date": "رواتب",
};

export function relatedQueryForService(serviceId: string, configuredQuery: string): string {
  return RELATED_QUERY_OVERRIDES[serviceId] || configuredQuery;
}
const RELATED_LIMIT = 4;

/** يجب أن تطابق هذه القواعد serviceLinkForArticle في shared؛ Docker يبني web-next وحده. */
const EXCLUDED_CATEGORIES = new Set(["world", "sports"]);
const OPINION_TYPES = new Set(["opinion", "column"]);
const PAYMENT = /(^|[^ء-ي])(ال|وال|بال|[بولفيتس]{0,2})(صرف|ايداع|يودع|تودع|موعد|دفعة|معونة)/;
const SERVICE_RULES: { id: string; test: (title: string) => boolean }[] = [
  { id: "citizen-account-date", test: (t) => /حساب المواطن/.test(t) },
  {
    id: "social-security-date",
    test: (t) =>
      /الضمان (الاجتماعي|المطور)|(معاش|معاشات|مستفيدي|دعم) الضمان|["«“]الضمان["»”]/.test(t) &&
      (PAYMENT.test(t) || /معاش/.test(t)),
  },
  {
    id: "pensions-date",
    test: (t) => (/التامينات|التقاعد|المتقاعد/.test(t) && PAYMENT.test(t)) || /صرف (ال)?معاشات/.test(t),
  },
  {
    id: "government-salaries-date",
    test: (t) => /رواتب|الراتب/.test(t) && /موظفي الدولة|الحكومي|وزارة المالية/.test(t),
  },
  {
    id: "school-calendar-date",
    test: (t) =>
      !/جامع/.test(t) &&
      (/التقويم الدراسي/.test(t) || (/اجاز/.test(t) && /مدارس|مدرس|طلاب|طالب|دراس|معلم|تقويم|تعليم/.test(t))),
  },
];

function normalizeArabicTitle(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

function articleMatchesService(row: {
  title?: string | null;
  categorySlug?: string | null;
  articleType?: string | null;
}, serviceId: string): boolean {
  if (row.articleType && OPINION_TYPES.has(row.articleType)) return false;
  if (row.categorySlug && EXCLUDED_CATEGORIES.has(row.categorySlug)) return false;
  const title = normalizeArabicTitle(row.title || "");
  return SERVICE_RULES.find((rule) => rule.test(title))?.id === serviceId;
}

/** يبني مسار نموذج الخدمة؛ المنطقة تخص صفحة التقويم الدراسي فقط. */
export function serviceModelPath(id: string, region?: string): string {
  const query = id === "school-calendar-date" && region
    ? `?region=${encodeURIComponent(region)}`
    : "";
  return `/api/service-pages/${encodeURIComponent(id)}${query}`;
}

function publishedMs(value: string | null): number {
  if (!value) return Number.NEGATIVE_INFINITY;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

/** مثل formatRiyadhDayLabel في shared/mawaeed/dates.ts. */
function riyadhDayLabel(ms: number): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(ms));
  const parts = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    timeZone: "Asia/Riyadh",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(new Date(`${day}T12:00:00+03:00`));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}`;
}

/** مثل relatedArticleMeta في shared/servicePages/related.ts. */
export function relatedArticleMeta(link: RelatedArticleLink, now: Date): { dateLabel: string | null; archived: boolean } {
  const ms = publishedMs(link.publishedAt);
  if (!Number.isFinite(ms)) return { dateLabel: null, archived: false };
  return { dateLabel: riyadhDayLabel(ms), archived: now.getTime() - ms > RELATED_ARCHIVE_DAYS * 86_400_000 };
}

export type ServicePageModel = {
  id: string;
  region: string;
  regions: { id: string; label: string }[];
  regionNotice: string | null;
  title: string;
  description: string;
  canonical: string;
  ogImage: string;
  h1: string;
  leadPrefix: string;
  /** جملة الإجابة التامة (اختيارية حتى تصل نسخة الـ API الجديدة). */
  answerLead?: string | null;
  shiftRule: string | null;
  explanation: string[];
  dateModified: string;
  dateModifiedLabel: string;
  calendarHref: string | null;
  relatedQuery: string | null;
  relatedSource: "keyword" | "search";
  tone?: "citizen" | "salary" | "school" | "social" | "pension";
  jsonLd: Record<string, unknown>;
  next: {
    title?: string;
    certainty?: "confirmed" | "expected";
    certaintyLabel: string;
    startsOn: string;
    gregorianLabel: string;
    hijriLabel: string;
    expectedHint: string | null;
    countdownText: string;
    isOngoing?: boolean;
    sourceUrl: string;
    sourceTitle: string;
  } | null;
  rows: Array<{
    startsOn: string;
    isNext: boolean;
    title: string;
    gregorianLabel: string;
    hijriLabel: string;
    countdownText?: string;
    isPast: boolean;
    pastLabel: string | null;
    certaintyLabel: string;
  }>;
  faq: Array<{ question: string; answer: string }>;
  links: Array<{ href: string; label: string }>;
  guideLinks?: Array<{ href: string; label: string }>;
  changes?: PaymentChange[];
};

function asciiSlug(row: { englishSlug?: string | null; slug?: string | null } | null | undefined): string {
  const english = String(row?.englishSlug || "");
  if (/^[A-Za-z0-9_-]+$/.test(english)) return english;
  const slug = String(row?.slug || "");
  return /^[A-Za-z0-9_-]+$/.test(slug) ? slug : "";
}

function collectArticles(rows: unknown[], serviceId?: string): RelatedArticleLink[] {
  const links: RelatedArticleLink[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const record = row && typeof row === "object"
      ? (row as {
          title?: string;
          englishSlug?: string;
          slug?: string;
          publishedAt?: string | null;
          categorySlug?: string | null;
          articleType?: string | null;
        })
      : null;
    const slug = asciiSlug(record);
    const title = String(record?.title || "").trim();
    if (!record || !title || !slug) continue;
    if (serviceId && !articleMatchesService(record, serviceId)) continue;
    // التكرار بالعنوان أو بالرابط، مثل shared/servicePages/related.ts.
    const key = title.replace(/\s+/g, " ");
    if (seen.has(key) || seen.has(`/${slug}`)) continue;
    seen.add(key);
    seen.add(`/${slug}`);
    const publishedAt = typeof record?.publishedAt === "string" && record.publishedAt ? record.publishedAt : null;
    links.push({ title, href: `/article/${slug}`, publishedAt });
  }
  return links
    .map((link, index) => ({ link, index }))
    .sort((a, b) => publishedMs(b.link.publishedAt) - publishedMs(a.link.publishedAt) || a.index - b.index)
    .slice(0, RELATED_LIMIT)
    .map(({ link }) => link);
}

export function relatedArticlesFromSearch(payload: unknown, serviceId?: string): RelatedArticleLink[] {
  const rows = payload && typeof payload === "object" && Array.isArray((payload as { results?: unknown }).results)
    ? (payload as { results: unknown[] }).results
    : [];
  return collectArticles(rows, serviceId);
}

export function relatedArticlesFromKeyword(payload: unknown, serviceId?: string): RelatedArticleLink[] {
  const rows = payload && typeof payload === "object" && Array.isArray((payload as { articles?: unknown }).articles)
    ? (payload as { articles: unknown[] }).articles
    : [];
  return collectArticles(rows, serviceId);
}
