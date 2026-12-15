import { test, expect, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// صفحة إعدادات النظام كاملة ببيانات مماثلة للإنتاج (12-07)، مع لوحة تحكم بديلة لا تحتاج تسجيل دخول.
let vite: ViteDevServer;
let base: string;
test.beforeAll(async () => {
  vite = await createServer({
    configFile: false, root: process.cwd(), cacheDir: path.resolve('node_modules/.cache/system-settings-' + process.pid), plugins: [react()],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: [
        { find: '@/components/DashboardLayout', replacement: path.resolve('e2e/fixtures/dashboard-layout-stub.tsx') },
        { find: '@shared', replacement: path.resolve('shared') },
        { find: '@', replacement: path.resolve('client/src') },
      ],
    },
    optimizeDeps: { entries: ['e2e/fixtures/system-settings.html'], include: ['react', 'react-dom/client', 'react/jsx-runtime', '@tanstack/react-query'] },
    server: { host: '127.0.0.1', port: 0 }, logLevel: 'error',
  });
  await vite.listen(); base = vite.resolvedUrls!.local[0];
});
test.afterAll(async () => { await vite?.close(); });

interface Calls { announcement: unknown[]; ads: unknown[]; blocks: Record<string, unknown[]>; editor: unknown[] }

async function mockApi(page: Page) {
  const calls: Calls = { announcement: [], ads: [], blocks: {}, editor: [] };
  const state = {
    announcement: { message: 'يرجى الانتباه .. عدم نشر خبر المعدات لوجود أخطاء في المادة ولا يوجد مصدر', type: 'warning', isActive: false, durationType: 'never', expiresAt: null as string | null },
    celebration: { enabled: false, years: 19 },
    ads: true,
    blocks: {
      'pro-league': { visible: true, manualChampionTeamId: null, startAt: null, endAt: null },
      'world-cup': { visible: false, manualChampionTeamId: 9, startAt: null, endAt: null },
      'kings-cup': { visible: false, manualChampionTeamId: null, startAt: '2026-08-15T21:00:00.000Z', endAt: null },
      'asian-cup': { visible: false, manualChampionTeamId: null, startAt: null, endAt: null },
      'gulf-cup': { visible: false, manualChampionTeamId: null, startAt: null, endAt: null },
    } as Record<string, Record<string, unknown>>,
    editorV2: true,
    flags: { validation: true, revisionHistory: true, updateLine: false },
  };
  page.on('pageerror', (e) => console.error('UI runtime error:', e.message));
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }));
  await page.route('**/api/csrf-token', (r) => r.fulfill({ json: { csrfToken: 't' } }));
  await page.route('**/api/system/announcement', async (r) => {
    if (r.request().method() === 'POST') { const b = r.request().postDataJSON(); calls.announcement.push(b); Object.assign(state.announcement, b); }
    await r.fulfill({ json: state.announcement });
  });
  await page.route('**/api/celebration-mode', async (r) => {
    if (r.request().method() === 'POST') Object.assign(state.celebration, r.request().postDataJSON());
    await r.fulfill({ json: state.celebration });
  });
  await page.route('**/api/system/dms-top-ads', async (r) => {
    if (r.request().method() === 'POST') { const b = r.request().postDataJSON(); calls.ads.push(b); state.ads = b.showTopAds; }
    await r.fulfill({ json: { showTopAds: state.ads } });
  });
  await page.route(/\/api\/system\/[a-z-]+-block$/, async (r) => {
    const slug = new URL(r.request().url()).pathname.split('/').pop()!.replace(/-block$/, '');
    if (r.request().method() === 'POST') { const b = r.request().postDataJSON(); (calls.blocks[slug] ??= []).push(b); Object.assign(state.blocks[slug], b); }
    await r.fulfill({ json: state.blocks[slug] });
  });
  await page.route(/\/api\/(rsl|world-cup|kings-cup|asian-cup|gulf-cup)\/teams$/, (r) =>
    r.fulfill({ json: { teams: [{ id: 9, name: 'إسبانيا' }, { id: 1, name: 'السعودية' }, { id: 2, name: 'الهلال' }] } }));
  await page.route('**/api/system/summary-audio-settings', (r) => r.fulfill({ json: {
    settings: { primaryProvider: 'humain', humainVoiceId: 'h1', elevenlabsVoiceId: 'e1' },
    humainVoices: [{ id: 'h1', name: 'عبدالله', description: 'سعودي نجدي · رجل' }, { id: 'h2', name: 'نورة' }],
    elevenlabsVoices: [{ id: 'e1', name: 'علي — راوي سعودي عميق' }],
    geminiVoices: [{ id: 'Orus', name: 'Orus' }],
    configured: { gemini: true, humain: true, elevenlabs: true },
  } }));
  await page.route(/\/api\/(admin\/)?editor-ui\/flags$/, async (r) => {
    if (r.request().method() !== 'GET') { const b = r.request().postDataJSON(); calls.editor.push(b); state.editorV2 = b.editorV2; }
    await r.fulfill({ json: { editorV2: state.editorV2 } });
  });
  await page.route('**/api/admin/publish-first/flags', async (r) => {
    if (r.request().method() === 'PUT') Object.assign(state.flags, r.request().postDataJSON());
    await r.fulfill({ json: { flags: state.flags } });
  });
  return calls;
}

/** لقطة كاملة: حاوية التمرير البديلة تأخذ طول المحتوى ثم تعود. */
async function fullPageShot(page: Page, file: string) {
  await page.evaluate(() => { (document.querySelector('[data-testid="dashboard-scroll"]') as HTMLElement).style.height = 'auto'; });
  await page.screenshot({ path: file, fullPage: true });
  await page.evaluate(() => { (document.querySelector('[data-testid="dashboard-scroll"]') as HTMLElement).style.height = '100vh'; });
}

test('live map reflects production values and jumps to the setting', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mockApi(page);
  await page.goto(`${base}e2e/fixtures/system-settings.html`);
  await expect(page.getByTestId('text-page-title')).toHaveText('إعدادات النظام');
  // ظاهر الآن: الإعلانات + دوري روشن فقط
  await expect(page.getByTestId('text-live-count')).toHaveText('2');
  await expect(page.getByTestId('row-tournament-pro-league')).toContainText('يظهر الآن');
  await expect(page.getByTestId('row-tournament-kings-cup')).toContainText('معطّل');
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('desktop-top.png') });
  await fullPageShot(page, testInfo.outputPath('desktop-full.png'));
  // الضغط على مكان التنبيه في الصفحة المصغّرة يفتح محرّره
  await page.getByRole('button', { name: 'مكان التنبيه العام' }).click();
  await expect(page.getByTestId('textarea-announcement-message')).toBeVisible();
  await expect(page.getByTestId('textarea-announcement-message')).toHaveValue(/عدم نشر خبر المعدات/);
});

test('announcement goes live only after confirmation, then can be undone', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto(`${base}e2e/fixtures/system-settings.html`);
  await page.getByTestId('switch-announcement-active').click();
  await expect(page.getByRole('alertdialog')).toContainText('نشر التنبيه');
  expect(calls.announcement).toHaveLength(0);
  await page.getByTestId('button-confirm-setting').click();
  await expect.poll(() => calls.announcement.length).toBe(1);
  expect(calls.announcement[0]).toMatchObject({ isActive: true, type: 'warning' });
  await expect(page.getByTestId('switch-announcement-active')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('text-live-count')).toHaveText('3');
  await page.getByRole('button', { name: 'تراجع' }).first().click();
  await expect.poll(() => calls.announcement.length).toBe(2);
  expect(calls.announcement[1]).toMatchObject({ isActive: false });
});

test('hiding ads asks first; tournament window edits use the save bar and reject end before start', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto(`${base}e2e/fixtures/system-settings.html`);
  await page.getByTestId('switch-dms-top-ads').click();
  await page.getByRole('button', { name: 'إلغاء' }).click();
  expect(calls.ads).toHaveLength(0);
  await page.getByTestId('switch-dms-top-ads').click();
  await page.getByTestId('button-confirm-setting').click();
  await expect.poll(() => calls.ads).toEqual([{ showTopAds: false }]);

  const row = page.getByTestId('row-tournament-world-cup');
  await row.getByRole('button', { name: /ضبط/ }).click();
  const inputs = page.locator('#ss-tour-world-cup ~ .ss-exp input[type="datetime-local"]');
  await inputs.nth(0).fill('2026-12-20T10:00');
  await inputs.nth(1).fill('2026-12-10T10:00');
  await expect(page.getByTestId('system-settings-savebar')).toHaveClass(/is-show/);
  await page.getByTestId('button-save-all-settings').click();
  await expect(page.getByText('لم يُحفظ كل شيء', { exact: true })).toBeVisible();
  expect(calls.blocks['world-cup'] ?? []).toHaveLength(0);
  await inputs.nth(1).fill('2027-01-10T10:00');
  await page.getByTestId('button-save-all-settings').click();
  await expect.poll(() => calls.blocks['world-cup']?.length ?? 0).toBe(1);
  expect(calls.blocks['world-cup'][0]).toMatchObject({ startAt: expect.any(String), endAt: expect.any(String) });
});

test('search filters settings and shows an empty state', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${base}e2e/fixtures/system-settings.html`);
  // مسودة غير محفوظة تبقى بعد البحث في قسم آخر ثم مسحه
  await page.getByRole('button', { name: 'تحرير التنبيه' }).click();
  await page.getByTestId('textarea-announcement-message').fill('نص تجريبي لم يُحفظ');
  await expect(page.getByTestId('system-settings-savebar')).toHaveClass(/is-show/);
  await page.getByTestId('textarea-announcement-message').blur();
  await page.keyboard.press('/');
  await page.keyboard.type('صوت');
  await expect(page.getByTestId('section-voice')).toBeVisible();
  await expect(page.getByTestId('section-tournaments')).toBeHidden();
  await page.getByTestId('input-settings-search').fill('لا شيء هنا');
  await expect(page.getByRole('status').filter({ hasText: 'لا يوجد إعداد' })).toBeVisible();
  await page.getByTestId('input-settings-search').fill('');
  await expect(page.getByTestId('textarea-announcement-message')).toHaveValue('نص تجريبي لم يُحفظ');
  await expect(page.getByTestId('system-settings-savebar')).toHaveClass(/is-show/);
});

test('phone layout has no horizontal overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto(`${base}e2e/fixtures/system-settings.html`);
  await expect(page.getByTestId('text-live-count')).toHaveText('2');
  const overflow = await page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="dashboard-scroll"]')!;
    return scroller.scrollWidth - scroller.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('phone-top.png') });
  await fullPageShot(page, testInfo.outputPath('phone-full.png'));
});
