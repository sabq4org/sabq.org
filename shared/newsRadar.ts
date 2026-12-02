/**
 * رادار سبق للأخبار (الإصدار الثاني، 2026-12-02) — المنطق الصافي بلا قاعدة بيانات
 * ولا شبكة: تطبيع الروابط والعناوين، الحداثة، الممرات، حذف التكرار، وفك نتيجة
 * التحليل. كل ما يقرر «هل ندفع للنموذج؟» هنا ومُختبر في tests/unit/newsRadar.test.ts.
 */

export const NEWS_RADAR_LANES = ["saudi", "region", "world", "sport"] as const;
export type NewsRadarLane = (typeof NEWS_RADAR_LANES)[number];

export const NEWS_RADAR_SENTIMENTS = ["positive", "neutral", "negative"] as const;
export type NewsRadarSentiment = (typeof NEWS_RADAR_SENTIMENTS)[number];

/** ممر المصدر الافتراضي: google_saudi = بحث «السعودية» (يُقبل منه السعودي فقط) */
export type NewsRadarSourceLane = NewsRadarLane | "google_saudi";

export type NewsRadarItemStatus = "fresh" | "stale" | "no_date" | "saudi_outlet" | "off_topic";

export const NEWS_RADAR_DEFAULTS = {
  /** أقصى عمر للمادة بتاريخ نشرها الفعلي */
  maxAgeHours: 24,
  /** تاريخ مستقبلي مقبول (فروق توقيت الخوادم) */
  futureToleranceMinutes: 60,
  /** نافذة ضم مادة جديدة لقصة موجودة */
  storyWindowHours: 36,
  /** القصة تختفي من اللوحة بعد هذا الوقت بلا تغطية جديدة */
  visibleHours: 36,
  /** المصدر يُعلَّم «متوقف» إذا كان أحدث ما فيه أقدم من هذا */
  staleSourceHours: 72,
  /** عدد الناشرين المستقلين لاعتبار خبر العالم «كبيرًا» */
  worldMinPublishers: 3,
  sportMinPublishers: 2,
  /** أقل أهمية تظهر في العالم/المنطقة/الرياضة (السعودي يظهر كله) */
  minImportance: 45,
  batchSize: 15,
  dailyCostCapUsd: 1,
  retentionDays: 14,
} as const;

// ───────────────────────── الروابط ─────────────────────────

const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|ocid$|cmpid$|mc_|ref$|src$|smid$|taid$|at_)/i;

/** رابط قانوني للمقارنة: بلا www وبلا معاملات تتبع وبلا # وبلا / أخيرة */
export function canonicalUrl(raw: string): string {
  try {
    const url = new URL(raw.trim());
    url.hash = "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    const keep = new URLSearchParams();
    url.searchParams.forEach((value, key) => {
      if (!TRACKING_PARAMS.test(key)) keep.append(key, value);
    });
    const query = keep.toString();
    const path = url.pathname.replace(/\/+$/, "") || "/";
    return `${url.protocol}//${url.hostname}${path}${query ? `?${query}` : ""}`;
  } catch {
    return raw.trim();
  }
}

export function hostOf(raw: string): string {
  try {
    return new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

// ───────────────────────── الناشر ─────────────────────────

/** مفتاح الناشر للعدّ المستقل: الاسم المطبّع («Reuters» و«reuters.com» = reuters) */
export function publisherKey(name: string | null | undefined, link?: string): string {
  const base = (name || "").trim() || hostOf(link || "");
  return base
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/\.(com|co\.uk|org|net|news|co|ae|sa|io)(\/.*)?$/, "")
    .replace(/[^a-z0-9؀-ۿ]+/g, "");
}

// منافذ سعودية أو مملوكة سعوديًا — لا تُحسب «إعلامًا أجنبيًا»
const SAUDI_OUTLET_KEYS = [
  "arabnews", "saudigazette", "spa", "spagovsa", "alarabiya", "alarabiyaenglish", "alarabiyanews",
  "asharqalawsat", "aawsat", "englishaawsat", "argaam", "okaz", "alriyadh", "riyadhdaily",
  "saudiexpatriates", "sabq", "alekhbariya", "ekhbariya", "alwatan", "makkahnewspaper", "asharqbusiness",
];

export function isSaudiOutlet(publisher: string | null | undefined, link?: string): boolean {
  const host = hostOf(link || "");
  if (host.endsWith(".sa")) return true;
  const key = publisherKey(publisher, link);
  const hostKey = publisherKey(null, link);
  return SAUDI_OUTLET_KEYS.some((k) => key === k || hostKey === k || key.startsWith(k));
}

// ───────────────────────── العناوين ─────────────────────────

/** «Title - Publisher» أو «Title | Publisher» — يقص اللاحقة إن كانت اسم الناشر */
export function stripTitleSuffix(title: string, publisher?: string | null): string {
  let out = title.replace(/\s+/g, " ").trim();
  if (publisher) {
    for (const sep of [" - ", " | ", " — ", " – "]) {
      const suffix = `${sep}${publisher.trim()}`;
      if (out.toLowerCase().endsWith(suffix.toLowerCase())) {
        out = out.slice(0, -suffix.length).trim();
      }
    }
  }
  return out;
}

const STOP_WORDS = new Set(
  (
    "a an the and or but of to in on at for from by with as is are was were be been being has have had " +
    "it its this that these those than then into over after before amid about against between during under " +
    "up down out off new says said say report reports reported could would will can may might should " +
    "his her their our your they them he she we you who what when where why how not no yes more most " +
    "first last also just still back amid via per vs live update updates latest news week day today year " +
    "two three one four five us mr ms"
  ).split(" ")
);

/**
 * كلمات الموضوع العامة: تتكرر في كل قصص الممر نفسه فلا تدل على «نفس الحدث».
 * «Saudi Arabia» مشتركة بين كل أخبار السعودية — لو حُسبت لدُمجت قصص مختلفة.
 */
const COMMON_TOPIC_WORDS = new Set(
  (
    "saudi arabia arabian riyadh kingdom iran iranian tehran israel israeli gaza yemen yemeni houthi houthis " +
    "gulf middle east region regional world global country countries government minister official officials " +
    "president prince crown king trump biden league club football soccer match game win team"
  ).split(" ")
);

function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("es") && /(ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’`]s\b/g, "")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9؀-ۿ]+/g, " ")
    .trim();
}

/** رموز العنوان الدالة على الحدث (بلا كلمات وقف ولا كلمات موضوع عامة) */
export function eventTokens(title: string): string[] {
  const out = new Set<string>();
  for (const raw of normalizeTitle(title).split(" ")) {
    if (!raw || STOP_WORDS.has(raw)) continue;
    if (raw.length < 3 && !/^\d+$/.test(raw)) continue;
    const word = stem(raw);
    if (COMMON_TOPIC_WORDS.has(raw) || COMMON_TOPIC_WORDS.has(word)) continue;
    out.add(word);
  }
  return Array.from(out);
}

export interface SimilarityScore {
  shared: number;
  jaccard: number;
  containment: number;
}

export function tokenSimilarity(a: readonly string[], b: readonly string[]): SimilarityScore {
  if (!a.length || !b.length) return { shared: 0, jaccard: 0, containment: 0 };
  const setB = new Set(b);
  let shared = 0;
  for (const token of new Set(a)) if (setB.has(token)) shared++;
  const union = new Set([...a, ...b]).size;
  return { shared, jaccard: shared / union, containment: shared / Math.min(new Set(a).size, setB.size) };
}

/**
 * «نفس الحدث»: تطابق شبه كامل، أو 3 كلمات حدث مشتركة على الأقل تغطي 60% من
 * العنوان الأقصر. كلمات الموضوع العامة مستبعدة مسبقًا من الرموز.
 */
export function isSameEvent(a: readonly string[], b: readonly string[]): boolean {
  const s = tokenSimilarity(a, b);
  if (s.shared >= 2 && s.jaccard >= 0.55) return true;
  return s.shared >= 3 && s.containment >= 0.6;
}

export interface StoryCandidate {
  id: string;
  tokens: string[];
}

/**
 * يجد القصة الأقرب لعنوان جديد عبر فهرس مقلوب (token → قصص) — لا مقارنة الكل
 * بالكل، كي لا يتجمد الخادم كما حدث مع الرادار القديم (#1788).
 */
export function findMatchingStory(
  tokens: readonly string[],
  candidates: readonly StoryCandidate[],
  index?: Map<string, number[]>
): string | null {
  if (!tokens.length) return null;
  const idx = index ?? buildTokenIndex(candidates);
  const hits = new Map<number, number>();
  for (const token of tokens) {
    for (const i of idx.get(token) ?? []) hits.set(i, (hits.get(i) ?? 0) + 1);
  }
  let best: { i: number; score: number } | null = null;
  for (const [i, count] of hits) {
    if (count < 2) continue;
    const cand = candidates[i];
    if (!isSameEvent(tokens, cand.tokens)) continue;
    const score = tokenSimilarity(tokens, cand.tokens).jaccard;
    if (!best || score > best.score) best = { i, score };
  }
  return best ? candidates[best.i].id : null;
}

export function buildTokenIndex(candidates: readonly StoryCandidate[]): Map<string, number[]> {
  const idx = new Map<string, number[]>();
  candidates.forEach((cand, i) => {
    for (const token of cand.tokens) {
      const list = idx.get(token);
      if (list) list.push(i);
      else idx.set(token, [i]);
    }
  });
  return idx;
}

/** يضيف كلمات مرشح (جديد أو موسَّع) إلى الفهرس في مكانه، دون إعادة بنائه */
export function addToTokenIndex(idx: Map<string, number[]>, position: number, tokens: readonly string[]): void {
  for (const token of tokens) {
    const list = idx.get(token);
    if (!list) idx.set(token, [position]);
    else if (!list.includes(position)) list.push(position);
  }
}

// ───────────────────────── الحداثة ─────────────────────────

export function freshnessStatus(
  publishedAt: Date | null | undefined,
  now: Date = new Date(),
  maxAgeHours: number = NEWS_RADAR_DEFAULTS.maxAgeHours
): "fresh" | "stale" | "no_date" {
  if (!publishedAt || Number.isNaN(publishedAt.getTime())) return "no_date";
  const age = now.getTime() - publishedAt.getTime();
  if (age < -NEWS_RADAR_DEFAULTS.futureToleranceMinutes * 60_000) return "no_date";
  return age <= maxAgeHours * 3_600_000 ? "fresh" : "stale";
}

export function isSourceStale(newestItemAt: Date | null | undefined, now: Date = new Date()): boolean {
  if (!newestItemAt) return false;
  return now.getTime() - newestItemAt.getTime() > NEWS_RADAR_DEFAULTS.staleSourceHours * 3_600_000;
}

// ───────────────────────── الممرات ─────────────────────────

const SAUDI_PATTERN = new RegExp(
  "\\b(" +
    [
      "saudi", "saudis", "riyadh", "jeddah", "jiddah", "mecca", "makkah", "medina", "madinah", "neom", "aramco",
      "bin salman", "mbs", "public investment fund", "red sea global", "alula", "al-ula", "diriyah", "qiddiya",
      "al-hilal", "al hilal", "al-nassr", "al nassr", "al-ittihad", "al ittihad", "al-ahli saudi", "al-qadsiah",
      "saudi pro league", "roshn", "hajj", "umrah", "khashoggi", "expo 2030", "2034 world cup", "world cup 2034",
      "arabie saoudite", "arabia saudita", "saudi-arabien",
    ]
      .map((w) => w.replace(/[-\s]/g, "[-\\s]?"))
      .join("|") +
    ")\\b",
  "i"
);

const REGION_PATTERN = new RegExp(
  "\\b(" +
    [
      "yemen", "yemeni", "houthi", "houthis", "aden", "sanaa", "iran", "iranian", "tehran", "irgc", "khamenei",
      "iraq", "iraqi", "baghdad", "syria", "syrian", "damascus", "lebanon", "lebanese", "hezbollah", "beirut",
      "israel", "israeli", "gaza", "hamas", "west bank", "netanyahu", "qatar", "qatari", "doha", "uae", "emirati",
      "abu dhabi", "dubai", "kuwait", "kuwaiti", "bahrain", "oman", "omani", "muscat", "persian gulf", "gulf states",
      "hormuz", "red sea", "egypt", "egyptian", "cairo", "jordan", "jordanian", "sudan", "sudanese", "libya", "opec",
    ]
      .map((w) => w.replace(/\s/g, "\\s"))
      .join("|") +
    ")\\b",
  "i"
);

export function mentionsSaudi(text: string): boolean {
  return SAUDI_PATTERN.test(text);
}

export function mentionsRegion(text: string): boolean {
  return REGION_PATTERN.test(text);
}

export interface LaneInput {
  title: string;
  description?: string | null;
  publisher?: string | null;
  link: string;
  sourceLane: NewsRadarSourceLane;
}

/** ممر المادة أو سبب استبعادها — بلا نموذج */
export function classifyItem(input: LaneInput): { lane: NewsRadarLane } | { reject: "saudi_outlet" | "off_topic" } {
  const text = `${input.title}\n${input.description ?? ""}`;
  const saudi = mentionsSaudi(text);
  if (isSaudiOutlet(input.publisher, input.link)) return { reject: "saudi_outlet" };
  if (saudi) return { lane: "saudi" };
  if (input.sourceLane === "google_saudi") return { reject: "off_topic" };
  if (input.sourceLane === "sport") return { lane: "sport" };
  if (mentionsRegion(text)) return { lane: "region" };
  if (input.sourceLane === "region") return { lane: "region" };
  return { lane: "world" };
}

/** أولوية الممر عند اجتماع مواد قصة واحدة: السعودي يغلب */
export function mergeLane(current: NewsRadarLane, incoming: NewsRadarLane): NewsRadarLane {
  const order: NewsRadarLane[] = ["saudi", "region", "sport", "world"];
  return order.indexOf(incoming) < order.indexOf(current) ? incoming : current;
}

/** هل القصة تستحق نداء نموذج الآن؟ */
export function shouldAnalyze(lane: NewsRadarLane, publisherCount: number): boolean {
  if (lane === "saudi" || lane === "region") return true;
  if (lane === "sport") return publisherCount >= NEWS_RADAR_DEFAULTS.sportMinPublishers;
  return publisherCount >= NEWS_RADAR_DEFAULTS.worldMinPublishers;
}

// ───────────────────────── نتيجة التحليل ─────────────────────────

export interface NewsRadarAnalysis {
  id: string;
  titleAr: string;
  summaryAr: string;
  sentiment: NewsRadarSentiment | null;
  reasonAr: string;
  importance: number;
  isOld: boolean;
}

function extractJson(raw: string): unknown {
  const text = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function parseNewsRadarAnalysis(raw: string, sentimentRequired: boolean): NewsRadarAnalysis[] {
  const payload = extractJson(raw) as { items?: unknown } | null;
  const items = Array.isArray(payload?.items) ? (payload!.items as Record<string, unknown>[]) : [];
  const out: NewsRadarAnalysis[] = [];
  for (const item of items) {
    const id = typeof item.id === "string" ? item.id : String(item.id ?? "");
    const titleAr = String(item.titleAr ?? "").trim();
    if (!id || !titleAr) continue;
    const sentimentRaw = String(item.sentiment ?? "").toLowerCase();
    const sentiment = (NEWS_RADAR_SENTIMENTS as readonly string[]).includes(sentimentRaw)
      ? (sentimentRaw as NewsRadarSentiment)
      : sentimentRequired
        ? "neutral"
        : null;
    const importance = Math.max(0, Math.min(100, Math.round(Number(item.importance) || 0)));
    out.push({
      id,
      titleAr: titleAr.slice(0, 200),
      summaryAr: String(item.summaryAr ?? "").trim().slice(0, 600),
      sentiment,
      reasonAr: String(item.reasonAr ?? "").trim().slice(0, 300),
      importance,
      isOld: item.isOld === true,
    });
  }
  return out;
}
