import { describe, expect, it } from "vitest";
import { articleGuides } from "@shared/servicePages/articleGuides";
import { SERVICE_PAGES } from "@shared/servicePages/catalog";
import { GUIDE_ENTRIES } from "@shared/servicePages/guideEntries";
import { guideSitemapEntries, guidesForDate, presentGuide } from "@shared/servicePages/guides";
import { renderGuideSemanticHtml } from "@shared/servicePages/semanticHtml";
import { salaryChanges } from "@shared/servicePages/paymentChanges";
import type { MawaeedCard } from "@shared/mawaeed/present";
import { CURRENT_SALARY_SOURCE_URL } from "@shared/mawaeed/publicEvidence";

describe("service guides", () => {
  it("connects every procedure, date and article with a unique canonical page", () => {
    const index = presentGuide("guide")!;
    const paths = index.guide.groups.flatMap((group) => group.links.map((link) => link.href));
    expect(index.guide.groups).toHaveLength(8);
    expect(paths.sort()).toEqual([...SERVICE_PAGES.map((page) => page.path), ...GUIDE_ENTRIES.map((item) => "/services/" + item.slug)].sort());
    const sitemap = guideSitemapEntries();
    expect(sitemap).toHaveLength(GUIDE_ENTRIES.length + index.guide.groups.length + 1);
    for (const page of SERVICE_PAGES) {
      expect(presentGuide(page.id)).toBeNull();
      expect(articleGuides(page.id).map((item) => item.href).sort()).toEqual(guidesForDate(page.id).map((item) => item.href).sort());
      for (const item of guidesForDate(page.id)) {
        expect(presentGuide(item.href.split("/").pop()!)?.links.some((link) => link.href === page.path)).toBe(true);
      }
    }
    for (const id of ["guide", ...GUIDE_ENTRIES.map((item) => item.slug)]) {
      const model = presentGuide(id)!;
      expect(model.canonical).toBe("https://sabq.org/services/" + id);
      expect(sitemap).toContainEqual({ loc: model.canonical, lastmod: model.dateModified });
      const html = renderGuideSemanticHtml(model);
      expect(html).toContain("<h1>" + model.h1 + "</h1>");
      expect(html).toContain("BreadcrumbList");
      expect(html).not.toContain('"Event"');
      for (const href of id === "guide" ? paths : model.guide.sources.map((source) => source.href)) {
        expect(html).toContain(href);
      }
    }
    expect(presentGuide("not-a-service")).toBeNull();
  });

  it("only labels evidenced weekend shifts, never estimates or other sources", () => {
    const card = { kind: "salary", startsOn: "2026-11-26", certainty: "confirmed", gregorianLabel: "الخميس 26 نوفمبر 2026",
      sourceTitle: "وزارة المالية", sourceUrl: CURRENT_SALARY_SOURCE_URL } as MawaeedCard;
    const rows = salaryChanges([card, { ...card, certainty: "expected" }, { ...card, kind: "pension" },
      { ...card, startsOn: "2026-12-27" }, { ...card, sourceUrl: "https://example.com/" }]);
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toContain("الجمعة");
    expect(rows[0].from).toContain("27 نوفمبر");
    expect(rows[0].to).toBe(card.gregorianLabel);
  });

  it("accepts dynamically supplied guide slugs without changing the template contract", () => {
    const dynamic = {
      slug: "dynamic-service-guide",
      group: "government" as const,
      title: "دليل خدمة ديناميكي",
      summary: "خطوات خدمة أضيفت من التخزين.",
      steps: ["افتح الجهة الرسمية.", "اتبع التعليمات."],
      sources: [{ label: "الجهة الرسمية", href: "https://example.gov.sa/service" }],
      reviewedAt: "2026-12-13",
    };
    const entries = [...GUIDE_ENTRIES, dynamic];
    const model = presentGuide(dynamic.slug, entries);
    expect(model?.h1).toBe(dynamic.title);
    expect(model?.guide.steps).toEqual(dynamic.steps);
    expect(guideSitemapEntries(entries)).toContainEqual({
      loc: "https://sabq.org/services/dynamic-service-guide",
      lastmod: dynamic.reviewedAt,
    });
  });
});

describe("topic guides", () => {
  it("exposes each topic once in the index and sitemap and links back from every service", () => {
    const index = presentGuide("guide")!;
    const sitemap = guideSitemapEntries();
    expect(new Set(sitemap.map(item => item.loc)).size).toBe(sitemap.length);
    for (const group of index.guide.groups) {
      const path = group.hub!.href;
      const hub = presentGuide(path.slice("/services/".length))!;
      expect(hub.guide.hub).toBe(true);
      expect(hub.guide.faq?.length).toBeGreaterThan(1);
      expect(sitemap).toContainEqual({ loc: hub.canonical, lastmod: hub.dateModified });
      expect(renderGuideSemanticHtml(index)).toContain(path);
      for (const item of group.links.filter(l => !l.href.endsWith("-date"))) {
        expect(presentGuide(item.href.slice(10))?.links).toContainEqual(group.hub);
      }
    }
    expect(presentGuide("guide-unknown")).toBeNull();
  });

  it("uses the current bank-first advice for missing transfers and the handbook for other actions", () => {
    const model = presentGuide("guide-citizen")!;
    expect(model.guide.cases).toHaveLength(4);
    const html = renderGuideSemanticHtml(model);
    for (const [i, page] of [44, 51, null, 54].entries()) {
      const item = model.guide.cases![i];
      if (page === null) {
        expect(item.steps[0]).toContain("راجع البنك أولًا");
        expect(item.steps[1]).toContain("صوتك مسموع");
        expect(item.links[0].href).toBe("https://portal.ca.gov.sa/#/landing/unregistered-ticket/create");
        expect(html).toContain("https://x.com/Citizen_care/status/2131984830195724414");
      } else {
        expect(item.links.some(link => link.href.endsWith("#page=" + page))).toBe(true);
      }
      expect(html).toContain(item.label);
    }
    const iban = model.guide.faq!.find(row => row.question.includes("الآيبان"))!;
    expect(iban.answer).toContain("في ردّ 10 ديسمبر 2026");
    expect(iban.answer).toContain("في تلك الحالة فقط");
    expect(iban.answer).toContain("رسالة نصية");
    expect(iban.links).toHaveLength(2);
    for (const item of model.guide.faq!) expect(html).toContain(item.answer);
  });

  it("reflects published additions and revisions without duplicating pages or trusting markup", () => {
    const addition = { ...GUIDE_ENTRIES[1], slug: "added", title: "سؤال جديد؟", summary: "جواب <جديد>", reviewedAt: "2026-12-15" };
    const model = presentGuide("guide-citizen", [...GUIDE_ENTRIES, addition])!;
    expect(model.dateModified).toBe(addition.reviewedAt);
    const item = model.guide.faq!.find(row => row.question === addition.title)!;
    expect(item.answer).toBe(addition.summary);
    expect(item.links[0].href).toBe("/services/added");
    expect(renderGuideSemanticHtml(model)).toContain("&lt;جديد&gt;");
  });

  it("ties the social security deadline to its own ministry source and current text", () => {
    const model = presentGuide("guide-security")!;
    const deadline = model.guide.faq!.find(row => row.question.includes("مهلة الاعتراض"))!;
    expect(deadline.answer).toContain("30 يومًا");
    expect(deadline.links[0].href).toContain("www.hrsd.gov.sa/media-center/news/");
    const updated = GUIDE_ENTRIES.map(entry => entry.slug === "social-security-objection"
      ? { ...entry, followUp: undefined } : entry);
    expect(presentGuide("guide-security", updated)?.guide.faq).not.toContainEqual(deadline);
  });

  it("keeps detail FAQs to closely related other procedures", () => {
    const model = presentGuide("citizen-account-objection")!;
    expect(model.guide.faq!.length).toBeLessThanOrEqual(3);
    expect(model.guide.faq!.every((item) => !item.answer.includes("رفع اعتراض إلكتروني"))).toBe(true);
    expect(model.guide.faq!.some((item) => item.question.includes("أهليتي"))).toBe(true);
    expect(model.guide.faq!.some((item) => item.question.includes("الدفعات السابقة"))).toBe(false);
  });
});
