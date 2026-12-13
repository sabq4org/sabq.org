/**
 * يبني نموذج صفحة خدمة من عرض مواعيدك الجاهز.
 * لا يحسب تاريخًا ولا يغيّر شارة «متوقع» / «مؤكد».
 */

import type { FaqItem } from "../mawaeed/content";
import { METHODOLOGY } from "../mawaeed/content";
import { formatGregorian, formatRiyadhDayLabel, riyadhMidnightMs } from "../mawaeed/dates";
import type { MawaeedCard, MawaeedView } from "../mawaeed/present";
import { regionMeta, type RegionId } from "../mawaeed/model";
import { SERVICE_PAGES, regionSuffix, servicePageById, servicePageUsesRegion, type ServicePageSpec, type ServicePageTone } from "./catalog";
import { guidesForDate } from "./guides";
import { salaryChanges, type PaymentChange } from "./paymentChanges";
import { servicePageFaq } from "./copy";

const SITE = "https://sabq.org";

export type ServicePageNext = {
  title: string;
  startsOn: string;
  gregorianLabel: string;
  hijriLabel: string;
  countdownText: string;
  todayLabel: string;
  certainty: "confirmed" | "expected";
  certaintyLabel: string;
  expectedHint: string | null;
  sourceUrl: string;
  sourceTitle: string;
  isToday: boolean;
  isOngoing: boolean;
  endsOn: string | null;
};

export type ServicePageRow = {
  /** معرّف الصف في قاعدة البيانات؛ يثبّت UID في ملف التقويم حين يتغيّر التاريخ. */
  id?: string;
  title: string;
  startsOn: string;
  gregorianLabel: string;
  hijriLabel: string;
  countdownText: string;
  certaintyLabel: string;
  isPast: boolean;
  isOngoing: boolean;
  /** اليوم الأخير الشامل حين يمتد الموعد أكثر من يوم. */
  endsOn: string | null;
  isNext: boolean;
  pastLabel: string | null;
};

export type ServicePageLink = { href: string; label: string };

export type ServicePageModel = {
  id: string;
  /** المنطقة التعليمية المعروضة. «riyadh» لكل الصفحات غير المناطقية. */
  region: RegionId;
  regions: { id: RegionId; label: string }[];
  regionNotice: string | null;
  path: string;
  title: string;
  description: string;
  h1: string;
  canonical: string;
  dateModified: string;
  dateModifiedLabel: string;
  leadPrefix: string;
  /**
   * جملة إجابة كاملة تسمّي الخدمة والشهر والتاريخين («موعد صرف رواتب موظفي الدولة لشهر ديسمبر 2026 هو …»).
   * أول فقرة نصية تحت العنوان: محركات البحث وملخصاتها تقتبس جملة تامة لا أجزاء بطاقة.
   */
  answerLead: string | null;
  shiftRule: string | null;
  explanation: string[];
  next: ServicePageNext | null;
  rows: ServicePageRow[];
  faq: FaqItem[];
  links: ServicePageLink[];
  guideLinks?: ServicePageLink[];
  changes?: PaymentChange[];
  relatedQuery: string | null;
  relatedSource: "keyword" | "search";
  tone: ServicePageTone;
  calendarHref: string | null;
  ogImage: string;
  jsonLd: Record<string, unknown>;
};

export function presentServicePage(id: string, view: MawaeedView): ServicePageModel | null {
  const spec = servicePageById(id);
  if (!spec || spec.source.type !== "mawaeed") return null;
  const block = view.series.find((item) => item.slug === spec.source.seriesSlug);
  if (!block) return null;
  const next = block.next ? toNext(block.next) : null;
  const rows = block.upcoming.map((card) => toRow(card, next?.startsOn ?? null));
  const faq = servicePageFaq(view.faq).filter((item) => item.question.trim() && item.answer.trim());
  const shiftRule = polishShiftRule(shiftRuleText(block.summary, faq));
  const description = metaDescription(next, shiftRule, spec);
  const links = relatedLinks(spec);
  const canonical = `${SITE}${spec.path}`;
  const isSchool = spec.tone === "school";
  const region: RegionId = servicePageUsesRegion(spec.id) ? view.region : "riyadh";
  const regionNotice = isSchool && !block.upcoming.some((card) => !card.isPast && card.regionGroup !== "all")
    ? "المعروض هو التقويم الدراسي العام. لم تُعتمد في الخدمة إجازات إضافية خاصة بهذه المنطقة بعد."
    : null;
  const suffix = regionSuffix(region);
  const dateModified = servicePageDateModified(view.dateModified, block.previous, next);
  return {
    id: spec.id,
    region,
    regions: view.regions,
    regionNotice,
    path: spec.path,
    title: pageTitle(spec, next),
    description,
    h1: spec.h1,
    canonical,
    dateModified,
    dateModifiedLabel: dateModified === view.dateModified ? view.dateModifiedLabel : formatRiyadhDayLabel(dateModified),
    leadPrefix: next?.isOngoing
      ? isSchool
        ? `الإجازة المدرسية الجارية في ${regionMeta(region).label} بدأت`
        : "الصرف الجاري بدأ"
      : next
      ? isSchool
        ? `موعد الإجازة المدرسية القادمة في ${regionMeta(region).label} هو`
        : "موعد الصرف القادم هو"
      : isSchool
        ? "لا توجد إجازة قادمة معلنة حاليًا."
        : "لا يوجد موعد قادم معلن حاليًا.",
    answerLead: answerLead(spec, next, region),
    shiftRule,
    explanation: explanationParagraphs(serviceSummary(block.summary)),
    next,
    rows,
    faq,
    links,
    guideLinks: guidesForDate(id),
    changes: spec.tone === "salary" ? salaryChanges(block.upcoming) : [],
    relatedQuery: spec.relatedQuery,
    relatedSource: spec.relatedSource,
    tone: spec.tone,
    calendarHref: rows.some((row) => !row.isPast) ? `/api/service-pages/${spec.id}/calendar.ics${suffix}` : null,
    ogImage: `${SITE}/api/service-pages/${spec.id}/og.png${suffix}`,
    jsonLd: buildJsonLd({ spec, canonical, description, dateModified, faq }),
  };
}

/**
 * تاريخ آخر تغيير في محتوى الصفحة نفسها. الإجابة الظاهرة تتبدل حين يمضي موعد ويصير التالي هو القادم،
 * فذلك اليوم (أول يوم بعد آخر يوم من الموعد الماضي بتوقيت الرياض) تحديث حقيقي للصفحة حتى لو لم يعدّل المحرر شيئًا.
 * الموعد الجاري تبدّلت إجابته يوم بدأ. لا يُستعمل وقت الطلب.
 */
export function servicePageDateModified(
  base: string,
  previous: Pick<MawaeedCard, "startsOn" | "endsOn"> | null,
  next: Pick<ServicePageNext, "startsOn" | "isOngoing"> | null,
): string {
  const candidates = [base];
  if (previous) {
    const lastDay = previous.endsOn && previous.endsOn > previous.startsOn ? previous.endsOn : previous.startsOn;
    candidates.push(new Date(riyadhMidnightMs(lastDay) + 86_400_000).toISOString());
  }
  if (next?.isOngoing) candidates.push(new Date(riyadhMidnightMs(next.startsOn)).toISOString());
  let latest = base;
  for (const value of candidates) {
    if (Number.isFinite(Date.parse(value)) && Date.parse(value) > Date.parse(latest)) latest = value;
  }
  return latest;
}

/** جملة إجابة تامة: الخدمة، والشهر، والتاريخان، وكم باقي. من حقول الموعد المعروض نفسه. */
function answerLead(spec: ServicePageSpec, next: ServicePageNext | null, region: RegionId): string | null {
  if (!next) return null;
  const dates = `${next.gregorianLabel}، الموافق ${next.hijriLabel}`;
  if (spec.tone === "school") {
    const place = regionMeta(region).label;
    return next.isOngoing
      ? `الإجازة المدرسية الجارية في ${place} بدأت ${dates}، ${next.countdownText}.`
      : `أقرب إجازة مدرسية في ${place} تبدأ ${dates}، ${next.isToday ? "اليوم" : next.countdownText}.`;
  }
  if (next.isOngoing) return `${spec.h1}: الصرف الجاري بدأ ${dates}، ${next.countdownText}.`;
  const { month, year } = formatGregorian(next.startsOn);
  const expected = next.certainty === "expected";
  // الموعد المعلن يُنسب إلى جهته («بحسب وزارة المالية»)؛ المتوقع لا يُنسب لأنها لم تعلنه بعد.
  const source = expected ? "" : (next.sourceTitle || "").split(/\s+[—–-]\s+/)[0].trim();
  // «بحسب حساب المواطن، موعد صرف حساب المواطن…» تكرار لا يفيد.
  const authority = source && !spec.h1.includes(source) ? source : "";
  const lead = `${authority ? `بحسب ${authority}، ` : ""}${spec.h1}${expected ? " المتوقع" : ""} لشهر ${month} ${year}`;
  if (next.isToday) return `${lead} هو اليوم، ${dates}.`;
  return `${lead} هو ${dates}، ${next.countdownText}.`;
}

function toNext(card: MawaeedCard): ServicePageNext {
  return {
    title: card.title,
    startsOn: card.startsOn,
    gregorianLabel: card.gregorianLabel,
    hijriLabel: card.hijriLabel,
    countdownText: card.countdownText,
    todayLabel: card.todayLabel,
    certainty: card.certainty,
    certaintyLabel: card.certaintyLabel,
    expectedHint: card.expectedHint,
    sourceUrl: card.sourceUrl,
    sourceTitle: card.sourceTitle,
    isToday: card.isToday,
    isOngoing: card.isOngoing,
    endsOn: card.endLabel ? card.endsOn : null,
  };
}

function toRow(card: MawaeedCard, nextStartsOn: string | null): ServicePageRow {
  return {
    id: card.id,
    title: card.title,
    startsOn: card.startsOn,
    gregorianLabel: card.gregorianLabel,
    hijriLabel: card.hijriLabel,
    countdownText: card.countdownText,
    certaintyLabel: card.certaintyLabel,
    isPast: card.isPast,
    isOngoing: card.isOngoing,
    endsOn: card.endLabel ? card.endsOn : null,
    isNext: nextStartsOn === card.startsOn && !card.isPast,
    pastLabel: card.pastLabel,
  };
}

const SALARY_SHIFT = "حسب وزارة المالية، إذا وافق يوم 27 الجمعة يُصرف الخميس الذي قبله، وإذا وافق السبت يُصرف الأحد الذي بعده.";

/** يعيد صياغة الجملة القائمة للقارئ، بلا قاعدة جديدة. */
function polishShiftRule(rule: string | null): string | null {
  if (!rule) return null;
  if (/الخميس قبله/.test(rule) && /الأحد بعده/.test(rule)) return SALARY_SHIFT;
  return rule;
}

function serviceSummary(summary: string): string {
  return summary.replace(
    /موعد صرف رواتب موظفي الدولة المدنيين والعسكريين حسب جدول وزارة المالية: يوم 27 ميلادي، وإن وافق الجمعة فالخميس قبله، وإن وافق السبت فالأحد بعده\./,
    // قاعدة الإزاحة تظهر في shiftRule تحت الإجابة، فلا تُكرَّر هنا.
    "تصرف وزارة المالية رواتب موظفي الدولة المدنيين والعسكريين يوم 27 من كل شهر ميلادي.",
  );
}

/** جملة الإزاحة الموجودة أصلًا في ملخص السلسلة أو سؤالها، بلا صياغة قاعدة جديدة. */
export function shiftRuleText(summary: string, faq: FaqItem[]): string | null {
  const fromSummary = summary
    .split(/(?<=\.)\s+/)
    .map((sentence) => sentence.trim())
    .find((sentence) => /الجمعة|السبت/.test(sentence));
  if (fromSummary) return fromSummary;
  const fromFaq = faq.find((item) => /الجمعة|السبت/.test(item.question) && item.answer.trim());
  return fromFaq ? fromFaq.answer.trim() : null;
}

function explanationParagraphs(summary: string): string[] {
  const paragraphs = [summary.trim()].filter(Boolean);
  const badge = METHODOLOGY.split(/(?<=\.)\s+/).find((sentence) => sentence.includes("«متوقع»"));
  if (badge) paragraphs.push(badge.trim());
  return paragraphs;
}

/** الناس يبحثون بالشهر والسنة («موعد صرف حساب المواطن نوفمبر 2026»)، فالعنوان يحملهما من الموعد القادم نفسه. */
function pageTitle(spec: ServicePageSpec, next: ServicePageNext | null): string {
  if (!next) return spec.title;
  const { month, year } = formatGregorian(next.startsOn);
  const monthYear = `${month} ${year}`;
  const title = spec.datedTitle.replace("{month}", monthYear);
  if (next.certainty !== "expected") return title;
  if (spec.tone === "school") return title.replace("موعد أقرب إجازة في", "موعد أقرب إجازة متوقعة في");
  const monthIndex = title.indexOf(monthYear);
  if (monthIndex < 0) return title;
  if (spec.expectedAfterMonth) {
    const end = monthIndex + monthYear.length;
    return `${title.slice(0, end)} المتوقع${title.slice(end)}`;
  }
  return `${title.slice(0, monthIndex).trimEnd()} المتوقع ${title.slice(monthIndex)}`;
}

function metaDescription(next: ServicePageNext | null, _shiftRule: string | null, spec: ServicePageSpec): string {
  if (!next) return spec.fallbackDescription;
  const status = next.certainty === "expected"
    ? "الموعد المتوقع محسوب من الجدول المعتاد إلى أن يصدر الإعلان الرسمي."
    : "الموعد مؤكد.";
  const source = next.sourceTitle ? `المصدر: ${clip(next.sourceTitle, 44)}.` : "";
  // الموعد الجاري (إجازة بدأت ولم تنتهِ) لا يوصف بـ«القادم».
  const prefix = next.isOngoing
    ? spec.tone === "school" ? "الإجازة الجارية بدأت" : "الصرف الجاري بدأ"
    : spec.tone === "school" ? "موعد الإجازة القادمة" : "موعد الصرف القادم";
  const text = `${prefix} ${next.gregorianLabel} الموافق ${next.hijriLabel}، ${next.countdownText}. ${status}`;
  if (!source) return clip(text, 180);
  return `${clip(text, 180 - source.length - 1)} ${source}`;
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 80 ? cut.slice(0, space) : cut).trim()}…`;
}

function relatedLinks(spec: ServicePageSpec): ServicePageLink[] {
  return [
    { href: "/mawaeed", label: "كل مواعيدك" },
    ...SERVICE_PAGES.filter((page) => page.id !== spec.id).map((page) => ({
      href: page.path,
      label: page.navLabel,
    })),
  ];
}

function buildJsonLd(input: {
  spec: ServicePageSpec;
  canonical: string;
  description: string;
  dateModified: string;
  faq: FaqItem[];
}): Record<string, unknown> {
  const breadcrumbId = `${input.canonical}#breadcrumb`;
  const graph: Record<string, unknown>[] = [
    {
      "@type": "WebPage",
      "@id": input.canonical,
      name: input.spec.h1,
      url: input.canonical,
      description: input.description,
      inLanguage: "ar",
      dateModified: input.dateModified,
      isPartOf: { "@type": "WebSite", name: "سبق", url: `${SITE}/` },
      breadcrumb: { "@id": breadcrumbId },
    },
    {
      "@type": "BreadcrumbList",
      "@id": breadcrumbId,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "سبق", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "دليل سبق", item: `${SITE}/services/guide` },
        { "@type": "ListItem", position: 3, name: "مواعيدك", item: `${SITE}/mawaeed` },
        { "@type": "ListItem", position: 4, name: input.spec.h1, item: input.canonical },
      ],
    },
  ];
  const schemaFaq = input.faq.filter((item) => item.inSchema);
  if (schemaFaq.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${input.canonical}#faq`,
      mainEntity: schemaFaq.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}
