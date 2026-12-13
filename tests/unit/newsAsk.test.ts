import { describe, expect, it } from "vitest";
import { buildNewsAskContext, limitWords, parseNewsAskReply, parseSuggestions, splitCitations } from "@shared/newsAsk";

const article = {
  title: "«حساب المواطن» يوضح 4 أسباب لعدم صرف الدعم",
  url: "https://sabq.org/article/2msnhvb",
  publishedAt: "2026-12-13T08:00:00.000Z",
  text: "أوضح برنامج حساب المواطن أربعة أسباب لعدم صرف الدعم.",
};
const sibling = { title: "3.1 مليارات ريال للدفعة 109", url: "https://sabq.org/article/34zt2rp", publishedAt: "2026-12-10T08:00:00.000Z", summary: "أودع البرنامج الدفعة." };
const guide = { title: "أهلية حساب المواطن", url: "https://sabq.org/services/citizen-account-eligibility", summary: "خطوات التحقق.", steps: ["ادخل المنصة", "اختر الأهلية"] };

describe("news ask context", () => {
  it("labels the article, story coverage and guides with their own codes", () => {
    const ctx = buildNewsAskContext(article, [sibling], [guide]);
    expect([...ctx.refs.keys()]).toEqual(["A", "S1", "G1"]);
    expect(ctx.text).toContain("[A] الخبر الحالي");
    expect(ctx.text).toContain("[S1] تغطية سابقة في سبق");
    expect(ctx.text).toContain("[G1] دليل سبق للخدمات");
  });

  it("caps long article text", () => {
    const long = Array.from({ length: 2000 }, (_, i) => `كلمة${i}`).join(" ");
    expect(limitWords(long, 1200).split(" ")).toHaveLength(1201);
  });
});

describe("news ask reply", () => {
  const ctx = buildNewsAskContext(article, [sibling], [guide]);

  it("renumbers cited codes in order of use and lists only cited sources", () => {
    const raw = JSON.stringify({ found: true, answer: "صُرفت الدفعة 109 بقيمة 3.1 مليارات [S1]. وأوضح البرنامج أربعة أسباب [A].", refs: ["S1", "A"] });
    const result = parseNewsAskReply(raw, ctx.refs);
    expect(result.status).toBe("answered");
    if (result.status !== "answered") return;
    expect(result.answer).toBe("صُرفت الدفعة 109 بقيمة 3.1 مليارات.[1] وأوضح البرنامج أربعة أسباب.[2]");
    expect(result.sources.map((s) => [s.n, s.kind, s.url])).toEqual([
      [1, "story", sibling.url],
      [2, "article", article.url],
    ]);
  });

  it("rejects answers with no known source", () => {
    expect(parseNewsAskReply(JSON.stringify({ found: true, answer: "إجابة من خارج المصادر تمامًا", refs: ["X9"] }), ctx.refs).status).toBe("miss");
    expect(parseNewsAskReply(JSON.stringify({ found: true, answer: "إجابة بلا أي مصدر مذكور" }), ctx.refs).status).toBe("miss");
  });

  it("drops unknown codes from the text but keeps known ones", () => {
    const raw = JSON.stringify({ found: true, answer: "أربعة أسباب [A] وموعد آخر [Z1].", refs: ["A"] });
    const result = parseNewsAskReply(raw, ctx.refs);
    expect(result.status === "answered" && result.answer).toBe("أربعة أسباب[1] وموعد آخر.");
  });

  it("treats found=false, bad JSON and over-long answers as a miss", () => {
    expect(parseNewsAskReply('{"found": false}', ctx.refs).status).toBe("miss");
    expect(parseNewsAskReply("not json", ctx.refs).status).toBe("miss");
    expect(parseNewsAskReply(JSON.stringify({ found: true, answer: "أ".repeat(700) + " [A]" }), ctx.refs).status).toBe("miss");
  });

  it("accepts fenced JSON", () => {
    const raw = "```json\n" + JSON.stringify({ found: true, answer: "أوضح البرنامج أربعة أسباب [A]", refs: ["A"] }) + "\n```";
    expect(parseNewsAskReply(raw, ctx.refs).status).toBe("answered");
  });
});

describe("splitCitations", () => {
  it("splits text and citation numbers", () => {
    expect(splitCitations("أ [1] ب [2]")).toEqual([{ text: "أ " }, { cite: 1 }, { text: " ب " }, { cite: 2 }]);
  });
});

describe("parseSuggestions", () => {
  it("keeps 3–4 clean questions and adds an Arabic question mark", () => {
    const raw = JSON.stringify({ questions: ["ما الجائزة التي فاز بها المنتجع", "أين يقع المنتجع؟", "كم مساحة المنتجع?", "ما الشهادة التي حصل عليها؟", "سؤال خامس زائد؟"] });
    expect(parseSuggestions(raw)).toEqual(["ما الجائزة التي فاز بها المنتجع؟", "أين يقع المنتجع؟", "كم مساحة المنتجع؟", "ما الشهادة التي حصل عليها؟"]);
  });

  it("drops duplicates, links, personal data and over-long items, and returns nothing below three", () => {
    const raw = JSON.stringify({ questions: ["أين يقع المنتجع؟", "أين يقع المنتجع", "زر https://x.y؟", "جوالي 0551234567 هل أستفيد؟", "س".repeat(90)] });
    expect(parseSuggestions(raw)).toEqual([]);
  });

  it("returns nothing for bad JSON", () => {
    expect(parseSuggestions("nope")).toEqual([]);
  });
});
