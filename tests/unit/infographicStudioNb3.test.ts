import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/ai/gateway/usageLogger", () => ({ logUsage: vi.fn() }));
vi.mock("../../server/ai/gateway", () => ({ aiGateway: { complete: vi.fn() } }));

import {
  composeSabqSvg,
  nb3CanvasProblems,
  nb3CostUsd,
  nb3Prompt,
  sanitizeModelSvg,
  svgVisibleText,
} from "../../server/services/infographicStudio/nanoBanana3";
import { numbersFromStory, type InfographicBrief } from "../../server/services/infographicStudio/brief";

const brief = {
  mode: "figures",
  headline: "سكان المملكة بالأرقام",
  kicker: "",
  titleLines: ["سكان المملكة", "بالأرقام"],
  hero: { value: "35.3", unit: "مليون نسمة", caption: "إجمالي السكان" },
  figures: [{ value: "63%", label: "دون 30 عامًا" }],
  points: [],
  sourceLine: "المصدر: الهيئة العامة للإحصاء",
  metaphor: "a rising crowd",
} as unknown as InfographicBrief;

const assets = {
  logoColorSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><path id="logo-path" d="M0 0h10v10z"/></svg>',
  fonts: { handicraftsBlack: "data:font/otf;base64,AA", plexSemiBold: "data:font/ttf;base64,AA", plexRegular: "data:font/ttf;base64,AA" },
};

const model = `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="768" height="1365" viewBox="0 0 768 1365">
<script>alert(1)</script><style>@import url('https://fonts.googleapis.com/x');</style>
<image href="data:image/png;base64,AAAA" width="10" height="10"/><image href="https://evil.example/x.png"/>
<text x="700" y="120" class="title" onclick="x()">سكان المملكة</text>
<text x="700" y="180"><tspan>بالأرقام</tspan></text>
<text x="300" y="400">35.3</text><text>مليون نسمة</text></svg>`;

describe("Nano Banana 3 creative infographic", () => {
  it("strips scripts, handlers, remote refs and @import but keeps embedded art", () => {
    const s = sanitizeModelSvg(model);
    expect(s).not.toMatch(/<script|onclick|evil\.example|@import/);
    expect(s).toContain('href="data:image/png;base64,AAAA"');
  });

  it("puts the headline in the house font with kashida, adds logo, label and fonts", () => {
    const { svg, missingTitle } = composeSabqSvg(model, brief, "vertical", assets);
    expect(missingTitle).toEqual([]);
    expect(svg).toMatch(/class="sabq-hl title"[^>]*>سكـــان المملـــكة</);
    expect(svg).toMatch(/<tspan class="sabq-hl">بالأرقـــام<\/tspan>/);
    expect(svg).toContain('id="logo-path"');
    expect(svg).toContain("صورة مولدة بالذكاء الاصطناعي");
    expect(svg).toContain("font-family:HC");
    expect(svg).toMatch(/^<svg width="100%" height="100%" preserveAspectRatio="xMidYMid slice"/);
    // Logo sits in the model's coordinates: 56px on a 1080 canvas → 768/1080 scale.
    expect(svg).toMatch(/id="sabq-logo" x="39\.8/);
  });

  it("finds a headline line split over several tspans and keeps the first tspan's position", () => {
    const split = model.replace('<text x="700" y="120" class="title" onclick="x()">سكان المملكة</text>', '<text class="title"><tspan x="700" y="120">سكان</tspan> <tspan fill="#0ea5e9">المملكة</tspan></text>');
    const { svg, missingTitle } = composeSabqSvg(split, brief, "vertical", assets);
    expect(missingTitle).toEqual([]);
    expect(svg).toMatch(/<text class="sabq-hl title"><tspan x="700" y="120">سكـــان المملـــكة<\/tspan><\/text>/);
  });

  it("reports a headline line that is not live text", () => {
    const { missingTitle } = composeSabqSvg(model.replace("بالأرقام", "أرقام"), brief, "vertical", assets);
    expect(missingTitle).toEqual(["بالأرقام"]);
  });

  it("refuses numbers and Latin words that are not in the story", () => {
    const story = "بلغ عدد السكان 35.3 مليون نسمة، و63% دون 30 عامًا.";
    const ok = nb3CanvasProblems({ text: "35.3\nمليون نسمة\n63%", fontsLoaded: true }, [], numbersFromStory(story));
    expect(ok).toEqual([]);
    const bad = nb3CanvasProblems({ text: "تعداد 2026\nSTYLE", fontsLoaded: true }, [], numbersFromStory(story));
    expect(bad.join(" ")).toMatch(/2026/);
    expect(bad.join(" ")).toMatch(/STYLE/);
  });

  it("extracts visible text per <text> element", () => {
    expect(svgVisibleText(model).split("\n")).toEqual(["سكان المملكة", "بالأرقام", "35.3", "مليون نسمة"]);
  });

  it("asks for the exact texts, an empty logo corner and varied text colours", () => {
    const p = nb3Prompt(brief, "wide");
    expect(p).toContain("«سكان المملكة» then «بالأرقام»");
    expect(p).toContain("top-left corner");
    expect(p).toMatch(/different, harmonious colours/);
    expect(p).not.toContain("63%");
  });

  it("prices one 1K image plus thinking", () => {
    expect(nb3CostUsd({ total_input_tokens: 400, total_output_tokens: 2000, total_thought_tokens: 10000 })).toBeCloseTo(0.1158, 4);
  });
});
