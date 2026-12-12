import { describe, expect, it } from "vitest";
import {
  aiGateHint,
  editorSaveView,
  fieldsSignature,
  formatSaveTime,
  isGuardedInternalHref,
  visibleTextLength,
} from "../../client/src/lib/editorSaveState";

describe("visibleTextLength", () => {
  it("ignores formatting tags (empty TipTap paragraph is 0, not 7)", () => {
    expect(visibleTextLength("<p></p>")).toBe(0);
    expect(visibleTextLength("<p><strong>مرحبا</strong> بكم</p>")).toBe("مرحبا بكم".length);
    expect(visibleTextLength(null)).toBe(0);
  });
});

describe("aiGateHint", () => {
  it("counts down to the limit and says ready at it", () => {
    expect(aiGateHint(0, 100)).toEqual({ ok: false, percent: 0, label: "يعمل بعد 100 حرفًا" });
    expect(aiGateHint(65, 100)).toEqual({ ok: false, percent: 65, label: "باقي 35 حرفًا" });
    expect(aiGateHint(99, 100).label).toBe("باقي 1 حرف");
    expect(aiGateHint(19, 20).ok).toBe(false);
    expect(aiGateHint(20, 20)).toEqual({ ok: true, percent: 100, label: "جاهز" });
    expect(aiGateHint(150, 100).ok).toBe(true);
  });
});

describe("editorSaveView", () => {
  const base = { saving: false, failed: false, dirty: false, isNewArticle: false };
  it("prefers saving, then failed over dirty, then saved", () => {
    expect(editorSaveView({ ...base, saving: true, dirty: true, failed: true })).toBe("saving");
    expect(editorSaveView({ ...base, dirty: true, failed: true })).toBe("failed");
    expect(editorSaveView({ ...base, dirty: true })).toBe("dirty");
    expect(editorSaveView(base)).toBe("saved");
  });
  it("hides on an untouched new article and ignores a stale failure once clean", () => {
    expect(editorSaveView({ ...base, isNewArticle: true })).toBe("hidden");
    expect(editorSaveView({ ...base, failed: true })).toBe("saved");
  });
});

describe("formatSaveTime", () => {
  it("uses Latin digits HH:MM", () => {
    expect(formatSaveTime(new Date(2026, 11, 12, 9, 4))).toBe("09:04");
  });
});

describe("fieldsSignature", () => {
  it("ignores whitespace and key order but not formatting, links or images", () => {
    const a = fieldsSignature({ title: "عنوان ", content: "<p>نص</p>", categoryId: "1" });
    const b = fieldsSignature({ categoryId: "1", content: "<p>نص</p>\n", title: "عنوان" });
    expect(a).toBe(b);
    expect(fieldsSignature({ content: "<p><strong>نص</strong></p>" })).not.toBe(fieldsSignature({ content: "<p>نص</p>" }));
    expect(fieldsSignature({ content: '<p>نص</p><img src="x.png">' })).not.toBe(fieldsSignature({ content: "<p>نص</p>" }));
    expect(fieldsSignature({ title: "عنوان", content: "<p>نص آخر</p>" })).not.toBe(
      fieldsSignature({ title: "عنوان", content: "<p>نص</p>" }),
    );
  });
});

describe("isGuardedInternalHref", () => {
  it("guards other dashboard pages only", () => {
    expect(isGuardedInternalHref("/dashboard/articles", "/dashboard/articles/new")).toBe(true);
    expect(isGuardedInternalHref("/dashboard/articles/new#x", "/dashboard/articles/new")).toBe(false);
    expect(isGuardedInternalHref("https://sabq.org", "/x")).toBe(false);
    expect(isGuardedInternalHref("//evil.com", "/x")).toBe(false);
    expect(isGuardedInternalHref(null, "/x")).toBe(false);
  });
});
