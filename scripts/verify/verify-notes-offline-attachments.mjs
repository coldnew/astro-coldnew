import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { buffer as streamBuffer } from 'node:stream/consumers';
import { deflateSync } from 'node:zlib';
import { chromium, devices, firefox, webkit } from 'playwright';
import { createNotesHarness, until, waitSaved } from '../lib/notes-harness.mjs';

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
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, content, sum]);
};
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
  chunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0, 255]))),
  chunk('IEND', Buffer.alloc(0)),
]);
const fixture = await createNotesHarness({
  prefix: 'notes-offline-attachments-',
});
const records = (page, dbName = 'notes-drafts', store = 'drafts') =>
  page.evaluate(
    ({ dbName, store }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName, 1);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(store);
          const all = tx.objectStore(store).getAll();
          tx.oncomplete = () => {
            db.close();
            resolve(
              all.result.map(({ bytes, ...item }) => ({
                ...item,
                ...(bytes ? { byteLength: bytes.byteLength } : {}),
              }))
            );
          };
          tx.onabort = () => reject(tx.error);
        };
        request.onerror = () => reject(request.error);
      }),
    { dbName, store }
  );
const queued = (page) => records(page, 'notes-offline-attachments', 'files');
const durable = (page) =>
  page
    .getByText('已保存至此裝置，待同步；尚未儲存到伺服器。', { exact: true })
    .waitFor();
try {
  for (const engine of [chromium, firefox, webkit].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox,webkit')
      .split(',')
      .includes(engine.name())
  )) {
    const source = (
      await fixture.api('page', {
        frontmatter: {
          title: `OFF03 ${engine.name()}`,
          workspaceId: 'personal',
          custom: { keep: true },
        },
        markdown: '# Offline files\n\nOriginal body.\n',
      })
    ).post;
    const proxy = await fixture.networkProxy();
    const browser = await fixture.launch(engine);
    const context = await browser.newContext(
      engine === webkit ? devices['iPad Pro 11'] : {}
    );
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    page.on('dialog', (dialog) => void dialog.accept());
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const app = `${proxy.origin}/app?workspace=personal&path=${encodeURIComponent(source.path)}`;
    await page.goto(app);
    await until(
      () =>
        page.evaluate(
          async () =>
            (await navigator.serviceWorker.getRegistration('/app'))?.active
              ?.state
        ),
      (state) => state === 'activated',
      { timeoutMs: 45000 }
    );
    await waitSaved(page);
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await page
      .getByRole('button', { name: '供此裝置離線使用', exact: true })
      .click();
    await page.getByText('離線副本已完整下載。', { exact: true }).waitFor();
    await page
      .getByRole('link', { name: '閱讀與管理離線筆記', exact: true })
      .click();
    await page
      .getByRole('button', { name: source.frontmatter.title, exact: true })
      .click();
    proxy.setOnline(false);
    await page
      .getByRole('button', { name: '編輯此頁離線草稿', exact: true })
      .click();
    await durable(page);
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      window.restoreQueueAdd = () => {
        IDBObjectStore.prototype.add = add;
      };
      IDBObjectStore.prototype.add = function (...args) {
        if (this.name === 'files')
          throw new DOMException('Simulated quota', 'QuotaExceededError');
        return add.apply(this, args);
      };
    });
    await page.getByLabel('選擇離線附件', { exact: true }).setInputFiles({
      name: 'quota.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Not committed'),
    });
    await page
      .getByText('儲存空間不足，未加入新附件；正文與既有佇列仍保留。', {
        exact: true,
      })
      .waitFor();
    assert.equal((await queued(page)).length, 0);
    assert.equal(
      (await records(page)).find(
        (item) => item.page === source.id && item.offlineEdit
      ).markdown,
      source.markdown
    );
    await page.evaluate(() => window.restoreQueueAdd());
    await page.getByLabel('選擇離線附件', { exact: true }).setInputFiles([
      { name: 'one.png', mimeType: 'image/png', buffer: png },
      {
        name: 'two.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Second retained bytes 中文🙂'),
      },
    ]);
    await page
      .getByText('附件已保存至此裝置，尚未上傳。', { exact: true })
      .waitFor();
    await durable(page);
    let draft = (await records(page)).find(
      (item) => item.page === source.id && item.offlineEdit
    );
    assert.equal(draft.offlineAttachments.items.length, 2);
    assert(draft.markdown.includes('offline-attachment:'));
    assert.equal((await queued(page)).length, 2);
    assert.equal(
      await page
        .getByRole('link', { name: '連線後核對並同步這份草稿', exact: true })
        .count(),
      0
    );
    // Bytes persist before the draft reference. A failed CAS leaves recoverable independent bytes.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.restoreDraftPut = () => {
        IDBObjectStore.prototype.put = put;
      };
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'drafts')
          throw new DOMException('Simulated quota', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    await page.getByLabel('選擇離線附件', { exact: true }).setInputFiles({
      name: 'independent.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Independent retained bytes'),
    });
    await page
      .getByText(
        '檔案位元組已保留，但草稿參照尚未可靠保存；請保留視窗並重試保存草稿。',
        { exact: true }
      )
      .waitFor();
    assert.equal((await queued(page)).length, 3);
    assert.equal(
      (await records(page)).find((item) => item.key === draft.key)
        .offlineAttachments.items.length,
      2
    );
    await page.evaluate(() => window.restoreDraftPut());
    await page.reload();
    await page
      .getByRole('button', { name: source.frontmatter.title, exact: true })
      .click();
    await page
      .getByRole('button', { name: '繼續這份離線草稿', exact: true })
      .click();
    await durable(page);
    await page
      .getByRole('button', { name: '加入此草稿：independent.txt', exact: true })
      .click();
    await durable(page);
    await until(
      () => records(page),
      (items) =>
        items.some(
          (item) =>
            item.key === draft.key &&
            item.offlineAttachments?.items.length === 3
        )
    );
    const download = page.waitForEvent('download');
    await page
      .getByRole('button', { name: '下載附件備份：one.png', exact: true })
      .click();
    assert(
      (await streamBuffer(await (await download).createReadStream())).equals(
        png
      )
    );
    const manager = await context.newPage();
    await manager.goto(`${proxy.origin}/notes-offline.html`);
    await manager.getByText(/^此裝置的待傳／保留附件/).click();
    await manager
      .getByText('清除不再與草稿關聯的附件', { exact: true })
      .click();
    await manager
      .getByRole('button', { name: '確認清除未被參照的附件', exact: true })
      .click();
    await manager
      .getByText('已清除 0 個未被參照的附件；仍被草稿使用的檔案保留。', {
        exact: true,
      })
      .waitFor();
    assert.equal((await queued(manager)).length, 3);
    await manager.close();
    await page.bringToFront();
    proxy.setOnline(true);
    let loseFirstReplies = true;
    proxy.setFault(({ url }) => {
      if (url.pathname !== '/api/workspace/upload/offline') return;
      if (url.searchParams.get('name') === 'one.png' && loseFirstReplies)
        return { dropResponse: true };
      if (url.searchParams.get('name') === 'two.txt')
        return {
          status: 503,
          body: JSON.stringify({ error: 'Simulated partial failure' }),
        };
    });
    await page
      .getByRole('button', { name: '連線後上傳待傳附件', exact: true })
      .click();
    await until(
      () => records(page),
      (items) =>
        items.some(
          (item) =>
            item.key === draft.key && item.offlineAttachments?.items[0].error
        ),
      { label: 'Lost attachment reply keeps pending reference' }
    );
    const directory = path.join(fixture.pages, '_offline', source.id);
    assert.equal(
      (await readdir(directory)).filter((file) => !file.startsWith('.')).length,
      1
    );
    loseFirstReplies = false;
    await page
      .getByRole('button', { name: '連線後上傳待傳附件', exact: true })
      .click();
    await page
      .getByText('Simulated partial failure', { exact: true })
      .first()
      .waitFor();
    draft = (await records(page)).find((item) => item.key === draft.key);
    assert(draft.offlineAttachments.items[0].url);
    assert(!draft.offlineAttachments.items[1].url);
    assert.equal(
      (await readdir(directory)).filter((file) => !file.startsWith('.')).length,
      1
    );
    assert.equal(
      (await fixture.api(`page?id=${source.id}`)).post.markdown,
      source.markdown
    );
    assert.equal(
      await page
        .getByRole('link', { name: '連線後核對並同步這份草稿', exact: true })
        .count(),
      0
    );
    await assert.rejects(
      () =>
        fixture.api('page', {
          path: source.path,
          revision: source.revision,
          markdown: draft.markdown,
        }),
      /離線附件尚未完成/
    );
    proxy.setFault(undefined);
    let release;
    let started;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const reached = new Promise((resolve) => {
      started = resolve;
    });
    proxy.setFault(({ url }) => {
      if (url.pathname === '/api/workspace/upload/offline') {
        started();
        return { hold: gate };
      }
    });
    await page
      .getByRole('button', { name: '連線後上傳待傳附件', exact: true })
      .click();
    await reached;
    await page
      .getByRole('button', { name: '停止附件作業', exact: true })
      .click();
    release();
    await page
      .getByText('已停止上傳，正文與本機附件仍保留，可重試。', { exact: true })
      .waitFor();
    proxy.setFault(undefined);
    await fixture.restart();
    await page
      .getByRole('button', { name: '連線後上傳待傳附件', exact: true })
      .click();
    await page
      .getByText('所選附件已全部確認上傳；正文仍需核對後同步。', {
        exact: true,
      })
      .waitFor();
    await durable(page);
    draft = (await records(page)).find((item) => item.key === draft.key);
    assert.equal(
      draft.offlineAttachments.items.filter((item) => item.url).length,
      3
    );
    assert(!draft.markdown.includes('offline-attachment:'));
    assert.equal(
      (await readdir(directory)).filter((file) => !file.startsWith('.')).length,
      3
    );
    const sibling = await context.newPage();
    await sibling.goto(`${proxy.origin}/notes-offline.html`);
    await sibling
      .getByRole('button', { name: source.frontmatter.title, exact: true })
      .click();
    await sibling
      .getByRole('button', { name: '繼續這份離線草稿', exact: true })
      .click();
    await durable(sibling);
    await sibling
      .getByLabel('離線 MDX 正文', { exact: true })
      .fill(draft.markdown + '\nIndependent window body.\n');
    await durable(sibling);
    const fork = (await records(sibling)).find(
      (item) =>
        item.page === source.id && item.offlineEdit && item.key !== draft.key
    );
    assert(fork.offlineAttachments.items.every((item) => item.url));
    await sibling.close();
    await page.bringToFront();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/off03-${engine.name()}.png`,
    });
    await page
      .getByRole('link', { name: '連線後核對並同步這份草稿', exact: true })
      .click();
    await page
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    const saved = await fixture.saved(
      source.id,
      (post) => post.markdown === draft.markdown
    );
    await waitSaved(page);
    assert.deepEqual(saved.frontmatter.custom, source.frontmatter.custom);
    await until(
      () => records(page),
      (items) => !items.some((item) => item.key === draft.key)
    );
    const preview = await context.newPage();
    await preview.goto(`${proxy.origin}/preview?page=${source.id}`);
    await preview.locator('img[alt="one.png"]').evaluate(async (image) => {
      await image.decode();
    });
    await preview.close();
    await page.goto(
      `${proxy.origin}/app?workspace=personal&draft=${encodeURIComponent(fork.key)}`
    );
    await page
      .getByRole('button', { name: '移除此份本機草稿', exact: true })
      .click();
    await until(
      () => records(page),
      (items) => !items.some((item) => item.key === fork.key)
    );
    await page.goto(`${proxy.origin}/notes-offline.html`);
    await page.getByText(/^此裝置的待傳／保留附件/).click();
    await page.getByText('清除不再與草稿關聯的附件', { exact: true }).click();
    await page
      .getByRole('button', { name: '確認清除未被參照的附件', exact: true })
      .click();
    await page
      .getByText('已清除 3 個未被參照的附件；仍被草稿使用的檔案保留。', {
        exact: true,
      })
      .waitFor();
    assert.equal((await queued(page)).length, 0);
    assert.equal(
      (await readdir(directory)).filter((file) => !file.startsWith('.')).length,
      3
    );
    const concurrent = (
      await fixture.api('page', {
        frontmatter: {
          title: 'OFF03 concurrent source',
          workspaceId: 'personal',
        },
        markdown: 'Original concurrent body.\n',
      })
    ).post;
    await page.goto(
      `${proxy.origin}/app?workspace=personal&path=${encodeURIComponent(concurrent.path)}`
    );
    await waitSaved(page);
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await page
      .getByRole('button', { name: '供此裝置離線使用', exact: true })
      .click();
    await page.getByText('離線副本已完整下載。', { exact: true }).waitFor();
    await page
      .getByRole('link', { name: '閱讀與管理離線筆記', exact: true })
      .click();
    await page
      .getByRole('button', { name: concurrent.frontmatter.title, exact: true })
      .click();
    proxy.setOnline(false);
    await page
      .getByRole('button', { name: '編輯此頁離線草稿', exact: true })
      .click();
    await durable(page);
    await page.getByLabel('選擇離線附件', { exact: true }).setInputFiles({
      name: 'concurrent.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Kept during remote changes'),
    });
    await page
      .getByText('附件已保存至此裝置，尚未上傳。', { exact: true })
      .waitFor();
    await durable(page);
    const locked = (
      await fixture.api('page', {
        path: concurrent.path,
        revision: concurrent.revision,
        markdown: 'Remote changed body.\n',
        frontmatter: { locked: true },
      })
    ).post;
    proxy.setOnline(true);
    await page
      .getByRole('button', { name: '連線後上傳待傳附件', exact: true })
      .click();
    await page
      .getByText('來源已移動、回收或鎖定，未確認附件；本機檔案仍保留。', {
        exact: true,
      })
      .first()
      .waitFor();
    assert.equal((await queued(page)).length, 1);
    const unlocked = (
      await fixture.api('page', {
        path: locked.path,
        revision: locked.revision,
        frontmatter: { locked: false },
      })
    ).post;
    await page
      .getByRole('button', { name: '連線後上傳待傳附件', exact: true })
      .click();
    await page
      .getByText('所選附件已全部確認上傳；正文仍需核對後同步。', {
        exact: true,
      })
      .waitFor();
    await page
      .getByRole('link', { name: '連線後核對並同步這份草稿', exact: true })
      .click();
    await page
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await page
      .getByText('來源版本與草稿基準不同，請比較後合併或另存，不會自動覆寫。', {
        exact: false,
      })
      .waitFor();
    assert.equal(
      (await fixture.api(`page?id=${concurrent.id}`)).post.markdown,
      unlocked.markdown
    );
    assert(
      (await records(page)).some(
        (item) =>
          item.page === concurrent.id && item.offlineAttachments?.items[0].url
      )
    );
    assert.equal((await queued(page)).length, 1);
    const cached = await page.evaluate(async () => {
      const urls = [];
      for (const name of await caches.keys())
        for (const request of await (await caches.open(name)).keys())
          urls.push(new URL(request.url).pathname);
      return urls;
    });
    assert.equal(
      cached.some(
        (url) => url.startsWith('/api/') || url.startsWith('/blog/_offline/')
      ),
      false
    );
    if (engine === chromium) {
      const shared = (
        await fixture.api('page', {
          frontmatter: {
            title: 'Shared upload endpoint',
            workspaceId: 'personal',
          },
          markdown: 'Unchanged upload owner.\n',
        })
      ).post;
      const bytes = Buffer.from('Shared upload bytes');
      const digest = createHash('sha256').update(bytes).digest('hex');
      const query = new URLSearchParams({
        id: shared.id,
        workspaceId: 'personal',
        name: 'same.txt',
        digest,
      });
      const target = `${fixture.origin}/api/workspace/upload/offline?${query}`;
      const replies = await Promise.all([
        context.request.post(target, { data: bytes }),
        context.request.post(target, { data: bytes }),
      ]);
      assert(replies.every((reply) => reply.status() === 200));
      const first = (await replies[0].json()).file;
      const second = (await replies[1].json()).file;
      assert.equal(first.url, second.url);
      assert.equal(first.digest, digest);
      assert.equal(
        (await readdir(path.join(fixture.pages, '_offline', shared.id))).filter(
          (file) => !file.startsWith('.')
        ).length,
        1
      );
      const bad = new URL(target);
      bad.searchParams.set('digest', 'f'.repeat(64));
      assert.equal(
        (await context.request.post(bad.href, { data: bytes })).status(),
        409
      );
      assert.equal(
        (await fixture.api(`page?id=${shared.id}`)).post.markdown,
        shared.markdown
      );
    }
    assert.deepEqual(errors, []);
    await browser.close();
    await proxy.close();
    console.log(
      `${engine.name()}: durable file queue, reference failure recovery, backup, partial/lost reply, cancellation, restart, immutable dedup, guarded handoff, fork and safe cleanup passed`
    );
  }
} finally {
  await fixture.close();
}
