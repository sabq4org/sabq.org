/**
 * «سلاسل سبق» — جمع سلسلة تغريدات من رابط واحد.
 * الترتيب: X الرسمي (X_API_BEARER_TOKEN) ثم FxTwitter احتياطًا.
 *
 * - X الرسمي: من أي تغريدة نعرف بداية المحادثة، ثم نبحث بـ conversation_id عن تغريدات الكاتب.
 *   البحث الحديث يغطي 7 أيام، وما قبلها يحتاج بحث الأرشيف الكامل (متاح لحساب الدفع حسب الاستخدام).
 * - FxTwitter: لا يعطي الردود اللاحقة، لكنه يعطي ما ترد عليه التغريدة؛ فمن آخر تغريدة نصعد حتى الأولى.
 */
import {
  THREAD_MAX_PARTS,
  buildSelfThread,
  type SourceMedia,
  type SourceTweet,
} from "@shared/threadSeries";
import { pickBestMp4Url, type XVideoVariant } from "./sahraaTvBlockUtils";

const FETCH_TIMEOUT_MS = 12_000;
const RECENT_SEARCH_MS = 6.5 * 24 * 60 * 60 * 1000;
const X_EPOCH_MS = 1_288_834_974_657;

export class ThreadSourceError extends Error {
  constructor(public code: "NOT_FOUND" | "UNAVAILABLE", public details = "") {
    super(code);
  }
}

export interface CollectedThread {
  tweets: SourceTweet[];
  /** false = وصلنا جزء من السلسلة فقط (لم يتوفر البحث في المحادثة) */
  complete: boolean;
}

class HttpError extends Error {
  constructor(public status: number, body: string) {
    super(`HTTP ${status} ${body.slice(0, 160)}`);
  }
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "application/json", "User-Agent": "SabqThreadSeries/1.0", ...headers },
  });
  if (!res.ok) throw new HttpError(res.status, await res.text().catch(() => ""));
  return res.json();
}

function positive(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** يصعد من التغريدة إلى ما ترد عليه ما دام الكاتب نفسه، ويعيد السلسلة مرتبة من الأقدم. */
async function climb(from: SourceTweet, load: (id: string) => Promise<SourceTweet | null>): Promise<SourceTweet[]> {
  const chain = [from];
  let parentId = from.replyToId;
  while (parentId && chain.length < THREAD_MAX_PARTS) {
    const parent = await load(parentId).catch(() => null);
    if (!parent || parent.authorHandle.toLowerCase() !== from.authorHandle.toLowerCase()) break;
    chain.unshift(parent);
    parentId = parent.replyToId;
  }
  return chain;
}

// ---------- X الرسمي ----------

/** توثيق إكس الحديث يسمي الحقول post.fields وnote_post؛ نبدأ بالاسم القديم المستعمل في بقية النظام. */
const FIELD_SETS = [
  { param: "tweet.fields", note: "note_tweet", refs: "referenced_tweets" },
  { param: "post.fields", note: "note_post", refs: "referenced_posts" },
] as const;

async function xGet(path: string, query: Record<string, string>, token: string): Promise<any> {
  let lastError: unknown;
  for (const set of FIELD_SETS) {
    const params = new URLSearchParams({
      ...query,
      [set.param]: `conversation_id,author_id,created_at,attachments,${set.note},${set.refs}`,
      expansions: "author_id,attachments.media_keys",
      "media.fields": "type,url,preview_image_url,variants,duration_ms,width,height",
      "user.fields": "username",
    });
    try {
      return await fetchJson(`https://api.x.com/2${path}?${params}`, { Authorization: `Bearer ${token}` });
    } catch (error) {
      lastError = error;
      if (!(error instanceof HttpError) || error.status !== 400) throw error;
    }
  }
  throw lastError;
}

function officialMedia(raw: any): SourceMedia | null {
  const size = { width: positive(raw?.width), height: positive(raw?.height) };
  if (raw?.type === "photo" && raw.url) {
    return { type: "image", videoUrl: null, imageUrl: String(raw.url), durationMs: null, ...size };
  }
  if (raw?.type === "video" || raw?.type === "animated_gif") {
    const variants: XVideoVariant[] = (Array.isArray(raw.variants) ? raw.variants : []).map((v: any) => ({
      url: String(v?.url ?? ""),
      bitrate: Number(v?.bit_rate) || undefined,
      content_type: String(v?.content_type ?? ""),
    }));
    const videoUrl = pickBestMp4Url(variants);
    const imageUrl = raw.preview_image_url ? String(raw.preview_image_url) : null;
    if (videoUrl) return { type: "video", videoUrl, imageUrl, durationMs: positive(raw.duration_ms), ...size };
    if (imageUrl) return { type: "image", videoUrl: null, imageUrl, durationMs: null, ...size };
  }
  return null;
}

/** يحوّل رد X (تغريدة أو قائمة) إلى الشكل الموحد. */
export function parseOfficialPayload(payload: any): SourceTweet[] {
  const users = new Map<string, string>((payload?.includes?.users ?? []).map((u: any) => [String(u.id), String(u.username ?? "")]));
  const media = new Map<string, any>((payload?.includes?.media ?? []).map((m: any) => [String(m.media_key), m]));
  const rows = Array.isArray(payload?.data) ? payload.data : payload?.data ? [payload.data] : [];
  return rows.filter((row: any) => row?.id).map((row: any): SourceTweet => {
    const refs = row.referenced_tweets ?? row.referenced_posts ?? [];
    const replied = refs.find((r: any) => r?.type === "replied_to");
    return {
      id: String(row.id),
      text: String((row.note_tweet ?? row.note_post)?.text ?? row.text ?? ""),
      authorHandle: users.get(String(row.author_id)) ?? "",
      conversationId: row.conversation_id ? String(row.conversation_id) : null,
      replyToId: replied?.id ? String(replied.id) : null,
      media: (row.attachments?.media_keys ?? [])
        .map((key: unknown) => officialMedia(media.get(String(key))))
        .filter((m: SourceMedia | null): m is SourceMedia => m !== null),
    };
  });
}

function tweetTimeMs(id: string): number {
  return Number(BigInt(id) >> BigInt(22)) + X_EPOCH_MS;
}

async function officialTweet(id: string, token: string): Promise<SourceTweet | null> {
  return parseOfficialPayload(await xGet(`/tweets/${id}`, {}, token))[0] ?? null;
}

async function collectOfficial(tweetId: string, token: string): Promise<CollectedThread | null> {
  const picked = await officialTweet(tweetId, token);
  if (!picked) return null;
  const rootId = picked.conversationId ?? picked.id;
  const root = rootId === picked.id ? picked : await officialTweet(rootId, token);
  // الكاتب نفسه بدأ المحادثة = سلسلته. غير ذلك رد على شخص آخر، فنأخذ التغريدة وحدها.
  if (!root || root.authorHandle.toLowerCase() !== picked.authorHandle.toLowerCase()) {
    return { tweets: [picked], complete: false };
  }

  const recent = Date.now() - tweetTimeMs(root.id) < RECENT_SEARCH_MS;
  const found: SourceTweet[] = [];
  let complete = true;
  try {
    let next: string | undefined;
    // صفحتان تكفيان أطول سلسلة نقبلها، وتحدّان كلفة القراءة.
    for (let page = 0; page < 2; page++) {
      const payload = await xGet(recent ? "/tweets/search/recent" : "/tweets/search/all", {
        query: `conversation_id:${root.id} from:${root.authorHandle}`,
        max_results: "100",
        ...(recent ? {} : { start_time: new Date(tweetTimeMs(root.id)).toISOString() }),
        ...(next ? { next_token: next } : {}),
      }, token);
      found.push(...parseOfficialPayload(payload));
      next = payload?.meta?.next_token;
      if (!next) break;
    }
  } catch (error) {
    console.warn("[threads] conversation search failed:", error instanceof Error ? error.message : error);
    complete = false;
    // بلا بحث يبقى الطريق المعاكس: من التغريدة الملصقة صعودًا إلى الأولى.
    if (picked.id !== root.id) found.push(...await climb(picked, (id) => officialTweet(id, token)));
  }
  return { tweets: buildSelfThread([root, picked, ...found], root.id), complete };
}

// ---------- FxTwitter ----------

export function parseFxTweet(payload: any): SourceTweet | null {
  const tweet = payload?.tweet;
  if (payload?.code !== 200 || !tweet?.id) return null;
  const media: SourceMedia[] = [];
  const all = Array.isArray(tweet.media?.all)
    ? tweet.media.all
    : [...(tweet.media?.videos ?? []), ...(tweet.media?.photos ?? [])];
  for (const item of all) {
    const size = { width: positive(item?.width), height: positive(item?.height) };
    if (item?.type === "photo" && item.url) {
      media.push({ type: "image", videoUrl: null, imageUrl: String(item.url), durationMs: null, ...size });
    } else if (item?.type === "video" || item?.type === "gif") {
      const variants: XVideoVariant[] = [...(item.formats ?? []), ...(item.variants ?? [])].map((v: any) => ({
        url: String(v?.url ?? ""),
        bitrate: Number(v?.bitrate) || undefined,
        content_type: String(v?.content_type ?? ""),
        container: String(v?.container ?? ""),
      }));
      if (item.url) variants.push({ url: String(item.url), container: "mp4" });
      const videoUrl = pickBestMp4Url(variants);
      const imageUrl = item.thumbnail_url ? String(item.thumbnail_url) : null;
      if (videoUrl) {
        media.push({ type: "video", videoUrl, imageUrl, durationMs: positive(Number(item.duration) * 1000), ...size });
      }
    }
  }
  return {
    id: String(tweet.id),
    text: String(tweet.text ?? ""),
    authorHandle: String(tweet.author?.screen_name ?? ""),
    conversationId: null,
    replyToId: tweet.replying_to_status ? String(tweet.replying_to_status) : null,
    media,
  };
}

async function fxTweet(id: string): Promise<SourceTweet | null> {
  try {
    return parseFxTweet(await fetchJson(`https://api.fxtwitter.com/status/${id}`));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

async function collectFx(tweetId: string): Promise<CollectedThread | null> {
  const picked = await fxTweet(tweetId);
  return picked ? { tweets: await climb(picked, fxTweet), complete: false } : null;
}

// ---------- المدخلان العامان ----------

async function withFallback<T>(official: (token: string) => Promise<T | null>, fx: () => Promise<T | null>): Promise<T> {
  const errors: string[] = [];
  const token = process.env.X_API_BEARER_TOKEN;
  if (token) {
    try {
      const result = await official(token);
      if (result) return result;
    } catch (error) {
      errors.push(`official: ${error instanceof Error ? error.message : error}`);
    }
  }
  try {
    const result = await fx();
    if (result) return result;
  } catch (error) {
    errors.push(`fxtwitter: ${error instanceof Error ? error.message : error}`);
    throw new ThreadSourceError("UNAVAILABLE", errors.join(" | "));
  }
  throw new ThreadSourceError("NOT_FOUND", errors.join(" | "));
}

export function collectThread(tweetId: string): Promise<CollectedThread> {
  return withFallback((token) => collectOfficial(tweetId, token), () => collectFx(tweetId));
}

export function collectTweet(tweetId: string): Promise<SourceTweet> {
  return withFallback((token) => officialTweet(tweetId, token), () => fxTweet(tweetId));
}
