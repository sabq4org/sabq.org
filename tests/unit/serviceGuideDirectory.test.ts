import { describe, expect, it } from "vitest";
import { presentGuide } from "@shared/servicePages/guides";
import {
  answerLinks, directoryCount, filterGroups, searchWords, linkKind, resultCount, topicTone, upcomingDates,
} from "@shared/servicePages/guideDirectory";
import type { MawaeedSeriesBlock } from "@shared/mawaeed/present";

const groups = presentGuide("guide")!.guide.groups;

describe("guide directory", () => {
  it("gives every topic its own tone", () => {
    const tones = groups.map((group) => topicTone(group));
    expect(new Set(tones).size).toBe(tones.length);
    expect(topicTone({ hub: { href: "/services/guide-citizen", label: "x" } })).toBe("citizen");
    expect(topicTone({ hub: undefined })).toBe("gov");
  });

  it("marks date pages and Mueen answers", () => {
    expect(linkKind({ href: "/services/citizen-account-date", label: "موعد صرف حساب المواطن" })).toBe("date");
    expect(linkKind({ href: "/services/citizen-contact-channels", label: "ما رقم حساب المواطن؟" })).toBe("answer");
    expect(linkKind({ href: "/services/visa-inquiry", label: "الاستعلام عن طلب تأشيرة" })).toBeNull();
  });

  it("counts distinct links", () => {
    const all = new Set(groups.flatMap((g) => g.links.map((l) => l.href)));
    expect(directoryCount(groups)).toBe(all.size);
  });

  it("filters with Arabic normalisation and keeps whole topics on a title match", () => {
    const hits = filterGroups(groups, "اعتراض");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((g) => g.matched && g.links.every((l) => l.label.includes("اعتراض")))).toBe(true);
    const topic = filterGroups(groups, "الاسكان");
    expect(topic).toHaveLength(1);
    expect(topic[0].links.length).toBe(groups.find((g) => g.title === "الإسكان")!.links.length);
    expect(filterGroups(groups, "كلمة لا توجد")).toEqual([]);
    expect(filterGroups(groups, "  ").every((g) => !g.matched)).toBe(true);
    expect(resultCount(hits)).toBe(hits.reduce((n, g) => n + g.links.length, 0));
  });

  it("answers a full question by its meaningful words", () => {
    expect(searchWords("متى ينزل حساب المواطن؟")).toEqual(["ينزل", "حساب", "المواطن"]);
    const hits = filterGroups(groups, "متى ينزل حساب المواطن؟");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].links.some((link) => link.href.includes("citizen"))).toBe(true);
    expect(filterGroups(groups, "كيف اعترض على الضمان")[0]?.links.length ?? 0).toBeGreaterThan(0);
    expect(filterGroups(groups, "زززز")).toEqual([]);
  });

  it("lists only question links as Mueen answers", () => {
    const list = answerLinks(groups, 4);
    expect(list.length).toBeLessThanOrEqual(4);
    expect(list.every((l) => linkKind(l) === "answer" && l.topic)).toBe(true);
  });

  it("orders upcoming dates and counts days in Riyadh", () => {
    const card = (startsOn: string, extra: Record<string, unknown> = {}) => ({
      startsOn, isPast: false, isOngoing: false, gregorianLabel: startsOn, certainty: "confirmed", title: "الإجازة", ...extra,
    });
    const series = [
      { slug: "citizen-account", kind: "citizen_account", title: "حساب المواطن", href: "/services/citizen-account-date", next: card("2027-01-10", { certainty: "expected" }) },
      { slug: "salaries", kind: "salary", title: "رواتب", href: "/services/government-salaries-date", next: card("2026-12-27") },
      { slug: "pensions", kind: "pension", title: "تقاعد", href: "/services/pensions-date", next: card("2026-12-01", { isPast: true }) },
      { slug: "school", kind: "school_holiday", title: "التقويم", href: "/services/school-calendar-date", next: null },
    ] as unknown as MawaeedSeriesBlock[];
    const out = upcomingDates(series, "2026-12-14");
    expect(out.map((d) => d.href)).toEqual(["/services/government-salaries-date", "/services/citizen-account-date"]);
    expect(out[0]).toMatchObject({ days: 13, certain: true, label: "رواتب الدولة" });
    expect(out[1]).toMatchObject({ days: 27, certain: false });
  });
});
