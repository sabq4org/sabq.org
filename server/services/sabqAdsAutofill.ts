/**
 * «إعلانات سبق»: «املأ من الرابط» — يقرأ وسوم og:title/og:description/og:image من صفحة المعلن.
 * بلا ذكاء اصطناعي (تكلفة صفر). محمي من SSRF: http/https فقط، والعنوان يُفحص عند الاتصال نفسه
 * (lookup مخصص) فلا يمر عنوان داخلي حتى مع تبديل DNS، ومهلة ٥ ثوانٍ وسقف ١ ميغابايت و٣ تحويلات.
 */
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 5_000;
const MAX_REDIRECTS = 3;

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(addr, prefix, "ipv4");
// ملاحظة: لا نضيف ::ffff:0:0/96 هنا لأن BlockList يطابقها مع كل عناوين IPv4؛ العناوين المحوّلة تُفحص بعنوانها الرباعي أدناه.
for (const [addr, prefix] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const)
  blocked.addSubnet(addr, prefix, "ipv6");

export function isBlockedAddress(address: string): boolean {
  const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedAddress(mapped[1]);
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/i.test(address)) return true; // صيغة hex للعنوان المحوّل: نرفضها احتياطًا
  const family = net.isIP(address);
  if (family === 0) return true;
  return blocked.check(address, family === 4 ? "ipv4" : "ipv6");
}

/** يقبل http/https فقط، بلا مستخدم/كلمة مرور، وبلا عنوان IP داخلي مكتوب مباشرة. */
export function parseAllowedUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && !["80", "443"].includes(u.port)) return null;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return null;
  if (net.isIP(host) && isBlockedAddress(host)) return null;
  return u;
}

export const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...(options as dns.LookupOptions), all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = (addresses as dns.LookupAddress[]) || [];
    const ok = list.find((a) => !isBlockedAddress(a.address));
    if (!ok || list.some((a) => isBlockedAddress(a.address))) {
      return callback(Object.assign(new Error("blocked address"), { code: "EBLOCKED" }), "", 4);
    }
    if ((options as dns.LookupOptions)?.all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, [ok]);
    callback(null, ok.address, ok.family);
  });
};

function fetchOnce(u: URL): Promise<{ status: number; location?: string; body: string; contentType: string }> {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.get(
      u,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: { "User-Agent": "SabqAdsPreview/1.0 (+https://sabq.org)", Accept: "text/html,application/xhtml+xml" },
      },
      (res) => {
        const status = res.statusCode || 0;
        const contentType = String(res.headers["content-type"] || "");
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, location: String(res.headers.location || ""), body: "", contentType });
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            res.destroy();
            return resolve({ status, body: Buffer.concat(chunks).toString("utf8"), contentType });
          }
          chunks.push(c);
        });
        res.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8"), contentType }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .trim();
}

function metaContent(html: string, keys: string[]): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const key of keys) {
    for (const tag of tags) {
      const name = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
      if (name !== key) continue;
      const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
      if (content && content.trim()) return decodeEntities(content);
    }
  }
  return null;
}

export interface AutofillResult {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
}

/** يستخرج بيانات المعاينة من HTML (دالة نقية للاختبار). */
export function extractPreview(html: string, pageUrl: string): AutofillResult {
  const head = html.slice(0, 300_000);
  const title = metaContent(head, ["og:title", "twitter:title"]) ?? (head.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ? decodeEntities(head.match(/<title[^>]*>([^<]{1,300})<\/title>/i)![1]) : null);
  const description = metaContent(head, ["og:description", "twitter:description", "description"]);
  const rawImage = metaContent(head, ["og:image:secure_url", "og:image", "twitter:image"]);
  let imageUrl: string | null = null;
  if (rawImage) {
    try {
      const abs = new URL(rawImage, pageUrl);
      if (abs.protocol === "https:") imageUrl = abs.toString();
      else if (abs.protocol === "http:") imageUrl = abs.toString().replace(/^http:/, "https:");
    } catch {
      imageUrl = null;
    }
  }
  return {
    url: pageUrl,
    title: title ? title.slice(0, 120) : null,
    description: description ? description.slice(0, 300) : null,
    imageUrl,
    siteName: metaContent(head, ["og:site_name", "application-name"])?.slice(0, 80) ?? null,
  };
}

export async function autofillFromUrl(raw: string): Promise<AutofillResult> {
  let u = parseAllowedUrl(raw);
  if (!u) throw new Error("الرابط غير صالح");
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetchOnce(u);
    if (res.status >= 300 && res.status < 400 && res.location) {
      const next = parseAllowedUrl(new URL(res.location, u).toString());
      if (!next) throw new Error("الرابط يحوّل إلى عنوان غير مسموح");
      u = next;
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new Error("الصفحة لم تفتح");
    if (res.contentType && !/html|xml/i.test(res.contentType)) throw new Error("الرابط ليس صفحة ويب");
    return extractPreview(res.body, u.toString());
  }
  throw new Error("تحويلات كثيرة");
}
