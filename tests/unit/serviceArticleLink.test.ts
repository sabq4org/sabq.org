import { describe, expect, it } from "vitest";
import {
  articleMatchesService,
  articleTopicHubForArticle,
  normalizeArabicTitle,
  serviceLinkForArticle,
  withServiceLinkHtml,
} from "@shared/servicePages/articleLink";

// عناوين حقيقية من أرشيف سبق (بحث 2026-10-22).
const MATCHES: [string, string][] = [
  ["حساب المواطن يودع 3 مليارات ريال لمستفيدي دفعة سبتمبر", "citizen-account-date"],
  ["\"حساب المواطن\" يُودع دعم ديسمبر شـاملاً الإضافي في حسابات المستفيدين", "citizen-account-date"],
  ["حساب المواطن يعلن نتائج الأهلية للدورة 99 لشهر فبراير 2026", "citizen-account-date"],
  ["\"الحربي\": دمج الضمان وحساب المواطن خطوة نحو دعم أكثر كفاءة وعدالة", "citizen-account-date"],
  ["الضمان الاجتماعي والتمكين يعلن تقديم موعد صرف المعاش إلى 25 مايو", "social-security-date"],
  ["غداً الأربعاء.. صرف معاش الضمان الاجتماعي للدفعة 40", "social-security-date"],
  ["\"الموارد البشرية\" لـ\"سبق\": معاشات الضمان الاجتماعي تُصرف بهذه الآلية إذا صادفت عطلة نهاية الأسبوع", "social-security-date"],
  ["خادم الحرمين الشريفين بناءً على ما عرضه سمو ولي العهد يوجه بصرف أكثر من ثلاثة مليارات ريال معونة شهر رمضان لمستفيدي الضمان الاجتماعي", "social-security-date"],
  ["التأمينات الاجتماعية تؤكد صرف معاشات التقاعد في موعدها المحدد", "pensions-date"],
  ["التأمينات الاجتماعية تقدم موعد صرف معاشات المتقاعدين للخميس 27 رمضان", "pensions-date"],
  ["بمنظومة رقمية متكاملة.. صرف معاشات سبتمبر بأكثر من 12 مليار ريال", "pensions-date"],
  ["تقديم موعد صرف رواتب موظفي الدولة إلى الخميس القادم بدلاً من الجمعة", "government-salaries-date"],
  ["رسمياً.. تقديم موعد صرف رواتب موظفي الدولة لشهر مارس إلى 25 رمضان", "government-salaries-date"],
  ["تعليم الرياض يُعلن مواعيد الإجازات الإضافية للعام الدراسي 1448-1449هـ", "school-calendar-date"],
  ["23 يومًا إجازة عيد الفطر للطلاب والمعلمين وفق تقويم 1447هـ", "school-calendar-date"],
  ["عودة أكثر من ربع مليون طالب وطالبة إلى 1700 مدرسة بالطائف بعد إجازة عيد الأضحى", "school-calendar-date"],
  ["جدل واسع بعد مقترح «إخراج رمضان من التقويم الدراسي» للمسند", "school-calendar-date"],
  ["حساب المواطن يودع 3.1 مليارات ريال دعم ديسمبر للمستفيدين", "citizen-account-date"],
  ["التأمينات الاجتماعية تؤكد صرف معاشات التقاعد في موعدها المحدد", "pensions-date"],
];

const NO_MATCH = [
  // الضمان والتأمينات بلا صرف
  "تعيين مزهية الدوسري مديرةً لمكتب الضمان الاجتماعي بالأفلاج",
  "الضمان الاجتماعي يجدد دعوته للاستفادة من خصم 50% على حليب الأطفال",
  "التأمينات الاجتماعية تطلق حملة توعوية لقطاع الحراسات الأمنية بمشاركة 3 جهات",
  "\"التأمينات الاجتماعية\" تطلق خدمة الدفع التلقائي لتحسين تجربة أصحاب العمل وتعزيز التزامهم التأميني",
  // «المصرفية» ليست «صرف»
  "لجنة الإعلام والتوعية المصرفية تعزّز الوعي المالي لما بعد التقاعد بمحاضرة موجهة لمستفيدي \"برنامج تقدير\"",
  "تعليم الرياض توضح مواعيد وإجراءات التقاعد المبكر للمعلمين والمعلمات",
  "ابتدائية الإمام البخاري تحتفي بتقاعد معلمين بعد مسيرة عطاء في تعليم الطائف",
  // رواتب غير رواتب موظفي الدولة
  "تصل إلى 3 ملايين ريال.. الاتحاد السعودي يحدد سقف رواتب اللاعبين تحت 23 عامًا اعتبارًا من موسم 2027-2028",
  "بعد قفزة الرواتب.. مدفوعات نقاط البيع تتراجع 18% إلى 13.5 مليار ريال وتبقى أعلى من مستواها قبل الصرف",
  "السعودية تضخ 224 مليون ريال لدعم الموازنة اليمنية ورواتب الموظفين",
  "وزارة المالية: 84 مليار ريال عجز الميزانية السعودية في الربع الثالث.. 259 مليارًا إيرادات و343 مليارًا نفقات",
  "السعودية تعلن دعماً مالياً جديداً لليمن يشمل تعزيز الميزانية وصرف رواتب الموظفين لتخفيف الأعباء المعيشية",
  "بعد قفزة الرواتب.. مدفوعات نقاط البيع تتراجع 18% إلى 13.5 مليار ريال وتبقى أعلى من مستواها قبل الصرف",
  "حماية الأجور يوثّق رواتب 10 ملايين عامل بـ17 مليون ملف في 2025",
  // إجازات غير مدرسية، أو جامعية
  " \"الموارد البشرية\": 4 ضوابط لتأجيل الإجازة السنوية.. والحد الأقصى نهاية السنة التالية",
  "أمير منطقة الرياض يوجه بالاستمرار في العمل خلال إجازة عيد الأضحى",
  "جمعية سمو بالقنفذة تمنح إجازة قرآنية بسند متصل إلى النبي للقارئ \"القوزي\"",
  "جامعة شقراء تعلن التقويم الأكاديمي للفصل الأول 1448.. 19 أسبوعًا دراسيًا ومواعيد الإجازات والاختبارات",
  "",
];

const TOPIC_HUB_MATCHES: [string, string][] = [
  ["حساب المواطن يودع 3.1 مليارات ريال دعم ديسمبر للمستفيدين", "/services/guide-citizen"],
  ["الإسكان تكشف شروط ومعايير آلية استحقاق الدعم", "/services/guide-housing"],
  ["الضمان الاجتماعي المطور يوضح خطوات التحقق من الأهلية", "/services/guide-security"],
  ["إطلاق خدمة الاستعلام عن المعاش التقاعدي", "/services/guide-pensions"],
  ["اعتماد يتيح لموظفي الدولة الاستعلام عن الحقوق المالية", "/services/guide-salaries"],
  ["وزارة التعليم تفتح التسجيل عبر نظام نور للطلاب المستجدين", "/services/guide-education"],
  ["الكهرباء توضح طريقة حساب قيمة الفاتورة والاستهلاك", "/services/guide-bills"],
  ["طريقة الاستعلام عن طلب تأشيرة مقدم لوزارة الخارجية", "/services/guide-government"],
];

describe("service page link inside an article", () => {
  it.each(MATCHES)("links «%s» to %s", (title, id) => {
    const link = serviceLinkForArticle({ title, categorySlug: "saudi", articleType: "news" });
    expect(link?.id).toBe(id);
    expect(link?.path).toBe(`/services/${id}`);
    expect(link?.label.startsWith("موعد")).toBe(true);
  });

  it.each(NO_MATCH)("leaves «%s» without a link", (title) => {
    expect(serviceLinkForArticle({ title, categorySlug: "saudi" })).toBeNull();
  });

  it("skips opinion pieces (including legacy columns) and the world and sports sections", () => {
    const title = "حساب المواطن يودع 3 مليارات ريال لمستفيدي دفعة سبتمبر";
    expect(serviceLinkForArticle({ title, articleType: "opinion" })).toBeNull();
    expect(serviceLinkForArticle({ title, articleType: "column" })).toBeNull();
    expect(serviceLinkForArticle({ title, categorySlug: "world" })).toBeNull();
    expect(serviceLinkForArticle({ title, categorySlug: "sports" })).toBeNull();
    expect(serviceLinkForArticle({ title, categorySlug: null })?.seriesSlug).toBe("citizen-account");
  });

  it("uses the same title rule for reverse service matching", () => {
    const title = "تقديم موعد صرف رواتب موظفي الدولة إلى الخميس القادم بدلاً من الجمعة";
    expect(articleMatchesService({ title, categorySlug: "saudi" }, "government-salaries-date")).toBe(true);
    expect(articleMatchesService({ title: "بعد قفزة الرواتب.. مدفوعات نقاط البيع تتراجع", categorySlug: "business" }, "government-salaries-date")).toBe(false);
    expect(articleMatchesService({ title, categorySlug: "world" }, "government-salaries-date")).toBe(false);
  });

  it.each(TOPIC_HUB_MATCHES)("adds a contextual question hub for «%s»", (title, href) => {
    const hub = articleTopicHubForArticle({ title, categorySlug: "saudi", articleType: "news" });
    expect(hub?.href).toBe(href);
    const link = serviceLinkForArticle({ title, categorySlug: "saudi", articleType: "news" });
    expect(link?.topicHub?.href ?? link?.path).toBe(href);
  });

  it("keeps guide-only stories linkable when no date rule matches", () => {
    const link = serviceLinkForArticle({ title: "الإسكان تكشف شروط ومعايير آلية استحقاق الدعم", categorySlug: "saudi" });
    expect(link).toMatchObject({ path: "/services/guide-housing", guideOnly: true });
    expect(link?.seriesSlug).toBeUndefined();
    expect(articleMatchesService({ title: "الإسكان تكشف شروط ومعايير آلية استحقاق الدعم", categorySlug: "saudi" }, "guide-housing")).toBe(false);
  });

  it("does not create topic links for unrelated institutional mentions", () => {
    const unrelated = [
      "الجوازات توضح طريقة الاستعلام عن تأشيرة الخروج والعودة",
      "طريقة سداد فاتورة الهاتف",
      "التأمينات الاجتماعية تطلق حملة توعوية لقطاع الحراسات الأمنية بمشاركة 3 جهات",
      "الضمان الاجتماعي يجدد دعوته للاستفادة من خصم 50% على حليب الأطفال",
      "وزير الإسكان يلتقي مسؤولي القطاع الخاص لبحث تطوير المدن",
      "جامعة شقراء تعلن التقويم الأكاديمي للفصل الأول 1448",
      "وزارة المالية تعلن نتائج الميزانية للربع الثالث",
    ];
    for (const title of unrelated) {
      expect(articleTopicHubForArticle({ title, categorySlug: "saudi" })).toBeNull();
    }
  });

  it("keeps topic hubs out of opinion, sports and world stories", () => {
    const title = "حساب المواطن يودع 3.1 مليارات ريال دعم ديسمبر للمستفيدين";
    for (const input of [{ articleType: "opinion" }, { categorySlug: "sports" }, { categorySlug: "world" }] as const) {
      expect(articleTopicHubForArticle({ title, ...input })).toBeNull();
      expect(serviceLinkForArticle({ title, ...input })).toBeNull();
    }
  });

  it("ignores diacritics, tatweel and hamza forms", () => {
    expect(normalizeArabicTitle("يُودِع  إيداع شـاملاً")).toBe("يودع ايداع شاملا");
  });
});

describe("service page link in the search engine copy", () => {
  const title = "حساب المواطن يودع 3 مليارات ريال لمستفيدي دفعة سبتمبر";

  it("appends one plain link paragraph after the article body", () => {
    const html = withServiceLinkHtml("<p>نص الخبر</p>", { title, categorySlug: "saudi", articleType: "news" });
    expect(html).toBe(
      '<p>نص الخبر</p>\n<p><a href="/services/citizen-account-date">موعد صرف حساب المواطن القادم</a> · <a href="/services/guide-citizen">دليل حساب المواطن وأسئلته</a> · <a href="/services/citizen-account-eligibility">أهلية حساب المواطن</a> · <a href="/services/citizen-account-objection">تقديم اعتراض</a> · <a href="/services/citizen-account-calculator">حاسبة الدعم</a></p>',
    );
  });

  it("fills the missing topic link when the date link is already in the body", () => {
    const body = '<p>انظر <a href="/services/citizen-account-date">موعد الصرف</a></p>';
    expect(withServiceLinkHtml(body, { title })).toContain('<a href="/services/guide-citizen">دليل حساب المواطن وأسئلته</a>');
    expect(withServiceLinkHtml(body, { title })).not.toContain('موعد صرف حساب المواطن القادم</a> · <a href="/services/citizen-account-date"');
  });

  it("adds a guide-only topic link to SEO HTML", () => {
    expect(withServiceLinkHtml("<p>نص الخبر</p>", { title: "الإسكان تكشف شروط ومعايير آلية استحقاق الدعم" })).toBe(
      '<p>نص الخبر</p>\n<p><a href="/services/guide-housing">دليل الإسكان وأسئلته</a></p>',
    );
  });

  it("leaves the body alone when the title has no service", () => {
    expect(withServiceLinkHtml("<p>نص</p>", { title: "أمير منطقة الرياض يستقبل السفير" })).toBe("<p>نص</p>");
    expect(withServiceLinkHtml("<p>نص</p>", { title, articleType: "opinion" })).toBe("<p>نص</p>");
  });
});
