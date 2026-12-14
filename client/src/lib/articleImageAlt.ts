/**
 * Images inside the article body often reach readers with no alt text, so
 * screen readers read the image URL. At render time (the stored HTML is not
 * changed) give each such image the best text we have: its own
 * data-caption, the figcaption of its figure, or a generic line naming the
 * story.
 */
const IMG_TAG = /<img\b[^>]*>/gi;
const FIGURE = /<figure\b[^>]*>[\s\S]*?<\/figure>/gi;

// Caption text comes from HTML, so its entities are decoded before it is
// escaped again for the alt attribute (else a reader hears "&quot;").
function codePoint(n: number): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, n) => codePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function hasUsableAlt(tag: string): boolean {
  const m = tag.match(/\balt\s*=\s*("([^"]*)"|'([^']*)')/i);
  if (!m) return false;
  return (m[2] ?? m[3] ?? "").trim().length > 0;
}

function withAlt(tag: string, alt: string): string {
  const value = escapeAttr(alt.slice(0, 250));
  if (/\balt\s*=/i.test(tag)) {
    return tag.replace(/\balt\s*=\s*("[^"]*"|'[^']*')/i, `alt="${value}"`);
  }
  return tag.replace(/^<img\b/i, `<img alt="${value}"`);
}

function dataCaption(tag: string): string {
  const m = tag.match(/\bdata-caption\s*=\s*("([^"]*)"|'([^']*)')/i);
  return stripTags(m?.[2] ?? m?.[3] ?? "");
}

export function fillMissingImageAlts(html: string, storyTitle: string): string {
  if (!html || !/<img\b/i.test(html)) return html;
  const fallback = storyTitle.trim() ? `صورة مرفقة بخبر: ${storyTitle.trim()}` : "صورة مرفقة بالخبر";

  // Images inside a <figure> take the figure's caption.
  const withFigures = html.replace(FIGURE, (figure) => {
    const cap = figure.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
    const captionText = cap ? stripTags(cap[1]) : "";
    if (!captionText) return figure;
    return figure.replace(IMG_TAG, (tag) => (hasUsableAlt(tag) ? tag : withAlt(tag, dataCaption(tag) || captionText)));
  });

  return withFigures.replace(IMG_TAG, (tag) => (hasUsableAlt(tag) ? tag : withAlt(tag, dataCaption(tag) || fallback)));
}
