/**
 * جلب صورة من رابط خارجي عام (موقع وزارة، واس، ويكيميديا...) بحماية من SSRF.
 *
 * بخلاف safeImageUrl.ts (قائمة نطاقات سبق فقط)، هذا الجلب يقبل أي نطاق https عام،
 * لذلك يتحقق من كل عنوان IP يُحل إليه الاسم عند الاتصال نفسه (lookup مخصص)،
 * فلا تنفع خدعة إعادة الربط DNS، ويتتبع التحويلات يدويًا ويعيد الفحص لكل قفزة.
 */
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import type { IncomingMessage } from "node:http";

export const PUBLIC_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PUBLIC_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 3;
/** مهلة إجمالية للجلب كله (كل التحويلات والجسم)، تترك وقتًا للرفع ضمن ميزانية جسر الموصل (30 ث). */
export const PUBLIC_IMAGE_TOTAL_TIMEOUT_MS = 12_000;

export class PublicImageFetchError extends Error {
  constructor(
    readonly code: "invalid_url" | "blocked_host" | "fetch_failed" | "too_large" | "invalid_image",
    message: string,
  ) {
    super(message);
  }
}

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(addr, prefix, "ipv4");
}
for (const [addr, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(addr, prefix, "ipv6");
}

/** true إن كان العنوان عامًا يصلح الاتصال به. */
export function isPublicIpAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 0) return false;
  if (family === 6) {
    // ::ffff:10.0.0.1 وأخواتها: افحص عنوان IPv4 المضمّن.
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
    if (mapped) return isPublicIpAddress(mapped[1]);
    return !blocked.check(address, "ipv6");
  }
  return !blocked.check(address, "ipv4");
}

/** يتحقق من شكل الرابط قبل أي اتصال. */
export function parsePublicImageUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PublicImageFetchError("invalid_url", "رابط الصورة غير صالح");
  }
  if (url.protocol !== "https:") throw new PublicImageFetchError("invalid_url", "رابط الصورة يجب أن يبدأ بـ https");
  if (url.username || url.password) throw new PublicImageFetchError("invalid_url", "رابط الصورة غير صالح");
  if (url.port && url.port !== "443") throw new PublicImageFetchError("blocked_host", "منفذ غير مسموح");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new PublicImageFetchError("blocked_host", "عنوان غير مسموح");
  }
  if (net.isIP(host) && !isPublicIpAddress(host)) throw new PublicImageFetchError("blocked_host", "عنوان غير مسموح");
  return url;
}

/** lookup يرفض الاتصال إن حُل الاسم إلى عنوان داخلي (يُطبَّق على الاتصال الفعلي). */
export const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return (callback as (e: Error | null, a: string, f: number) => void)(error, "", 0);
    const list = (Array.isArray(addresses) ? addresses : [addresses]) as dns.LookupAddress[];
    const bad = list.find((a) => !isPublicIpAddress(a.address));
    if (!list.length || bad) {
      const err = new PublicImageFetchError("blocked_host", "عنوان غير مسموح");
      return (callback as (e: Error | null, a: string, f: number) => void)(err, "", 0);
    }
    if ((options as dns.LookupOptions).all) {
      return (callback as unknown as (e: Error | null, a: dns.LookupAddress[]) => void)(null, list);
    }
    return (callback as (e: Error | null, a: string, f: number) => void)(null, list[0].address, list[0].family);
  });
};

function timeoutError() {
  return new PublicImageFetchError("fetch_failed", "انتهت مهلة جلب الصورة");
}

function requestOnce(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(timeoutError());
    const req = https.request(
      url,
      {
        method: "GET",
        lookup: guardedLookup,
        agent: false,
        signal,
        headers: { "User-Agent": "SabqEntityImage/1.0", Accept: PUBLIC_IMAGE_MIME_TYPES.join(", ") },
      },
      resolve,
    );
    req.on("error", (error) => reject(signal.aborted ? timeoutError() : error));
    req.end();
  });
}

/** يجلب الصورة ويعيد بايتاتها ونوعها المعلن. لا يثق بالنوع: افحص البايتات بعدها (sharp). */
export async function fetchPublicImage(
  raw: string,
  totalTimeoutMs = PUBLIC_IMAGE_TOTAL_TIMEOUT_MS,
): Promise<{ buffer: Buffer; mimeType: string; finalUrl: string }> {
  let url = parsePublicImageUrl(raw);
  // مهلة واحدة للعملية كلها: لا تتجدد مع كل تحويل ولا يطيلها مصدر يرسل ببطء.
  const signal = AbortSignal.timeout(totalTimeoutMs);
  try {
    return await fetchWithin(url, signal);
  } catch (error) {
    if (signal.aborted && !(error instanceof PublicImageFetchError && error.code !== "fetch_failed")) throw timeoutError();
    throw error;
  }
}

async function fetchWithin(start: URL, signal: AbortSignal): Promise<{ buffer: Buffer; mimeType: string; finalUrl: string }> {
  let url = start;
  for (let hop = 0; ; hop++) {
    let res: IncomingMessage;
    try {
      res = await requestOnce(url, signal);
    } catch (error) {
      if (error instanceof PublicImageFetchError) throw error;
      throw new PublicImageFetchError("fetch_failed", "تعذر جلب الصورة من الرابط");
    }
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.resume();
      if (hop >= MAX_REDIRECTS) throw new PublicImageFetchError("fetch_failed", "تحويلات كثيرة في رابط الصورة");
      url = parsePublicImageUrl(new URL(res.headers.location, url).toString());
      continue;
    }
    if (status !== 200) {
      res.resume();
      throw new PublicImageFetchError("fetch_failed", `الرابط أعاد ${status}`);
    }
    const mimeType = String(res.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (!(PUBLIC_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) {
      res.resume();
      throw new PublicImageFetchError("invalid_image", "الرابط لا يشير إلى صورة JPEG أو PNG أو WebP");
    }
    const declared = Number(res.headers["content-length"] || 0);
    if (declared > PUBLIC_IMAGE_MAX_BYTES) {
      res.destroy();
      throw new PublicImageFetchError("too_large", "الصورة أكبر من 8 ميغابايت");
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res) {
      size += (chunk as Buffer).length;
      if (size > PUBLIC_IMAGE_MAX_BYTES) {
        res.destroy();
        throw new PublicImageFetchError("too_large", "الصورة أكبر من 8 ميغابايت");
      }
      chunks.push(chunk as Buffer);
    }
    return { buffer: Buffer.concat(chunks), mimeType, finalUrl: url.toString() };
  }
}
