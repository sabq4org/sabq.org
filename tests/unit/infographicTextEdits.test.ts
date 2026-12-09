import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/objectStorage", () => ({ ObjectStorageService: class {} }));

import { applyTextEdits, svgEditableTexts, svgWithFonts, svgWithoutFonts } from "../../server/services/infographicStudio/textEdits";
import { stretchTitleLine } from "@shared/infographicKashida";

const fonts = { handicraftsBlack: "data:font/otf;base64,HC", plexSemiBold: "data:font/ttf;base64,P6", plexRegular: "data:font/ttf;base64,P4" };

const svg = `<svg viewBox="0 0 1080 1920"><style>@font-face{font-family:HC;src:url(${fonts.handicraftsBlack})}@font-face{font-family:Plex;src:url(${fonts.plexSemiBold})}@font-face{font-family:Plex;src:url(${fonts.plexRegular})}</style>
<text x="700" y="90" fill="#a14">تعداد 2026</text>
<text x="700" y="120" class="sabq-hl title">سكـــان المملـــكة</text>
<text class="t2"><tspan class="sabq-hl" x="700" y="180">بالأرقـــام</tspan></text>
<text x="300" y="400"><tspan x="300">35.3</tspan><tspan dy="20">مليون</tspan></text>
<text x="300" y="460">مليون نسمة</text>
<g id="sabq-ai-label"><text>صورة مولدة بالذكاء الاصطناعي</text></g></svg>`;

/** Minimal textContent of the <text> at a given y, as a browser computes it. */
class DOMParserLike {
  constructor(private readonly svg: string) {}
  textOf(y: string): string {
    const m = this.svg.match(new RegExp(`<text[^>]*y="${y}"[^>]*>([\\s\\S]*?)</text>`));
    return (m?.[1] ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  }
}

describe("infographic text edits", () => {
  it("lists editable texts without kashida, marks headline lines, skips the AI label", () => {
    expect(svgEditableTexts(svg)).toEqual([
      { text: "تعداد 2026", title: false },
      { text: "سكان المملكة", title: true },
      { text: "بالأرقام", title: true },
      { text: "35.3مليون", title: false },
      { text: "مليون نسمة", title: false },
    ]);
  });

  it("changes a headline line with house kashida and keeps its attributes", () => {
    const out = applyTextEdits(svg, [{ original: "سكان المملكة", text: "سكان السعودية", hidden: false }], true);
    expect(out).toContain(`<text x="700" y="120" class="sabq-hl title">${stretchTitleLine("سكان السعودية")}</text>`);
    expect(stretchTitleLine("سكان السعودية")).toContain("ـ");
  });

  it("drops kashida from every headline line when kashida is off, untouched texts stay as they were", () => {
    const out = applyTextEdits(svg, [], false);
    expect(out).toContain(">سكان المملكة</text>");
    expect(out).toContain('<tspan class="sabq-hl" x="700" y="180">بالأرقام</tspan>');
    expect(out).toContain('<text x="300" y="460">مليون نسمة</text>');
    expect(applyTextEdits(svg, [], true)).toBe(svg);
  });

  it("keeps the first tspan's position for a text spread over tspans, escapes input", () => {
    // `original` as the editor reads it with the DOM's textContent (adjacent tspans join without a space).
    const original = new DOMParserLike(svg).textOf("400");
    expect(original).toBe("35.3مليون");
    const out = applyTextEdits(svg, [{ original, text: "36 <b>مليون</b>", hidden: false }], true);
    expect(out).toContain('<text x="300" y="400"><tspan x="300">36 &lt;b&gt;مليون&lt;/b&gt;</tspan></text>');
  });

  it("hides an element by edit or when its text is emptied", () => {
    expect(applyTextEdits(svg, [{ original: "تعداد 2026", text: "تعداد 2026", hidden: true }], true)).toContain('<text visibility="hidden" x="700" y="90"');
    expect(applyTextEdits(svg, [{ original: "مليون نسمة", text: "", hidden: false }], true)).toContain('<text visibility="hidden" x="300" y="460">');
    expect(applyTextEdits(svg, [{ original: "x", text: "y", hidden: false }], true)).toContain("صورة مولدة بالذكاء الاصطناعي");
  });

  it("swaps the embedded fonts for tokens and back", () => {
    const small = svgWithoutFonts(svg, fonts);
    expect(small).not.toContain("base64,HC");
    expect(small).toContain("url(sabq-font:hc)");
    expect(svgWithFonts(small, fonts)).toBe(svg);
  });
});
