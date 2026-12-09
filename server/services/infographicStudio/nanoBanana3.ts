/**
 * «إنفو للموقع» — creative engine on Nano Banana 3 (approved by the editor-in-chief 2026-12-09).
 *
 * The model draws a free, story-specific design as a layered SVG (`task: "svg_layering"` on the
 * Gemini Interactions API): art as embedded layers, every word as a live <text>. The server then
 * applies Sabq's identity on top of whatever the model drew: the original logo in the corner the
 * prompt keeps empty, the house headline font (The Year of Handicrafts) with kashida, IBM Plex for
 * every other word, and the AI label. Nothing the model wrote reaches readers as SVG: the page is
 * rendered to PNG with the network blocked.
 */
import sharp from "sharp";
import { logUsage } from "../../ai/gateway/usageLogger";
import { withAiProvenance } from "../../utils/aiImageProvenance";
import { numbersOk, type InfographicBrief } from "./brief";
import { exclusive, resolveChrome } from "./render";
import { AI_IMAGE_LABEL, escapeHtml, stretchWord, wordsToStretch } from "./templates";

export const NB3_MODEL = "gemini-nano-banana-3";
const INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const CALL_TIMEOUT_MS = 330_000;
// Paid tier, per 1M tokens (ai.google.dev pricing, 2026-12-09): images $30, text + thinking $7.50, input $1.50.
const IMAGE_TOKENS_1K = 1120;

export type Nb3Canvas = "vertical" | "wide";
export const NB3_CANVAS = {
  vertical: { width: 1080, height: 1920, aspect: "9:16", logo: { x: 56, y: 56, w: 170 } },
  wide: { width: 1920, height: 1080, aspect: "16:9", logo: { x: 56, y: 48, w: 150 } },
} as const;

export class Nb3Error extends Error {}

function geminiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.AI_INTEGRATIONS_GEMINI_API_KEY || undefined;
}

/** NB3 is the default engine; `INFOGRAPHIC_STUDIO_ENGINE=gpt` returns the studio to the GPT path. */
export function isNb3Enabled(): boolean {
  return (process.env.INFOGRAPHIC_STUDIO_ENGINE || "nano-banana-3").toLowerCase() !== "gpt" && !!geminiKey();
}

/** The exact words the design must carry, nothing else. */
export function nb3Texts(b: InfographicBrief, canvas: Nb3Canvas): string[] {
  const lines: string[] = [`Headline (one <text> element per line, exactly): ${b.titleLines.map((l) => `«${l}»`).join(" then ")}`];
  if (b.kicker) lines.push(`Small kicker above the headline: «${b.kicker}»`);
  if (b.hero) lines.push(`Hero figure: «${b.hero.value}» with unit «${b.hero.unit}» and caption «${b.hero.caption}»`);
  if (canvas === "vertical") {
    b.figures.forEach((f) => lines.push(`Figure: «${f.value}» labelled «${f.label}»`));
    (b.points ?? []).forEach((p) => lines.push(`Point: title «${p.title}»${p.text ? `, text «${p.text}»` : ""}`));
    if (b.sourceLine) lines.push(`Small source line at the bottom: «${b.sourceLine}»`);
  }
  return lines;
}

export function nb3Prompt(b: InfographicBrief, canvas: Nb3Canvas, fixes: string[] = []): string {
  const c = NB3_CANVAS[canvas];
  const box = canvas === "vertical" ? "x 0–300, y 0–280" : "x 0–280, y 0–230";
  return [
    canvas === "vertical"
      ? "Design a vertical 9:16 editorial infographic for Sabq, a Saudi Arabic news site."
      : "Design a wide 16:9 front image (cover card) for a Sabq infographic: headline and hero figure only.",
    `Story idea to illustrate: ${b.metaphor}`,
    "Texts to show, exactly as written and nothing more:",
    ...nb3Texts(b, canvas).map((l) => `- ${l}`),
    "",
    "Rules:",
    `- Canvas ${c.width}×${c.height}. Every word is a live SVG <text> element (no text baked into images), Arabic right-to-left, Latin digits 0-9 only.`,
    "- One bold, imaginative central illustration that IS the data (not boxes, not cards, not a table). Depth, light and a dynamic composition, editorial magazine quality.",
    "- Choose the palette from the story itself. Give the headline, the numbers and the labels different, harmonious colours; do not set all text in one colour. Keep the background light and airy; never dark, black or navy fills.",
    "- Every text must stay readable: strong contrast against what is behind it.",
    `- Do not draw any logo, masthead, newspaper name or watermark. Keep the top-left corner (${box}) completely empty: Sabq's real logo goes there. Keep the bottom-left 420×70 area free of text.`,
    "- No real people's faces, no religious holy sites, no flags.",
    ...(fixes.length ? ["", "Fix these problems from the previous attempt:", ...fixes.map((f) => `- ${f}`)] : []),
  ].join("\n");
}

interface Nb3Usage {
  total_input_tokens?: number;
  total_output_tokens?: number;
  total_thought_tokens?: number;
}

export function nb3CostUsd(u: Nb3Usage): number {
  const out = u.total_output_tokens ?? 0;
  const text = Math.max(0, out - IMAGE_TOKENS_1K) + (u.total_thought_tokens ?? 0);
  return Math.round((IMAGE_TOKENS_1K * 30 + text * 7.5 + (u.total_input_tokens ?? 0) * 1.5) / 100) / 10_000;
}

/** One layered-SVG generation. Returns the raw SVG text written by the model. */
export async function generateLayeredSvg(prompt: string, canvas: Nb3Canvas, userId?: string): Promise<{ svg: string; costUsd: number }> {
  const key = geminiKey();
  if (!key) throw new Nb3Error("NB3_NOT_CONFIGURED");
  const started = Date.now();
  const log = (status: "success" | "failed", u: Nb3Usage = {}, errorMessage?: string) =>
    logUsage({
      featureKey: "infographic-studio",
      provider: "gemini",
      modelId: NB3_MODEL,
      operation: "image",
      inputTokens: u.total_input_tokens ?? 0,
      outputTokens: (u.total_output_tokens ?? 0) + (u.total_thought_tokens ?? 0),
      unitCount: status === "success" ? 1 : 0,
      estimatedCostUsd: status === "success" ? nb3CostUsd(u) : 0,
      latencyMs: Date.now() - started,
      status,
      errorMessage,
      userId,
    });
  let data: { status?: string; usage?: Nb3Usage; steps?: Array<{ type?: string; content?: Array<{ type?: string; mime_type?: string; data?: string }> }> };
  try {
    const res = await fetch(INTERACTIONS_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      body: JSON.stringify({
        model: NB3_MODEL,
        input: prompt,
        response_modalities: ["text", "image"],
        generation_config: { image_config: { task: "svg_layering" }, thinking_level: "medium" },
        response_format: { type: "image", aspect_ratio: NB3_CANVAS[canvas].aspect, image_size: "1K" },
      }),
    });
    if (!res.ok) throw new Nb3Error(`NB3_HTTP_${res.status}: ${(await res.text()).slice(0, 300)}`);
    data = await res.json();
  } catch (error) {
    log("failed", {}, (error as Error)?.message);
    throw error instanceof Nb3Error ? error : new Nb3Error(`NB3_REQUEST_FAILED: ${(error as Error)?.message}`);
  }
  const item = (data.steps ?? []).flatMap((s) => s.content ?? []).find((c) => c.type === "image" && String(c.mime_type).includes("svg") && c.data);
  if (data.status !== "completed" || !item?.data) {
    log("failed", data.usage, `status=${data.status} svg=${!!item}`);
    throw new Nb3Error(`NB3_NO_SVG (${data.status})`);
  }
  log("success", data.usage);
  return { svg: Buffer.from(item.data, "base64").toString("utf8"), costUsd: nb3CostUsd(data.usage ?? {}) };
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Removes everything that could run or fetch: scripts, handlers, foreignObject, external refs, @import. */
export function sanitizeModelSvg(svg: string): string {
  return svg
    .replace(/<\?xml[^>]*>/g, "")
    .replace(/<!DOCTYPE[^>]*>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/\s(?:xlink:)?href\s*=\s*("|')(?!#|data:image\/)[^"']*\1/gi, "")
    .replace(/@import[^;]*;/gi, "");
}

/** Visible text of the design, one line per <text>, for the number check. */
export function svgVisibleText(svg: string): string {
  const blocks = svg.match(/<text\b[\s\S]*?<\/text>/gi) ?? [];
  return blocks
    .map((t) => norm(t.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")))
    .filter(Boolean)
    .join("\n");
}

export interface ComposeAssets {
  logoColorSvg: string;
  fonts: { handicraftsBlack: string; plexSemiBold: string; plexRegular: string };
}

/**
 * Sabq identity over the model's design. Returns the final SVG and the headline lines it could
 * not find as live text (the caller treats a missing headline as a failed attempt).
 */
export function composeSabqSvg(raw: string, b: InfographicBrief, canvas: Nb3Canvas, a: ComposeAssets): { svg: string; missingTitle: string[] } {
  const c = NB3_CANVAS[canvas];
  let svg = sanitizeModelSvg(raw);
  const missingTitle: string[] = [];
  for (const line of b.titleLines) {
    const target = norm(line);
    const chosen = wordsToStretch(target);
    const stretched = target
      .split(" ")
      .map((w) => (chosen.has(w) ? stretchWord(w) : w))
      .join(" ");
    let found = false;
    // The element whose whole visible text is the line (a <text> or a single <tspan>).
    svg = svg.replace(/<(text|tspan)\b([^>]*)>((?:(?!<\/?(?:text|tspan)\b)[\s\S])*)<\/\1>/gi, (m, tag: string, attrs: string, inner: string) => {
      if (found || norm(inner.replace(/<[^>]+>/g, "")) !== target) return m;
      found = true;
      const cls = /\bclass\s*=\s*"/.test(attrs) ? attrs.replace(/\bclass\s*=\s*"/, 'class="sabq-hl ') : `${attrs} class="sabq-hl"`;
      return `<${tag}${cls}>${escapeHtml(stretched)}</${tag}>`;
    });
    if (!found) {
      // A line split over several <tspan>s inside one <text>: match the whole <text>, keep the first
      // tspan's position and put the stretched line in it.
      svg = svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, (m, attrs: string, inner: string) => {
        if (found || norm(inner.replace(/<[^>]+>/g, "")) !== target) return m;
        found = true;
        const cls = /\bclass\s*=\s*"/.test(attrs) ? attrs.replace(/\bclass\s*=\s*"/, 'class="sabq-hl ') : `${attrs} class="sabq-hl"`;
        const firstTspan = inner.match(/<tspan\b([^>]*)>/i);
        const body = firstTspan ? `<tspan${firstTspan[1]}>${escapeHtml(stretched)}</tspan>` : escapeHtml(stretched);
        return `<text${cls}>${body}</text>`;
      });
    }
    if (!found) missingTitle.push(line);
  }
  const style = `<style>
@font-face{font-family:HC;src:url(${a.fonts.handicraftsBlack}) format("opentype");font-weight:900}
@font-face{font-family:Plex;src:url(${a.fonts.plexSemiBold}) format("truetype");font-weight:500 900}
@font-face{font-family:Plex;src:url(${a.fonts.plexRegular}) format("truetype");font-weight:100 400}
text,tspan,textPath{font-family:Plex,sans-serif!important}
.sabq-hl,.sabq-hl tspan{font-family:HC,Plex,sans-serif!important;font-weight:900!important}
</style>`;
  const logoVb = (a.logoColorSvg.match(/viewBox="([^"]+)"/) ?? [])[1] ?? "0 0 218 194";
  const [, , vw, vh] = logoVb.split(/\s+/).map(Number);
  const logoInner = a.logoColorSvg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  const vb = (svg.match(/<svg\b[^>]*viewBox="([^"]+)"/) ?? [])[1];
  const [, , W, H] = vb ? vb.split(/[\s,]+/).map(Number) : [0, 0, c.width, c.height];
  // Logo and label are placed in the model's own coordinates, scaled to the house size on the final canvas.
  const k = W / c.width;
  const lw = c.logo.w * k;
  const lh = (lw * vh) / vw;
  const label = `<g id="sabq-ai-label" font-size="${18 * k}"><rect x="${40 * k}" y="${H - 62 * k}" width="${300 * k}" height="${36 * k}" rx="${18 * k}" fill="#ffffff" fill-opacity="0.85"/><text x="${190 * k}" y="${H - 38 * k}" text-anchor="middle" direction="rtl" fill="#475569" style="font-weight:600">${AI_IMAGE_LABEL}</text></g>`;
  const logo = `<svg id="sabq-logo" x="${c.logo.x * k}" y="${c.logo.y * k}" width="${lw}" height="${lh}" viewBox="${logoVb}">${logoInner}</svg>`;
  svg = svg.replace(/<svg\b[^>]*>/, (open) => {
    const sized = open.replace(/\s(width|height)="[^"]*"/g, "").replace(/<svg/, '<svg width="100%" height="100%" preserveAspectRatio="xMidYMid slice"');
    return `${sized}${style}`;
  });
  svg = svg.replace(/<\/svg>\s*$/, `${logo}${label}</svg>`);
  return { svg, missingTitle };
}

export interface Nb3Render {
  png: Buffer;
  text: string;
  fontsLoaded: boolean;
  /** Text outside the canvas or over the logo. */
  overflow: string[];
}

/** Renders the composed SVG at the canvas size with the network blocked; PNG carries IPTC AI provenance. */
export function renderComposedSvg(svg: string, canvas: Nb3Canvas): Promise<Nb3Render> {
  const c = NB3_CANVAS[canvas];
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${c.width}px;height:${c.height}px;overflow:hidden;background:#fff}</style></head><body>${svg}</body></html>`;
  return exclusive(async () => {
    const puppeteer = await import("puppeteer");
    const browser = await puppeteer.default.launch({
      headless: true,
      executablePath: resolveChrome(),
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--font-render-hinting=none"],
    } as Parameters<typeof puppeteer.default.launch>[0]);
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: c.width, height: c.height, deviceScaleFactor: 1 });
      await page.setRequestInterception(true);
      page.on("request", (req) => {
        const url = req.url();
        if (url.startsWith("data:") || url === "about:blank") void req.continue();
        else void req.abort();
      });
      await page.setContent(html, { waitUntil: "load", timeout: 60_000 });
      const check = await page.evaluate(async (vw: number, vh: number) => {
        const faces = ["900 40px HC", "600 20px Plex"];
        await Promise.all(faces.map((f) => document.fonts.load(f).catch(() => [])));
        await document.fonts.ready;
        const logo = document.getElementById("sabq-logo")?.getBoundingClientRect();
        const overflow: string[] = [];
        document.querySelectorAll("svg text").forEach((t) => {
          if (t.closest("#sabq-ai-label")) return;
          const r = t.getBoundingClientRect();
          const name = (t.textContent || "").trim().slice(0, 30);
          if (r.width < 2) return;
          if (r.left < -2 || r.top < -2 || r.right > vw + 2 || r.bottom > vh + 2) overflow.push(name);
          else if (logo && r.left < logo.right && r.right > logo.left && r.top < logo.bottom && r.bottom > logo.top) overflow.push(`${name} (فوق الشعار)`);
        });
        return { fontsLoaded: faces.every((f) => document.fonts.check(f)), overflow };
      }, c.width, c.height);
      const shot = Buffer.from(await page.screenshot({ type: "png" }));
      await page.close();
      const png = await withAiProvenance(sharp(shot).png({ compressionLevel: 9 })).toBuffer();
      return { png, text: svgVisibleText(svg), ...check };
    } finally {
      await browser.close().catch(() => undefined);
    }
  });
}

/** Problems that make a Nano Banana 3 canvas unusable (the attempt is retried once with them). */
export function nb3CanvasProblems(r: Pick<Nb3Render, "text" | "fontsLoaded">, missingTitle: string[], source: string): string[] {
  const problems: string[] = [];
  if (missingTitle.length) problems.push(`The headline must be live SVG text, one <text> per line, exactly: ${missingTitle.map((l) => `«${l}»`).join(", ")}`);
  if (!r.fontsLoaded) problems.push("fonts did not load");
  const bad = r.text.split("\n").filter((l) => /[0-9٠-٩]/.test(l) && !numbersOk(l, source));
  if (bad.length) problems.push(`Numbers that are not in the story (use only the given texts): ${bad.slice(0, 3).join(" | ")}`);
  const lowerSource = source.toLowerCase();
  const latin = (r.text.match(/[A-Za-z]{3,}/g) ?? []).filter((w) => !lowerSource.includes(w.toLowerCase()));
  if (latin.length) problems.push(`Latin words that are not in the story: ${latin.slice(0, 5).join(", ")}`);
  return problems;
}
