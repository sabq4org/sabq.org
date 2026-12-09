/**
 * «إنفو للموقع» — editing the texts of a Nano Banana 3 design after generation. Every word of the
 * design is a live SVG <text>, so the server keeps the composed SVG of both canvases (fonts swapped
 * for short tokens) in private storage, applies the editor's edits to the original and renders again.
 * No model call, no cost.
 */
import { gzipSync, gunzipSync } from "node:zlib";
import { plainInfographicText, type InfographicTextEdit } from "@shared/infographicStudio";
import { stretchTitleLine } from "@shared/infographicKashida";
import { ObjectStorageService } from "../../objectStorage";
import { AI_IMAGE_LABEL, escapeHtml } from "./templates";
import type { Nb3Canvas } from "./nanoBanana3";

export interface DesignFonts {
  handicraftsBlack: string;
  plexSemiBold: string;
  plexRegular: string;
}

const FONT_TOKENS: Array<[keyof DesignFonts, string]> = [
  ["handicraftsBlack", "sabq-font:hc"],
  ["plexSemiBold", "sabq-font:plex-600"],
  ["plexRegular", "sabq-font:plex-400"],
];

/** The embedded fonts (≈1 MB) become short tokens before storage. */
export function svgWithoutFonts(svg: string, fonts: DesignFonts): string {
  return FONT_TOKENS.reduce((s, [k, token]) => s.split(fonts[k]).join(token), svg);
}

export function svgWithFonts(svg: string, fonts: DesignFonts): string {
  return FONT_TOKENS.reduce((s, [k, token]) => s.split(`url(${token})`).join(`url(${fonts[k]})`), svg);
}

const TEXT_BLOCK = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** Same as the DOM's `textContent` (tags dropped, no space added), so the editor's `original` matches. */
const blockText = (inner: string) => plainInfographicText(decode(inner.replace(/<[^>]+>/g, "")));

/**
 * Applies the edits to the original composed SVG. A text is matched by its original plain text, so
 * one edit changes the same words on both canvases. Headline lines (`sabq-hl`) get house kashida when
 * `kashida` is on. A line spread over several <tspan>s keeps the first tspan's position.
 */
export function applyTextEdits(svg: string, edits: InfographicTextEdit[], kashida: boolean): string {
  const byOriginal = new Map(edits.map((e) => [plainInfographicText(e.original), e]));
  return svg.replace(TEXT_BLOCK, (block, attrs: string, inner: string) => {
    const plain = blockText(inner);
    if (!plain || plain === AI_IMAGE_LABEL) return block;
    const isTitle = /\bsabq-hl\b/.test(block);
    const edit = byOriginal.get(plain);
    const text = edit ? plainInfographicText(edit.text) : plain;
    const changed = text !== plain || (isTitle && !kashida);
    let out = block;
    if (changed) {
      const shown = escapeHtml(isTitle && kashida ? stretchTitleLine(text) : text);
      const firstTspan = inner.match(/<tspan\b([^>]*)>/i);
      out = `<text${attrs}>${firstTspan ? `<tspan${firstTspan[1]}>${shown}</tspan>` : shown}</text>`;
    }
    if (edit?.hidden || (edit && !text)) out = out.replace(/^<text\b/i, '<text visibility="hidden"');
    return out;
  });
}

/** The editable texts of a design, in reading order, without kashida. */
export function svgEditableTexts(svg: string): Array<{ text: string; title: boolean }> {
  const out: Array<{ text: string; title: boolean }> = [];
  const seen = new Set<string>();
  for (const m of Array.from(svg.matchAll(TEXT_BLOCK))) {
    const text = blockText(m[2]);
    if (!text || text === AI_IMAGE_LABEL || seen.has(text)) continue;
    seen.add(text);
    out.push({ text, title: /\bsabq-hl\b/.test(m[0]) });
  }
  return out;
}

const storageKey = (id: string, canvas: Nb3Canvas) => `infographic-studio/${id}/${canvas}.svg.gz`;

/** Stores the composed SVG (fonts as tokens, gzip). Returns the private key. */
export async function storeDesignSvg(id: string, canvas: Nb3Canvas, svg: string, fonts: DesignFonts): Promise<string> {
  const stored = await new ObjectStorageService().uploadPrivateDocument(
    storageKey(id, canvas),
    gzipSync(Buffer.from(svgWithoutFonts(svg, fonts), "utf8")),
    "application/gzip",
  );
  return stored.path;
}

/** Reads a stored SVG back (fonts still as tokens). */
export async function loadDesignSvg(key: string): Promise<string> {
  const url = await new ObjectStorageService().getPrivateFileDownloadURL(key, 120);
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`design svg fetch ${res.status}`);
  return gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8");
}
