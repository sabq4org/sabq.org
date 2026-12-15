import { describe, expect, it } from "vitest";
import {
  buildUrTranslationPrompt,
  hasUrduLetters,
  parseUrTranslation,
  UR_TRANSLATION_SYSTEM,
  urCategorySlugCandidates,
  urduTitleSlug,
} from "@shared/urTranslation";
import {
  DEFAULT_EN_AUTO_TRANSLATE_SETTINGS,
  enAutoTranslateSettingsSchema,
} from "@shared/enAutoTranslate";

const URDU_TITLE = "سعودی عرب نے پاکستانی آرمی چیف کو شاہ عبدالعزیز کا اعلیٰ اعزاز عطا کیا";

describe("Urdu translation prompt", () => {
  it("asks for newsroom Urdu, not literal translation, and keeps HTML", () => {
    expect(UR_TRANSLATION_SYSTEM).toMatch(/not word-for-word/);
    expect(UR_TRANSLATION_SYSTEM).toMatch(/Keep the HTML tags/);
    expect(UR_TRANSLATION_SYSTEM).toMatch(/Western digits/);
  });

  it("includes only the fields the story has", () => {
    const prompt = buildUrTranslationPrompt({ title: "عنوان", content: "<p>متن</p>", subtitle: null, excerpt: "موجز" });
    expect(prompt).toContain("Arabic title: عنوان");
    expect(prompt).toContain("Arabic excerpt: موجز");
    expect(prompt).not.toContain("subtitle");
    expect(prompt.endsWith("<p>متن</p>")).toBe(true);
  });
});

describe("parseUrTranslation", () => {
  it("reads a fenced JSON answer and cleans optional fields", () => {
    const raw = "```json\n" + JSON.stringify({
      title: URDU_TITLE,
      subtitle: "null",
      content: "<p>ریاض میں ملاقات ہوئی۔</p>",
      excerpt: "  خلاصہ  ",
      seoKeywords: ["سعودی عرب", "", 5, "پاکستان"],
    }) + "\n```";
    const out = parseUrTranslation(raw);
    expect(out.title).toBe(URDU_TITLE);
    expect(out.subtitle).toBeNull();
    expect(out.excerpt).toBe("خلاصہ");
    expect(out.seoKeywords).toEqual(["سعودی عرب", "پاکستان"]);
  });

  it("rejects an answer that is still Arabic", () => {
    const raw = JSON.stringify({ title: "ولي العهد يستقبل رئيس الوزراء", content: "<p>نص</p>" });
    expect(() => parseUrTranslation(raw)).toThrow(/not Urdu/);
  });

  it("rejects a missing body", () => {
    expect(() => parseUrTranslation(JSON.stringify({ title: URDU_TITLE, content: " " }))).toThrow();
  });
});

describe("Urdu helpers", () => {
  it("tells Urdu from Arabic", () => {
    expect(hasUrduLetters(URDU_TITLE)).toBe(true);
    expect(hasUrduLetters("مجلس الوزراء يوافق على النظام")).toBe(false);
  });

  it("builds a slug like the existing Urdu stories", () => {
    expect(urduTitleSlug("سعودی عرب، پاکستان: نیا معاہدہ!")).toBe("سعودی-عرب-پاکستان-نیا-معاہدہ");
    const long = urduTitleSlug(`${URDU_TITLE} ${URDU_TITLE}`, 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("-")).toBe(false);
  });
});

describe("Urdu category mapping", () => {
  it("keeps exact source slugs ahead of business aliases", () => {
    expect(urCategorySlugCandidates({ englishSlug: "business", slug: "business" }))
      .toEqual(["business", "economy"]);
  });

  it("falls back from the Arabic saudia slug to the Urdu saudi section", () => {
    expect(urCategorySlugCandidates({ englishSlug: "saudia", slug: "local" }))
      .toEqual(["saudia", "local", "saudi"]);
  });

  it("preserves direct assignments for sections without an alias", () => {
    expect(urCategorySlugCandidates({ englishSlug: "world", slug: "world" }))
      .toEqual(["world"]);
    expect(urCategorySlugCandidates({ englishSlug: "tourism", slug: "tourism" }))
      .toEqual(["tourism"]);
    expect(urCategorySlugCandidates({ englishSlug: "regions", slug: "regions" }))
      .toEqual(["regions"]);
  });
});

describe("auto-translate settings", () => {
  it("turns the Urdu leg on by default, including for rows saved before it existed", () => {
    expect(DEFAULT_EN_AUTO_TRANSLATE_SETTINGS.urduEnabled).toBe(true);
    const { urduEnabled: _omit, ...legacy } = DEFAULT_EN_AUTO_TRANSLATE_SETTINGS;
    expect(enAutoTranslateSettingsSchema.parse(legacy).urduEnabled).toBe(true);
    expect(enAutoTranslateSettingsSchema.parse({ ...legacy, urduEnabled: false }).urduEnabled).toBe(false);
  });
});
