import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const selectLimitMock = vi.fn();
vi.mock("../../server/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: selectLimitMock,
        }),
      }),
    }),
  },
}));

import {
  redirectTargetWithSearch,
  slugRedirectMiddleware,
} from "../../server/middleware/slugRedirect";

describe("slug redirect keeps measurement tags", () => {
  it("appends the inbound query onto the canonical path", () => {
    const target = redirectTargetWithSearch(
      "/article/english-slug",
      "/article/خبر?utm_source=x&utm_medium=social&utm_campaign=sabqorg&utm_content=post-1",
    );
    const url = new URL(`https://sabq.org${target}`);
    expect(url.pathname).toBe("/article/english-slug");
    expect(url.searchParams.get("utm_source")).toBe("x");
    expect(url.searchParams.get("utm_medium")).toBe("social");
    expect(url.searchParams.get("utm_campaign")).toBe("sabqorg");
    expect(url.searchParams.get("utm_content")).toBe("post-1");
  });

  it("leaves a path without a query unchanged", () => {
    expect(redirectTargetWithSearch("/category/saudi", "/category/سعودي")).toBe("/category/saudi");
  });
});

describe("slugRedirectMiddleware category canonical parity", () => {
  it("301-redirects non-Arabic legacy category slugs to englishSlug and preserves query", async () => {
    selectLimitMock.mockResolvedValueOnce([{ englishSlug: "CWtMvGT" }]);
    const redirect = vi.fn();
    const next = vi.fn();
    await slugRedirectMiddleware(
      { path: "/category/saudi", originalUrl: "/category/saudi?utm_source=x", url: "/category/saudi?utm_source=x" } as never,
      { redirect } as never,
      next,
    );
    expect(redirect).toHaveBeenCalledWith(301, "/category/CWtMvGT?utm_source=x");
    expect(next).not.toHaveBeenCalled();
  });

  it("does not redirect when category path already matches englishSlug", async () => {
    selectLimitMock.mockResolvedValueOnce([{ englishSlug: "CWtMvGT" }]);
    const redirect = vi.fn();
    const next = vi.fn();
    await slugRedirectMiddleware(
      { path: "/category/CWtMvGT", originalUrl: "/category/CWtMvGT", url: "/category/CWtMvGT" } as never,
      { redirect } as never,
      next,
    );
    expect(redirect).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it("public SPA category links prefer englishSlug over raw slug", () => {
    const root = resolve(import.meta.dirname, "../..");
    const files = [
      "client/src/components/Footer.tsx",
      "client/src/components/CategoryPills.tsx",
      "client/src/components/CategoriesDirectory.tsx",
      "client/src/components/QuadCategoriesBlock.tsx",
      "client/src/pages/ArticleDetail.tsx",
      "client/src/components/InfographicDetail.tsx",
      "client/src/components/infographic/InfographicMetaPanel.tsx",
      "client/src/components/lite/LiteSidebar.tsx",
      "client/src/pages/ArchivePage.tsx",
    ];
    for (const rel of files) {
      const content = readFileSync(resolve(root, rel), "utf8");
      const matches = [...content.matchAll(/\/category\/\$\{([^}]+)\}/g)];
      expect(matches.length, `${rel} should contain at least one category link`).toBeGreaterThan(0);
      for (const [, expr] of matches) {
        expect(expr, `${rel} category link must prefer englishSlug`).toContain("englishSlug");
      }
    }
  });
});
