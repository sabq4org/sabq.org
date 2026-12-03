import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  goneHtmlResponse,
  isIndexNowKeyPath,
  seoRequestPath,
} from "../../functions/_middleware.js";
import { resolveDocumentLocale } from "../../client/src/contexts/LanguageContext";

describe("trilingual edge SEO & crawler guards", () => {
  it("proxies IndexNow verification key files without touching standard static .txt files", () => {
    expect(isIndexNowKeyPath("/a1b2c3d4e5f60718293a4b5c6d7e8f90.txt")).toBe(true);
    expect(isIndexNowKeyPath("/custom-key.txt", { INDEXNOW_KEY: "custom-key" })).toBe(true);
    expect(isIndexNowKeyPath("/robots.txt")).toBe(false);
    expect(isIndexNowKeyPath("/llms.txt")).toBe(false);
    expect(isIndexNowKeyPath("/ads.txt")).toBe(false);
    expect(isIndexNowKeyPath("/app-ads.txt")).toBe(false);
    expect(isIndexNowKeyPath("/notes.txt")).toBe(false);
  });

  it("preserves pagination query for Arabic, English, and Urdu category surfaces", () => {
    expect(seoRequestPath("https://sabq.org/category/saudi?page=2&utm_source=x")).toBe(
      "/category/saudi?page=2",
    );
    expect(seoRequestPath("https://sabq.org/en/category/world?page=3&utm_medium=y")).toBe(
      "/en/category/world?page=3",
    );
    expect(seoRequestPath("https://sabq.org/ur/category/saudi?page=2")).toBe(
      "/ur/category/saudi?page=2",
    );
  });

  it("localizes 410 Gone HTML responses for AR, EN, and UR paths", async () => {
    const arRes = goneHtmlResponse("/article/foo");
    expect(arRes.status).toBe(410);
    expect(await arRes.text()).toContain('lang="ar" dir="rtl"');

    const enRes = goneHtmlResponse("/en/article/foo");
    expect(enRes.status).toBe(410);
    const enBody = await enRes.text();
    expect(enBody).toContain('lang="en" dir="ltr"');
    expect(enBody).toContain("no longer available");

    const urRes = goneHtmlResponse("/ur/article/foo");
    expect(urRes.status).toBe(410);
    const urBody = await urRes.text();
    expect(urBody).toContain('lang="ur" dir="rtl"');
    expect(urBody).toContain("مواد اب دستیاب نہیں");
  });

  it("implements EN and UR article SSR routes in web-next matching isSsrPath", () => {
    const root = process.cwd();
    expect(
      fs.existsSync(path.join(root, "web-next/app/en/article/[slug]/page.tsx")),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(root, "web-next/app/ur/article/[slug]/page.tsx")),
    ).toBe(true);
  });

  it("preserves lang=ur and dir=rtl on /ur routes even when LanguageContext state is English", () => {
    expect(resolveDocumentLocale("/ur", "en")).toEqual({ lang: "ur", dir: "rtl" });
    expect(resolveDocumentLocale("/ur/article/8ite383", "en")).toEqual({ lang: "ur", dir: "rtl" });
    expect(resolveDocumentLocale("/ur/article/8ite383", "ar")).toEqual({ lang: "ur", dir: "rtl" });
    expect(resolveDocumentLocale("/en", "ar")).toEqual({ lang: "en", dir: "ltr" });
    expect(resolveDocumentLocale("/en/article/sample", "ar")).toEqual({ lang: "en", dir: "ltr" });
    expect(resolveDocumentLocale("/article/8ite383", "ar")).toEqual({ lang: "ar", dir: "rtl" });
    expect(resolveDocumentLocale("/urban", "en")).toEqual({ lang: "en", dir: "ltr" });
    expect(resolveDocumentLocale("/english", "ar")).toEqual({ lang: "ar", dir: "rtl" });
  });
});
