/**
 * ترجمة الخبر العربي إلى الأوردو: منطق صافٍ (بلا قاعدة بيانات ولا ذكاء اصطناعي).
 * الخدمة في server/services/urArticleTranslationService.ts تستدعي هذه الدوال.
 * الترجمة صحفية بأسلوب الصحافة الأوردية، لا حرفية.
 */

export interface UrTranslationSource {
  title: string;
  subtitle?: string | null;
  excerpt?: string | null;
  content: string;
  categoryNameAr?: string | null;
}

export interface UrTranslatedFields {
  title: string;
  subtitle?: string | null;
  content: string;
  excerpt?: string | null;
  seoKeywords?: string[];
}

/**
 * Candidate Urdu section slugs for an Arabic category.
 *
 * Keep the source slugs first so an existing exact Urdu section always wins;
 * aliases are only fallbacks for the sections whose Arabic and Urdu desks use
 * different names (notably business → economy).
 */
const UR_CATEGORY_SLUG_ALIASES: Record<string, string> = {
  business: "economy",
  "business-news": "economy",
  saudia: "saudi",
  "saudi-arabia": "saudi",
};

export function urCategorySlugCandidates(source: {
  slug?: string | null;
  englishSlug?: string | null;
}): string[] {
  const direct = [source.englishSlug, source.slug]
    .map((value) => value?.trim().toLowerCase())
    .filter((value): value is string => Boolean(value));
  const aliases = direct
    .map((slug) => UR_CATEGORY_SLUG_ALIASES[slug])
    .filter((value): value is string => Boolean(value));
  return [...new Set([...direct, ...aliases])];
}

export const UR_TRANSLATION_SYSTEM = `You are the Urdu desk editor of "Sabq" (سبق), a leading Saudi news platform with an Urdu edition read by Urdu speakers in Saudi Arabia, Pakistan and India.
You turn Arabic news stories into Urdu news stories. This is newsroom adaptation, not word-for-word translation.

STYLE:
- Write the way leading Urdu newsrooms write: clear, formal, modern news Urdu. Short paragraphs, active voice, the key fact first.
- Do not copy Arabic sentence structure. Rebuild each sentence the way an Urdu journalist would write it.
- Headline: a natural Urdu news headline, at most about 14 words, no clickbait, no exclamation marks.
- Use the established Urdu forms of Saudi and Gulf titles and names, for example: خادم حرمین شریفین شاہ سلمان بن عبدالعزیز، ولی عہد شہزادہ محمد بن سلمان، سعودی کابینہ، مسجد الحرام، مسجد نبوی. Write other names in their common Urdu spelling.
- Use the Urdu full stop (۔) and Urdu punctuation. Keep numbers in Western digits (0-9) and dates in the Gregorian calendar.
- Keep every fact, figure, name, date and quote. Do not add facts, opinions or background that are not in the source.
- Quotes stay quotes, attributed to the same speaker.

FORMAT:
- The content is HTML. Keep the HTML tags and paragraph structure; translate only the text inside them. Keep links (href) unchanged.
- The excerpt is one or two sentences, at most 200 characters.
- Give 3 to 5 Urdu SEO keywords.

Respond with valid JSON only, no commentary:
{"title": "...", "subtitle": "... or null", "content": "<p>...</p>", "excerpt": "...", "seoKeywords": ["...", "..."]}`;

export function buildUrTranslationPrompt(source: UrTranslationSource): string {
  const header = [
    `Arabic title: ${source.title}`,
    source.subtitle ? `Arabic subtitle: ${source.subtitle}` : null,
    source.excerpt ? `Arabic excerpt: ${source.excerpt}` : null,
    source.categoryNameAr ? `Section: ${source.categoryNameAr}` : null,
  ].filter((line): line is string => line !== null);
  return `${header.join("\n")}\n\nArabic content (HTML):\n${source.content}`;
}

/** يقرأ رد النموذج، ويرفض الرد الذي ينقصه عنوان أو متن أو ليس أورديًا. */
export function parseUrTranslation(raw: string): UrTranslatedFields {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  const parsed = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
  const title = typeof parsed?.title === "string" ? parsed.title.trim() : "";
  const content = typeof parsed?.content === "string" ? parsed.content.trim() : "";
  if (!title || !content) throw new Error("translation is missing title or content");
  if (!hasUrduLetters(title)) throw new Error("translation title is not Urdu");
  const subtitle = typeof parsed.subtitle === "string" && parsed.subtitle.trim() && parsed.subtitle.trim() !== "null"
    ? parsed.subtitle.trim()
    : null;
  const excerpt = typeof parsed.excerpt === "string" && parsed.excerpt.trim() ? parsed.excerpt.trim() : null;
  const seoKeywords = Array.isArray(parsed.seoKeywords)
    ? parsed.seoKeywords.filter((k: unknown): k is string => typeof k === "string" && k.trim() !== "").map((k: string) => k.trim()).slice(0, 8)
    : [];
  return { title, subtitle, content, excerpt, seoKeywords };
}

/**
 * حروف خاصة بالأوردو (ٹ ڈ ڑ ں ے ہ ھ گ چ پ ک ی…) تميّز النص الأوردي عن العربي،
 * فلا يُقبل رد أعاد النص العربي كما هو.
 */
export function hasUrduLetters(text: string): boolean {
  return /[ٹڈڑںےہھگچپکی]/.test(text || "");
}

/**
 * رابط مقروء من عنوان أوردي، بنفس أسلوب أخبار الأوردو القائمة
 * («سعودی-عرب-نے-…»): تُحذف علامات الترقيم وتصير المسافات شرطات.
 */
export function urduTitleSlug(title: string, maxLength = 90): string {
  const slug = (title || "")
    .normalize("NFC")
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= maxLength) return slug;
  const cut = slug.slice(0, maxLength + 1);
  const lastDash = cut.lastIndexOf("-");
  return (lastDash > 20 ? cut.slice(0, lastDash) : slug.slice(0, maxLength)).replace(/-+$/g, "");
}
