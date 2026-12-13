import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assistantLink, promptFor, suggestions, usableStory, type Story } from "../../client/src/components/newsroom/discussion";

const article: Story = {
  slug: "sabq-123", url: "https://sabq.org/article/sabq-123", lang: "ar",
  title: "انطلاق الجولة الأولى من الدوري", summary: "تبدأ الجولة اليوم.",
  publishedAt: "2025-02-23T12:00:00Z", updatedAt: "2025-02-23T13:00:00Z",
};
describe("Sabq article discussion", () => {
  it("keeps distinct React sibling keys when both summary and discussion render for the same article", () => {
    const page = readFileSync("client/src/pages/ArticleDetail.tsx", "utf8");
    const summaryKey = page.match(/<ArticleSummary\s+key=\{([^\n]+?)\}\s/)?.[1];
    const discussionKey = page.match(/<DiscussArticle\s+key=\{([^\n]+?)\}\s/)?.[1];
    expect(summaryKey).toContain("article.id");
    expect(discussionKey).toContain("article.id");
    expect(summaryKey).not.toBe(discussionKey);
  });

  it("only accepts published Arabic summaries with matching original links", () => {
    expect(usableStory(article)).toBe(true);
    for (const change of [
      { url: article.url + "?extra=1" }, { url: "https://example.org/article/sabq-123" },
      { lang: "en" }, { slug: ".." }, { summary: "" }, { summary: "كلمة ".repeat(101) },
      { updatedAt: "unknown" }, { publishedAt: "2999-01-01T00:00:00Z" },
    ]) expect(usableStory({ ...article, ...change })).toBe(false);
  });
  it("shares only the disclosed fields and retains the canonical link and Riyadh time", () => {
    const enriched = { ...article, body: "NEVER_INCLUDE", authorId: "PRIVATE" };
    const prompt = promptFor(enriched, "ما أهم الأرقام؟");
    expect(prompt).toContain("16:00");
    expect(prompt).toContain(article.url);
    expect(prompt).toContain(article.title);
    expect(prompt).toContain(article.summary);
    expect(prompt).not.toMatch(/NEVER_INCLUDE|PRIVATE/);
    expect(prompt).not.toBe(promptFor({ ...article, updatedAt: "2025-02-24T10:00:00Z" }, "ما أهم الأرقام؟"));
  });
  it("does not put custom questions or overlong text into provider URLs", () => {
    for (const name of ["ChatGPT", "Claude", "Grok", "Gemini"] as const) {
      expect(assistantLink(name, "رسالة خاصة", true)).toBeNull();
      expect(assistantLink(name, "ص".repeat(2000), false)).toBeNull();
    }
    const prompt = "العنوان؟ & # + تفاصيل";
    for (const name of ["ChatGPT", "Claude"] as const) {
      const url = new URL(assistantLink(name, prompt, false)!);
      expect(url.searchParams.get("q")).toBe(prompt);
      expect(url.protocol).toBe("https:");
      expect(url.hostname).toBe(name === "ChatGPT" ? "chatgpt.com" : "claude.ai");
    }
    expect(assistantLink("Gemini", prompt, false)).toBeNull();
    expect(assistantLink("Grok", prompt, false)).toBeNull();
  });
  it("matches the sports, economic and public-service editorial examples", () => {
    const derby = suggestions("في قمة «ديربي البحر».. الأهلي والاتحاد", "sports", "تعادل في دوري روشن");
    expect(derby.questions.join(" ")).toMatch(/الأهلي.*تكتيكي.*ترتيب الدوري.*قارن أداء الفريقين/);
    expect(suggestions("الأهلي يعيّن مديرًا", "sports").questions.join(" ")).not.toContain("المباراة");
    expect(suggestions("قرار اقتصادي جديد", "business").questions.join(" ")).toMatch(/للمواطن.*يستفيد.*يتضرّر.*الانعكاسات/);
    const subsidy = suggestions("حساب المواطن يودع 3 مليارات ريال دعمًا للمستفيدين", "saudi");
    expect(subsidy.questions.join(" ")).toMatch(/انطباق.*الاعتراض.*الخطوات والمواعيد الرسمية/);
  });
  it("adapts to traffic, sport and services, and keeps neutral prompts for general news", () => {
    expect(suggestions("مشروع جديد", "business").topic).toBe("الأعمال");
    expect(suggestions("أرباح الشركة ترتفع خلال الجولة الأولى").topic).toBe("الأعمال");
    expect(suggestions("انتقال لاعب", "sports").topic).toBe("الرياضة");
    expect(suggestions(article.title).topic).toBe("الرياضة");
    expect(suggestions("إغلاق طريق الساحل").topic).toBe("الطرق");
    expect(suggestions("صدور نتائج الأهلية").topic).toBe("الخدمات");
    expect(suggestions("جولة سياحية").questions).toHaveLength(4);
  });
});
