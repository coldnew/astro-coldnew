import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { createNotesHarness, until } from '../lib/notes-harness.mjs';

// Every screen offline: a read the app made online (here the backlinks of a
// page) answers from this device's copy when the server cannot be reached.
const fixture = await createNotesHarness({ prefix: 'notes-offline-reads-' });
const mirrored = (page, id) =>
  page.evaluate(
    (id) =>
      new Promise((resolve) => {
        const open = indexedDB.open('notes-offline-reading', 1);
        open.onerror = () => resolve(false);
        open.onsuccess = () => {
          const get = open.result
            .transaction('pages')
            .objectStore('pages')
            .get(id);
          get.onsuccess = () => {
            open.result.close();
            resolve(Boolean(get.result));
          };
          get.onerror = () => resolve(false);
        };
      }),
    id
  );
try {
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name();
    const target = (
      await fixture.api('page', {
        frontmatter: { title: `目標 ${name}`, workspaceId: 'personal' },
        markdown: `被連結的頁面。\n\n- [ ] 離線待辦 ${name}\n`,
      })
    ).post;
    await fixture.api('page', {
      frontmatter: { title: `來源 ${name}`, workspaceId: 'personal' },
      markdown: `看 [目標](page:${target.id})。\n`,
    });
    const proxy = await fixture.networkProxy();
    const browser = await fixture.launch(engine);
    const page = await (await browser.newContext()).newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(
      `${proxy.origin}/notes?workspace=personal&path=${encodeURIComponent(target.path)}`
    );
    const backlinks = page.getByRole('region', { name: '反向連結' });
    await backlinks.getByText('1 個反向連結').waitFor();
    await until(() => mirrored(page, target.id), Boolean, {
      timeoutMs: 30000,
      label: `${name}: page mirrored`,
    });
    await until(
      () =>
        page.evaluate(
          () =>
            new Promise((resolve) => {
              const open = indexedDB.open('offline-reads', 1);
              open.onerror = () => resolve(false);
              open.onsuccess = () => {
                const keys = open.result
                  .transaction('reads')
                  .objectStore('reads')
                  .getAllKeys();
                keys.onsuccess = () => {
                  open.result.close();
                  resolve(
                    keys.result.some((key) => key.includes('index/tasks'))
                  );
                };
                keys.onerror = () => resolve(false);
              };
            })
        ),
      Boolean,
      { timeoutMs: 30000, label: `${name}: tasks kept` }
    );

    proxy.setOnline(false);
    await page.reload();
    await page.getByText('被連結的頁面。').first().waitFor({ timeout: 30000 });
    await backlinks.getByText('1 個反向連結').waitFor();
    // 待辦 was never opened online: the mirror round kept its first view.
    await page.goto(`${proxy.origin}/notes?workspace=personal&view=tasks`);
    await page
      .getByText(`離線待辦 ${name}`)
      .first()
      .waitFor({ timeout: 30000 });
    // Quick search matches page text on the device (no server search).
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox', { name: '搜尋筆記' }).fill('被連結');
    await page
      .getByRole('listbox', { name: '搜尋結果' })
      .getByText(`目標 ${name}`)
      .waitFor();
    await page.keyboard.press('Escape');
    // Server-only screens say it in words, not the browser's text.
    await page.getByText('垃圾桶', { exact: true }).first().click();
    await page
      .getByText(/^連不到筆記服務/)
      .first()
      .waitFor();
    assert.equal(
      await page.getByText(/Load failed|Failed to fetch|NetworkError/).count(),
      0
    );
    assert.deepEqual(errors, [], `${name}: browser errors`);
    await browser.close();
    proxy.setOnline(true);
  }
  console.log('offline read copies verified');
} finally {
  await fixture.close();
}
