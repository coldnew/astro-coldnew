import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { text as streamText } from 'node:stream/consumers';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, devices, firefox, webkit } from 'playwright';
import { createNotesHarness, until, waitSaved } from '../lib/notes-harness.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-offline-editing-' });
const drafts = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('notes-drafts', 1);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('drafts');
          const all = tx.objectStore('drafts').getAll();
          tx.oncomplete = () => {
            db.close();
            resolve(all.result);
          };
          tx.onabort = () => reject(tx.error);
        };
        request.onerror = () => reject(request.error);
      })
  );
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
    let writes = 0;
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        /^\/api\/workspace\/(?:save|page)$/.test(
          new URL(request.url()).pathname
        )
      )
        writes++;
    });
    const make = async (title) =>
      (
        await fixture.api('page', {
          frontmatter: {
            title: `${title} ${engine.name()}`,
            workspaceId: 'personal',
            published: false,
            custom: { keep: ['中文🙂', 'unknown'] },
          },
          markdown:
            '# Original\n\nBase paragraph.\n\n<Unknown keep={{ value: "中文🙂" }} />\n',
        })
      ).post;
    const prepare = async (post) => {
      proxy.setOnline(true);
      await page.goto(
        `${proxy.origin}/app?workspace=personal&path=${encodeURIComponent(post.path)}`
      );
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
        .getByRole('button', { name: post.frontmatter.title, exact: true })
        .click();
      proxy.setOnline(false);
      await page
        .getByRole('button', { name: '編輯此頁離線草稿', exact: true })
        .click();
      await durable(page);
    };
    const handoff = async () => {
      proxy.setOnline(true);
      await page
        .getByRole('link', { name: '連線後核對並同步這份草稿', exact: true })
        .click();
      await page
        .getByRole('button', { name: '載入這份草稿', exact: true })
        .waitFor();
    };
    const original = await make('OFF02 local');
    await prepare(original);
    const local = original.markdown.replace(
      'Base paragraph.',
      'Local offline paragraph.'
    );
    await page.getByLabel('離線 MDX 正文', { exact: true }).fill(local);
    await durable(page);
    const own = (await drafts(page)).find(
      (draft) => draft.page === original.id && draft.offlineEdit
    );
    assert.equal(own.markdown, local);
    assert.equal(own.base.markdown, original.markdown);
    assert.deepEqual(own.base.frontmatter.custom, original.frontmatter.custom);
    assert.equal(own.baseRevision, original.revision);
    await page.reload();
    await page
      .getByRole('button', { name: original.frontmatter.title, exact: true })
      .click();
    await page
      .getByRole('button', { name: '繼續這份離線草稿', exact: true })
      .click();
    await durable(page);
    assert.equal(
      await page.getByLabel('離線 MDX 正文', { exact: true }).inputValue(),
      local
    );
    // A new browsing context session explicitly forks, retaining the original writer snapshot.
    const sibling = await context.newPage();
    await sibling.goto(`${proxy.origin}/notes-offline.html`);
    await sibling
      .getByRole('button', { name: original.frontmatter.title, exact: true })
      .click();
    await sibling
      .getByRole('button', { name: '繼續這份離線草稿', exact: true })
      .click();
    await durable(sibling);
    await sibling
      .getByLabel('離線 MDX 正文', { exact: true })
      .fill(local + '\nSibling stays independent.\n');
    await durable(sibling);
    const siblings = (await drafts(sibling)).filter(
      (draft) => draft.page === original.id && draft.offlineEdit
    );
    assert.equal(siblings.length, 2);
    assert.equal(
      siblings.find((draft) => draft.key === own.key).markdown,
      local
    );
    await sibling.close();
    await page.bringToFront();
    // Persist failure is visible and cannot enable the handoff link.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.restoreOfflineDraftPut = () => {
        IDBObjectStore.prototype.put = put;
      };
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'drafts')
          throw new DOMException('Simulated quota', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    const finalLocal = local + '\nTyped while storage refused.\n';
    await page.getByLabel('離線 MDX 正文', { exact: true }).fill(finalLocal);
    await page
      .getByText(
        '草稿未能可靠保存，或已由其他視窗變更。請保留此視窗、複製正文備份後重試。',
        { exact: true }
      )
      .waitFor();
    assert.equal(
      await page
        .getByRole('link', { name: '連線後核對並同步這份草稿', exact: true })
        .count(),
      0
    );
    assert.equal(
      (await drafts(page)).find((draft) => draft.key === own.key).markdown,
      local
    );
    const downloaded = page.waitForEvent('download');
    await page
      .getByRole('button', { name: '下載目前草稿備份', exact: true })
      .click();
    const backup = JSON.parse(
      await streamText(await (await downloaded).createReadStream())
    );
    assert.equal(backup.markdown, finalLocal);
    assert.equal(backup.base.markdown, original.markdown);
    await page.evaluate(() => window.restoreOfflineDraftPut());
    await page
      .getByRole('button', { name: '重試保存草稿', exact: true })
      .click();
    await durable(page);
    assert.equal(
      (await fixture.api(`page?id=${original.id}`)).post.markdown,
      original.markdown
    );
    assert.equal(writes, 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/off02-${engine.name()}.png`,
    });
    await handoff();
    assert.equal(
      (await fixture.api(`page?id=${original.id}`)).post.markdown,
      original.markdown
    );
    assert.equal(writes, 0);
    let lostReply;
    let replyDropped;
    const dropped = new Promise((resolve) => {
      replyDropped = resolve;
    });
    if (engine === chromium) {
      await page.route('**/api/workspace/save', async (route) => {
        lostReply = route.request().postDataJSON();
        await route.fetch();
        await route.abort('failed');
        replyDropped();
      });
    }
    await page
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    if (engine === chromium) {
      await dropped;
      await page
        .getByRole('button', { name: '重試儲存', exact: true })
        .waitFor();
      assert((await drafts(page)).some((draft) => draft.key === own.key));
      assert.equal(
        (await fixture.api(`page?id=${original.id}`)).post.markdown,
        finalLocal
      );
      const pending = (await drafts(page)).find(
        (draft) => draft.page === original.id && draft.pendingSave
      )?.pendingSave;
      assert.equal(pending.requestId, lostReply.requestId);
      await page.unroute('**/api/workspace/save');
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
    }
    const saved = await fixture.saved(
      original.id,
      (post) => post.markdown === finalLocal
    );
    assert.deepEqual(saved.frontmatter.custom, original.frontmatter.custom);
    await waitSaved(page);
    await until(
      () => drafts(page),
      (items) => !items.some((draft) => draft.key === own.key),
      { label: 'Confirmed offline ancestor retired' }
    );
    assert(
      (await drafts(page)).some((draft) =>
        draft.markdown.includes('Sibling stays independent.')
      )
    );

    const changed = await make('OFF02 conflict');
    await prepare(changed);
    const conflictLocal = changed.markdown.replace(
      'Base paragraph.',
      'Local conflicting paragraph.'
    );
    await page.getByLabel('離線 MDX 正文', { exact: true }).fill(conflictLocal);
    await durable(page);
    const conflictSource = (await drafts(page)).find(
      (draft) => draft.page === changed.id && draft.offlineEdit
    );
    const remote = (
      await fixture.api('page', {
        id: changed.id,
        path: changed.path,
        revision: changed.revision,
        markdown: changed.markdown.replace(
          'Base paragraph.',
          'Remote conflicting paragraph.'
        ),
      })
    ).post;
    const before = writes;
    await handoff();
    await page
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await page
      .getByText('來源版本與草稿基準不同，請比較後合併或另存，不會自動覆寫。', {
        exact: false,
      })
      .waitFor();
    await delay(1400);
    assert.equal(writes, before);
    assert.equal(
      (await fixture.api(`page?id=${changed.id}`)).post.markdown,
      remote.markdown
    );
    assert(
      (await drafts(page)).some(
        (draft) => draft.offlineEdit && draft.markdown === conflictLocal
      )
    );
    await page
      .getByRole('button', { name: '比較版本', exact: true })
      .first()
      .click();
    const review = page.getByRole('region', { name: '版本比較', exact: true });
    await review
      .getByRole('region', { name: '本地內容正文', exact: true })
      .getByText('Local conflicting paragraph.', { exact: false })
      .waitFor();
    await review
      .getByRole('region', { name: '磁碟版本正文', exact: true })
      .getByText('Remote conflicting paragraph.', { exact: false })
      .waitFor();
    await review.getByRole('button', { name: '手動合併', exact: true }).click();
    const merger = page.getByRole('region', { name: '人工合併', exact: true });
    const merged = remote.markdown + '\nLocal conflicting paragraph.\n';
    await merger.getByLabel('MDX 原始碼', { exact: true }).fill(merged);
    await until(
      () => drafts(page),
      (items) => items.some((draft) => draft.mergeDraft?.markdown === merged),
      { label: 'Exact merge proposal persisted' }
    );
    await merger
      .getByText('合併提案已暫存在此裝置', { exact: false })
      .waitFor();
    await merger
      .getByRole('button', { name: '確認合併並儲存', exact: true })
      .click();
    await fixture
      .saved(changed.id, (post) => post.markdown === merged)
      .catch(async (error) => {
        console.log(await page.locator('main').innerText());
        console.log(
          'ACTUAL',
          (await fixture.api(`page?id=${changed.id}`)).post.markdown,
          'EXPECTED',
          merged
        );
        throw error;
      });
    await waitSaved(page);
    await until(
      () => drafts(page),
      (items) => !items.some((draft) => draft.key === conflictSource.key),
      { label: 'Merged offline ancestor retired only after receipt' }
    );

    if (engine === chromium) {
      for (const state of ['locked', 'trash', 'rename', 'moved']) {
        const source = await make(`OFF02 ${state}`);
        await prepare(source);
        const edited = source.markdown + `\nOffline ${state} change.\n`;
        await page.getByLabel('離線 MDX 正文', { exact: true }).fill(edited);
        await durable(page);
        const snapshot = (await drafts(page)).find(
          (draft) => draft.page === source.id && draft.offlineEdit
        );
        const latest =
          state === 'moved'
            ? (
                await fixture.api('transfer', {
                  path: source.path,
                  revision: source.revision,
                  workspaceId: 'blog',
                })
              ).post
            : state === 'trash'
              ? (await fixture.api('trash', source)).post
              : (
                  await fixture.api('page', {
                    id: source.id,
                    path: source.path,
                    revision: source.revision,
                    frontmatter:
                      state === 'locked'
                        ? { locked: true }
                        : { title: 'Renamed OFF02 destination' },
                  })
                ).post;
        const count = writes;
        await handoff();
        await page
          .getByRole('button', { name: '載入這份草稿', exact: true })
          .click();
        if (state === 'locked')
          await page
            .getByText(
              '來源筆記已鎖定，未同步離線草稿；內容仍保留，可先下載備份。',
              { exact: true }
            )
            .waitFor();
        else if (state === 'trash' || state === 'moved')
          await page
            .getByRole('region', { name: '本機草稿復原模式', exact: true })
            .waitFor();
        else
          await page
            .getByText(
              '來源版本與草稿基準不同，請比較後合併或另存，不會自動覆寫。',
              { exact: false }
            )
            .waitFor();
        await delay(1100);
        assert.equal(writes, count);
        assert(
          (await drafts(page)).some(
            (draft) => draft.key === snapshot.key && draft.markdown === edited
          )
        );
        const check = (await fixture.api(`page?id=${source.id}`)).post;
        assert.equal(check.revision, latest.revision);
        assert.equal(check.markdown, source.markdown);
        if (state === 'locked')
          await page
            .getByRole('button', { name: '關閉本機草稿', exact: true })
            .click();
      }
    }
    if (engine === chromium) {
      const orphan = await make('OFF02 removed reading copy');
      await prepare(orphan);
      await page
        .getByLabel('離線 MDX 正文', { exact: true })
        .fill(orphan.markdown + '\nStill recoverable.\n');
      await durable(page);
      await page
        .getByRole('button', { name: '收起編輯器', exact: true })
        .click();
      // An open note fills the screen; the list and its controls are one step back.
      await page.getByRole('button', { name: '‹ 所有離線筆記' }).click();
      await page
        .getByRole('button', {
          name: `移除離線副本：${orphan.frontmatter.title}`,
          exact: true,
        })
        .click();
      await page.getByText(/^待同步的離線草稿（/).click();
      const retained = page
        .locator('li')
        .filter({ hasText: orphan.frontmatter.title })
        .filter({
          has: page.getByRole('link', {
            name: '連線後核對此草稿',
            exact: true,
          }),
        });
      await retained
        .getByRole('link', { name: '連線後核對此草稿', exact: true })
        .waitFor();
      assert(
        (await drafts(page)).some(
          (draft) =>
            draft.page === orphan.id &&
            draft.markdown.includes('Still recoverable.')
        )
      );
    }
    assert.deepEqual(errors, []);
    await browser.close();
    await proxy.close();
    console.log(
      `${engine.name()}: durable offline draft, reload/fork, quota retry, explicit handoff, confirmed retirement and manual conflict merge passed`
    );
  }
} finally {
  await fixture.close();
}
