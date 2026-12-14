/**
 * صفحات البطولات والأندية العامة (/sports/league/:slug و /sports/club/:slug).
 *
 * البيانات الحية (الترتيب، الهدافون، الملعب، التأسيس…) تأتي من نقاط
 * /api/sports/* القائمة فوق اشتراك API-Football. هذا الملف يحمل فقط ما لا
 * يوفّره المصدر: الروابط المقروءة، ونبذة البطولة التحريرية.
 * العقد: docs/systems/sports-tournaments/SYSTEM.md § صفحات البطولات والأندية.
 */

export type SportsClubSlug = { id: number; slug: string; name: string };

/**
 * أندية دوري روشن 2026-27 (معرّفات API-Football). نادٍ خارج القائمة تُفتح
 * صفحته بالمعرّف الرقمي (/sports/club/2932) فلا ينكسر رابط عند الصعود والهبوط.
 * الإضافة هنا لا تحذف رابطًا: أبقِ الأندية الهابطة في القائمة.
 */
export const SPORTS_CLUB_SLUGS: SportsClubSlug[] = [
  { id: 2932, slug: "al-hilal", name: "الهلال" },
  { id: 2939, slug: "al-nassr", name: "النصر" },
  { id: 2933, slug: "al-qadsiah", name: "القادسية" },
  { id: 2929, slug: "al-ahli", name: "الأهلي" },
  { id: 2938, slug: "al-ittihad", name: "الاتحاد" },
  { id: 10513, slug: "neom", name: "نيوم" },
  { id: 2934, slug: "al-ettifaq", name: "الاتفاق" },
  { id: 2940, slug: "al-shabab", name: "الشباب" },
  { id: 10509, slug: "al-kholood", name: "الخلود" },
  { id: 26738, slug: "al-diriyah", name: "الدرعية" },
  { id: 2928, slug: "al-khaleej", name: "الخليج" },
  { id: 2944, slug: "al-fayha", name: "الفيحاء" },
  { id: 2930, slug: "al-faisaly", name: "الفيصلي" },
  { id: 2945, slug: "al-hazem", name: "الحزم" },
  { id: 10511, slug: "al-riyadh", name: "الرياض" },
  { id: 2936, slug: "al-taawoun", name: "التعاون" },
  { id: 2931, slug: "al-fateh", name: "الفتح" },
  { id: 2951, slug: "abha", name: "أبها" },
];

const CLUB_BY_ID = new Map(SPORTS_CLUB_SLUGS.map((c) => [c.id, c]));
const CLUB_BY_SLUG = new Map(SPORTS_CLUB_SLUGS.map((c) => [c.slug, c]));

/** رابط صفحة النادي: مقروء إن كان معروفًا، وإلا بالمعرّف. */
export function clubPath(id: number): string {
  const known = CLUB_BY_ID.get(id);
  return `/sports/club/${known ? known.slug : id}`;
}

/** يحوّل جزء الرابط إلى معرّف النادي، أو null لجزء غير صالح. */
export function resolveClubId(segment: string): number | null {
  const s = String(segment || "").trim().toLowerCase();
  const known = CLUB_BY_SLUG.get(s);
  if (known) return known.id;
  if (!/^\d{1,7}$/.test(s)) return null;
  const id = Number(s);
  return id > 0 ? id : null;
}

export function isKnownClubId(id: number): boolean {
  return CLUB_BY_ID.has(id);
}

export type SportsLeaguePage = {
  /** الجزء في الرابط */
  slug: string;
  /** مفتاح البطولة في /api/sports/:comp */
  comp: string;
  name: string;
  /** نبذة تحريرية قصيرة: ليست من المصدر، يراجعها محرر سبق. */
  intro: string;
  /** عدد الأندية الهابطة لتلوين منطقة الهبوط (0 = بلا تلوين). */
  relegation: number;
  /** صفحة مركز المباريات الخاصة بالبطولة إن وُجدت. */
  hubPath?: string;
};

export const SPORTS_LEAGUE_PAGES: SportsLeaguePage[] = [
  {
    slug: "roshn",
    comp: "pro-league",
    name: "دوري روشن السعودي",
    intro:
      "دوري الدرجة الممتازة لكرة القدم في المملكة، تنظّمه رابطة الدوري السعودي للمحترفين، ويتنافس فيه 18 ناديًا بنظام الذهاب والإياب، ويهبط آخر ثلاثة أندية إلى دوري يلو.",
    relegation: 3,
    hubPath: "/roshn",
  },
];

export function leaguePageBySlug(slug: string): SportsLeaguePage | null {
  const s = String(slug || "").trim().toLowerCase();
  return SPORTS_LEAGUE_PAGES.find((l) => l.slug === s) || null;
}

export function leaguePath(slug: string): string {
  return `/sports/league/${slug}`;
}

/**
 * كلمات تُستبعد من أخبار النادي حتى لو كانت في قسم الرياضة
 * (مثل «الهلال الأحمر»، و«رؤية الهلال»).
 */
export const CLUB_NEWS_EXCLUDE: Record<number, string[]> = {
  2932: ["الهلال الأحمر", "رؤية الهلال", "هلال شهر"],
  2939: ["النصر السوداني"],
};

/** موسم بصيغة «2026-27» من سنة البداية. */
export function seasonLabel(season: number | null | undefined): string {
  if (!season || !Number.isFinite(season)) return "";
  return `${season}-${String((season + 1) % 100).padStart(2, "0")}`;
}

/** رقم الجولة من تسمية «الجولة 15» أو «Regular Season - 15». */
export function roundNumber(round: string | null | undefined): number | null {
  const m = String(round || "").match(/(\d{1,2})\s*$/);
  return m ? Number(m[1]) : null;
}
