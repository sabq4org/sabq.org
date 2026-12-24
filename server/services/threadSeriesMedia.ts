/**
 * «سلاسل سبق» — نسخ فيديو التغريدة وصورها إلى تخزين سبق (R2 عبر media.sabq.org)
 * حتى تبقى السلسلة لو حُذفت التغريدة. نفس حاوية صور الأخبار، تحت threads/.
 */
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const VIDEO_TIMEOUT_MS = 120_000;
const IMAGE_TIMEOUT_MS = 20_000;
const LARGE_WIDTH = 1600;
const THUMB_WIDTH = 480;

/** رسالته تُعرض للمحرر كما هي. */
export class ThreadMediaError extends Error {}

export interface SavedThreadMedia {
  videoUrl: string | null;
  imageUrl: string | null;
  thumbUrl: string | null;
}

/** مصادر إكس وحدها: الرابط يأتي من رد خارجي، فلا يُفتح غيرها من الخادم. */
export function isAllowedMediaUrl(raw: string, kind: "video" | "image"): boolean {
  try {
    const url = new URL(raw);
    const hosts = kind === "video" ? ["video.twimg.com"] : ["pbs.twimg.com"];
    return url.protocol === "https:" && url.port === "" && !url.username && hosts.includes(url.hostname);
  } catch {
    return false;
  }
}

function r2Config() {
  const accountId = (process.env.NEWS_IMAGES_R2_ACCOUNT_ID || "").trim();
  const accessKeyId = (process.env.NEWS_IMAGES_R2_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.NEWS_IMAGES_R2_SECRET_ACCESS_KEY || "").trim();
  const bucketName = (process.env.NEWS_IMAGES_R2_BUCKET_NAME || "").trim();
  const publicUrl = (process.env.NEWS_IMAGES_R2_PUBLIC_URL || "").trim().replace(/\/+$/, "");
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) return null;
  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

async function download(url: string, kind: "video" | "image"): Promise<{ buffer: Buffer; contentType: string }> {
  if (!isAllowedMediaUrl(url, kind)) throw new ThreadMediaError("مصدر الملف ليس من إكس");
  const maxBytes = kind === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  const res = await fetch(url, {
    headers: {
      Accept: "*/*",
      "User-Agent": "Mozilla/5.0 (compatible; SabqThreadSeries/1.0; +https://sabq.org)",
      // twimg يرفض Referer سبق
      Referer: "https://x.com/",
      Origin: "https://x.com",
    },
    // تحويل إلى مضيف آخر يتجاوز القائمة المسموحة
    redirect: "error",
    signal: AbortSignal.timeout(kind === "video" ? VIDEO_TIMEOUT_MS : IMAGE_TIMEOUT_MS),
  });
  if (!res.ok || !res.body) throw new ThreadMediaError(`إكس لم يعطِ الملف (${res.status})`);
  const tooBig = () => new ThreadMediaError(`الملف أكبر من ${maxBytes / 1024 / 1024} ميجابايت`);
  if (Number(res.headers.get("content-length") || 0) > maxBytes) {
    await res.body.cancel().catch(() => undefined);
    throw tooBig();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) throw tooBig();
    chunks.push(chunk);
  }
  if (size === 0) throw new ThreadMediaError("الملف فارغ");
  return { buffer: Buffer.concat(chunks), contentType: res.headers.get("content-type") || "" };
}

async function copyMedia(input: {
  seriesId: string;
  partId: string;
  sourceVideoUrl: string | null;
  sourceImageUrl: string | null;
}): Promise<SavedThreadMedia> {
  const config = r2Config();
  if (!config) throw new ThreadMediaError("تخزين الوسائط غير مهيأ");
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  // لكل جزء مفتاح ثابت لا يتغير محتواه، فالكاش الدائم آمن.
  const put = async (name: string, body: Buffer, contentType: string) => {
    const key = `threads/${input.seriesId}/${input.partId}${name}`;
    await client.send(new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }));
    return `${config.publicUrl}/${key}`;
  };

  const saved: SavedThreadMedia = { videoUrl: null, imageUrl: null, thumbUrl: null };
  if (input.sourceImageUrl) {
    const { buffer } = await download(input.sourceImageUrl, "image");
    const [large, thumb] = await Promise.all([
      sharp(buffer).rotate().resize({ width: LARGE_WIDTH, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
      sharp(buffer).rotate().resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(),
    ]);
    [saved.imageUrl, saved.thumbUrl] = await Promise.all([
      put(".webp", large, "image/webp"),
      put("-thumb.webp", thumb, "image/webp"),
    ]);
  }
  if (input.sourceVideoUrl) {
    const { buffer, contentType } = await download(input.sourceVideoUrl, "video");
    saved.videoUrl = await put(".mp4", buffer, contentType.startsWith("video/") ? contentType : "video/mp4");
  }
  return saved;
}

// الفيديو يُحمّل كاملًا في الذاكرة (حتى 100MB)، فلا ينسخ الخادم إلا واحدًا في كل مرة.
let queue: Promise<unknown> = Promise.resolve();

export function saveThreadMedia(input: Parameters<typeof copyMedia>[0]): Promise<SavedThreadMedia> {
  const run = queue.then(() => copyMedia(input));
  queue = run.catch(() => undefined);
  return run;
}
