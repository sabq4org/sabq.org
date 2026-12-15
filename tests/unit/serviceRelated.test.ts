import { describe, expect, it } from "vitest";
import {
  relatedArticlesFromSearch,
  relatedArticlesFromKeyword,
} from "@shared/servicePages/related";
import {
  relatedQueryForService,
  relatedArticlesFromSearch as nextRelatedFromSearch,
  relatedArticlesFromKeyword as nextRelatedFromKeyword,
} from "../../web-next/lib/servicePage";
import { relatedQueryForService as sharedRelatedQueryForService } from "@shared/servicePages/related";

describe("related service articles", () => {
  it("widens only the salary search while keeping the configured query for other services", () => {
    expect(sharedRelatedQueryForService("government-salaries-date", "رواتب موظفي الدولة")).toBe("رواتب");
    expect(relatedQueryForService("government-salaries-date", "رواتب موظفي الدولة")).toBe("رواتب");
    expect(sharedRelatedQueryForService("pensions-date", "التأمينات الاجتماعية")).toBe("التأمينات الاجتماعية");
    expect(relatedQueryForService("pensions-date", "التأمينات الاجتماعية")).toBe("التأمينات الاجتماعية");
  });

  it("filters generic, foreign, and sports salary headlines with the article rule", () => {
    const payload = {
      results: [
        {
          title: "تصل إلى 3 ملايين ريال.. الاتحاد السعودي يحدد سقف رواتب اللاعبين تحت 23 عامًا",
          slug: "sports-salaries",
          categorySlug: "sports",
          publishedAt: "2026-12-09T13:26:00.000Z",
        },
        {
          title: "بعد قفزة الرواتب.. مدفوعات نقاط البيع تتراجع 18%",
          slug: "pos-after-salaries",
          categorySlug: "business",
          publishedAt: "2026-10-13T19:13:06.000Z",
        },
        {
          title: "السعودية تضخ 224 مليون ريال لدعم الموازنة اليمنية ورواتب الموظفين",
          slug: "yemen-salaries",
          categorySlug: "saudi",
          publishedAt: "2026-06-19T17:19:05.600Z",
        },
        {
          title: "تقديم موعد صرف رواتب موظفي الدولة إلى الخميس القادم بدلاً من الجمعة",
          slug: "salary-june-2025",
          categorySlug: "saudi",
          publishedAt: "2025-06-23T19:08:44.068Z",
        },
        {
          title: "رسمياً.. تقديم موعد صرف رواتب موظفي الدولة لشهر مارس إلى 25 رمضان",
          slug: "salary-march-2025",
          categorySlug: "saudi",
          publishedAt: "2025-03-20T16:13:38.333Z",
        },
      ],
    };

    expect(relatedArticlesFromSearch(payload, "government-salaries-date").map((item) => item.title)).toEqual([
      "تقديم موعد صرف رواتب موظفي الدولة إلى الخميس القادم بدلاً من الجمعة",
      "رسمياً.. تقديم موعد صرف رواتب موظفي الدولة لشهر مارس إلى 25 رمضان",
    ]);
  });

  it("keeps each service's clearly relevant current headlines", () => {
    const rows = [
      {
        title: "حساب المواطن يودع 3.1 مليارات ريال دعم ديسمبر للمستفيدين",
        slug: "citizen-december",
        categorySlug: "saudi",
        publishedAt: "2026-12-10T10:26:41.495Z",
      },
      {
        title: "الضمان الاجتماعي والتمكين يعلن تقديم موعد صرف المعاش إلى 25 مايو",
        slug: "social-may",
        categorySlug: "saudi",
        publishedAt: "2026-05-22T18:31:19.695Z",
      },
      {
        title: "التأمينات الاجتماعية تؤكد صرف معاشات التقاعد في موعدها المحدد",
        slug: "pension-may",
        categorySlug: "saudi",
        publishedAt: "2026-05-22T19:20:00.043Z",
      },
      {
        title: "جدل واسع بعد مقترح «إخراج رمضان من التقويم الدراسي» للمسند",
        slug: "school-calendar-ramadan",
        categorySlug: "saudi",
        publishedAt: "2026-08-10T09:44:03.839Z",
      },
    ];

    expect(relatedArticlesFromSearch({ results: rows }, "citizen-account-date")).toHaveLength(1);
    expect(relatedArticlesFromSearch({ results: rows }, "social-security-date")).toHaveLength(1);
    expect(relatedArticlesFromSearch({ results: rows }, "pensions-date")).toHaveLength(1);
    expect(relatedArticlesFromSearch({ results: rows }, "school-calendar-date")).toHaveLength(1);
  });

  it("keeps keyword and SSR extraction in parity", () => {
    const payload = {
      articles: [
        {
          title: "حساب المواطن يبدأ إيداع دعم نوفمبر شاملًا الدعم الإضافي للمستفيدين",
          englishSlug: "citizen-account-november",
          publishedAt: "2026-11-09T21:05:06.820Z",
        },
        { title: "عنوان عربي بلا رابط لاتيني", slug: "خبر-عربي", publishedAt: "2026-11-01T00:00:00.000Z" },
      ],
    };
    expect(relatedArticlesFromKeyword(payload, "citizen-account-date")).toEqual(
      nextRelatedFromKeyword(payload, "citizen-account-date"),
    );

    const searchPayload = { results: payload.articles };
    expect(relatedArticlesFromSearch(searchPayload, "citizen-account-date")).toEqual(
      nextRelatedFromSearch(searchPayload, "citizen-account-date"),
    );
  });
});
