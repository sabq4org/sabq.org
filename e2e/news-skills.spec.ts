import { test, expect } from "@playwright/test";
import type { ViteDevServer } from "vite";
import { createNewsSkillsPreview } from "./news-skills-server";

let server: ViteDevServer;
let baseURL: string;
const url = "/news?data=worst";
test.beforeAll(async () => {
  server = await createNewsSkillsPreview();
  baseURL = server.resolvedUrls!.local[0];
});
test.afterAll(async () => { await server?.close(); });

async function openFixture(page: import("@playwright/test").Page, path: string) {
  await page.goto(new URL(path, baseURL).href);
  await expect(page.getByTestId("news-fixture-toolbar")).toBeVisible();
}
const noOverflow = (page: import("@playwright/test").Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
test.use({ launchOptions: process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {} });

test.describe("NewsPage timeline (local fixture)", () => {
  for (const width of [320, 390, 1440]) {
    test(`worst-case RTL timeline has no document overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFixture(page, url);
      await expect(page.getByTestId("heading-news")).toBeVisible();
      await expect(page.locator("[data-testid^=\"news-row-\"]").first()).toBeVisible();
      await noOverflow(page);
    });
  }

  test("first story is inside the first screen", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFixture(page, "/news?data=demo");
    const box = await page.locator("[data-testid^=\"news-row-\"]").first().boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeLessThan(900);
  });

  test("view toggle switches between timeline and grid with 40px targets", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFixture(page, url);
    for (const id of ["button-view-grid", "button-view-list"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(40);
      expect(box!.height).toBeGreaterThanOrEqual(40);
    }
    await page.getByTestId("button-view-grid").click();
    await expect(page.locator("[data-testid^=\"news-card-\"]").first()).toBeVisible();
    await page.getByTestId("button-view-list").click();
    await expect(page.locator("[data-testid^=\"news-row-\"]").first()).toBeVisible();
  });

  test("load more appends older stories", async ({ page }) => {
    await openFixture(page, "/news?data=huge");
    const rows = page.locator("[data-testid^=\"news-row-\"]");
    await expect(rows).toHaveCount(20);
    await page.getByTestId("button-load-more").click();
    await expect(rows).toHaveCount(40);
  });

  test("search no-match shows the empty state and clearing restores the list", async ({ page }) => {
    await openFixture(page, url);
    await page.getByTestId("input-search-news").fill("مصطلح لا يظهر في أي خبر");
    await expect(page.getByTestId("news-empty")).toBeVisible();
    await page.getByTestId("button-clear-filters").click();
    await expect(page.getByTestId("input-search-news")).toHaveValue("");
    await expect(page.locator("[data-testid^=\"news-row-\"]").first()).toBeVisible();
  });

  test("empty data shows the empty state", async ({ page }) => {
    await openFixture(page, "/news?data=empty");
    await expect(page.getByTestId("news-empty")).toBeVisible();
  });

  test("API error has a distinct error state", async ({ page }) => {
    await openFixture(page, "/news?data=error");
    await expect(page.getByTestId("news-api-error")).toBeVisible();
    await expect(page.getByTestId("news-empty")).toHaveCount(0);
  });

  test("dark mode and reduced motion stay usable", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await openFixture(page, url);
    await page.getByTestId("news-fixture-toolbar").getByRole("button", { name: "Dark" }).click();
    await expect(page.locator("[data-testid^=\"news-row-\"]").first()).toBeVisible();
    await expect(page.locator(".news-listing-page")).toHaveAttribute("dir", "rtl");
    await noOverflow(page);
  });
});
