import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import {
  createTextTarget,
  projectAnnotationText,
} from '../../src/lib/annotation-projection.mjs';
import {
  installTrashConfirmation,
  runTrashConfirmation,
} from '../helpers/trash-confirmation.mjs';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-trash-chat-'))
);
let server, browser;
const terminateServer = async () => {
  if (!server) return;
  const exited =
    server.exitCode === null
      ? new Promise((resolve) => server.once('exit', resolve))
      : Promise.resolve();
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  await exited;
};
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const finder = createServer();
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;
  const stopServer = async () => {
    await terminateServer();
    for (let i = 0; ; i++) {
      try {
        await fetch(`${origin}/api/workspace/pages`, {
          signal: AbortSignal.timeout(1000),
        });
      } catch {
        break;
      }
      if (i > 40) throw Error('Old server is still responding after stop');
      await delay(50);
    }
  };
  const startServer = async () => {
    server = spawn(
      'rtk',
      ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
      {
        env: {
          ...process.env,
          WORKSPACE_DIR: root,
          PUBLICATION_DIR: path.join(root, 'publications'),
          NOTES_HOST: '127.0.0.1',
          NOTES_PORT: String(port),
        },
        stdio: 'pipe',
        detached: true,
      }
    );
    let logs = '';
    server.stderr.on('data', (c) => (logs += c));
    for (let i = 0; ; i++) {
      try {
        if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
      } catch {}
      if (i > 160) throw Error(logs);
      await delay(100);
    }
  };
  await startServer();
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    assert(response.ok, JSON.stringify(data));
    return data;
  };
  // The HTTP batch contract reports partial results without dropping later work.
  const batchWorkspace = (
    await api('workspaces', { name: 'Trash batch contract' })
  ).workspace.id;
  const batchCreate = async (title) => {
    const post = (
      await api('page', {
        frontmatter: { title, workspaceId: batchWorkspace },
        markdown: title,
      })
    ).post;
    return (await api('trash', post)).post;
  };
  const batchFirst = await batchCreate('Batch first');
  const batchStale = await batchCreate('Batch stale');
  const batchLast = await batchCreate('Batch last');
  const freshStale = (
    await api('page', {
      path: batchStale.path,
      revision: batchStale.revision,
      frontmatter: {},
      markdown: 'Changed after review',
    })
  ).post;
  const batchUnreviewed = await batchCreate('Batch unreviewed');
  const partialResponse = await fetch(`${origin}/api/workspace/trash/empty`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workspaceId: batchWorkspace,
      targets: [batchFirst, batchStale, batchLast],
    }),
  });
  const partial = await partialResponse.json();
  assert.equal(partialResponse.status, 409);
  assert.equal(partial.kind, 'trash-operation-v1');
  assert.equal(partial.purged, 2);
  assert.deepEqual(
    partial.results.map((item) => item.ok),
    [true, false, true]
  );
  await api('trash/empty', {
    workspaceId: batchWorkspace,
    targets: [freshStale],
  });
  assert.equal(
    (await api(`page?path=${encodeURIComponent(batchUnreviewed.path)}`)).post
      .id,
    batchUnreviewed.id
  );
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  const chatFiles = async (dir = '') => {
    try {
      return (await readdir(path.join(root, 'chats', dir))).filter((f) =>
        f.endsWith('.mdx')
      );
    } catch {
      return [];
    }
  };
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(8000);
    const errors = [];
    const dialogs = [];
    let confirmNext = true;
    let manualReview = false;
    await installTrashConfirmation(page, (message) => {
      if (manualReview) return null;
      dialogs.push(message);
      const accepted = confirmNext;
      confirmNext = true;
      return accepted;
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      if (confirmNext) void dialog.accept();
      else {
        confirmNext = true;
        void dialog.dismiss();
      }
    });
    await page.goto(`${origin}/app?workspace=blog`);
    const sidebarChats = page.getByRole('list', { name: '最近的 AI 對話' });

    // 新對話 writes nothing until the first message.
    const before = (await chatFiles()).length;
    await page.getByRole('button', { name: '新對話' }).first().click();
    await page.waitForURL((url) => url.searchParams.get('chat') === 'new');
    const box = page.getByRole('textbox', { name: '詢問 AI', exact: true });
    await box.waitFor();
    await delay(500);
    assert.equal((await chatFiles()).length, before, 'no file for a draft');
    await box.fill(`Question from ${name}`);
    await box.press('Enter');
    await page.waitForURL((url) =>
      /^[a-f0-9-]{36}$/.test(url.searchParams.get('chat') ?? '')
    );
    const chatId = new URL(page.url()).searchParams.get('chat');
    assert.equal((await chatFiles()).length, before + 1);
    await sidebarChats
      .getByRole('button', { name: `Question from ${name}`, exact: true })
      .waitFor();

    // Delete it from the chat header.
    await page.getByRole('button', { name: '刪除對話', exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get('chat') === 'new');
    assert.match(
      dialogs.at(-1),
      new RegExp(`刪除對話「Question from ${name}」`)
    );
    assert.equal(
      await sidebarChats
        .getByRole('button', { name: `Question from ${name}`, exact: true })
        .count(),
      0
    );
    assert((await chatFiles('.deleted')).includes(`${chatId}.mdx`));
    // An unused chat file (from before) is not listed.
    await api('chats', {});
    await page.reload();
    await page.getByRole('textbox', { name: '詢問 AI', exact: true }).waitFor();
    assert.equal(
      await sidebarChats
        .getByRole('button', { name: '未命名對話', exact: true })
        .count(),
      0
    );

    // A page with sub-pages goes to the trash with them…
    const quotedBody = 'Public quotation.';
    let publishedPage = (
      await api('page', {
        frontmatter: {
          title: `Publication trash ${name}`,
          workspaceId: 'blog',
          annotations: [
            {
              id: 'quote',
              text: 'Public author note',
              export: true,
              target: createTextTarget(projectAnnotationText(quotedBody), 0, 6),
            },
          ],
        },
        markdown: quotedBody,
      })
    ).post;
    await api('publish', {
      path: publishedPage.path,
      revision: publishedPage.revision,
    });
    publishedPage = (
      await api('page', {
        path: publishedPage.path,
        revision: publishedPage.revision,
        frontmatter: {},
        markdown: 'Quotation removed.',
      })
    ).post;
    const unpublished = await api('trash', {
      path: publishedPage.path,
      revision: publishedPage.revision,
    });
    const manifest = JSON.parse(
      await readFile(path.join(root, 'publications/manifest.json'), 'utf8')
    );
    assert.equal(
      manifest.entries[publishedPage.id],
      undefined,
      'Trash withdrawal must not validate newer draft annotations'
    );
    await api('purge', {
      path: unpublished.post.path,
      revision: unpublished.post.revision,
    });
    const parent = (
      await api('page', {
        frontmatter: { title: `Parent ${name}`, workspaceId: 'blog' },
        markdown: 'P\n',
      })
    ).post;
    const child = (
      await api('page', {
        frontmatter: {
          title: `Child ${name}`,
          workspaceId: 'blog',
          parentId: parent.id,
        },
        markdown: 'C\n',
      })
    ).post;
    const grand = (
      await api('page', {
        frontmatter: {
          title: `Grand ${name}`,
          workspaceId: 'blog',
          parentId: child.id,
        },
        markdown: 'G\n',
      })
    ).post;
    const lone = (
      await api('page', {
        frontmatter: { title: `Lone ${name}`, workspaceId: 'blog' },
        markdown: 'L\n',
      })
    ).post;
    await page.reload();
    const tree = page.locator('.cms-sidebar');
    await tree
      .getByText(`Parent ${name}`, { exact: true })
      .first()
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: '移到垃圾桶' }).click();
    await page.waitForFunction(
      (title) =>
        ![...document.querySelectorAll('.cms-sidebar *')].some(
          (el) => el.textContent === title
        ),
      `Parent ${name}`
    );
    assert.match(dialogs.at(-1), /和底下 2 個子頁面移到垃圾桶/);
    for (const item of [parent, child, grand])
      assert.match(
        await readFile(path.join(pages, item.path), 'utf8'),
        /deletedAt:/
      );
    assert.equal(await page.locator('.cms-error').count(), 0);

    // …and the trash page shows it once, restores it with them,
    await tree.getByRole('button', { name: '垃圾桶' }).click();
    const trash = page.getByRole('list', { name: '垃圾桶中的頁面' });
    const row = trash.locator('li', { hasText: `Parent ${name}` });
    await row.getByText('含 2 個子頁面').waitFor();
    const searchTrash = page.getByRole('searchbox', { name: '搜尋垃圾桶' });
    await searchTrash.fill(`  GRAND ${name.toUpperCase()}  `);
    await row
      .getByText(`符合的子頁面：Grand ${name}`, { exact: true })
      .waitFor();
    await page
      .getByText(
        '找到 1 個回收群組；還原或永久刪除會處理整個群組。清空垃圾桶仍會刪除全部 3 個頁面。',
        { exact: true }
      )
      .waitFor();
    await searchTrash.fill('missing search fixture');
    await page.getByText('沒有符合的頁面。', { exact: true }).waitFor();
    await searchTrash.fill('');
    assert.equal(
      await trash.locator('li', { hasText: `Child ${name}` }).count(),
      0
    );
    const rejectRestore = async (route) => {
      await delay(600);
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Fixture restore unavailable' }),
      });
    };
    await page.route('**/api/workspace/restore', rejectRestore);
    await row
      .getByRole('button', { name: `還原 Parent ${name}`, exact: true })
      .click();
    const feedback = page.getByRole('region', { name: '垃圾桶', exact: true });
    await feedback
      .getByRole('status')
      .filter({ hasText: '正在處理' })
      .waitFor();
    assert(
      await row
        .getByRole('button', { name: `還原 Parent ${name}`, exact: true })
        .isDisabled()
    );
    await feedback
      .getByRole('alert')
      .filter({ hasText: 'Fixture restore unavailable' })
      .waitFor();
    assert(
      (await api(`page?path=${encodeURIComponent(parent.path)}`)).post
        .frontmatter.deletedAt
    );
    await page.unroute('**/api/workspace/restore', rejectRestore);
    await row.getByRole('button', { name: `還原 Parent ${name}` }).click();
    await row.waitFor({ state: 'detached' });
    await feedback
      .getByRole('status')
      .filter({ hasText: `已還原「Parent ${name}」與 2 個子頁面` })
      .waitFor();
    for (const item of [parent, child, grand])
      assert.doesNotMatch(
        await readFile(path.join(pages, item.path), 'utf8'),
        /deletedAt:|deletedWith:/
      );
    // Group membership survives hierarchy edits: the displayed count must
    // match the pages actually restored, even when a child is now detached.
    const detachedRoot = (
      await api('page', {
        frontmatter: { title: `Detached group ${name}`, workspaceId: 'blog' },
        markdown: 'group root',
      })
    ).post;
    await api('trash', detachedRoot);
    const detachedChild = (
      await api('page', {
        frontmatter: {
          title: `Detached child ${name}`,
          workspaceId: 'blog',
          deletedAt: '2026-11-08',
          deletedWith: detachedRoot.id,
          custom: { preserved: true },
        },
        markdown: '<Unknown>detached source</Unknown>',
      })
    ).post;
    await page.reload();
    const detachedRow = trash.locator('li', {
      hasText: `Detached group ${name}`,
    });
    await detachedRow.getByText('含 1 個子頁面', { exact: false }).waitFor();
    await detachedRow
      .getByRole('button', {
        name: `還原 Detached group ${name}`,
        exact: true,
      })
      .click();
    await detachedRow.waitFor({ state: 'detached' });
    const recoveredChild = (
      await api(`page?path=${encodeURIComponent(detachedChild.path)}`)
    ).post;
    assert.equal(recoveredChild.frontmatter.deletedAt, undefined);
    assert.equal(recoveredChild.frontmatter.deletedWith, undefined);
    assert.equal(recoveredChild.frontmatter.published, false);
    assert.deepEqual(recoveredChild.frontmatter.custom, { preserved: true });
    assert.equal(recoveredChild.markdown, detachedChild.markdown);

    // Settings uses the same subtree confirmation and cancellation contract.
    await tree
      .getByRole('button', { name: `Parent ${name}`, exact: true })
      .click();
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    const settings = page.getByRole('dialog', {
      name: '頁面設定',
      exact: true,
    });
    confirmNext = false;
    await runTrashConfirmation(page, () =>
      settings.getByRole('button', { name: '移至垃圾桶', exact: true }).click()
    );
    assert.match(dialogs.at(-1), /和底下 2 個子頁面移到垃圾桶/);
    assert(
      !(await api(`page?path=${encodeURIComponent(parent.path)}`)).post
        .frontmatter.deletedAt
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    const sourceControl = page.getByLabel('MDX 原始碼', { exact: true });
    let releasePending;
    const pendingGate = new Promise((resolve) => {
      releasePending = resolve;
    });
    const holdPending = async (route) => {
      if (route.request().method() === 'POST') await pendingGate;
      await route.continue().catch(() => {});
    };
    await page.route('**/api/workspace/{page,save}', holdPending);
    await sourceControl.fill('Unsaved trash guard\n');
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    assert(
      await settings
        .getByRole('button', { name: '移至垃圾桶', exact: true })
        .isDisabled()
    );
    await page.keyboard.press('Escape');
    const beforeGuardDialogs = dialogs.length;
    await tree
      .getByRole('button', { name: `Parent ${name}`, exact: true })
      .click({ button: 'right' });
    await page
      .getByRole('menuitem', { name: '移到垃圾桶', exact: true })
      .click();
    await page
      .getByRole('alert')
      .filter({ hasText: '請等目前頁面儲存完成' })
      .waitFor();
    assert.equal(dialogs.length, beforeGuardDialogs);
    assert(
      !(await api(`page?path=${encodeURIComponent(parent.path)}`)).post
        .frontmatter.deletedAt
    );
    await sourceControl.fill('P\n');
    releasePending();
    await page.unroute('**/api/workspace/{page,save}', holdPending);
    await page.waitForFunction(() =>
      document.querySelector('.cms-save-status')?.textContent.includes('已儲存')
    );
    await tree
      .getByRole('button', { name: `Parent ${name}`, exact: true })
      .click({ button: 'right' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await runTrashConfirmation(page, () =>
      settings.getByRole('button', { name: '移至垃圾桶', exact: true }).click()
    );
    const resultNotice = page.getByRole('region', {
      name: '移到垃圾桶的結果',
      exact: true,
    });
    await resultNotice
      .getByText('已將 3 個頁面移到垃圾桶', { exact: true })
      .waitFor();
    await resultNotice
      .getByRole('button', { name: '查看垃圾桶', exact: true })
      .click();
    await row
      .getByRole('button', { name: `還原 Parent ${name}`, exact: true })
      .click();
    await row.waitFor({ state: 'detached' });

    // opens a trashed page with restore / delete actions,
    await api('trash', { path: lone.path, revision: lone.revision });
    await page.reload();
    await trash
      .locator('li', { hasText: `Lone ${name}` })
      .locator('.cms-trash-open')
      .click();
    const banner = page.locator('.cms-trash-banner');
    await banner.getByText('這一頁在垃圾桶中').waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector('.cms-editor .yoopta-editor') &&
        !document.querySelector('.cms-editor [contenteditable="true"]')
    );
    assert(
      await page
        .getByRole('textbox', { name: '筆記標題', exact: true })
        .evaluate((element) => element.readOnly),
      'trashed page title must be read-only, not accept unsaveable edits'
    );
    assert(
      await page
        .getByRole('button', { name: '新增圖示', exact: true })
        .isDisabled()
    );
    assert(
      await page
        .getByRole('button', { name: '新增封面', exact: true })
        .isDisabled()
    );
    const beforeReadOnly = await readFile(path.join(pages, lone.path), 'utf8');
    await page.getByRole('textbox', { name: '筆記標題', exact: true }).focus();
    await page.keyboard.type('Must not edit trash');
    assert.equal(
      await page
        .getByRole('textbox', { name: '筆記標題', exact: true })
        .inputValue(),
      `Lone ${name}`
    );
    await page.getByRole('button', { name: '頁面資訊', exact: true }).click();
    const readonlySettings = page.getByRole('dialog', {
      name: '頁面設定',
      exact: true,
    });
    assert(
      await readonlySettings
        .getByRole('checkbox', { name: '全寬', exact: true })
        .isDisabled()
    );
    await readonlySettings
      .locator('summary')
      .filter({ hasText: '筆記屬性' })
      .click();
    assert(
      await readonlySettings
        .getByLabel('筆記摘要', { exact: true })
        .isDisabled()
    );
    // Every move control is off for a page in the trash.
    const moveControls = readonlySettings
      .getByRole('region', { name: '移動頁面' })
      .locator('button, select');
    assert((await moveControls.count()) > 0);
    for (const control of await moveControls.all())
      assert(await control.isDisabled());
    await readonlySettings
      .locator('summary')
      .filter({ hasText: '頁面連結' })
      .click();
    assert(
      await readonlySettings
        .getByLabel('插入頁面連結', { exact: true })
        .isDisabled()
    );
    await page.keyboard.press('Escape');
    assert.equal(
      await readFile(path.join(pages, lone.path), 'utf8'),
      beforeReadOnly
    );
    confirmNext = false;
    await runTrashConfirmation(page, () =>
      banner.getByRole('button', { name: '永久刪除' }).click()
    );
    assert.match(dialogs.at(-1), /未提交至 Git 的內容沒有 Git 備份/);
    assert(await readFile(path.join(pages, lone.path), 'utf8'));
    await runTrashConfirmation(page, () =>
      banner.getByRole('button', { name: '永久刪除' }).click()
    );
    await page.getByRole('heading', { name: '垃圾桶' }).waitFor();
    assert.match(dialogs.at(-1), /永久刪除「Lone/);
    await assert.rejects(readFile(path.join(pages, lone.path)));

    // and empties the rest for good.
    const fresh = (await api(`page?path=${encodeURIComponent(parent.path)}`))
      .post;
    await api('trash', { path: fresh.path, revision: fresh.revision });
    const orphan = (
      await api('page', {
        frontmatter: {
          title: `Orphan ${name}`,
          workspaceId: 'blog',
          deletedAt: '2026-11-08T00:00:00.000Z',
          deletedWith: 'missing-owner',
        },
        markdown: 'orphan body',
      })
    ).post;
    const cross = (
      await api('page', {
        frontmatter: {
          title: `Other workspace ${name}`,
          workspaceId: 'personal',
          deletedAt: '2026-11-08T00:00:00.000Z',
          deletedWith: parent.id,
        },
        markdown: 'preserve other workspace',
      })
    ).post;
    // Malformed old group pointers must not hide files or fail midway.
    const cycleA = (
      await api('page', {
        frontmatter: {
          title: `Cycle A ${name}`,
          workspaceId: 'blog',
          deletedAt: '2026-11-08T00:00:00.000Z',
        },
        markdown: 'cycle a',
      })
    ).post;
    const cycleB = (
      await api('page', {
        frontmatter: {
          title: `Cycle B ${name}`,
          workspaceId: 'blog',
          deletedAt: '2026-11-08T00:00:00.000Z',
          deletedWith: cycleA.id,
        },
        markdown: 'cycle b',
      })
    ).post;
    await api('page', {
      path: cycleA.path,
      revision: cycleA.revision,
      frontmatter: { deletedWith: cycleB.id },
    });
    await page.reload();
    await trash.locator('li', { hasText: `Parent ${name}` }).waitFor();
    await trash.locator('li', { hasText: `Orphan ${name}` }).waitFor();
    await trash.locator('li', { hasText: `Cycle A ${name}` }).waitFor();
    await trash.locator('li', { hasText: `Cycle B ${name}` }).waitFor();
    await searchTrash.fill(`Orphan ${name}`);
    assert.equal(await trash.locator('li').count(), 1);
    confirmNext = false;
    await runTrashConfirmation(page, () =>
      page.getByRole('button', { name: '清空垃圾桶' }).click()
    );
    assert(await readFile(path.join(pages, orphan.path), 'utf8'));
    const rejectEmpty = (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Fixture empty unavailable' }),
      });
    await page.route('**/api/workspace/trash/empty', rejectEmpty);
    await runTrashConfirmation(page, () =>
      page.getByRole('button', { name: '清空垃圾桶' }).click()
    );
    await feedback
      .getByRole('alert')
      .filter({ hasText: 'Fixture empty unavailable' })
      .waitFor();
    assert(await readFile(path.join(pages, orphan.path), 'utf8'));
    await page.unroute('**/api/workspace/trash/empty', rejectEmpty);
    await runTrashConfirmation(page, () =>
      page.getByRole('button', { name: '清空垃圾桶' }).click()
    );
    await page.getByText('垃圾桶是空的。').waitFor();
    assert.match(dialogs.at(-1), /垃圾桶中的 6 個頁面/);
    await feedback
      .getByRole('status')
      .filter({ hasText: '已永久刪除 6 個頁面' })
      .waitFor();
    for (const item of [parent, child, grand, orphan, cycleA, cycleB])
      await assert.rejects(readFile(path.join(pages, item.path)));
    assert.equal(
      (await api(`page?path=${encodeURIComponent(cross.path)}`)).post.markdown,
      'preserve other workspace'
    );

    // A revision conflict is shown beside successes; retry only the reviewed failure.
    const partialWs = (await api('workspaces', { name: `Partial ${name}` }))
      .workspace.id;
    const makeDeleted = async (title) => {
      const post = (
        await api('page', {
          frontmatter: { title, workspaceId: partialWs },
          markdown: title,
        })
      ).post;
      return (await api('trash', post)).post;
    };
    const uiFirst = await makeDeleted('UI first');
    const uiStale = await makeDeleted('UI stale');
    await page.goto(`${origin}/app?workspace=${partialWs}&view=trash`);
    await page
      .getByRole('button', { name: '永久刪除 UI stale', exact: true })
      .waitFor();
    let unreviewed;
    let initialTargets;
    const conflict = async (route) => {
      initialTargets = route.request().postDataJSON().targets;
      await api('page', {
        path: uiStale.path,
        revision: uiStale.revision,
        frontmatter: {},
        markdown: 'New revision after confirmation',
      });
      unreviewed = await makeDeleted('UI unreviewed');
      await route.continue();
    };
    await page.route('**/api/workspace/trash/empty', conflict, { times: 1 });
    await page.getByRole('button', { name: '清空垃圾桶', exact: true }).click();
    const report = page.getByRole('region', {
      name: '永久刪除逐項結果',
      exact: true,
    });
    await report.locator('[data-result="failed"]').waitFor();
    assert.deepEqual(
      new Set(initialTargets.map((item) => item.id)),
      new Set([uiFirst.id, uiStale.id])
    );
    assert.equal(await report.locator('[data-result="success"]').count(), 1);
    await assert.rejects(readFile(path.join(pages, uiFirst.path)));
    assert(await readFile(path.join(pages, unreviewed.path), 'utf8'));
    let retryTargets;
    const captureRetry = async (route) => {
      retryTargets = route.request().postDataJSON().targets;
      await route.continue();
    };
    await page.route('**/api/workspace/trash/empty', captureRetry, {
      times: 1,
    });
    await report
      .getByRole('button', { name: '重試 UI stale', exact: true })
      .click();
    await report
      .getByText('累計刪除 2 個頁面；0 個群組未完成。附件保留。', {
        exact: true,
      })
      .waitFor();
    assert.deepEqual(
      retryTargets.map((item) => item.id),
      [uiStale.id]
    );
    assert.equal(await report.locator('[data-result="success"]').count(), 2);
    assert(await readFile(path.join(pages, unreviewed.path), 'utf8'));
    await page
      .getByRole('button', { name: '永久刪除 UI unreviewed', exact: true })
      .waitFor();

    // Real disk permission failure: local trash succeeds but withdrawal needs retry.
    const recovery = (
      await api('page', {
        frontmatter: {
          title: `Withdrawal recovery ${name}`,
          workspaceId: 'blog',
          date: '2026-11-08',
          description: 'Recovery fixture',
        },
        markdown: 'Public recovery fixture',
      })
    ).post;
    await api('publish', { path: recovery.path, revision: recovery.revision });
    await page.goto(`${origin}/app?workspace=blog`);
    // Once publication states load, the row's name ends with 「Blog：已發布」.
    const recoveryButton = page.locator('.cms-sidebar').getByRole('button', {
      name: new RegExp(`^Withdrawal recovery ${name}`),
    });
    await recoveryButton.waitFor();
    await chmod(path.join(root, 'publications'), 0o555);
    try {
      await recoveryButton.click({ button: 'right' });
      await page
        .getByRole('menuitem', { name: '移到垃圾桶', exact: true })
        .click();
      const moveReport = page.getByRole('region', {
        name: '移入垃圾桶逐項結果',
        exact: true,
      });
      await moveReport
        .getByText('公開快照：撤回未完成', { exact: true })
        .waitFor();
      await moveReport
        .getByText('本機：已移到垃圾桶', { exact: true })
        .waitFor();
      assert(
        (await api(`page?path=${encodeURIComponent(recovery.path)}`)).post
          .frontmatter.deletedAt
      );
      assert(
        JSON.parse(
          await readFile(path.join(root, 'publications/manifest.json'), 'utf8')
        ).entries[recovery.id]
      );
    } finally {
      await chmod(path.join(root, 'publications'), 0o755);
    }
    await stopServer();
    await startServer();
    await page.goto(`${origin}/app?workspace=blog&view=trash`);
    const recoveryPanel = page.getByRole('region', {
      name: '待處理回收操作',
      exact: true,
    });
    const continueButton = recoveryPanel.getByRole('button', {
      name: `繼續處理 Withdrawal recovery ${name}`,
      exact: true,
    });
    await continueButton.waitFor();
    assert(
      JSON.parse(
        await readFile(path.join(root, 'publications/manifest.json'), 'utf8')
      ).entries[recovery.id],
      'Restart must not automatically withdraw'
    );
    const journalFiles = await readdir(path.join(root, 'operations/trash'));
    assert(journalFiles.length > 0);
    assert.equal(
      (await fetch(`${origin}/operations/trash/${journalFiles[0]}`)).status,
      404
    );
    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      ),
      false
    );
    confirmNext = false;
    await continueButton.focus();
    await page.keyboard.press('Enter');
    assert(
      JSON.parse(
        await readFile(path.join(root, 'publications/manifest.json'), 'utf8')
      ).entries[recovery.id],
      'Cancel must not withdraw'
    );
    const rejectRecovery = (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Recovery fixture unavailable' }),
      });
    await page.route('**/api/workspace/trash/recovery/retry', rejectRecovery);
    await continueButton.click();
    await recoveryPanel
      .getByRole('alert')
      .filter({ hasText: 'Recovery fixture unavailable' })
      .waitFor();
    await page.unroute('**/api/workspace/trash/recovery/retry', rejectRecovery);
    await continueButton.click();
    await recoveryPanel
      .getByRole('status')
      .filter({ hasText: '這筆操作已完成。線上站點仍需部署。' })
      .waitFor();
    await recoveryPanel
      .getByText('沒有待處理操作。', { exact: true })
      .waitFor();
    assert.equal(
      JSON.parse(
        await readFile(path.join(root, 'publications/manifest.json'), 'utf8')
      ).entries[recovery.id],
      undefined
    );

    // Phones: no sideways scrolling on the trash page.
    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      ),
      false
    );

    await api(
      'purge',
      (await api(`page?path=${encodeURIComponent(recovery.path)}`)).post
    );
    // Inspect the actual HTML dialog manually, including a long subtree on a phone.
    manualReview = true;
    await page.setViewportSize({ width: 1280, height: 900 });
    const reviewParent = (
      await api('page', {
        frontmatter: { title: `Review parent ${name}`, workspaceId: 'blog' },
        markdown: 'Review parent body',
      })
    ).post;
    const reviewChildren = [];
    for (let i = 0; i < 32; i++)
      reviewChildren.push(
        (
          await api('page', {
            frontmatter: {
              title: `Review child ${i} ${'長標題'.repeat(8)}`,
              workspaceId: 'blog',
              parentId: reviewParent.id,
              date: '2026-11-08',
              description: 'Review fixture',
            },
            markdown: `Child body ${i}`,
          })
        ).post
      );
    await api('publish', {
      path: reviewChildren[0].path,
      revision: reviewChildren[0].revision,
    });
    await page.goto(`${origin}/app?workspace=blog`);
    const reviewParentButton = page
      .locator('.cms-sidebar')
      .getByRole('button', { name: `Review parent ${name}`, exact: true });
    const openReview = async () => {
      await reviewParentButton.click({ button: 'right' });
      await page
        .getByRole('menuitem', { name: '移到垃圾桶', exact: true })
        .click();
      await page
        .getByRole('dialog', { name: '確認移到垃圾桶', exact: true })
        .waitFor();
    };
    await openReview();
    const confirmation = page.getByRole('dialog', {
      name: '確認移到垃圾桶',
      exact: true,
    });
    await confirmation
      .getByText('共 33 頁，1 個選定公開快照將撤回。線上站點仍需部署。', {
        exact: true,
      })
      .waitFor();
    assert.equal(await confirmation.locator('li').count(), 33);
    await confirmation
      .getByText('原位置：Blog / 工作區頂層', { exact: true })
      .waitFor();
    await confirmation
      .getByText(`原位置：Blog / Review parent ${name}`, { exact: true })
      .first()
      .waitFor();
    assert(
      await confirmation
        .getByRole('button', { name: '取消', exact: true })
        .evaluate((button) => button === document.activeElement)
    );
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      assert(
        await confirmation.evaluate((dialog) =>
          dialog.contains(document.activeElement)
        )
      );
    }
    await page.keyboard.press('Escape');
    await confirmation.waitFor({ state: 'detached' });
    await page.waitForFunction(
      (path) =>
        document.querySelector(
          `[data-page-path="${CSS.escape(path)}"] .cms-tree-page`
        ) === document.activeElement,
      reviewParent.path
    );
    for (const item of [reviewParent, ...reviewChildren])
      assert.equal(
        (await api(`page?path=${encodeURIComponent(item.path)}`)).post.revision,
        item.revision,
        'Cancel writes no page'
      );
    await page.setViewportSize({ width: 390, height: 800 });
    await page
      .getByRole('button', { name: '開啟筆記側欄', exact: true })
      .click();
    await openReview();
    const bounds = await confirmation.boundingBox();
    assert(
      bounds.x >= 0 &&
        bounds.x + bounds.width <= 391 &&
        bounds.y >= 0 &&
        bounds.y + bounds.height <= 801
    );
    await confirmation
      .getByText(reviewChildren.at(-1).frontmatter.title, { exact: true })
      .scrollIntoViewIfNeeded();
    assert(
      await confirmation
        .getByRole('button', { name: '確認移到垃圾桶', exact: true })
        .isVisible()
    );
    const confirmBounds = await confirmation
      .getByRole('button', { name: '確認移到垃圾桶', exact: true })
      .boundingBox();
    assert(
      confirmBounds.y >= 0 && confirmBounds.y + confirmBounds.height <= 801
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/trash-confirmation-${name}-mobile.png`,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      ),
      false
    );
    await api('page', {
      path: reviewChildren[0].path,
      revision: reviewChildren[0].revision,
      frontmatter: {},
      markdown: 'Changed while confirmation open',
    });
    await confirmation
      .getByRole('button', { name: '確認移到垃圾桶', exact: true })
      .click();
    await confirmation.waitFor({ state: 'detached' });
    await page
      .getByRole('region', { name: '移入垃圾桶逐項結果', exact: true })
      .getByText('確認後子頁或公開快照已變更，請重新檢查受影響頁面。', {
        exact: false,
      })
      .waitFor();
    assert(
      !(await api(`page?path=${encodeURIComponent(reviewParent.path)}`)).post
        .frontmatter.deletedAt
    );
    await openReview();
    await confirmation
      .getByRole('button', { name: '確認移到垃圾桶', exact: true })
      .click();
    await page
      .getByRole('region', { name: '移到垃圾桶的結果', exact: true })
      .getByText('已將 33 個頁面移到垃圾桶', { exact: true })
      .waitFor();
    // A finished notice does not follow the user onto a new page.
    await page
      .getByRole('button', { name: '新增頁面', exact: true })
      .first()
      .click();
    await page
      .getByRole('region', { name: '移到垃圾桶的結果', exact: true })
      .waitFor({ state: 'detached' });
    assert.equal(
      JSON.parse(
        await readFile(path.join(root, 'publications/manifest.json'), 'utf8')
      ).entries[reviewChildren[0].id],
      undefined
    );
    await api(
      'purge',
      (await api(`page?path=${encodeURIComponent(reviewParent.path)}`)).post
    );
    manualReview = false;

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: draft chats write no file, first message saves it, delete from the chat header, unused chats hidden; pages trashed with sub-pages, trash page restore, trashed-page banner, permanent delete and empty trash passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/trash-chat-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await terminateServer();
  await rm(root, { recursive: true, force: true });
}
