import { describe, expect, it } from "vitest";
import { fillMissingImageAlts } from "../../client/src/lib/articleImageAlt";

describe("fillMissingImageAlts", () => {
  it("names an image with no alt after the story", () => {
    expect(fillMissingImageAlts('<p>نص</p><img src="a.jpg">', "افتتاح مشروع"))
      .toBe('<p>نص</p><img alt="صورة مرفقة بخبر: افتتاح مشروع" src="a.jpg">');
  });

  it("uses the figure caption, and replaces an empty alt", () => {
    const html = '<figure><img src="a.jpg" alt=""><figcaption>أمير <b>الرياض</b> يدشن</figcaption></figure>';
    expect(fillMissingImageAlts(html, "خبر")).toContain('alt="أمير الرياض يدشن"');
  });

  it("prefers data-caption and keeps an existing alt", () => {
    expect(fillMissingImageAlts('<img data-caption="مطار الملك خالد" src="a.jpg">', "خبر")).toContain('alt="مطار الملك خالد"');
    const kept = '<img src="a.jpg" alt="وصف المحرر">';
    expect(fillMissingImageAlts(kept, "خبر")).toBe(kept);
  });

  it("escapes quotes coming from the title", () => {
    expect(fillMissingImageAlts('<img src="a.jpg">', 'قال "نعم"')).toContain('alt="صورة مرفقة بخبر: قال &quot;نعم&quot;"');
  });

  it("decodes caption entities once, so the reader hears the quote, not &quot;", () => {
    const html = '<figure><img src="a.jpg"><figcaption>افتتاح &quot;المشروع&quot; &amp; التوسعة</figcaption></figure>';
    const out = fillMissingImageAlts(html, "خبر");
    expect(out).toContain('alt="افتتاح &quot;المشروع&quot; &amp; التوسعة"');
    expect(out).not.toContain("&amp;quot;");
  });
});
