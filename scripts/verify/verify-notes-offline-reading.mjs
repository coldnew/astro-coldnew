import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { chromium, devices, firefox, webkit } from 'playwright';
import { createNotesHarness, until, waitSaved } from '../lib/notes-harness.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-offline-reading-' });
const chunk = (name, data) => {
  const content = Buffer.concat([Buffer.from(name), data]);
  let crc = 0xffffffff;
  for (const byte of content) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, content, checksum]);
};
const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0, 255]))),
  chunk('IEND', Buffer.alloc(0)),
]);
const copies = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('notes-offline-reading', 1);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('pages');
          const all = tx.objectStore('pages').getAll();
          tx.oncomplete = () => {
            db.close();
            resolve(
              all.result.map(({ assets, ...page }) => ({
                ...page,
                assets: assets.map((asset) => ({
                  name: asset.name,
                  size: asset.bytes.byteLength,
                })),
              }))
            );
          };
          tx.onabort = () => reject(tx.error);
        };
        request.onerror = () => reject(request.error);
      })
  );
async function controls(page) {
  await page.getByRole('button', { name: '頁面設定', exact: true }).click();
  await page.getByRole('heading', { name: '此裝置離線使用' }).waitFor();
}
try {
  for (const engine of [chromium, firefox, webkit].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox,webkit')
      .split(',')
      .includes(engine.name())
  )) {
    const proxy = await fixture.networkProxy();
    const post = (
      await fixture.api('page', {
        frontmatter: {
          title: `OFF01_SELECTED ${engine.name()}`,
          workspaceId: 'personal',
          custom: { keep: '原樣🙂' },
        },
        markdown:
          '# Downloaded heading\n\nUnique downloaded phrase.\n\n![Offline pixel](./offline-image.png)\n\n<script>{"window.parent.offlineExecuted = true"}</script>\n',
      })
    ).post;
    const asset = path.join(
      fixture.pages,
      path.dirname(post.path),
      'offline-image.png'
    );
    await mkdir(path.dirname(asset), { recursive: true });
    await writeFile(asset, png);
    const unselected = (
      await fixture.api('page', {
        frontmatter: { title: 'OFF01_NOT_SELECTED', workspaceId: 'personal' },
        markdown: 'Never automatically downloaded.\n',
      })
    ).post;
    const browser = await fixture.launch(engine);
    const context = await browser.newContext(
      engine === webkit ? devices['iPad Pro 11'] : {}
    );
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const app = `${proxy.origin}/app?workspace=personal&path=${encodeURIComponent(post.path)}`;
    await page.goto(app);
    await until(
      () =>
        page.evaluate(
          async () =>
            (await navigator.serviceWorker.getRegistration('/app'))?.active
              ?.state
        ),
      (state) => state === 'activated',
      { timeoutMs: 45000, label: 'Active offline worker' }
    );
    await waitSaved(page);
    await controls(page);
    if (engine === chromium) {
      await page.evaluate(async () => {
        const worker = (await navigator.serviceWorker.getRegistration('/app'))
          .active;
        const prototype = Object.getPrototypeOf(worker);
        const original = prototype.postMessage;
        window.restoreOfflineCapability = () => {
          prototype.postMessage = original;
        };
        prototype.postMessage = function (data, ...args) {
          if (data === 'notes-offline-reader-capability') return;
          return original.call(this, data, ...args);
        };
      });
      await page
        .getByRole('button', { name: '供此裝置離線使用', exact: true })
        .click();
      await page
        .getByText(
          '離線閱讀介面尚未啟用。請先完成儲存，關閉所有工作區視窗後重新開啟，再下載。',
          { exact: true }
        )
        .waitFor();
      assert.equal((await copies(page)).length, 0);
      await page.evaluate(() => window.restoreOfflineCapability());
    }
    await page
      .getByRole('button', { name: '供此裝置離線使用', exact: true })
      .click();
    await page
      .getByText('離線副本已完整下載。', { exact: true })
      .waitFor()
      .catch(async (error) => {
        console.log(await page.locator('.cms-offline-page').innerText());
        throw error;
      });
    const stored = await copies(page);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].id, post.id);
    assert.equal(stored[0].markdown, post.markdown);
    assert.deepEqual(stored[0].frontmatter.custom, post.frontmatter.custom);
    assert.equal(stored[0].assets.length, 1);
    const firstRevision = stored[0].revision;
    // Cancellation never publishes a partial replacement.
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let entered;
    const started = new Promise((resolve) => {
      entered = resolve;
    });
    await page.route('**/api/workspace/offline-page?*', async (route) => {
      entered();
      await gate;
      await route.continue().catch(() => {});
    });
    await page
      .getByRole('button', { name: '更新離線副本', exact: true })
      .click();
    await started;
    await page.getByRole('button', { name: '取消下載', exact: true }).click();
    release();
    await page
      .getByText('下載已取消，既有副本仍保留。', { exact: true })
      .waitFor();
    await page.unroute('**/api/workspace/offline-page?*');
    assert.equal((await copies(page))[0].revision, firstRevision);
    // A failing storage write must roll back and retain the previous page.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.restoreOfflinePut = () => {
        IDBObjectStore.prototype.put = put;
      };
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'pages')
          throw new DOMException('Simulated quota', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    await page
      .getByRole('button', { name: '更新離線副本', exact: true })
      .click();
    await page
      .getByText('儲存空間不足，未更新離線副本；既有副本仍保留。', {
        exact: true,
      })
      .waitFor();
    await page.evaluate(() => window.restoreOfflinePut());
    assert.equal((await copies(page))[0].revision, firstRevision);
    await page
      .getByRole('link', { name: '閱讀與管理離線筆記', exact: true })
      .click();
    await page
      .getByRole('button', { name: post.frontmatter.title, exact: true })
      .waitFor();
    await page
      .getByRole('button', { name: post.frontmatter.title, exact: true })
      .click();
    const frame = page.frameLocator('iframe[title="離線筆記內容"]');
    await frame.getByRole('heading', { name: 'Downloaded heading' }).waitFor();
    await frame
      .getByRole('img', { name: 'Offline pixel', exact: true })
      .waitFor();
    await page.waitForFunction(() => !window.offlineExecuted);
    assert.equal(await frame.locator('script').count(), 0);
    // An open note fills the screen; the list and its search are one step back.
    await page.getByRole('button', { name: '‹ 所有離線筆記' }).click();
    await page.getByLabel('搜尋已下載頁面').fill('Never automatically');
    await page
      .getByText('已下載頁面沒有符合的結果；未下載的頁面不在搜尋範圍內。', {
        exact: true,
      })
      .waitFor();
    await page.getByLabel('搜尋已下載頁面').fill('Unique downloaded');
    await page
      .getByRole('button', { name: post.frontmatter.title, exact: true })
      .waitFor();
    await proxy.setOnline(false);
    await page.goto(
      `${proxy.origin}/app?workspace=personal&path=${encodeURIComponent(unselected.path)}`
    );
    // Local-first: the app opens offline and says this page is not on the device.
    await page
      .getByText('此頁面沒有下載到這台裝置', { exact: false })
      .first()
      .waitFor();
    // The offline library still reads the downloaded page.
    await page.goto(`${proxy.origin}/notes-offline.html`);
    await page
      .getByRole('button', { name: post.frontmatter.title, exact: true })
      .click();
    await frame.getByRole('heading', { name: 'Downloaded heading' }).waitFor();
    assert.equal(
      await frame
        .getByRole('img', { name: 'Offline pixel', exact: true })
        .evaluate(async (image) => {
          await image.decode();
          return image.naturalWidth > 0;
        }),
      true
    );
    const cacheUrls = await page.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys())
        for (const request of await (await caches.open(name)).keys())
          urls.push(request.url);
      return urls;
    });
    assert.equal(
      cacheUrls.some((value) => {
        const url = new URL(value);
        return (
          url.pathname.startsWith('/api/') ||
          url.pathname === '/preview' ||
          url.pathname.startsWith('/preview/') ||
          value.includes('offline-image.png')
        );
      }),
      false
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/off01-${engine.name()}.png`,
    });
    await proxy.setOnline(true);
    // Another online session changes the source; the old offline copy is explicit.
    await fixture.api('page', {
      id: post.id,
      path: post.path,
      revision: post.revision,
      markdown: post.markdown + '\nNew online revision.\n',
    });
    await page.goto(app);
    await waitSaved(page);
    await controls(page);
    await page
      .getByText('離線副本是舊版本，請更新', { exact: false })
      .waitFor();
    await page
      .getByRole('button', { name: '更新離線副本', exact: true })
      .click();
    await page.getByText('離線副本已完整下載。', { exact: true }).waitFor();
    assert.notEqual((await copies(page))[0].revision, firstRevision);
    if (engine === chromium) {
      const unknown = (
        await fixture.api('page', {
          frontmatter: { title: 'Unsupported OFF01', workspaceId: 'personal' },
          markdown: '<UnknownOffline keep={{ text: "原樣🙂" }} />\n',
        })
      ).post;
      await page.goto(
        `${proxy.origin}/app?workspace=personal&path=${encodeURIComponent(unknown.path)}`
      );
      await waitSaved(page);
      await controls(page);
      await page
        .getByRole('button', { name: '供此裝置離線使用', exact: true })
        .click();
      await page.getByText('離線副本已完整下載。', { exact: true }).waitFor();
      assert.equal((await copies(page)).length, 2);
      const manager = await context.newPage();
      await manager.goto(`${proxy.origin}/notes-offline.html`);
      await manager
        .getByRole('button', { name: 'Unsupported OFF01', exact: true })
        .click();
      await manager
        .frameLocator('iframe')
        .getByText('<UnknownOffline keep={{ text: "原樣🙂" }} />', {
          exact: true,
        })
        .waitFor();
      await page.goto(app);
      await waitSaved(page);
      await controls(page);
      let resume;
      const pending = new Promise((resolve) => {
        resume = resolve;
      });
      let announce;
      const began = new Promise((resolve) => {
        announce = resolve;
      });
      await page.route('**/api/workspace/offline-page?*', async (route) => {
        announce();
        await pending;
        await route.continue();
      });
      await page
        .getByRole('button', { name: '更新離線副本', exact: true })
        .click();
      await began;
      await manager.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open('notes-drafts', 1);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction('drafts', 'readwrite');
              tx.objectStore('drafts').put({
                key: 'off01-untouched',
                markdown: 'OFF01_DRAFT_RETAINED',
                kind: 'unknown-test',
              });
              tx.oncomplete = () => {
                db.close();
                resolve();
              };
              tx.onabort = () => reject(tx.error);
            };
          })
      );
      await manager.getByRole('button', { name: '‹ 所有離線筆記' }).click();
      await manager.getByText('清除全部離線副本', { exact: true }).click();
      await manager
        .getByRole('button', { name: '確認清除全部離線副本', exact: true })
        .click();
      await manager
        .getByText(
          '此裝置沒有離線副本，或副本已被瀏覽器清除。請連線後重新下載指定頁面。',
          { exact: true }
        )
        .waitFor();
      assert.equal(
        await manager.evaluate(
          () =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('notes-drafts', 1);
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('drafts');
                const get = tx.objectStore('drafts').get('off01-untouched');
                tx.oncomplete = () => {
                  db.close();
                  resolve(get.result?.markdown);
                };
                tx.onabort = () => reject(tx.error);
              };
            })
        ),
        'OFF01_DRAFT_RETAINED'
      );
      resume();
      await page
        .getByText('下載已取消或由其他視窗取代。', { exact: true })
        .waitFor();
      assert.equal((await copies(page)).length, 0);
      await page.unroute('**/api/workspace/offline-page?*');
      await manager.close();
      await page.bringToFront();
      await page
        .getByRole('button', { name: /^(供此裝置離線使用|更新離線副本)$/ })
        .click();
      await page.getByText('離線副本已完整下載。', { exact: true }).waitFor();
    }
    await page
      .getByRole('button', { name: '取消離線使用', exact: true })
      .click();
    assert.equal((await copies(page)).length, 0);
    await page
      .getByRole('link', { name: '閱讀與管理離線筆記', exact: true })
      .click();
    await page
      .getByText(
        '此裝置沒有離線副本，或副本已被瀏覽器清除。請連線後重新下載指定頁面。',
        { exact: true }
      )
      .waitFor();
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.deleteDatabase('notes-offline-reading');
          request.onsuccess = () => resolve();
          request.onerror = () => reject(request.error);
        })
    );
    await page.reload();
    await page
      .getByText(
        '此裝置沒有離線副本，或副本已被瀏覽器清除。請連線後重新下載指定頁面。',
        { exact: true }
      )
      .waitFor();
    assert.deepEqual(errors, []);
    await browser.close();
    await proxy.close();
    console.log(
      `${engine.name()}: explicit page+image, cancellation, quota rollback, read-only offline reload, subset search, privacy, old revision, update and removal passed`
    );
  }
} finally {
  await fixture.close();
}
