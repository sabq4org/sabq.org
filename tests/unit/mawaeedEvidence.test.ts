import { describe, expect, it } from "vitest";
import { CURRENT_SALARY_SOURCE_URL, LEGACY_SALARY_SOURCE_URL } from "@shared/mawaeed/publicEvidence";
import { presentMawaeed } from "@shared/mawaeed/present";
import { buildServiceCalendar } from "@shared/servicePages/calendar";
import { presentServicePage } from "@shared/servicePages/present";
import type { OccurrenceRecord, SeriesRecord } from "@shared/mawaeed/model";

const BEFORE_NEW_YEAR = new Date("2026-12-13T12:00:00+03:00");
const AFTER_NEW_YEAR = new Date("2027-01-02T12:00:00+03:00");

function series(partial: Partial<SeriesRecord> & Pick<SeriesRecord, "id" | "slug" | "kind">): SeriesRecord {
  return {
    titleAr: partial.slug,
    summaryAr: "ملخص",
    sortOrder: 1,
    published: true,
    contentUpdatedAt: "2026-11-30T20:43:35.472Z",
    ...partial,
  };
}

function row(partial: Partial<OccurrenceRecord> & Pick<OccurrenceRecord, "id" | "seriesId" | "startsOn" | "titleAr">): OccurrenceRecord {
  return {
    endsOn: null,
    sourceUrl: "https://example.sa/source",
    sourceTitle: "جهة رسمية",
    certainty: "confirmed",
    status: "scheduled",
    published: true,
    regionGroup: "all",
    hijriLabel: null,
    publicNote: null,
    ruleNote: null,
    ...partial,
  };
}

function viewFor(seriesRow: SeriesRecord, occurrence: OccurrenceRecord, now = BEFORE_NEW_YEAR) {
  const result = presentMawaeed({ pageSlug: seriesRow.slug, now, series: [seriesRow], occurrences: [occurrence] });
  if (result.notFound) throw new Error("expected public view");
  return result.view;
}

describe("public mawaeed evidence guards", () => {
  it("repairs the broken 2026 salary source for every public consumer", () => {
    const salary = series({ id: "salary", slug: "salaries", kind: "salary", titleAr: "رواتب موظفي الدولة" });
    const view = viewFor(salary, row({ id: "jan", seriesId: "salary", titleAr: "رواتب يناير 2027", startsOn: "2027-01-27", sourceUrl: LEGACY_SALARY_SOURCE_URL }));
    const card = view.series[0].next;
    expect(card?.sourceUrl).toBe(CURRENT_SALARY_SOURCE_URL);
    const service = presentServicePage("government-salaries-date", view);
    expect(service?.next?.sourceUrl).toBe(CURRENT_SALARY_SOURCE_URL);
    expect(buildServiceCalendar(service!)).toContain("STATUS:TENTATIVE");
  });

  it("keeps a stale 2026 salary source expected, including after New Year", () => {
    const salary = series({ id: "salary", slug: "salaries", kind: "salary", titleAr: "رواتب موظفي الدولة" });
    const occurrence = row({ id: "jan", seriesId: "salary", titleAr: "رواتب يناير 2027", startsOn: "2027-01-27", sourceUrl: LEGACY_SALARY_SOURCE_URL });
    expect(viewFor(salary, occurrence).series[0].next?.certainty).toBe("expected");
    expect(viewFor(salary, occurrence, AFTER_NEW_YEAR).series[0].next?.certainty).toBe("expected");
  });

  it("downgrades only the known 2026-evidence Jan 1 pension and social rows", () => {
    for (const kind of ["pension", "social_security"] as const) {
      const serviceSlug = kind === "pension" ? "pensions" : "social-security";
      const serviceId = kind === "pension" ? "pensions-date" : "social-security-date";
      const rowWithOldEvidence = row({
        id: kind,
        seriesId: kind,
        titleAr: "معاش يناير 2027",
        startsOn: "2027-01-01",
        sourceUrl: kind === "pension"
          ? "https://x.com/GosiCare/status/2086848891798827379"
          : encodeURI("https://www.hrsd.gov.sa/media-center/news/معايير\u00a0وخطوات-للأهلية"),
        sourceTitle: `الجهة — جدول 2026`,
      });
      expect(viewFor(series({ id: kind, slug: serviceSlug, kind }), rowWithOldEvidence).series[0].next?.certainty).toBe("expected");

      const rowWithFutureEvidence = { ...rowWithOldEvidence, sourceUrl: "https://official.example/2027-schedule", sourceTitle: "الجهة — جدول 2027" };
      const futureView = viewFor(series({ id: kind, slug: serviceSlug, kind }), rowWithFutureEvidence);
      expect(futureView.series[0].next?.certainty).toBe("confirmed");
      expect(presentServicePage(serviceId, futureView)?.next?.certainty).toBe("confirmed");
    }
  });

  it("keeps the FAQ's March 2027 citizen-account date expected until a source names 2027", () => {
    const citizen = series({ id: "citizen", slug: "citizen-account", kind: "citizen_account", titleAr: "حساب المواطن" });
    const calculated = row({
      id: "march",
      seriesId: "citizen",
      titleAr: "الدفعة 112 (مارس 2027)",
      startsOn: "2027-03-10",
      sourceUrl: "https://x.com/citizenaccount/status/2097792187396157787",
      sourceTitle: "برنامج حساب المواطن — الحساب الرسمي في X",
    });
    const calculatedView = viewFor(citizen, calculated);
    expect(calculatedView.series[0].next?.certainty).toBe("expected");
    expect(calculatedView.faq[0].answer).toContain("متوقع");

    const confirmed = { ...calculated, sourceUrl: "https://ca.gov.sa/announcements/march", sourceTitle: "إعلان دفعة مارس" };
    expect(viewFor(citizen, confirmed).series[0].next?.certainty).toBe("confirmed");
  });

  it("does not call an expected past payment paid", () => {
    const salary = series({ id: "salary", slug: "salaries", kind: "salary", titleAr: "رواتب موظفي الدولة" });
    const view = viewFor(
      salary,
      row({ id: "jan", seriesId: "salary", titleAr: "رواتب يناير 2027", startsOn: "2027-01-01", sourceUrl: LEGACY_SALARY_SOURCE_URL }),
      AFTER_NEW_YEAR,
    );
    const onDay = viewFor(salary, row({ id: "jan", seriesId: "salary", titleAr: "رواتب يناير 2027",
      startsOn: "2027-01-01", sourceUrl: LEGACY_SALARY_SOURCE_URL }), new Date("2027-01-01T03:00:00Z"));
    expect(onDay.series[0].next?.countdownText).toBe("الموعد المتوقع اليوم");
    expect(view.series[0].previous?.certainty).toBe("expected");
    expect(view.series[0].previous?.pastLabel).toBe("انقضى الموعد المتوقع");
    expect(view.series[0].previous?.pastLabel).not.toBe("صُرفت");
  });

  it("publishes the verified citizen-account phone in both FAQ consumers", () => {
    const citizen = series({ id: "citizen", slug: "citizen-account", kind: "citizen_account", titleAr: "حساب المواطن" });
    const view = viewFor(citizen, row({ id: "next", seriesId: "citizen", titleAr: "دفعة يناير", startsOn: "2027-01-10", certainty: "expected" }));
    const faq = view.faq.find((item) => item.question === "ما رقم التواصل مع حساب المواطن؟");
    expect(faq?.answer).toContain("19912");
    expect(faq?.inSchema).toBe(true);
    expect(presentServicePage("citizen-account-date", view)?.faq.find((item) => item.question === faq?.question)?.answer).toContain("19912");
  });
});
