import { describe, expect, it } from "vitest";
import {
  MOBILE_PUBLISHED_ACTIONS,
  MOBILE_PUBLISHED_ACTION_PERMISSION,
  isMobilePublishedAction,
} from "../../shared/mobileEditorial";

describe("mobile published actions", () => {
  it("accepts only the three known toggles", () => {
    for (const action of MOBILE_PUBLISHED_ACTIONS) expect(isMobilePublishedAction(action)).toBe(true);
    expect(isMobilePublishedAction("unpublish")).toBe(false);
    expect(isMobilePublishedAction("")).toBe(false);
    expect(isMobilePublishedAction(undefined)).toBe(false);
  });

  it("maps each toggle to the same permission as the web dashboard buttons", () => {
    expect(MOBILE_PUBLISHED_ACTION_PERMISSION.toggle_breaking).toBe("articles.publish");
    expect(MOBILE_PUBLISHED_ACTION_PERMISSION.toggle_featured).toBe("articles.feature");
    expect(MOBILE_PUBLISHED_ACTION_PERMISSION.toggle_hidden).toBe("articles.publish");
  });
});
