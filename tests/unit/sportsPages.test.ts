import { describe, expect, it } from "vitest";
import { SPORTS_CLUB_SLUGS, clubPath, leaguePageBySlug, resolveClubId, roundNumber, seasonLabel } from "../../shared/sportsPages";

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
