import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ executeWithStatementTimeout: vi.fn() }));
vi.mock("../../server/services/entityPagesService", () => ({ getEntityLinkRuleInputs: vi.fn(async () => []) }));

import { linkLeaderMentions } from "../../shared/leaderLinks";
import { buildEntityLinkRules, buildTagLinkRules } from "../../shared/entityPages";
import { excludeEntityNames } from "../../server/services/tagLinksService";

const iran = buildTagLinkRules([{ slug: "إيران", name: "إيران" }]);
const IRAN_HREF = `/keyword/${encodeURIComponent("إيران")}`;

describe("tag links in article body", () => {
  it("links the first mention of a curated tag to its keyword page", () => {
    const out = linkLeaderMentions("<p>أعلنت إيران اليوم، وقالت إيران لاحقًا</p>", [], iran);
    expect(out).toBe(`<p>أعلنت <a href="${IRAN_HREF}" class="keyword-link">إيران</a> اليوم، وقالت إيران لاحقًا</p>`);
  });

  it("keeps the shared cap: entities first, then tags fill what is left", () => {
    const entities = buildEntityLinkRules(["أ", "ب", "ج", "د", "ه"].map((x, i) => ({ slug: `e${i}`, phrases: [`كيان${x}`] })));
    const html = "<p>كيانأ كيانب كيانج كياند كيانه وإيران</p>";
    const out = linkLeaderMentions(html, entities, iran);
    expect(out.match(/class="entity-link"/g)).toHaveLength(5);
    expect(out).not.toContain("keyword-link");
    const fewer = linkLeaderMentions("<p>كيانأ وإيران</p>", entities, iran);
    expect(fewer).toContain('class="keyword-link"');
  });

  it("does not link a tag inside another body's name, a heading or an existing link", () => {
    const edu = buildTagLinkRules([{ slug: "التعليم", name: "التعليم" }]);
    expect(linkLeaderMentions("<p>أعلنت وزارة التعليم</p>", [], edu)).not.toContain("keyword-link");
    expect(linkLeaderMentions("<h2>إيران</h2><p><a href=\"/x\">إيران</a></p>", [], iran)).not.toContain("keyword-link");
  });

  it("skips short or numeric tag names", () => {
    expect(buildTagLinkRules([{ slug: "a", name: "مع" }, { slug: "b", name: "2026" }])).toHaveLength(0);
  });

  it("drops tags whose name already has an entity or leader page", () => {
    const out = excludeEntityNames(
      [{ slug: "neom", name: "نيوم" }, { slug: "iran", name: "إيران" }, { slug: "king", name: "خادم الحرمين الشريفين" }, { slug: "iran-2", name: "ايران" }],
      ["نيوم"],
    );
    expect(out).toEqual([{ slug: "iran", name: "إيران" }]);
  });
});

describe("tag links switch (2026-12-16)", () => {
  it("returns no tag rules without querying the database while switched off", async () => {
    const mod = await import("../../server/services/tagLinksService");
    expect(mod.TAG_LINKS_ENABLED).toBe(false);
    await expect(mod.getTagLinkRuleInputs()).resolves.toEqual([]);
  });
});
