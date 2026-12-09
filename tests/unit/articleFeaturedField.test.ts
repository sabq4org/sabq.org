import { describe, expect, it } from "vitest";
import { featuredFieldForSave } from "../../client/src/lib/articleFeaturedField";

describe("featuredFieldForSave", () => {
  it("new article the editor never touched is saved as not featured, even if state says true", () => {
    expect(featuredFieldForSave({ isNewArticle: true, touchedByEditor: false, value: true })).toBe(false);
    expect(featuredFieldForSave({ isNewArticle: true, touchedByEditor: false, value: false })).toBe(false);
  });

  it("existing article the editor never touched leaves the server value alone", () => {
    expect(featuredFieldForSave({ isNewArticle: false, touchedByEditor: false, value: true })).toBeUndefined();
    expect(featuredFieldForSave({ isNewArticle: false, touchedByEditor: false, value: false })).toBeUndefined();
  });

  it("an explicit click is always sent", () => {
    expect(featuredFieldForSave({ isNewArticle: true, touchedByEditor: true, value: true })).toBe(true);
    expect(featuredFieldForSave({ isNewArticle: false, touchedByEditor: true, value: false })).toBe(false);
    expect(featuredFieldForSave({ isNewArticle: false, touchedByEditor: true, value: true })).toBe(true);
  });
});
