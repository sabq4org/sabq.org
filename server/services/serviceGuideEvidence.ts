import { createHash } from "node:crypto";
import { GUIDE_ENTRIES } from "@shared/servicePages/guideEntries";
import { sanitize } from "isomorphic-dompurify";

/** The evidence fetch is deliberately small and bounded: it is a verifier, not a crawler. */
export const GUIDE_EVIDENCE_MAX_BYTES = 5 * 1024 * 1024;
export const GUIDE_EVIDENCE_TIMEOUT_MS = 10_000;

const BLOCK_TAGS = new Set([
  "address", "blockquote", "caption", "dd", "div", "dt", "h1", "h2", "h3", "h4", "h5", "h6",
  "li", "p", "pre", "td", "th",
]);
const SKIP_TAGS = new Set(["area", "audio", "base", "canvas", "embed", "head", "iframe", "img", "input", "link", "math", "meta", "nav", "noscript", "object", "script", "select", "style", "svg", "template", "textarea", "title", "video"]);

const OFFICIAL_HOSTS = new Set(
  GUIDE_ENTRIES.flatMap((entry) => entry.sources)
    .map((source) => {
      try {
        return new URL(source.href).hostname.toLowerCase();
      } catch {
        return null;
      }
    })
    .filter((hostname): hostname is string => Boolean(hostname)),
);

type Source = { url: string };
type FetchedEvidence = { bytes: Buffer; contentType: string };

function invalid(message: string): Error {
  return new Error(`دليل الخدمة غير موثوق: ${message}`);
}

function validateSource(source: Source): URL {
  if (!source || typeof source.url !== "string" || source.url.trim() === "") {
    throw invalid("رابط المصدر مفقود");
  }

  let url: URL;
  try {
    url = new URL(source.url);
  } catch {
    throw invalid("رابط المصدر غير صالح");
  }

  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    throw invalid("المصدر يجب أن يكون HTTPS عاماً بلا بيانات دخول أو منفذ مخصص");
  }
  if (!OFFICIAL_HOSTS.has(url.hostname.toLowerCase())) {
    throw invalid("مضيف المصدر غير موجود في المصادر الرسمية المعروفة");
  }
  return url;
}

// A slow host must not retain all incoming connector calls. No waiting queue.
let inFlight = 0;
const failures = new Map<string, { count: number; until: number }>();
async function fetchAvailable(url: URL): Promise<FetchedEvidence> {
  const state = failures.get(url.hostname);
  if (inFlight >= 4 || (state && state.until > Date.now())) throw invalid("المصدر غير متاح مؤقتًا");
  inFlight++;
  try {
    const data = await fetchBounded(url);
    failures.delete(url.hostname);
    return data;
  } catch (error) {
    const count = (failures.get(url.hostname)?.count ?? 0) + 1;
    failures.set(url.hostname, { count, until: count >= 3 ? Date.now() + 30000 : 0 });
    throw error;
  } finally {
    inFlight--;
  }
}

async function fetchBounded(url: URL): Promise<FetchedEvidence> {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(invalid("انتهت مهلة المصدر"));
    }, GUIDE_EVIDENCE_TIMEOUT_MS);
  });

  try {
    const response = await Promise.race([
      fetch(url.href, { redirect: "error", signal: controller.signal }),
      timeoutPromise,
    ]);

    if (!response.ok) {
      throw invalid(`تعذر قراءة المصدر (${response.status})`);
    }
    if (response.url) {
      const returned = new URL(response.url);
      if (returned.protocol !== url.protocol || returned.hostname !== url.hostname || returned.port !== url.port || returned.pathname !== url.pathname || returned.search !== url.search) {
        throw invalid("المصدر أعاد تحويلاً غير مسموح");
      }
    }
    const contentType = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
    if (contentType && !["application/pdf", "application/xhtml+xml", "text/html", "text/plain"].includes(contentType)) {
      throw invalid("نوع محتوى المصدر غير مدعوم");
    }
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (Number.isFinite(declaredLength) && declaredLength > GUIDE_EVIDENCE_MAX_BYTES) {
      throw invalid("حجم المصدر يتجاوز الحد المسموح");
    }
    if (!response.body) {
      const bytes = new Uint8Array(await Promise.race([response.arrayBuffer(), timeoutPromise]));
      if (bytes.byteLength > GUIDE_EVIDENCE_MAX_BYTES) throw invalid("حجم المصدر يتجاوز الحد المسموح");
      return { bytes: Buffer.from(bytes), contentType };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await Promise.race([reader.read(), timeoutPromise]);
        if (done) break;
        total += value.byteLength;
        if (total > GUIDE_EVIDENCE_MAX_BYTES) {
          await reader.cancel().catch(() => undefined);
          throw invalid("حجم المصدر يتجاوز الحد المسموح");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return { bytes: Buffer.concat(chunks), contentType };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("دليل الخدمة غير موثوق:")) throw error;
    if (controller.signal.aborted) throw invalid("انتهت مهلة المصدر");
    throw invalid("فشل اتصال المصدر");
  } finally {
    if (timeout) clearTimeout(timeout);
    controller.abort();
  }
}

function normalizeText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u00ad\u061c\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/[\u00a0\t\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hidden(element: Element): boolean {
  if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden")?.toLowerCase() === "true") return true;
  const style = element.getAttribute("style")?.toLowerCase().replace(/\s/g, "") || "";
  return /(?:^|;)display:none(?:;|$)/.test(style) || /(?:^|;)visibility:hidden(?:;|$)/.test(style) || /(?:^|;)content-visibility:hidden(?:;|$)/.test(style);
}

function textWithLines(node: Node): string {
  if (node.nodeType === 3) return node.nodeValue || "";
  if (node.nodeType !== 1) return "";
  const element = node as Element;
  if (hidden(element) || SKIP_TAGS.has(element.tagName.toLowerCase())) return "";
  if (element.tagName.toLowerCase() === "br") return "\n";
  return Array.from(element.childNodes, textWithLines).join("");
}

function extractHtmlBlocks(html: string): string[] {
  const fragment = sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: Array.from(SKIP_TAGS),
  }) as unknown as DocumentFragment | null;
  if (!fragment) return [];

  const blocks: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (hidden(element) || SKIP_TAGS.has(tag)) return;
    if (BLOCK_TAGS.has(tag) && !Array.from(element.querySelectorAll("*"), (child) => child.tagName.toLowerCase()).some((childTag) => BLOCK_TAGS.has(childTag))) {
      const lines = textWithLines(element).split(/\n+/u).map(normalizeText).filter(Boolean);
      blocks.push(...lines);
      return;
    }
    for (const child of Array.from(element.childNodes)) walk(child);
  };

  for (const child of Array.from(fragment.childNodes)) walk(child);
  if (blocks.length) return blocks;
  const fallback = normalizeText(Array.from(fragment.childNodes, textWithLines).join(" "));
  return fallback ? [fallback] : [];
}

async function extractPdfText(bytes: Buffer): Promise<string[]> {
  const pdfModule = await import("pdf-parse");
  const PDFParse = (pdfModule as unknown as { PDFParse?: new (options: { data: Buffer }) => { getText(): Promise<{ text?: string }>; destroy(): Promise<void> } }).PDFParse;
  if (!PDFParse) throw invalid("أداة قراءة PDF غير متاحة");
  const parser = new PDFParse({ data: bytes });
  try {
    const result = await parser.getText();
    return (result.text || "").split(/\n+/).map(normalizeText).filter(Boolean);
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

function extractBlocks(evidence: FetchedEvidence, url: URL): Promise<string[]> {
  const { bytes, contentType } = evidence;
  const isPdf = contentType === "application/pdf" || bytes.subarray(0, 5).toString("ascii") === "%PDF-" || /\.pdf(?:$|[?#])/i.test(url.pathname + url.search);
  if (isPdf) return extractPdfText(bytes);
  return Promise.resolve(extractHtmlBlocks(bytes.toString("utf8")));
}

function claimIsPresent(blocks: string[], claim: string): boolean {
  const normalizedClaim = normalizeText(claim);
  if (!normalizedClaim) throw invalid("يوجد ادعاء فارغ");
  const comparable = (value: string) => normalizeText(value).replace(/[.!؟؛:]+$/u, "");
  const expected = comparable(normalizedClaim);
  for (const block of blocks) {
    // A claim must equal a complete visible sentence (or the complete block),
    // never an arbitrary substring whose qualifier or negation was omitted.
    const units = block.split(/(?<=[.!؟؛])\s+/u).map(comparable).filter(Boolean);
    for (const unit of units) {
      if (unit === expected) return true;
    }
  }
  return false;
}

/**
 * Verifies every supplied claim against visible text in one bounded official source.
 * No source instructions, metadata, bot output, or generated summary participates in verification.
 */
export async function verifyGuideEvidence(source: Source, claims: string[]): Promise<{ digest: string; checkedAt: Date }> {
  const url = validateSource(source);
  if (!Array.isArray(claims) || claims.length === 0 || claims.length > 32) throw invalid("عدد الادعاءات غير صالح");
  if (claims.some((claim) => typeof claim !== "string" || claim.length > 2_000)) throw invalid("ادعاء طويل أو غير نصي");

  const evidence = await fetchAvailable(url);
  const blocks = await extractBlocks(evidence, url);
  for (const claim of claims) {
    if (!claimIsPresent(blocks, claim)) throw invalid("لم يثبت أحد الادعاءات كنص متصل ظاهر");
  }

  return {
    digest: createHash("sha256").update(evidence.bytes).digest("hex"),
    checkedAt: new Date(),
  };
}
