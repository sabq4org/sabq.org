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

export function suggestions(title: string, section?: string) {
  const sports = section === "sports" || /مبارا[ةت]|الدوري|هدفين|الأهداف الرياضية|اللاعب|المنتخب|ديربي|بطولة|كأس|المدرب|تعادل|برباعية|بثلاثية/.test(title);
  const business = section === "business" || /الأسهم|الموازنة|سوق المال|أرباح|الاقتصاد|أسعار النفط|التضخم|مليار|الميزانية|تداول السعودية/.test(title);
  const roads = /إغلاق.*(طريق|شارع|جسر)|تحويلة|تحويلات مرورية/.test(title);
  const services = /التسجيل|الأهلية|الاستحقاق|مستفيد|الضمان|حساب المواطن|التقديم|التأشيرات|التقاعد/.test(title);
  const first = roads ? ["الطرق", "ما الذي تغيّر، ومن يتأثر بالإغلاق؟", "ما المسارات البديلة المذكورة في الخبر؟"]
    : business ? ["الأعمال", "ما الأرقام الواردة، وإلى أي فترة تعود؟", "ما أثر هذا الخبر على الشركات أو المستهلكين وفق الموجز؟"]
    : sports ? ["الرياضة", "ما أبرز ما حدث، وما أثره على الفريق؟", "ما الأرقام والأسماء التي تستحق الانتباه؟"]
    : services ? ["الخدمات", "من يشمله الخبر، وما المطلوب منه؟", "رتّب الخطوات والمتطلبات المذكورة في الخبر."]
    : ["الخبر", "لخّص الخبر في ثلاث نقاط قصيرة.", "من يتأثر بهذا الخبر، وكيف؟"];
  return { topic: first[0], questions: [...first.slice(1), "ما التواريخ والمدد المهمة في الخبر؟", "ما الأسئلة التي لم يُجب عنها الخبر؟"] };
}

export function riyadhDate(value: string) {
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(value));
}

export const instruction = "اعتمد على الموجز أدناه من صحيفة سبق. اذكر المصدر والرابط، وميّز أي معلومات خارجية بوضوح. إن لم تكفِ المعلومات فاذكر ذلك.";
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
