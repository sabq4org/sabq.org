// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fillMissingImageAlts } from "../../client/src/lib/articleImageAlt";

function alts(html: string): (string | null)[] {
  const t = document.createElement("template");
  t.innerHTML = html;
  return Array.from(t.content.querySelectorAll("img")).map((i) => i.getAttribute("alt"));
}

describe("fillMissingImageAlts", () => {
  it("names an image with no alt after the story", () => {
    expect(alts(fillMissingImageAlts('<p>نص</p><img src="a.jpg">', "افتتاح مشروع"))).toEqual(["صورة مرفقة بخبر: افتتاح مشروع"]);
  });

  it("uses the figure caption, and replaces an empty alt", () => {
    const html = '<figure><img src="a.jpg" alt=""><figcaption>أمير <b>الرياض</b> يدشن</figcaption></figure>';
    expect(alts(fillMissingImageAlts(html, "خبر"))).toEqual(["أمير الرياض يدشن"]);
  });

  it("prefers data-caption and keeps an existing alt untouched", () => {
    expect(alts(fillMissingImageAlts('<img data-caption="مطار الملك خالد" src="a.jpg">', "خبر"))).toEqual(["مطار الملك خالد"]);
    const kept = '<img src="a.jpg" alt="وصف المحرر">';
    expect(fillMissingImageAlts(kept, "خبر")).toBe(kept);
  });

  it("keeps quotes and entities as text: the reader hears the quote, not &quot;", () => {
    const html = '<figure><img src="a.jpg"><figcaption>افتتاح &quot;المشروع&quot; &amp; التوسعة</figcaption></figure>';
    expect(alts(fillMissingImageAlts(html, "خبر"))).toEqual(['افتتاح "المشروع" & التوسعة']);
    expect(alts(fillMissingImageAlts('<img src="a.jpg">', 'قال "نعم"'))).toEqual(['صورة مرفقة بخبر: قال "نعم"']);
  });

  it("never turns text inside an attribute into live markup", () => {
    const html = '<img alt="> <img src=x onerror=alert(1)>"><img src="b.jpg" title="> <img src=y onerror=alert(2)>">';
    const out = fillMissingImageAlts(html, "خبر");
    const t = document.createElement("template");
    t.innerHTML = out;
    const imgs = Array.from(t.content.querySelectorAll("img"));
    expect(imgs).toHaveLength(2);
    expect(imgs.some((i) => i.hasAttribute("onerror"))).toBe(false);
    expect(imgs[1].getAttribute("alt")).toBe("صورة مرفقة بخبر: خبر");
  });
});
