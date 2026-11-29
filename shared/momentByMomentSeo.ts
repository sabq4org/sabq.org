// عنوان صفحة «لحظة بلحظة» ووصفها في نتائج البحث.
// تجربة التقرير الأسبوعي للبحث (أسبوع 13–19 نوفمبر 2026): الصفحة في الموضع 1.1
// ونسبة النقر 1.4%، فالعنوان والوصف يوضحان الآن أنها أحدث الأخبار لحظة نشرها،
// والوصف يحمل آخر عنوان منشور.

export const MOMENT_BY_MOMENT_TITLE = "لحظة بلحظة: آخر الأخبار العاجلة الآن — سبق";

const BASE_DESC = "أحدث الأخبار العاجلة في السعودية والعالم لحظة نشرها، تتجدد على مدار الساعة.";
const MAX_DESC = 160;

function withLatestHeadline(base: string, label: string, latestTitle?: string | null): string {
  const headline = (latestTitle || "").replace(/\s+/g, " ").trim();
  if (!headline) return base;
  const prefix = `${base} ${label}: `;
  const room = MAX_DESC - prefix.length;
  if (room < 20) return base;
  const cut = headline.length > room ? `${headline.slice(0, room - 1).trimEnd()}…` : headline;
  return prefix + cut;
}

export function momentByMomentDescription(latestTitle?: string | null): string {
  return withLatestHeadline(BASE_DESC, "الآن", latestTitle);
}

// تجربة تقرير أسبوع 20–26 نوفمبر 2026: /news في الموضع 1.0 ونسبة النقر 0.4%.
export const NEWS_LIST_TITLE = "آخر أخبار اليوم في السعودية والعالم — سبق";
const NEWS_BASE_DESC = "تابع آخر أخبار اليوم من السعودية والعالم أولًا بأول على سبق.";

export function newsListDescription(latestTitle?: string | null): string {
  return withLatestHeadline(NEWS_BASE_DESC, "أحدث خبر", latestTitle);
}
