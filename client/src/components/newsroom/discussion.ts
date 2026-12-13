export type Story = {
  title: string; slug: string; url: string; summary: string;
  publishedAt: string; updatedAt: string; lang: "ar";
};

export const providers = {
  ChatGPT: "https://chatgpt.com/",
  Claude: "https://claude.ai/new",
  Gemini: "https://gemini.google.com/app",
  Grok: "https://grok.com/",
} as const;
export type Provider = keyof typeof providers;

export function usableStory(input: unknown): input is Story {
  if (!input || typeof input !== "object") return false;
  const item = input as Story;
  return item.lang === "ar" && typeof item.slug === "string" &&
    /^[\p{L}\p{M}\p{N}._~-]{1,300}$/u.test(item.slug) && ![".", ".."].includes(item.slug) &&
    item.url === "https://sabq.org/article/" + encodeURIComponent(item.slug) &&
    typeof item.title === "string" && !!item.title.trim() &&
    typeof item.summary === "string" && !!item.summary.trim() && item.summary.trim().split(/\s+/).length <= 100 &&
    Number.isFinite(Date.parse(item.updatedAt)) && Date.parse(item.publishedAt) <= Date.now();
}

export function suggestions(title: string, section?: string, summary = "") {
  // Use the topic of the headline before money amounts (e.g. subsidy payments).
  // Templates are local. The reader decides which, if any, to share.
  const headline = title.normalize("NFC").replace(/[\u064B-\u065F\u0670]/g, "");
  const context = headline + " " + summary;
  const roads = /إغلاق.*(طريق|شارع|جسر)|تحويلة|تحويلات مرورية/.test(headline);
  const services = /الأهلية|الاستحقاق|الضمان الاجتماعي|حساب المواطن|التأشيرات|المعاش التقاعدي|شروط القبول|منصة أبشر|الدعم السكني|تسجيل الطلاب/.test(headline);
  const sports = section === "sports" || /مبارا[ةت]|الدوري|هدفين|اللاعب|المنتخب|ديربي|بطولة|كأس|المدرب|تعادل|برباعية|بثلاثية/.test(headline);
  const business = section === "business" || /الأسهم|الموازنة|سوق المال|أرباح|الاقتصاد|أسعار النفط|التضخم|مليار|الميزانية|تداول السعودية/.test(headline);
  const finalQuestion = "ما الأسئلة التي لم يُجب عنها الخبر؟";
  if (roads) return { topic: "الطرق", questions: [
    "ما الذي تغيّر، ومن يتأثر بالإغلاق؟", "ما المسارات البديلة المذكورة في الخبر؟",
    "متى يبدأ الإغلاق ومتى ينتهي وفق الإعلان؟", finalQuestion,
  ] };
  if (services || (!sports && !business && /التسجيل|مستفيد|التقديم|التقاعد/.test(headline))) {
    return { topic: "الخدمات", questions: [
      "ما شروط انطباق القرار عليّ دون إدخال بيانات شخصية؟",
      "هل يوجد مسار رسمي للاعتراض؟ كيف أقدّم الاعتراض إن كان متاحًا؟",
      "ما الخطوات والمواعيد الرسمية؟ اذكر مصدر كل موعد.",
      "أين أجد الخدمة لدى الجهة الرسمية؟",
    ] };
  }
  if (sports) {
    const match = /مبارا[ةت]|ديربي|تعادل|الفوز|انتصر|هزم|هدفين|برباعية|بثلاثية|قمة الجولة|صافرة النهاية/.test(context);
    const club = headline.match(/(?:^|[\s«"“])(?:ال)?(أهلي|هلال|نصر|اتحاد|شباب|تعاون|اتفاق)(?=$|[\s»"”.،])/u)?.[1];
    const team = club ? "ال" + club : "الفريق";
    const league = /الدوري|دوري روشن|دوري المحترفين/.test(context);
    return { topic: "الرياضة", questions: match ? [
      "حلّل أداء " + team + " تكتيكيًا في حدود ما توثّقه المصادر.",
      league ? "ماذا تغيّر في ترتيب الدوري بعد المباراة؟ تحقّق من الجدول الرسمي." : "ما أثر النتيجة على مشوار الفريقين في البطولة؟",
      "قارن أداء الفريقين بالأرقام المتاحة، واذكر ما ينقص المقارنة.",
      "ما اللحظات التي غيّرت مجرى المباراة؟",
    ] : [
      "ما أثر هذا الخبر على " + team + "؟", "ما الذي تأكّد رسميًا، وما الذي يبقى توقعًا؟",
      "ما الموعد الرياضي المقبل المذكور في الخبر؟", finalQuestion,
    ] };
  }
  if (business) return { topic: "الأعمال", questions: [
    /قرار|اعتماد|يعتمد|إقرار/.test(headline) ? "ماذا يعني هذا القرار للمواطن؟" : "ما أثر هذا التطوّر على المواطن؟",
    "من قد يستفيد ومن قد يتضرّر، ولماذا؟", "ما الانعكاسات المحتملة؟ فرّق بين الحقائق والتوقعات.",
    "ما الأرقام الواردة، وإلى أي فترة تعود؟",
  ] };
  return { topic: "الخبر", questions: [
    "لخّص الخبر في ثلاث نقاط قصيرة.", "من يتأثر بهذا الخبر، وكيف؟", "ما التواريخ والمدد المهمة في الخبر؟", finalQuestion,
  ] };
}

export function riyadhDate(value: string) {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(value));
}

export const instruction = "ابدأ بموجز صحيفة سبق وأرفق رابط الخبر. افصل التحليل عن الوقائع، ووثّق أي إضافة بمصدرها. إن تعذّر التحقق فاذكر ما ينقصك ولا تخمّن.";
export function discussionUrl(story: Story) {
  return story.url + "?utm_source=sabq_discussion&utm_medium=share&utm_campaign=news_ai";
}
export function fields(story: Story) {
  return [
    ["العنوان", story.title], ["الموجز", story.summary],
    ["المصدر", "صحيفة سبق الإلكترونية"],
    ["آخر تحديث", riyadhDate(story.updatedAt) + " بتوقيت الرياض"], ["الرابط", discussionUrl(story)],
  ];
}
export function promptFor(story: Story, question: string) {
  return [question.trim(), instruction, ...fields(story).map(([k,v]) => k + ": " + v)].join("\n");
}

// Keep free text out of query strings and URL-based click analytics.
// Services without a reliable prefill flow get copy + open instead.
export function assistantLink(name: Provider, prompt: string, custom: boolean) {
  const url = new URL(providers[name]);
  if (!custom && (name === "ChatGPT" || name === "Claude")) {
    url.searchParams.set("q", prompt);
    if (url.href.length <= 6500) return url.href;
  }
  return null;
}
