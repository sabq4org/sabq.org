import { describe, expect, it } from "vitest";
import { LEADER_PAGES, linkLeaderMentions } from "../../shared/leaderLinks";

const K = `<a href="${LEADER_PAGES.king}" class="leader-link">`;
const C = `<a href="${LEADER_PAGES.crownPrince}" class="leader-link">`;
const count = (s: string, href: string) => s.split(`href="${href}"`).length - 1;

describe("linkLeaderMentions", () => {
  it("links the full name of each leader once", () => {
    const html = "<p>استقبل خادم الحرمين الشريفين الملك سلمان بن عبدالعزيز آل سعود، بحضور صاحب السمو الملكي الأمير محمد بن سلمان بن عبدالعزيز ولي العهد.</p><p>وأكد الملك سلمان أن...</p>";
    const out = linkLeaderMentions(html);
    expect(out).toContain(`خادم الحرمين الشريفين ${K}الملك سلمان بن عبدالعزيز آل سعود</a>`);
    expect(out).toContain(`${C}الأمير محمد بن سلمان بن عبدالعزيز</a>`);
    expect(count(out, LEADER_PAGES.king)).toBe(1);
    expect(count(out, LEADER_PAGES.crownPrince)).toBe(1);
  });

  it("links the bare title when no name follows", () => {
    const out = linkLeaderMentions("<p>وجّه خادم الحرمين الشريفين بصرف المكافأة.</p>");
    expect(out).toContain(`${K}خادم الحرمين الشريفين</a>`);
  });

  it("skips names of places, prizes and programmes", () => {
    const html = "<p>وزّع مركز الملك سلمان للإغاثة سلالًا، ضمن كأس خادم الحرمين الشريفين، في كلية الأمير محمد بن سلمان.</p>";
    expect(linkLeaderMentions(html)).toBe(html);
  });

  it("finds the person after a skipped entity name", () => {
    const out = linkLeaderMentions("<p>زار مطار الملك سلمان الدولي. وقال الملك سلمان إن...</p>");
    expect(out).toContain(`مطار الملك سلمان الدولي. وقال ${K}الملك سلمان</a>`);
  });

  it("ignores other people with similar names", () => {
    const html = "<p>خادم الحرمين الشريفين الملك فهد بن عبدالعزيز، والملك سلمان بن حمد.</p>";
    expect(linkLeaderMentions(html)).toBe(html);
  });

  it("does not link inside links, headings, quotes or embeds", () => {
    const html = '<h2>الملك سلمان</h2><p><a href="/x">الأمير محمد بن سلمان</a></p><blockquote class="twitter-tweet">الملك سلمان</blockquote><iframe src="x"></iframe>';
    expect(linkLeaderMentions(html)).toBe(html);
  });

  it("does not add a second link when one is already in the text", () => {
    const html = `<p><a href="${LEADER_PAGES.king}">الملك سلمان</a> و الملك سلمان</p>`;
    expect(linkLeaderMentions(html)).toBe(html);
  });

  it("keeps attributes and markup intact", () => {
    const html = '<p class="x">قال <strong>الملك سلمان</strong> <img src="a.jpg" alt="الملك سلمان"></p>';
    const out = linkLeaderMentions(html);
    expect(out).toBe(`<p class="x">قال <strong>${K}الملك سلمان</a></strong> <img src="a.jpg" alt="الملك سلمان"></p>`);
  });

  it("does not match inside longer words", () => {
    const html = "<p>للملك سلمانيات</p>";
    expect(linkLeaderMentions(html)).toBe(html);
  });

  it("ignores names inside quoted attributes that contain >", () => {
    const html = '<p><img src="a.jpg" alt="مقارنة > الملك سلمان"> ثم قال الملك سلمان</p>';
    expect(linkLeaderMentions(html)).toBe(`<p><img src="a.jpg" alt="مقارنة > الملك سلمان"> ثم قال ${K}الملك سلمان</a></p>`);
  });

  it("keeps entity context across inline formatting", () => {
    const html = "<p>زار مركز <strong>الملك سلمان</strong> للإغاثة.</p><p>ثم استقبله الملك سلمان</p>";
    expect(linkLeaderMentions(html)).toBe(`<p>زار مركز <strong>الملك سلمان</strong> للإغاثة.</p><p>ثم استقبله ${K}الملك سلمان</a></p>`);
  });

  it("does not carry entity context into the next paragraph", () => {
    const html = "<p>افتتح مركز</p><p>الملك سلمان يستقبل الضيوف</p>";
    expect(linkLeaderMentions(html)).toBe(`<p>افتتح مركز</p><p>${K}الملك سلمان</a> يستقبل الضيوف</p>`);
  });

  it("skips HTML comments", () => {
    const html = "<p><!-- الملك سلمان --> قال الملك سلمان</p>";
    expect(linkLeaderMentions(html)).toBe(`<p><!-- الملك سلمان --> قال ${K}الملك سلمان</a></p>`);
  });
});
