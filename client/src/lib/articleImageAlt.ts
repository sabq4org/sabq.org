/**
 * Images inside the article body often reach readers with no alt text, so
 * screen readers read the image URL. At render time (the stored HTML is not
 * changed) give each such image the best text we have: its own
 * data-caption, the figcaption of its figure, or a generic line naming the
 * story.
 *
 * The HTML is parsed into an inert <template> and changed with
 * setAttribute, never rewritten with regex: a regex that stops at a ">"
 * inside a quoted attribute could turn sanitized text back into live markup.
 */
function cleanText(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

export function fillMissingImageAlts(html: string, storyTitle: string): string {
  if (!html || !/<img\b/i.test(html) || typeof document === "undefined") return html;
  const title = cleanText(storyTitle);
  const fallback = title ? `صورة مرفقة بخبر: ${title}` : "صورة مرفقة بالخبر";

  const template = document.createElement("template");
  template.innerHTML = html;
  let changed = false;
  for (const img of Array.from(template.content.querySelectorAll("img"))) {
    if (cleanText(img.getAttribute("alt"))) continue;
    const caption =
      cleanText(img.getAttribute("data-caption")) ||
      cleanText(img.closest("figure")?.querySelector("figcaption")?.textContent) ||
      fallback;
    img.setAttribute("alt", caption.slice(0, 250));
    changed = true;
  }
  return changed ? template.innerHTML : html;
}
