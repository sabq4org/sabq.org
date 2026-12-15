import { describe, expect, it } from "vitest";
import { EDITOR_V2_DEFAULT, editorV2FromSetting } from "../../shared/editorUiFlags";

describe("editorV2FromSetting", () => {
  it("missing row means the new editor is on", () => {
    expect(EDITOR_V2_DEFAULT).toBe(true);
    expect(editorV2FromSetting(undefined)).toBe(true);
    expect(editorV2FromSetting(null)).toBe(true);
  });
  it("a saved {enabled:false} brings back the previous editor", () => {
    expect(editorV2FromSetting({ enabled: false })).toBe(false);
    expect(editorV2FromSetting(false)).toBe(false);
  });
  it("a saved {enabled:true} keeps the new editor", () => {
    expect(editorV2FromSetting({ enabled: true })).toBe(true);
    expect(editorV2FromSetting(true)).toBe(true);
  });
  it("unknown shapes fall back to the default", () => {
    expect(editorV2FromSetting("off")).toBe(true);
  });
});
