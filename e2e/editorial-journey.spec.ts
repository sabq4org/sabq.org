import { test, expect, type Page, type Response } from "@playwright/test";

/**
 * رحلة الخبر كاملة: دخول المحرر ← كتابة ← مسودة ← نشر ← ظهور للقارئ.
 *
 * تكتب في القاعدة، فلا تعمل إلا على خادم محلي بقاعدة مؤقتة
 * (.github/workflows/editorial-journey.yml يجهزها ثم يحذفها).
 */
const baseUrl = process.env.PW_BASE_URL || "http://localhost:5000";
const isLocal = ["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname);

async function login(page: Page) {
  await test.step("دخول المحرر بالبريد", async () => {
    await page.goto("/login");
    await page.getByTestId("tab-email").click();
    await page.getByTestId("input-email").fill(process.env.JOURNEY_EDITOR_EMAIL!);
    await page.getByTestId("input-password").fill(process.env.JOURNEY_EDITOR_PASSWORD!);
    await page.getByTestId("button-login").click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 60_000 });
  });
}

async function writeArticle(page: Page, title: string, body: string) {
  await test.step("كتابة الخبر", async () => {
    await page.goto("/dashboard/articles/new");
    await page.getByTestId("input-title").fill(title, { timeout: 90_000 });
    await page.getByTestId("rich-text-editor-content").click();
    await page.keyboard.insertText(body);
    await page.getByTestId("select-category").click();
    await page.getByRole("option", { name: "محليات" }).click();
  });
}

const isCreate = (r: Response) =>
  r.request().method() === "POST" && new URL(r.url()).pathname === "/api/admin/articles";

test.describe("رحلة الخبر من الدخول إلى الظهور", () => {
  test.skip(
    !isLocal || !process.env.JOURNEY_EDITOR_EMAIL || !process.env.JOURNEY_EDITOR_PASSWORD,
    "محلي فقط، ويحتاج JOURNEY_EDITOR_EMAIL و JOURNEY_EDITOR_PASSWORD",
  );
  // أول فتح للمحرر على خادم التطوير يجمّع مئات الوحدات.
  test.setTimeout(180_000);
  // bypassCSP: خادم التطوير يرسل مئات بلاغات CSP من ملفات Vite فتستهلك حد طلبات
  // الكتابة، ويُرفض النشر بـ429. لا علاقة لها بما نختبره.
  test.use({ actionTimeout: 30_000, bypassCSP: true });

  test("محرر يكتب خبرًا وينشره فيظهر للقارئ", async ({ page, browser }) => {
    const title = `افتتاح حديقة عامة جديدة في حي النرجس ${Date.now()}`;
    const body = "افتتحت الأمانة اليوم حديقة عامة جديدة تضم مسارات للمشي ومناطق ألعاب للأطفال.";

    await login(page);
    await writeArticle(page, title, body);

    const reader = await browser.newContext({ baseURL: baseUrl, locale: "ar-SA", bypassCSP: true });

    const { id, slug } = await test.step("حفظ المسودة: محفوظة وغير ظاهرة للقارئ", async () => {
      const saved = page.waitForResponse(isCreate);
      await page.getByTestId("button-save-draft").click();
      const response = await saved;
      expect(response.ok(), await response.text()).toBe(true);
      const draft = await response.json();
      expect(draft.status).toBe("draft");
      expect((await reader.request.get(`/api/articles/${draft.slug}`)).status()).toBe(404);
      // المحرر ينتقل إلى قائمة الأخبار بعد الحفظ بثانية.
      await expect(page).toHaveURL(/\/dashboard\/articles$/);
      return draft as { id: string; slug: string };
    });

    await test.step("فتح المسودة ونشرها", async () => {
      await page.goto(`/dashboard/articles/${id}/edit`);
      await expect(page.getByTestId("input-title")).toHaveValue(title);
      const published = page.waitForResponse(
        (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === `/api/admin/articles/${id}`,
      );
      await page.getByTestId("button-publish").click();
      const response = await published;
      expect(response.ok(), await response.text()).toBe(true);
      expect((await response.json()).status).toBe("published");
    });

    await test.step("الظهور للقارئ في صفحة الخبر والرئيسية", async () => {
      const readerPage = await reader.newPage();
      await readerPage.goto(`/article/${slug}`);
      await expect(readerPage.getByRole("heading", { name: title }).first()).toBeVisible({ timeout: 60_000 });
      await expect(readerPage.getByText(body).first()).toBeVisible();
      await readerPage.goto("/");
      await expect(readerPage.getByText(title).first()).toBeVisible({ timeout: 60_000 });
    });

    await reader.close();
  });

  test("«نشر» مباشرة بعد «حفظ كمسودة» لا ينشئ خبرًا ثانيًا", async ({ page }) => {
    let created = 0;
    page.on("response", (r) => {
      if (isCreate(r) && r.ok()) created += 1;
    });
    await login(page);
    await writeArticle(page, `تدشين مسار جديد للمشاة ${Date.now()}`, "دشنت الأمانة اليوم مسارًا جديدًا للمشاة في الحي.");

    const saved = page.waitForResponse(isCreate);
    await page.getByTestId("button-save-draft").click();
    await saved;
    // المحرر المستعجل: يضغط «نشر» إن بقي الزر أمامه بعد الحفظ.
    await page.getByTestId("button-publish").click({ timeout: 2_000 }).catch(() => {});
    await expect(page).toHaveURL(/\/dashboard\/articles$/);
    expect(created).toBe(1);
  });
});
