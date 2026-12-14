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

// ===== ربط أسماء أندية روشن في متن الأخبار الرياضية (عند العرض، لا يغير المحفوظ) =====

export type ClubLinkRule = {
  href: string;
  patterns: RegExp[];
  className: "club-link";
  prefixWords: readonly string[];
  requireAfter?: RegExp;
};

const LETTER = "[\\p{L}\\p{M}]";
// واو العطف وفاؤه لا تمنعان الربط («والهلال»)، وأي حرف آخر ملتصق يمنعه («للهلال»).
const START = `(?:(?<=(?:^|[^\\p{L}\\p{M}])[وف])|(?<!${LETTER}))`;
const END = `(?!${LETTER})`;
// اسم يحتمل معنى عامًا («الشباب»، «التعاون»، «الخليج»، مدينة «الرياض») يُربط فقط بعد كلمة تدل على النادي.
const CLUB_CUE = /(?:^|[^\p{L}\p{M}])[وفل]?(?:نادي|فريق|فريقا|مهاجم|مهاجمي|لاعب|لاعبو|لاعبي|مدرب|حارس|قائد|مدافع|جماهير|إدارة|رئيس)\s+[وف]?$/u;
const OTHER_COUNTRY = "المصري|القطري|الإماراتي|البحريني|الكويتي|العماني|الأردني|الليبي|السوداني|العراقي|اللبناني|السوري|اليمني|التونسي|المغربي|الجزائري";

type ClubPhrase = { name: string; ambiguous?: boolean; notFollowedBy?: string };
const CLUB_PHRASES: Record<string, ClubPhrase> = {
  "al-hilal": { name: "الهلال", notFollowedBy: `الأحمر|${OTHER_COUNTRY}` },
  "al-nassr": { name: "النصر", notFollowedBy: OTHER_COUNTRY },
  "al-ahli": { name: "الأهلي", notFollowedBy: `${OTHER_COUNTRY}|طرابلس|بنغازي|دبي|صنعاء|عمّان` },
  "al-ittihad": {
    name: "الاتحاد",
    notFollowedBy: `السعودي|الآسيوي|الدولي|الأوروبي|العربي|الخليجي|الأفريقي|الإفريقي|العام|العالمي|الإنجليزي|الإسباني|الألماني|الإيطالي|الفرنسي|السكندري|لكرة|للكرة|${OTHER_COUNTRY}`,
  },
  "al-qadsiah": { name: "القادسية", notFollowedBy: OTHER_COUNTRY },
  "al-fayha": { name: "الفيحاء" },
  "al-faisaly": { name: "الفيصلي", notFollowedBy: OTHER_COUNTRY },
  neom: { name: "نيوم", ambiguous: true },
  "al-ettifaq": { name: "الاتفاق", ambiguous: true },
  "al-shabab": { name: "الشباب", ambiguous: true },
  "al-kholood": { name: "الخلود", ambiguous: true },
  "al-diriyah": { name: "الدرعية", ambiguous: true },
  "al-khaleej": { name: "الخليج", ambiguous: true },
  "al-hazem": { name: "الحزم", ambiguous: true },
  "al-riyadh": { name: "الرياض", ambiguous: true },
  "al-taawoun": { name: "التعاون", ambiguous: true },
  "al-fateh": { name: "الفتح", ambiguous: true },
  abha: { name: "أبها", ambiguous: true },
};

// كلمة قبل الاسم تجعله شيئًا آخر: «ملعب الهلال»، «البنك الأهلي»، «منطقة الرياض».
const CLUB_PREFIX_WORDS = [
  "ملعب", "استاد", "مدينة", "منطقة", "محافظة", "أمير", "أمانة", "جامعة", "مستشفى", "مركز",
  "بنك", "البنك", "جمعية", "شارع", "حي", "مطار", "طريق", "مجمع", "شركة", "صحيفة", "كأس", "مهرجان",
] as const;

const LEAGUE_CONTEXT = /روشن|الدوري السعودي|دوري المحترفين السعودي/;

function clubPattern(p: ClubPhrase): RegExp {
  const after = p.notFollowedBy ? `(?!\\s+(?:${p.notFollowedBy})${END})` : "";
  return new RegExp(`${START}${p.name}${END}${after}`, "u");
}

// الاسم متبوعًا بما يجعله غير النادي («الهلال <strong>الأحمر</strong>») يُفحص على النص بلا وسوم،
// لأن الربط يعمل على كل مقطع نصي وحده. إن وُجد في الخبر لا يُربط هذا النادي فيه أصلًا.
function falseReading(p: ClubPhrase): RegExp | null {
  return p.notFollowedBy ? new RegExp(`${START}${p.name}\\s+(?:${p.notFollowedBy})${END}`, "u") : null;
}

const ALL_CLUB_RULES: (ClubLinkRule & { core: RegExp; falseReading: RegExp | null })[] = SPORTS_CLUB_SLUGS.flatMap((club) => {
  const phrase = CLUB_PHRASES[club.slug];
  if (!phrase) return [];
  const pattern = clubPattern(phrase);
  return [{
    href: `/sports/club/${club.slug}`,
    patterns: [pattern],
    className: "club-link" as const,
    prefixWords: CLUB_PREFIX_WORDS,
    ...(phrase.ambiguous ? { requireAfter: CLUB_CUE } : {}),
    core: pattern,
    falseReading: falseReading(phrase),
  }];
});

/**
 * قواعد ربط أول ذكر لكل نادٍ من أندية روشن بصفحته، تُمرَّر إلى linkLeaderMentions.
 * لا تعمل إلا في أخبار قسم الرياضة التي تذكر الدوري السعودي أو ناديين منه على الأقل،
 * حتى لا يُربط «الأهلي» المصري أو «الهلال» الأحمر خارج سياقه.
 */
export function clubLinkRules(html: string, categorySlug: string | null | undefined): ClubLinkRule[] {
  if (!html || categorySlug !== "sports") return [];
  // وسوم التنسيق داخل الجملة لا تفصل الكلمات؛ وسوم الكتل تفصلها.
  const text = html.replace(/<\/?(?:strong|b|em|i|u|span|mark|small|sup|sub)\b[^>]*>/gi, "").replace(/<[^>]+>/g, " ");
  const mentioned = ALL_CLUB_RULES.filter((r) => r.core.test(text) && !r.falseReading?.test(text));
  if (mentioned.length === 0) return [];
  if (!LEAGUE_CONTEXT.test(text) && mentioned.length < 2) return [];
  return mentioned.map(({ core: _core, falseReading: _false, ...rule }) => rule);
}
