/**
 * «سلاسل سبق» — المنطق النقي المشترك: أنواع العرض، تحقق المدخلات، وبناء السلسلة من تغريدات إكس.
 * لا اعتماد على DB ولا على الشبكة.
 */
import { z } from "zod";

export const THREAD_MAX_PARTS = 60;
export const THREAD_IMAGE_SECONDS = 6;
export const THREAD_TEXT_SECONDS = 8;
/** نسخة عالقة على «جارٍ الحفظ» بعد هذه المدة تُعاد (مثل إعادة تشغيل الخادم أثناء النسخ). */
export const THREAD_SAVING_STALE_MS = 5 * 60_000;

export type ThreadSeriesStatus = "draft" | "published" | "hidden";
export type ThreadMediaType = "video" | "image" | "none";
export type ThreadSaveStatus = "pending" | "saving" | "saved" | "failed";

/** تغريدة واحدة كما نحتاجها، موحدة من X الرسمي أو FxTwitter. */
export interface SourceTweet {
  id: string;
  text: string;
  authorHandle: string;
  conversationId: string | null;
  replyToId: string | null;
  media: SourceMedia[];
}

export interface SourceMedia {
  type: "video" | "image";
  /** MP4 مباشر للفيديو */
  videoUrl: string | null;
  /** الصورة نفسها، أو غلاف الفيديو */
  imageUrl: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
}

export interface ThreadPartDraft {
  tweetId: string;
  mediaIndex: number;
  tweetUrl: string;
  label: string;
  text: string;
  mediaType: ThreadMediaType;
  sourceVideoUrl: string | null;
  sourceImageUrl: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export interface ThreadPublicPart {
  id: string;
  label: string;
  text: string;
  type: ThreadMediaType;
  videoUrl: string | null;
  imageUrl: string | null;
  thumbUrl: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export interface ThreadFilmFrame {
  label: string;
  thumbUrl: string | null;
}

export interface ThreadSeriesCard {
  slug: string;
  title: string;
  intro: string | null;
  topic: string | null;
  coverUrl: string | null;
  parts: number;
  videos: number;
  images: number;
  durationSec: number;
  onHome: boolean;
  publishedAt: string;
}

export interface ThreadSeriesList {
  /** السلسلة المتصدرة مع لقطات أجزائها، أو null إن لم يُنشر شيء */
  lead: (ThreadSeriesCard & { film: ThreadFilmFrame[] }) | null;
  items: ThreadSeriesCard[];
}

export interface ThreadRelatedArticle {
  id: string;
  title: string;
  slug: string;
  imageUrl: string | null;
}

export interface ThreadSeriesView extends ThreadSeriesCard {
  sourceUrl: string;
  authorHandle: string;
  partsList: ThreadPublicPart[];
  related: ThreadRelatedArticle[];
}

/** معرّف الخبر ← بطاقة السلسلة المرتبطة به */
export type ThreadLinkedMap = Record<string, Pick<ThreadSeriesCard, "slug" | "title" | "coverUrl" | "parts" | "videos" | "images">>;

export interface ThreadAdminPart extends ThreadPublicPart {
  tweetUrl: string;
  saveStatus: ThreadSaveStatus;
  saveError: string | null;
  hidden: boolean;
  /** معاينة قبل اكتمال الحفظ: صورة المصدر */
  previewUrl: string | null;
}

export interface ThreadAdminSeries {
  id: string;
  slug: string;
  status: ThreadSeriesStatus;
  title: string;
  intro: string;
  topic: string;
  coverPartId: string | null;
  onHome: boolean;
  inArticles: boolean;
  sourceUrl: string;
  authorHandle: string;
  publishedAt: string | null;
  updatedAt: string;
  parts: ThreadAdminPart[];
  related: ThreadRelatedArticle[];
}

export interface ThreadAdminListItem {
  id: string;
  slug: string;
  status: ThreadSeriesStatus;
  title: string;
  topic: string;
  coverUrl: string | null;
  parts: number;
  videos: number;
  updatedAt: string;
}

// ---------- روابط إكس ----------

export const threadLinkSchema = z.object({ url: z.string().trim().min(1).max(500) });

export const threadUpdateSchema = z.object({
  title: z.string().trim().min(1, "اكتب عنوان السلسلة").max(160),
  intro: z.string().trim().max(400),
  topic: z.string().trim().max(40),
  coverPartId: z.string().max(64).nullable(),
  onHome: z.boolean(),
  inArticles: z.boolean(),
  relatedArticleIds: z.array(z.string().min(1).max(64)).max(12),
  parts: z.array(z.object({
    id: z.string().min(1).max(64),
    label: z.string().trim().min(1, "كل جزء يحتاج اسمًا").max(40),
    text: z.string().trim().max(4000),
    hidden: z.boolean(),
  })).max(THREAD_MAX_PARTS * 4),
}).partial();

export type ThreadUpdateInput = z.infer<typeof threadUpdateSchema>;

// ---------- بناء السلسلة ----------

/** معرّفات إكس أرقام متزايدة زمنيًا وأكبر من نطاق Number الآمن. */
export function compareTweetIds(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * سلسلة الكاتب فقط: التغريدة الأولى ثم كل رد منه على تغريدة داخل السلسلة نفسها.
 * ردوده على القراء لا تدخل لأن ما ترد عليه ليس من السلسلة.
 */
export function buildSelfThread(tweets: SourceTweet[], rootId: string): SourceTweet[] {
  const byId = new Map(tweets.map((t) => [t.id, t]));
  const root = byId.get(rootId);
  if (!root) return [];
  const author = root.authorHandle.toLowerCase();
  const chain: SourceTweet[] = [root];
  const included = new Set([root.id]);
  const rest = [...byId.values()].filter((t) => t.id !== root.id).sort((a, b) => compareTweetIds(a.id, b.id));
  for (const tweet of rest) {
    if (tweet.authorHandle.toLowerCase() !== author) continue;
    if (!tweet.replyToId || !included.has(tweet.replyToId)) continue;
    chain.push(tweet);
    included.add(tweet.id);
    if (chain.length >= THREAD_MAX_PARTS) break;
  }
  return chain;
}

/** نص التغريدة كما يقرأه الناس: بلا رابط الوسائط الأخير وبلا رموز HTML. */
export function cleanTweetText(raw: string): string {
  return raw
    .replace(/(?:\s*https?:\/\/t\.co\/[A-Za-z0-9]+)+\s*$/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** اسم أولي للجزء من أول كلمات التغريدة؛ يغيّره المحرر. */
export function defaultPartLabel(text: string, position: number): string {
  const first = text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#_]/g, " ")
    .replace(/^[\s\d٠-٩/\\.\-–—:()]+/, "")
    .split(/[\n.!؟?:،,؛…]/)[0]
    .trim();
  const words = first.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).slice(0, 3);
  const label = words.join(" ");
  return label ? label.slice(0, 40).trim() : `الجزء ${position}`;
}

/** عنوان أولي للسلسلة من سطر التغريدة الأولى. */
export function defaultSeriesTitle(text: string): string {
  const line = text.replace(/https?:\/\/\S+/g, " ").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  if (line.length <= 90) return line || "سلسلة جديدة";
  return `${line.slice(0, 90).replace(/\s+\S*$/, "")}…`;
}

export function tweetUrl(handle: string, id: string): string {
  return `https://x.com/${handle || "i"}/status/${id}`;
}

/** كل وسيط في التغريدة جزء مستقل، فلا تضيع صورة من تغريدة فيها أكثر من صورة. */
export function tweetsToParts(tweets: SourceTweet[], startPosition = 1): ThreadPartDraft[] {
  const parts: ThreadPartDraft[] = [];
  for (const tweet of tweets) {
    const text = cleanTweetText(tweet.text);
    const media: Array<SourceMedia | null> = tweet.media.length ? tweet.media : [null];
    media.forEach((item, mediaIndex) => {
      const position = startPosition + parts.length;
      const base = defaultPartLabel(text, position);
      parts.push({
        tweetId: tweet.id,
        mediaIndex,
        tweetUrl: tweetUrl(tweet.authorHandle, tweet.id),
        label: mediaIndex === 0 ? base : `${base.slice(0, 36)} ${mediaIndex + 1}`,
        text,
        mediaType: item?.type ?? "none",
        sourceVideoUrl: item?.videoUrl ?? null,
        sourceImageUrl: item?.imageUrl ?? null,
        durationSec: item?.durationMs ? Math.max(1, Math.round(item.durationMs / 1000)) : null,
        width: item?.width ?? null,
        height: item?.height ?? null,
      });
    });
  }
  return parts;
}

// ---------- عبارات العرض ----------

function counted(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  const rest = n % 100;
  return `${n} ${rest >= 3 && rest <= 10 ? few : many}`;
}

export const partsText = (n: number) => counted(n, "جزء واحد", "جزآن", "أجزاء", "جزءًا");
export const videosText = (n: number) => counted(n, "فيديو واحد", "فيديوهان", "فيديوهات", "فيديو");
export const imagesText = (n: number) => counted(n, "صورة واحدة", "صورتان", "صور", "صورة");
export const tweetsText = (n: number) => counted(n, "تغريدة واحدة", "تغريدتان", "تغريدات", "تغريدة");

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** ما تحمله السلسلة على الغلاف: الفيديوهات أولًا، ثم الصور، ثم عدد الأجزاء. */
export function mediaChipText(card: Pick<ThreadSeriesCard, "videos" | "images" | "parts">): string {
  if (card.videos) return videosText(card.videos);
  if (card.images) return imagesText(card.images);
  return partsText(card.parts);
}

/** زمن بقاء الجزء أثناء التشغيل حين لا فيديو فيه. */
export function stillSeconds(type: ThreadMediaType): number {
  return type === "none" ? THREAD_TEXT_SECONDS : THREAD_IMAGE_SECONDS;
}
