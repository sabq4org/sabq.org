import { sanitize } from "isomorphic-dompurify";

export const DESK_X_OEMBED_MAX_BYTES = 512 * 1024;
export const DESK_X_OEMBED_TIMEOUT_MS = 10_000;

const ACCOUNTS = new Map([
  ["citizen_care", "Citizen_care"],
  ["citizenaccount", "citizenaccount"],
  ["hrsd_care", "HRSD_Care"],
]);
const MEDIA_TAGS = new Set(["audio", "embed", "iframe", "img", "object", "picture", "source", "track", "video"]);
const DIGIT_RE = /(?<!\d)\d{10,20}(?!\d)/u;
const FREE_TEXT_FORBIDDEN = [
  /(?:https?:\/\/|www\.)[^\s]+/iu,
  /\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/iu,
  /(?<!\d)(?:\+?966|05)\s?\d{8,9}(?!\d)/u,
  /(^|\s)@[\w_]{2,50}/u,
];

function fail(message: string): never {
  throw new Error(`دليل منشور إكس غير موثوق: ${message}`);
}

function canonicalHandle(input: string): string {
  if (typeof input !== "string") fail("الحساب مفقود");
  const normalized = input.trim().replace(/^@/, "").toLowerCase();
  const canonical = ACCOUNTS.get(normalized);
  if (!canonical) fail("الحساب غير معتمد");
  return canonical;
}

function postUrl(handle: string, postId: string): string {
  if (!/^\d{15,20}$/.test(postId)) fail("معرّف المنشور غير صالح");
  return `https://x.com/${handle}/status/${postId}`;
}

function normalize(value: string): string {
  return value.normalize("NFKC").replace(/[\u00a0\t\r\n\f\v]+/g, " ").replace(/\s+/g, " ").trim();
}

function hasForbiddenPersonalData(value: string): boolean {
  const asciiDigits = value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
  return FREE_TEXT_FORBIDDEN.some((pattern) => pattern.test(value)) || DIGIT_RE.test(value) || DIGIT_RE.test(asciiDigits);
}

function readText(node: Node): string {
  if (node.nodeType === 3) return node.nodeValue || "";
  if (node.nodeType !== 1) return "";
  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  if (tag === "br") return "\n";
  // Retain the exact short-link token in the fingerprint, never fetch it or render it.
  if (tag === "a") {
    const href = element.getAttribute("href") ?? "";
    if (!/^https:\/\/t\.co\/[a-zA-Z0-9]{10}$/.test(href) || element.textContent !== href)
      fail("رابط داخل النص غير معروف");
    return "[tco:" + href.slice(-10) + "]";
  }
  if (MEDIA_TAGS.has(tag)) fail("النص يحتوي رابطًا أو وسيطًا");
  return Array.from(element.childNodes, readText).join("");
}

function exactStatusHref(value: string, expected: string): boolean {
  let parsed: URL;
  try { parsed = new URL(value); } catch { return false; }
  return !parsed.port && !parsed.username && !parsed.password && parsed.protocol === "https:" && parsed.hostname === "x.com" &&
    parsed.pathname === new URL(expected).pathname &&
    (parsed.search === "" || parsed.search === "?ref_src=twsrc%5Etfw") && !parsed.hash;
}

function parseOembed(payload: unknown, expectedUrl: string, expectedHandle: string): string {
  if (!payload || typeof payload !== "object") fail("استجابة غير صالحة");
  const value = payload as Record<string, unknown>;
  if (value.provider_name !== "X" || value.type !== "rich" || value.url !== expectedUrl || typeof value.html !== "string") {
    fail("هوية oEmbed غير مطابقة");
  }
  if (value.author_url !== `https://x.com/${expectedHandle}` || typeof value.author_name !== "string" || !value.author_name.trim()) {
    fail("مؤلف oEmbed غير مطابق");
  }
  const fragment = sanitize(value.html, { RETURN_DOM_FRAGMENT: true }) as unknown as DocumentFragment | null;
  if (!fragment) fail("HTML المنشور فارغ");
  const blockquotes = Array.from(fragment.querySelectorAll("blockquote"));
  if (blockquotes.length !== 1 || !blockquotes[0].classList.contains("twitter-tweet")) fail("blockquote غير مطابق");
  const blockquote = blockquotes[0];
  const paragraphs = Array.from(blockquote.querySelectorAll("p"));
  if (paragraphs.length !== 1) fail("فقرة المنشور مفقودة أو مكررة");
  const anchors = Array.from(blockquote.querySelectorAll("a")).filter(a => !paragraphs[0].contains(a));
  if (anchors.length !== 1 || !exactStatusHref(anchors[0].getAttribute("href") || "", expectedUrl)) {
    fail("إحالة المنشور غير مطابقة");
  }
  if (blockquote.querySelector("script,style,template,form," + Array.from(MEDIA_TAGS).join(","))) fail("المنشور يحتوي وسيطًا أو محتوى غير آمن");
  const text = normalize(readText(paragraphs[0]));
  if (!text || hasForbiddenPersonalData(text)) fail("نص المنشور يحتوي رابطًا أو إشارة أو بيانات شخصية");
  return text;
}

async function readBounded(response: Response): Promise<string> {
  const length = Number(response.headers.get("content-length") || 0);
  if (Number.isFinite(length) && length > DESK_X_OEMBED_MAX_BYTES) fail("استجابة كبيرة");
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > DESK_X_OEMBED_MAX_BYTES) fail("استجابة كبيرة");
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > DESK_X_OEMBED_MAX_BYTES) { await reader.cancel(); fail("استجابة كبيرة"); }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

async function fetchPost(handle: string, postId: string): Promise<{ text: string; url: string }> {
  const canonical = canonicalHandle(handle);
  const url = postUrl(canonical, postId);
  const endpoint = `https://publish.x.com/oembed?url=${encodeURIComponent(url)}&omit_script=true`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DESK_X_OEMBED_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, { redirect: "error", signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok || !(response.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) fail("تعذرت قراءة المنشور");
    const payload = JSON.parse(await readBounded(response));
    return { text: parseOembed(payload, url, canonical), url };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("دليل منشور إكس غير موثوق:")) throw error;
    throw new Error("دليل منشور إكس غير موثوق: تعذر قراءة oEmbed");
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

let pending = 0;
let blockedUntil = 0;
let failures = 0;
export async function readDeskPost(handle: string, postId: string) {
  postUrl(canonicalHandle(handle), postId);
  if (pending >= 4 || Date.now() < blockedUntil) fail("المصدر غير متاح مؤقتًا");
  pending++;
  try {
    const post = await fetchPost(handle, postId);
    failures = 0;
    return post;
  } catch (error) {
    if (error instanceof Error && error.message.includes("تعذر") && ++failures >= 3) {
      blockedUntil = Date.now() + 30000;
      failures = 0;
    }
    throw error;
  } finally {
    pending--;
  }
}
