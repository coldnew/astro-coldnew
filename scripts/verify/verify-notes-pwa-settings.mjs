import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, devices, webkit } from 'playwright';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-pwa-settings-' });
async function openSettings(page) {
  // Phones have a ⚙︎ on the home besides the sidebar's 設定: take the one in view.
  const settings = page
    .getByRole('button', { name: '設定', exact: true })
    .filter({ visible: true })
    .first();
  if (!(await settings.isVisible()))
    // Phones hide the sidebar toggle; the tab bar's 頁面 opens the sidebar.
    await page
      .getByRole('button', { name: '開啟筆記側欄', exact: true })
      .or(page.getByRole('button', { name: '頁面', exact: true }))
      .click();
  await settings.click();
  await page.getByRole('button', { name: '主畫面 App', exact: true }).click();
}
try {
  for (const engine of [chromium, webkit]) {
    const browser = await fixture.launch(engine);
    const context = await browser.newContext(devices['iPad Pro 11']);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${fixture.origin}/notes`);
    await page.waitForFunction(
      async () =>
        (await navigator.serviceWorker.getRegistration('/app'))?.active
          ?.state === 'activated',
      undefined,
      { timeout: 45000 }
    );
    await openSettings(page);
    await page.locator('[data-pwa-state="ready"]').waitFor();
    await page.evaluate(() => {
      window.pwaEditorMarker = 'kept';
    });
    await page
      .getByRole('button', { name: '檢查介面更新', exact: true })
      .click();
    await page
      .getByText('已檢查更新。若有新版，會先準備完成並等待舊視窗關閉。', {
        exact: true,
      })
      .waitFor();
    assert.equal(await page.evaluate(() => window.pwaEditorMarker), 'kept');
    await page.getByText('瀏覽器分頁', { exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    const check = await page
      .getByRole('button', { name: '檢查介面更新', exact: true })
      .boundingBox();
    assert(check.height >= 44);
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/pwa-settings-${engine.name()}.png`,
    });
    // Browser storage denial stays visible without an editor reload or deletion.
    await page.evaluate(() => {
      navigator.serviceWorker.getRegistration = async () => {
        throw new Error('Storage denied');
      };
    });
    await page
      .getByRole('button', { name: '檢查介面更新', exact: true })
      .click();
    await page.locator('[data-pwa-state="unavailable"]').waitFor();
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'standalone', { value: true })
    );
    await page.reload();
    await openSettings(page);
    await page.getByText('獨立 App 視窗', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(
      `${engine.name()}: real worker readiness, explicit update check, narrow layout and storage failure passed`
    );
  }
  const proxy = await fixture.networkProxy();
  const browser = await fixture.launch(chromium, {
    args: [
      '--host-resolver-rules=MAP notes.test 127.0.0.1',
      '--no-proxy-server',
    ],
  });
  const page = await browser.newPage();
  const insecureOrigin = proxy.origin.replace('127.0.0.1', 'notes.test');
  await page.goto(`${insecureOrigin}/notes`);
  assert.equal(await page.evaluate(() => isSecureContext), false);
  await openSettings(page);
  await page.locator('[data-pwa-state="insecure"]').waitFor();
  assert.equal(
    await page
      .getByRole('button', { name: '檢查介面更新', exact: true })
      .isDisabled(),
    true
  );
  await browser.close();
  console.log(
    'Non-localhost HTTP: online settings usable, honest HTTPS requirement and no update attempt'
  );
} finally {
  await fixture.close();
}
