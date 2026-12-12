import { expect, test } from "@playwright/test";
import path from "node:path";
import { createServer, type ViteDevServer } from "vite";

let vite: ViteDevServer;
let base: string;

test.beforeAll(async () => {
  vite = await createServer({
    configFile: path.resolve("vite.config.ts"),
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
  });
  await vite.listen();
  base = vite.resolvedUrls!.local[0];
});
test.afterAll(async () => { await vite?.close(); });

const hero = ["الخبر الأول", "الخبر الثاني", "الخبر الثالث"].map((title, i) => ({
  id: String(i), slug: `story-${i}`, title, newsType: i === 1 ? "breaking" : "regular",
  imageUrl: `https://media.sabq.org/news/2026/12/abc-${i}/w1600.webp`,
}));

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
test.beforeEach(async ({ page }) => {
  await page.route("https://media.sabq.org/**", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"/>',
  }));
  await page.route("**/api/**", route => route.fulfill({ json: null }));
});

for (const status of [200, 404]) {
  test(`the home feed starts before the page module resolves (${status})`, async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let blocked = false;
    let requests = 0;
    await page.route("**/src/pages/Home.tsx*", async route => {
      blocked = true;
      await gate;
      await route.continue();
    });
    await page.route("**/api/homepage-lite", route => {
      requests++;
      if (status === 404 && requests === 1) return route.fulfill({ status, json: { message: "missing" } });
      return route.fulfill({ json: { hero } });
    });
    try {
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await expect.poll(() => blocked).toBe(true);
      await expect.poll(() => requests).toBe(1);
    } finally {
      release();
    }
    if (status === 404) {
      await expect(page.getByText("حدث خطأ في تحميل الصفحة الرئيسية")).toBeVisible();
      expect(requests).toBe(1);
      await page.getByRole("button", { name: "إعادة المحاولة" }).click();
    }
    const images = page.locator("main article:visible img");
    await expect(images).toHaveCount(3);
    await expect(images.first()).toHaveAttribute("alt", hero[1].title);
    await expect(images.first()).toHaveAttribute("fetchpriority", "high");
    // At 3x DPR the lead needs >960 pixels. A 144px thumbnail needs only 432.
    await expect.poll(() => images.evaluateAll(nodes => nodes.map(node =>
      (node as HTMLImageElement).currentSrc.split("/").pop(),
    ))).toEqual(["w1600.webp", "w480.webp", "w480.webp"]);
    expect(requests).toBe(status === 404 ? 2 : 1);
  });
}

test("the cached Arabic feed remains visible while the new response is pending", async ({ page }) => {
  await page.addInitScript(hero => {
    localStorage.setItem("sabq:homepage-lite:v1", JSON.stringify({
      savedAt: Date.now(), data: { hero: [hero[0]] },
    }));
  }, hero);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/homepage-lite", async route => {
    await gate;
    await route.fulfill({ json: { hero } });
  });
  const title = page.locator("main h1:visible");
  try {
    await page.goto(new URL("/ar", base).href, { waitUntil: "domcontentloaded" });
    await expect(title).toHaveText(hero[0].title);
  } finally {
    release();
  }
  await expect(title).toHaveText(hero[1].title);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("the preview still requests Infath and the feed only on its own route", async ({ page }) => {
  let feeds = 0;
  let infath = 0;
  await page.route("**/api/homepage-lite", route => {
    feeds++;
    return route.fulfill({ json: { hero } });
  });
  await page.route("**/api/infath", route => {
    infath++;
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(new URL("/login", base).href);
  await expect(page.getByTestId("tab-email")).toBeVisible();
  expect(feeds).toBe(0);
  await page.goto(new URL("/v2", base).href);
  await expect(page.locator("main h1:visible")).toHaveText(hero[1].title);
  await expect.poll(() => infath).toBe(1);
  expect(feeds).toBe(1);
});

test("an unavailable thumbnail falls back to the original image", async ({ page }) => {
  await page.route("**/api/homepage-lite", route => route.fulfill({ json: { hero } }));
  let failed = 0;
  await page.route("**/abc-0/w480.webp", route => {
    failed++;
    return route.fulfill({ status: 404, body: "" });
  });
  await page.goto(base);
  const thumbnail = page.locator("main article:visible img").nth(1);
  await expect.poll(() => failed).toBe(1);
  await expect.poll(() => thumbnail.evaluate(node => {
    const image = node as HTMLImageElement;
    return image.naturalWidth > 0 && image.currentSrc;
  })).toBe(hero[0].imageUrl);
});
