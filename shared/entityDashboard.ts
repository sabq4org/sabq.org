/**
 * منطق لوحة «صفحات الكيانات» (بلا قاعدة بيانات، قابل للاختبار):
 * صفوف الصفحات مع مشاهداتها واتجاهها ونواقصها، وملخص اللوحة، واقتراحات «دليل».
 */
import { LEADER_PAGES } from "./leaderLinks";

/** مفاتيح عدّ صفحتي القيادة في entity_page_views. */
export const LEADER_VIEW_SLUGS = ["king-salman", "crown-prince"] as const;
export type LeaderViewSlug = (typeof LEADER_VIEW_SLUGS)[number];

export type DashboardKind = "leaders" | "person" | "place" | "body";

export const DASHBOARD_KIND_LABELS: Record<DashboardKind, string> = {
  leaders: "القيادة",
  person: "شخصيات",
  place: "مناطق ومدن",
  body: "جهات",
};

const ENTITY_KIND_LABEL: Record<string, string> = {
  person: "شخصية",
  city: "مدينة",
  region: "منطقة",
  body: "جهة",
};

export type EntityDashboardInput = {
  slug: string;
  name: string;
  kind: string;
  role: string | null;
  region: string | null;
  regionName: string | null;
  imageUrl: string | null;
  hasLead: boolean;
  news: number;
};

export type ViewsBySlug = Record<string, { views: number; prev: number; fromArticles: number }>;

export type EntityDashboardRow = {
  slug: string;
  name: string;
  role: string | null;
  kind: DashboardKind;
  kindLabel: string;
  regionName: string | null;
  imageUrl: string | null;
  href: string;
  views: number;
  /** نسبة التغير عن المدة السابقة المماثلة، أو null إن لم توجد مشاهدات سابقة. */
  trend: number | null;
  /** زيارات جاءت من رابط داخل خبر. */
  fromArticles: number;
  news: number;
  missingLead: boolean;
  missingPhoto: boolean;
};

export type EntityDashboard = {
  days: 7 | 30;
  rows: EntityDashboardRow[];
  summary: {
    total30: number;
    total7: number;
    /** التغير بين آخر 30 يومًا والـ30 قبلها، null إن لم توجد بيانات سابقة. */
    trend30: number | null;
    fromArticles: number;
    fromArticlesShare: number | null;
    top: string[];
    daily: { day: string; views: number }[];
    published: number;
    missingLead: number;
    missingPhoto: number;
    kindCounts: Record<DashboardKind, number>;
    regions: string[];
  };
  /** أكثر الصفحات زيارة وفيها نقص (حتى 3)، لبطاقة «دليل». */
  todo: { slug: string; name: string; missing: string; views: number }[];
};

export const LEADER_ROWS: Record<LeaderViewSlug, { name: string; role: string; imageUrl: string; href: string }> = {
  "king-salman": {
    name: "خادم الحرمين الشريفين الملك سلمان",
    role: "ملك المملكة العربية السعودية",
    imageUrl: "/leaders/king-salman.jpg",
    href: LEADER_PAGES.king,
  },
  "crown-prince": {
    name: "ولي العهد الأمير محمد بن سلمان",
    role: "ولي العهد رئيس مجلس الوزراء",
    imageUrl: "/leaders/crown-prince.jpg",
    href: LEADER_PAGES.crownPrince,
  },
};

export function trendPercent(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function dashboardKindOf(entityKind: string): DashboardKind {
  if (entityKind === "person") return "person";
  if (entityKind === "city" || entityKind === "region") return "place";
  return "body";
}

export function missingLabel(row: Pick<EntityDashboardRow, "missingLead" | "missingPhoto">): string {
  if (row.missingLead && row.missingPhoto) return "بلا نبذة ولا صورة";
  if (row.missingLead) return "بلا نبذة";
  if (row.missingPhoto) return "بلا صورة";
  return "";
}

export function buildEntityDashboard(input: {
  days: 7 | 30;
  entities: EntityDashboardInput[];
  leaderNews: Record<LeaderViewSlug, number>;
  views: ViewsBySlug;
  daily: { day: string; views: number }[];
  total7: number;
  total30: number;
  prev30: number;
}): EntityDashboard {
  const v = (slug: string) => input.views[slug] || { views: 0, prev: 0, fromArticles: 0 };
  const rows: EntityDashboardRow[] = [];
  for (const slug of LEADER_VIEW_SLUGS) {
    const meta = LEADER_ROWS[slug];
    const s = v(slug);
    rows.push({
      slug,
      name: meta.name,
      role: meta.role,
      kind: "leaders",
      kindLabel: "القيادة",
      regionName: null,
      imageUrl: meta.imageUrl,
      href: meta.href,
      views: s.views,
      trend: trendPercent(s.views, s.prev),
      fromArticles: s.fromArticles,
      news: input.leaderNews[slug] || 0,
      missingLead: false,
      missingPhoto: false,
    });
  }
  for (const e of input.entities) {
    const s = v(e.slug);
    rows.push({
      slug: e.slug,
      name: e.name,
      role: e.role,
      kind: dashboardKindOf(e.kind),
      kindLabel: ENTITY_KIND_LABEL[e.kind] || "جهة",
      regionName: e.regionName,
      imageUrl: e.imageUrl,
      href: `/entity/${e.slug}`,
      views: s.views,
      trend: trendPercent(s.views, s.prev),
      fromArticles: s.fromArticles,
      news: e.news,
      missingLead: !e.hasLead,
      missingPhoto: !e.imageUrl,
    });
  }
  rows.sort((a, b) => b.views - a.views || b.news - a.news || a.name.localeCompare(b.name, "ar"));

  const kindCounts: Record<DashboardKind, number> = { leaders: 0, person: 0, place: 0, body: 0 };
  for (const r of rows) kindCounts[r.kind] += 1;
  const fromArticles = rows.reduce((n, r) => n + r.fromArticles, 0);
  const periodViews = rows.reduce((n, r) => n + r.views, 0);
  const regions = [...new Set(rows.map((r) => r.regionName).filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b, "ar"));

  const todo = rows
    .filter((r) => (r.missingLead || r.missingPhoto) && r.views > 0)
    .slice(0, 3)
    .map((r) => ({ slug: r.slug, name: r.name, missing: missingLabel(r), views: r.views }));

  return {
    days: input.days,
    rows,
    summary: {
      total30: input.total30,
      total7: input.total7,
      trend30: trendPercent(input.total30, input.prev30),
      fromArticles,
      fromArticlesShare: periodViews ? Math.round((fromArticles / periodViews) * 100) : null,
      top: rows.filter((r) => r.views > 0).slice(0, 3).map((r) => r.name),
      daily: input.daily,
      published: rows.length,
      missingLead: rows.filter((r) => r.missingLead).length,
      missingPhoto: rows.filter((r) => r.missingPhoto).length,
      kindCounts,
      regions,
    },
    todo,
  };
}

/** هل جاءت الزيارة من رابط داخل خبر في سبق؟ (من عنوان الصفحة السابقة) */
export function referrerIsArticle(referrer: string | null | undefined): boolean {
  if (!referrer) return false;
  try {
    const u = new URL(referrer);
    if (!/(^|\.)sabq\.org$/i.test(u.hostname) && u.hostname !== "localhost") return false;
    return /^\/(article|opinion)\//.test(u.pathname);
  } catch {
    return false;
  }
}
