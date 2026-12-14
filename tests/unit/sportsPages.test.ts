import { describe, expect, it } from "vitest";
import { linkLeaderMentions } from "@shared/leaderLinks";
import { SPORTS_CLUB_SLUGS, clubPath, leaguePageBySlug, resolveClubId, roundNumber, seasonLabel, clubLinkRules } from "../../shared/sportsPages";

describe("sportsPages slugs", () => {
  it("maps known clubs both ways and keeps numeric ids for others", () => {
    expect(clubPath(2932)).toBe("/sports/club/al-hilal");
    expect(resolveClubId("al-hilal")).toBe(2932);
    expect(resolveClubId("AL-NASSR")).toBe(2939);
    expect(clubPath(541)).toBe("/sports/club/541");
    expect(resolveClubId("541")).toBe(541);
    expect(resolveClubId("0")).toBeNull();
    expect(resolveClubId("drop table")).toBeNull();
  });
  it("has unique slugs and ids", () => {
    expect(new Set(SPORTS_CLUB_SLUGS.map((c) => c.slug)).size).toBe(SPORTS_CLUB_SLUGS.length);
    expect(new Set(SPORTS_CLUB_SLUGS.map((c) => c.id)).size).toBe(SPORTS_CLUB_SLUGS.length);
  });
  it("resolves league pages and helpers", () => {
    expect(leaguePageBySlug("roshn")?.comp).toBe("pro-league");
    expect(leaguePageBySlug("nope")).toBeNull();
    expect(seasonLabel(2026)).toBe("2026-27");
    expect(seasonLabel(2099)).toBe("2099-00");
    expect(roundNumber("الجولة 15")).toBe(15);
    expect(roundNumber("Regular Season - 9")).toBe(9);
    expect(roundNumber("نصف النهائي")).toBeNull();
  });
});

describe("clubLinkRules + linkLeaderMentions", () => {
  const run = (h: string, c: string | null = "sports") => linkLeaderMentions(h, clubLinkRules(h, c));

  it("links the first mention of Roshn clubs in a sports story", () => {
    const out = run("<p>مهاجم الأهلي يتصدر هدافي دوري روشن، أمام قائد النصر ومهاجم الخلود، والأهلي ثانيًا.</p>");
    expect(out).toContain('<a href="/sports/club/al-ahli" class="club-link">الأهلي</a> يتصدر');
    expect(out).toContain('<a href="/sports/club/al-nassr" class="club-link">النصر</a>');
    expect(out).toContain('<a href="/sports/club/al-kholood" class="club-link">الخلود</a>');
    expect(out.match(/al-ahli/g)).toHaveLength(1);
  });

  it("leaves other meanings and other categories alone", () => {
    expect(run("<p>الأهلي المصري يفوز على الزمالك.</p>")).not.toContain("<a ");
    expect(run("<p>الهلال الأحمر والاتحاد السعودي لكرة القدم في دوري روشن، وفاز الشباب.</p>")).not.toContain("<a ");
    expect(run("<p>مهاجم الأهلي في دوري روشن.</p>", "local")).not.toContain("<a ");
  });
});

describe("clubLinkRules across inline tags", () => {
  const run = (h: string) => linkLeaderMentions(h, clubLinkRules(h, "sports"));
  it("does not link a false reading split by formatting", () => {
    expect(run("<p>الهلال <strong>الأحمر</strong> يكرّم قائد الهلال في دوري روشن.</p>")).not.toContain("al-hilal");
  });
  it("links an ambiguous name after a cue word split by formatting", () => {
    expect(run("<p>مهاجم <strong>الشباب</strong> يتصدر دوري روشن.</p>")).toContain('<a href="/sports/club/al-shabab" class="club-link">الشباب</a>');
    expect(run("<p>فاز الشباب بلقب في دوري روشن.</p>")).not.toContain("al-shabab");
  });
});
