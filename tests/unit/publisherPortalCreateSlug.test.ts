// بلاغ 2026-12-05: «إرسال للمراجعة» في نموذج بوابة الوكالة كان يرد «بيانات غير
// صحيحة» لأن النموذج لا يرسل slug و insertArticleSchema يشترطه. المسار
// POST /api/publisher/articles صار يولّده من العنوان (slugForNewArticle).
import { describe, expect, it } from "vitest";
import { insertArticleSchema } from "../../shared/schema";
import { arabicSlugFromTitle } from "../../shared/arabicSlug";

const portalForm = {
  title: "وادي صبيا.. أيقونة طبيعية تختزل جمال منطقة جازان وتنوّعها السياحي",
  titleEn: "",
  summary: "ملخص الخبر",
  summaryEn: "",
  content: "<p>نص الخبر</p>",
  imageUrl: "https://media.sabq.org/news/x.webp",
  categoryId: "cat-tourism",
  tags: ["tag-1"],
  submitForReview: true,
};
const serverFields = { authorId: "u1", status: "draft", publisherId: "p1", isPublisherNews: true };

describe("agency portal create payload", () => {
  it("is rejected without a slug (the reported «بيانات غير صحيحة»)", () => {
    const r = insertArticleSchema.safeParse({ ...portalForm, ...serverFields });
    expect(r.success).toBe(false);
    if (!r.success) expect(Object.keys(r.error.flatten().fieldErrors)).toEqual(["slug"]);
  });

  it("passes once the server adds a slug from the Arabic title", () => {
    const slug = arabicSlugFromTitle(portalForm.title);
    expect(slug).toBe("وادي-صبيا-أيقونة-طبيعية-تختزل-جمال-منطقة-جازان-وتنوّعها-السياحي");
    expect(insertArticleSchema.safeParse({ ...portalForm, slug, ...serverFields }).success).toBe(true);
  });
});

describe("arabicSlugFromTitle", () => {
  it("keeps Arabic and Latin, drops punctuation, caps at 150", () => {
    expect(arabicSlugFromTitle("  Hello, World! مرحبا  ")).toBe("hello-world-مرحبا");
    expect(arabicSlugFromTitle("!!!")).toBe("");
    expect(arabicSlugFromTitle("أ".repeat(200)).length).toBe(150);
  });
});
