import { describe, expect, it } from "vitest";
import { buildEntityDashboard, missingLabel, referrerIsArticle, trendPercent, type EntityDashboardInput } from "../../shared/entityDashboard";

const entity = (over: Partial<EntityDashboardInput>): EntityDashboardInput => ({
  slug: "x",
  name: "س",
  kind: "person",
  role: null,
  region: null,
  regionName: null,
  imageUrl: "/a.jpg",
  hasLead: true,
  news: 1,
  ...over,
});

describe("entity dashboard", () => {
  const base = {
    days: 7 as const,
    leaderNews: { "king-salman": 10, "crown-prince": 8 },
    daily: [],
    total7: 0,
    total30: 0,
    prev30: 0,
  };

  it("adds the two leader rows and sorts by views", () => {
    const d = buildEntityDashboard({
      ...base,
      entities: [entity({ slug: "riyadh", name: "الرياض", kind: "city" }), entity({ slug: "aramco", name: "أرامكو", kind: "body", hasLead: false })],
      views: { riyadh: { views: 50, prev: 25, fromArticles: 30 }, "king-salman": { views: 80, prev: 0, fromArticles: 40 } },
    });
    expect(d.rows.map((r) => r.slug)).toEqual(["king-salman", "riyadh", "crown-prince", "aramco"]);
    expect(d.rows[0].kind).toBe("leaders");
    expect(d.rows[1]).toMatchObject({ kind: "place", kindLabel: "مدينة", trend: 100 });
    expect(d.rows[0].trend).toBeNull();
    expect(d.summary.kindCounts).toEqual({ leaders: 2, person: 0, place: 1, body: 1 });
    expect(d.summary.fromArticles).toBe(70);
    expect(d.summary.fromArticlesShare).toBe(54);
    expect(d.summary.missingLead).toBe(1);
  });

  it("todo lists only visited pages with gaps", () => {
    const d = buildEntityDashboard({
      ...base,
      entities: [
        entity({ slug: "a", name: "أ", imageUrl: null }),
        entity({ slug: "b", name: "ب", hasLead: false, imageUrl: null }),
        entity({ slug: "c", name: "ج", hasLead: false }),
      ],
      views: { a: { views: 5, prev: 0, fromArticles: 0 }, b: { views: 9, prev: 0, fromArticles: 0 } },
    });
    expect(d.todo).toEqual([
      { slug: "b", name: "ب", missing: "بلا نبذة ولا صورة", views: 9 },
      { slug: "a", name: "أ", missing: "بلا صورة", views: 5 },
    ]);
  });

  it("helpers", () => {
    expect(trendPercent(12, 10)).toBe(20);
    expect(trendPercent(5, 0)).toBeNull();
    expect(missingLabel({ missingLead: true, missingPhoto: false })).toBe("بلا نبذة");
    expect(referrerIsArticle("https://sabq.org/article/abc")).toBe(true);
    expect(referrerIsArticle("https://sabq.org/opinion/abc")).toBe(true);
    expect(referrerIsArticle("https://sabq.org/entities")).toBe(false);
    expect(referrerIsArticle("https://evil.com/article/x")).toBe(false);
    expect(referrerIsArticle("")).toBe(false);
  });
});
