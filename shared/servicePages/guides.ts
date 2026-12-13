import { formatRiyadhDayLabel } from "../mawaeed/dates";
import { SERVICE_PAGES } from "./catalog";
import { GUIDE_ENTRIES, type GuideEntry } from "./guideEntries";

const SITE = "https://sabq.org";
const INDEX_TITLE = "دليل سبق للخدمات";
type Link = { href: string; label: string };
type Group = { title: string; summary: string; links: Link[] };
type Topic = { key: GuideEntry["group"]; title: string; summary: string; dateId?: string };

const topics: Topic[] = [
  { key: "salaries", summary: "موعد الصرف ومسير الراتب عبر اعتماد", title: "رواتب موظفي الدولة", dateId: "government-salaries-date" },
  { key: "citizen", summary: "موعد الإيداع والأهلية والاعتراض وحاسبة الدعم", title: "حساب المواطن", dateId: "citizen-account-date" },
  { key: "security", summary: "موعد المعاش والتقديم والاعتراض وتقدير الدعم", title: "الضمان الاجتماعي المطوّر", dateId: "social-security-date" },
  { key: "pensions", summary: "موعد الصرف والاستعلام وحاسبة المعاش", title: "التقاعد والتأمينات", dateId: "pensions-date" },
  { key: "education", summary: "التقويم الدراسي حسب المنطقة وتسجيل الطلاب", title: "التعليم", dateId: "school-calendar-date" },
  { key: "housing", summary: "التحقق من استحقاق الدعم السكني", title: "الإسكان" },
  { key: "government", summary: "متابعة طلب التأشيرة", title: "الخدمات الحكومية" },
  { key: "bills", summary: "حساب استهلاك الكهرباء والمياه", title: "فواتير الخدمات" },
];

const entryLink = (entry: GuideEntry): Link => ({ href: `/services/${entry.slug}`, label: entry.title });
const indexLink = { href: "/services/guide", label: INDEX_TITLE };
const datesLink = { href: "/mawaeed", label: "كل مواعيدك" };

function topicLinks(topic: Topic, entries: readonly GuideEntry[]): Link[] {
  const date = SERVICE_PAGES.find((item) => item.id === topic.dateId);
  return [
    ...(date ? [{ href: date.path, label: date.navLabel }] : []),
    ...entries.filter((entry) => entry.group === topic.key).map(entryLink),
  ];
}

export function guidesForDate(id: string, entries: readonly GuideEntry[] = GUIDE_ENTRIES): Link[] {
  const topic = topics.find((item) => item.dateId === id);
  return topic ? entries.filter((entry) => entry.group === topic.key).map(entryLink) : [];
}

export type GuidePage = {
  id: string;
  title: string;
  h1: string;
  description: string;
  canonical: string;
  dateModified: string;
  dateModifiedLabel: string;
  ogImage: string;
  jsonLd: Record<string, unknown>;
  links: Link[];
  guide: { groups: Group[]; steps: string[]; sources: Link[] };
};

function latestReview(entries: readonly GuideEntry[]): string {
  return entries.map((entry) => entry.reviewedAt).sort().at(-1)!;
}

/** Standalone procedures share the service route, but never acquire a payment date or calendar. */
export function presentGuide(id: string, entries: readonly GuideEntry[] = GUIDE_ENTRIES): GuidePage | null {
  const entry = entries.find((item) => item.slug === id);
  if (!entry && id !== "guide") return null;
  const h1 = entry?.title ?? INDEX_TITLE;
  const canonical = `${SITE}/services/${id}`;
  const description = entry?.summary ?? "اختر خدمة لمعرفة موعدها وخطوات الاستعلام عنها والوصول إلى الجهة الرسمية.";
  const dateModified = entry?.reviewedAt ?? latestReview(entries);
  const groups = entry ? [] : topics.map((topic) => ({ title: topic.title, summary: topic.summary, links: topicLinks(topic, entries) }))
    .filter((group) => group.links.length > 0);
  const links = entry
    ? [...topicLinks(topics.find((topic) => topic.key === entry.group)!, entries).filter((item) => item.href !== entryLink(entry).href), indexLink, datesLink]
    : [datesLink, ...SERVICE_PAGES.map((page) => ({ href: page.path, label: page.navLabel }))];
  const crumbs = [{ label: "سبق", href: "/" }, ...(entry ? [indexLink] : []), { label: h1, href: `/services/${id}` }];
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": entry ? "WebPage" : "CollectionPage", "@id": canonical, url: canonical,
        name: h1, description, inLanguage: "ar", dateModified, breadcrumb: { "@id": canonical + "#breadcrumb" } },
      { "@type": "BreadcrumbList", "@id": canonical + "#breadcrumb", itemListElement: crumbs.map((item, i) =>
        ({ "@type": "ListItem", position: i + 1, name: item.label, item: SITE + item.href })) },
    ],
  };
  return {
    id, h1, title: entry ? `${h1} | دليل سبق` : "دليل سبق للخدمات الحكومية والمواعيد في السعودية",
    canonical, description, dateModified, dateModifiedLabel: formatRiyadhDayLabel(dateModified),
    ogImage: SITE + "/branding/sabq-og-image.png", links, jsonLd,
    guide: { groups, steps: entry?.steps ?? [], sources: entry?.sources ?? [] },
  };
}

export function guideSitemapEntries(entries: readonly GuideEntry[] = GUIDE_ENTRIES) {
  return [
    { loc: SITE + indexLink.href, lastmod: latestReview(entries) },
    ...entries.map((entry) => ({ loc: SITE + entryLink(entry).href, lastmod: entry.reviewedAt })),
  ];
}
