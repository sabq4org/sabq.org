import { describe, expect, it } from "vitest";
import { buildLocalizedCategoryBundleUrl } from "../../client/src/hooks/useLocalizedCategoryBundle";

describe("localized category SPA bundle", () => {
  it("builds a language/category/page-specific request without dropping page 2", () => {
    const url = new URL(buildLocalizedCategoryBundleUrl("en", "world news", "2"), "https://sabq.org");

    expect(url.pathname).toBe("/api/edge/edition-bundle");
    expect(url.searchParams.get("lang")).toBe("en");
    expect(url.searchParams.get("category")).toBe("world news");
    expect(url.searchParams.get("page")).toBe("2");
  });
});
