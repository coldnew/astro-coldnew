import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

/**
 * Moving a private note to Blog in one step from ⋯: unsaved edits are
 * saved first, subpages come along with their tree, and the page stays
 * private.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-move-blog-'))
);
let harness, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  harness = await createNotesHarness({ root });
  const { origin } = harness;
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
  const until = async (check, label) => {
    for (let i = 0; ; i++) {
      if (await check()) return;
      if (i > 50) throw new Error(`timed out: ${label}`);
      await delay(100);
    }
  };
  const listPages = async () =>
    (await api('pages?markdown=0')).posts.filter((p) => !p.deletedAt);
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const create = async (title, parentId) =>
      (
        await api('page', {
          frontmatter: {
            title,
            workspaceId: 'personal',
            ...(parentId ? { parentId } : {}),
          },
          markdown: `${title} body.\n`,
        })
      ).post;
    const root = await create(`Draft ${name}`);
    const child = await create(`Child ${name}`, root.id);
    const grand = await create(`Grand ${name}`, child.id);
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const dialogs = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.accept();
    });
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(root.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    // An unsaved title edit goes along.
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    await title.fill(`Post ${name}`);
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    const move = page.getByRole('region', { name: '移動頁面' });
    await move.getByRole('button', { name: '移到 Blog', exact: true }).click();
    await page
      .getByText(
        '已移到「Blog」，含 2 個子頁面；仍是私人頁面，要公開請按「發布」'
      )
      .waitFor();
    assert.deepEqual(dialogs, [
      `將「Post ${name}」和底下 2 個子頁面移到「Blog」？`,
    ]);
    await until(
      async () =>
        (await page.locator('#notes-workspace').inputValue()) === 'blog',
      'app switched to Blog'
    );
    assert.match(page.url(), /workspace=blog/);
    assert.equal(await title.inputValue(), `Post ${name}`);
    const byId = Object.fromEntries((await listPages()).map((p) => [p.id, p]));
    assert.equal(byId[root.id].workspaceId, 'blog');
    assert.equal(byId[root.id].title, `Post ${name}`);
    assert.equal(byId[root.id].published, false, 'moving does not publish');
    assert.equal(byId[child.id].workspaceId, 'blog');
    assert.equal(byId[child.id].parentId, root.id);
    assert.equal(byId[grand.id].workspaceId, 'blog');
    assert.equal(byId[grand.id].parentId, child.id);
    // The tree in Blog shows the subpage under the post.
    await page.locator('.cms-tree-page', { hasText: `Post ${name}` }).waitFor();

    // Back again with the list (no confirmation without subpages).
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(byId[grand.id].path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    const other = page.getByRole('region', { name: '移動頁面' });
    assert.equal(
      await other.getByRole('button', { name: /^移到 Blog/ }).count(),
      0,
      'no 移到 Blog inside Blog'
    );
    await other
      .getByLabel('移動到工作區', { exact: true })
      .selectOption('personal');
    await page.getByText('已移到「個人筆記」').waitFor();
    assert.equal(dialogs.length, 1);
    assert.equal(
      (await listPages()).find((p) => p.id === grand.id).workspaceId,
      'personal'
    );

    // A finance workspace's notes never head towards Blog: no move offered
    // (no other finance workspace here) and the server refuses it.
    const ledger = (await api('workspaces', { name: `帳本 ${name}` }))
      .workspace;
    await api('workspaces/settings', { id: ledger.id, features: ['finance'] });
    const money = (
      await api('page', {
        frontmatter: { title: `Money ${name}`, workspaceId: ledger.id },
        markdown: 'Private amounts.\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=${ledger.id}&path=${encodeURIComponent(money.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    assert.equal(
      await page.getByRole('region', { name: '移動頁面' }).count(),
      0,
      'no move out of a finance workspace'
    );
    const refused = await fetch(`${origin}/api/workspace/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: money.path,
        revision: money.revision,
        workspaceId: 'blog',
      }),
    });
    assert.equal(refused.status, 403);
    // Any workspace marked private follows the same rule: only private
    // workspaces (here the 帳本 above) are offered, never Blog.
    const secret = (await api('workspaces', { name: `私密 ${name}` }))
      .workspace;
    await api('workspaces/settings', { id: secret.id, private: true });
    const hidden = (
      await api('page', {
        frontmatter: { title: `Secret ${name}`, workspaceId: secret.id },
        markdown: 'Private.\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=${secret.id}&path=${encodeURIComponent(hidden.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    const fromSecret = page.getByRole('region', { name: '移動頁面' });
    assert.equal(
      await fromSecret.getByRole('button', { name: /^移到 Blog/ }).count(),
      0
    );
    assert.deepEqual(
      (
        await fromSecret
          .getByLabel('移動到工作區', { exact: true })
          .locator('option')
          .evaluateAll((options) => options.map((o) => o.value))
      ).filter(Boolean),
      [ledger.id],
      'only private workspaces are offered'
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: 移到 Blog from ⋯ saves first, moves the subpage tree, stays private; moving back from the list; finance and private notes cannot move to Blog passed.`
    );
  }
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
