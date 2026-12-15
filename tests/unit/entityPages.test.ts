import { describe, expect, it } from "vitest";
import { buildEntityLinkRules, readEntityPageMeta, titleMatchesEntity, entityPath } from "../../shared/entityPages";
import { linkLeaderMentions, MAX_ENTITY_LINKS_PER_ARTICLE } from "../../shared/leaderLinks";

const rules = buildEntityLinkRules([
  { slug: "تركي-بن-طلال", phrases: ["تركي بن طلال", "أمير منطقة عسير", "أمير عسير"] },
  { slug: "منطقة-عسير", phrases: ["منطقة عسير"] },
  { slug: "أبها", phrases: ["أبها"], skipWords: ["دوري", "مواجهة", "الجولة"] },
  { slug: "سعود-بن-نايف", phrases: ["سعود بن نايف بن عبدالعزيز", "سعود بن نايف"] },
]);
const href = (slug: string) => `href="${entityPath(slug)}"`;

describe("readEntityPageMeta", () => {
  it("accepts a valid page and rejects entities without one", () => {
    expect(readEntityPageMeta({ page: { kind: "city", role: "مقر إمارة منطقة عسير" } })?.kind).toBe("city");
    expect(readEntityPageMeta({ position: "x" })).toBeNull();
    expect(readEntityPageMeta({ page: { kind: "planet" } })).toBeNull();
    expect(readEntityPageMeta(null)).toBeNull();
  });
});

describe("titleMatchesEntity", () => {
  it("matches a term and honours excluded words", () => {
    expect(titleMatchesEntity("صندوق الاستثمارات العامة يستحوذ على 25%", ["صندوق الاستثمارات العامة"])).toBe(true);
    expect(titleMatchesEntity("التعادل يحسم مواجهة نيوم والتعاون", ["نيوم"], ["مواجهة", "دوري"])).toBe(false);
    expect(titleMatchesEntity("نيوم تطلق مرحلة جديدة", ["نيوم"], ["مواجهة"])).toBe(true);
  });
  it("treats عبدالعزيز and عبد العزيز and hamza forms alike", () => {
    expect(titleMatchesEntity("الأمير سعود بن نايف بن عبد العزيز يرأس", ["سعود بن نايف بن عبدالعزيز"])).toBe(true);
    expect(titleMatchesEntity("امير عسير يدشن", ["أمير عسير"])).toBe(true);
  });
});

describe("linkLeaderMentions with entity rules", () => {
  it("links the first mention of each entity only", () => {
    const out = linkLeaderMentions("<p>دشّن أمير منطقة عسير مشروعًا في أبها، ثم زار أبها مرة أخرى.</p>", rules);
    expect(out).toContain(`<a ${href("تركي-بن-طلال")} class="entity-link">أمير منطقة عسير</a>`);
    expect(out.match(new RegExp(href("أبها"), "g"))?.length).toBe(1);
  });

  it("prefers the longer person phrase over the region inside it", () => {
    const out = linkLeaderMentions("<p>رعى أمير منطقة عسير الحفل.</p>", rules);
    expect(out).toContain(href("تركي-بن-طلال"));
    expect(out).not.toContain(href("منطقة-عسير"));
  });

  it("skips a mention near a skip word (club, not city)", () => {
    const out = linkLeaderMentions("<p>التعادل يحسم مواجهة أبها والرياض في دوري روشن.</p>", rules);
    expect(out).not.toContain(href("أبها"));
  });

  it("does not link an institution name like «نادي أبها»", () => {
    expect(linkLeaderMentions("<p>فاز نادي أبها أمس.</p>", rules)).not.toContain(href("أبها"));
  });

  it("matches عبد العزيز with a space", () => {
    expect(linkLeaderMentions("<p>استقبل الأمير سعود بن نايف بن عبد العزيز الوفد.</p>", rules)).toContain(href("سعود-بن-نايف"));
  });

  it("never links inside headings, existing links or quotes", () => {
    const html = "<h2>أبها</h2><p><a href=\"/x\">أبها</a></p><blockquote>أبها</blockquote>";
    expect(linkLeaderMentions(html, rules)).toBe(html);
  });

  it("keeps the leader links and adds entity links after them", () => {
    const out = linkLeaderMentions("<p>هنأ خادم الحرمين الشريفين أمير منطقة عسير.</p>", rules);
    expect(out).toContain('href="/leaders/king-salman" class="leader-link"');
    expect(out).toContain(href("تركي-بن-طلال"));
  });

  it(`caps entity links at ${MAX_ENTITY_LINKS_PER_ARTICLE} per article`, () => {
    const many = buildEntityLinkRules(Array.from({ length: 8 }, (_, i) => ({ slug: `e${i}`, phrases: [`كيان${"ابتثجحخد"[i]}`] })));
    const text = "<p>" + Array.from({ length: 8 }, (_, i) => `ذُكر كيان${"ابتثجحخد"[i]} هنا.`).join(" ") + "</p>";
    const out = linkLeaderMentions(text, many);
    expect(out.match(/class="entity-link"/g)?.length).toBe(MAX_ENTITY_LINKS_PER_ARTICLE);
  });

  it("does not link a deputy emir's title to the emir", () => {
    const out = linkLeaderMentions("<p>استقبل نائب أمير منطقة عسير الوفد.</p>", rules);
    expect(out).not.toContain(href("تركي-بن-طلال"));
    expect(out).toContain(href("منطقة-عسير"));
  });

  it("does not link a deputy title split by a formatting tag", () => {
    const out = linkLeaderMentions("<p>استقبل نائب <strong>أمير منطقة عسير</strong> الوفد.</p>", rules);
    expect(out).not.toContain(href("تركي-بن-طلال"));
  });

  it("does not link a name glued to a preposition", () => {
    expect(linkLeaderMentions("<p>وصل وفد لأبها اليوم.</p>", rules)).not.toContain(href("أبها"));
  });

  it("links a name after the conjunction و and after «مدينة»", () => {
    const out = linkLeaderMentions("<p>زار الوفد مدينة أبها ومنطقة عسير.</p>", rules);
    expect(out).toContain(`<a ${href("أبها")} class="entity-link">أبها</a>`);
    expect(out).toContain(`و<a ${href("منطقة-عسير")} class="entity-link">منطقة عسير</a>`);
  });

  it("leaves leader-only behaviour unchanged without rules", () => {
    const html = "<p>استقبل ولي العهد الأمير محمد بن سلمان الضيوف.</p>";
    expect(linkLeaderMentions(html)).toContain('href="/leaders/crown-prince"');
  });
});

describe("foreign-country guard on entity links", () => {
  const mofa = buildEntityLinkRules([{ slug: "وزارة-الخارجية", phrases: ["وزارة الخارجية"] }]);
  const link = href("وزارة-الخارجية");

  it("does not link a foreign ministry whose name extends the Saudi one", () => {
    expect(linkLeaderMentions("<p>أعلنت وزارة الخارجية والهجرة المصرية اليوم.</p>", mofa)).not.toContain(link);
    expect(linkLeaderMentions("<p>قالت وزارة الخارجية والهجرة وشؤون المصريين بالخارج إن…</p>", mofa)).not.toContain(link);
    expect(linkLeaderMentions("<p>ذكرت وزارة الخارجية الأمريكية في بيان.</p>", mofa)).not.toContain(link);
    expect(linkLeaderMentions("<p>نفت وزارة الخارجية الإيرانية ذلك.</p>", mofa)).not.toContain(link);
  });

  it("links a later Saudi mention in the same story", () => {
    const out = linkLeaderMentions("<p>ردت وزارة الخارجية الأمريكية، ثم رحبت وزارة الخارجية بالبيان.</p>", mofa);
    expect(out).toContain(`${link} class="entity-link">وزارة الخارجية</a> بالبيان`);
  });

  it("keeps linking when a foreign adjective belongs to another word", () => {
    expect(linkLeaderMentions("<p>أدانت وزارة الخارجية الهجوم الإيراني.</p>", mofa)).toContain(link);
    expect(linkLeaderMentions("<p>أكدت وزارة الخارجية والجهات المعنية.</p>", mofa)).toContain(link);
    expect(linkLeaderMentions("<p>بيان وزارة الخارجية السعودية.</p>", mofa)).toContain(link);
  });
});
