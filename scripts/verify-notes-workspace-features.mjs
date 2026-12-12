import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { webkit } from 'playwright';

/**
 * Workspace feature packs: 刷題 and 理財 commands appear only in
 * workspaces that turn them on in their own settings (⋯ › 工作區設定…).
 * A search for a pack that is off says so and links there; blocks
 * already in notes keep working. Temporary workspace; nothing fetched.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-workspace-features-'))
);
let server, browser;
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
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: String(port),
        NOTES_FINANCE_AUTOSYNC: '0',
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
    if (i > 160 || server.exitCode !== null) throw Error(logs);
    await delay(100);
  }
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

  const runner = '<TestCaseRunner data="[]" />';
  const note = (
    await api('page', {
      frontmatter: { title: 'Features', workspaceId: 'blog' },
      markdown: `第一段。\n\n${runner}\n`,
    })
  ).post;
  const read = async () =>
    (await api(`page?path=${encodeURIComponent(note.path)}`)).post;
  browser = await webkit.launch();
  const page = await browser.newPage({
    viewport: { width: 1180, height: 820 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  const first = page
    .locator('[data-slate-string]')
    .filter({ hasText: '第一段。' })
    .first();
  await first.waitFor();
  const menu = page.locator('.cms-slash-menu');
  const open = async (query) => {
    for (let attempt = 0; ; attempt++) {
      await delay(300);
      const box = await page
        .locator('[data-slate-string]')
        .filter({ hasText: '第一段。' })
        .first()
        .boundingBox();
      await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
      // The caret is in the paragraph before anything is typed.
      await page.waitForFunction(() => {
        const node = window.getSelection()?.anchorNode;
        const element = node?.nodeType === 1 ? node : node?.parentElement;
        return Boolean(element?.closest('[data-yoopta-block-id]'));
      });
      await page.keyboard.press('Enter');
      await delay(250);
      await page.keyboard.type(`/${query}`, { delay: 40 });
      try {
        await menu.waitFor({ timeout: 4000 });
        await delay(400);
        return;
      } catch (error) {
        if (attempt >= 2) throw error;
        // The keys went elsewhere: undo them and try again.
        await page.keyboard.press('Escape');
        for (let i = 0; i < query.length + 2; i++)
          await page.keyboard.press('ControlOrMeta+z');
      }
    }
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+z');
    await delay(200);
  };
  const titles = async () =>
    (await menu.locator('button strong').allInnerTexts()).map((t) => t.trim());
  const groups = async () =>
    (await menu.locator('.cms-slash-group').allInnerTexts()).map((t) =>
      t.trim()
    );

  const financeNav = page
    .locator('.cms-side-nav button')
    .filter({ hasText: /^\s*理財\s*$/ });
  // 1. Off by default: no 刷題 or 理財 commands, a hint when searched,
  // and no 理財 in the sidebar.
  assert.equal(await financeNav.count(), 0);
  await open('leetcode');
  assert.deepEqual(
    (await titles()).filter((t) => /LeetCode|刷題|測試案例/.test(t)),
    []
  );
  const hint = menu.locator('.cms-slash-hidden');
  await hint.filter({ hasText: '「刷題」功能未在此工作區開啟' }).waitFor();
  await close();
  await open('');
  const bare = await groups();
  assert(!bare.includes('刷題') && !bare.includes('理財'), bare.join(' | '));
  assert(bare.includes('文字'));
  await close();
  await page
    .getByRole('button', { name: '工作區選項' })
    .click()
    .catch(async () => {
      await page.locator('.cms-workspace-menu > summary').click();
    });
  const workspaceMenu = page.getByRole('menu', { name: '工作區選項' });
  await workspaceMenu.waitFor();
  assert.equal(
    await workspaceMenu
      .getByRole('menuitem', { name: /匯入 LeetCode/ })
      .count(),
    0
  );
  await page.locator('.cms-workspace-menu > summary').click();
  // The test runner already in the note still shows, and nothing rewrote it.
  assert((await page.locator('.yoopta-editor').innerText()).length > 0);
  assert((await read()).markdown.includes(runner));

  // 2. The hint opens this workspace's settings; turning 刷題 on saves.
  await open('leetcode');
  await hint.getByRole('button', { name: '工作區設定…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: '功能', exact: true }).waitFor();
  assert.match(await dialog.locator('nav strong').innerText(), /Blog/);
  await dialog.getByRole('checkbox', { name: /刷題/ }).check();
  for (let i = 0; ; i++) {
    const registry = JSON.parse(
      await readFile(path.join(root, 'workspaces.json'), 'utf8').catch(
        () => '{"workspaces":[]}'
      )
    );
    const blog = registry.workspaces.find((w) => w.id === 'blog') ?? {};
    if (blog.features?.includes('leetcode')) {
      assert.deepEqual(blog.features, ['leetcode']);
      break;
    }
    if (i > 50) throw new Error(JSON.stringify(registry));
    await delay(100);
  }
  await dialog.getByRole('button', { name: '關閉工作區設定' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.keyboard.press('ControlOrMeta+z');
  await delay(200);

  // 3. On: the commands, their section and the import action appear;
  // 理財 stays off.
  await open('leetcode');
  assert(
    (await titles()).includes('刷題統計看板'),
    (await titles()).join(' | ')
  );
  assert.equal(await hint.count(), 0);
  await close();
  await open('');
  const on = await groups();
  assert(on.includes('刷題') && !on.includes('理財'), on.join(' | '));
  await close();
  await page.locator('.cms-workspace-menu > summary').click();
  await workspaceMenu
    .getByRole('menuitem', { name: /匯入 LeetCode/ })
    .waitFor();
  await page.locator('.cms-workspace-menu > summary').click();
  // 理財 is still off: no sidebar entry. Turning it on adds it.
  assert.equal(await financeNav.count(), 0);
  await page.locator('.cms-workspace-menu > summary').click();
  await workspaceMenu.getByRole('menuitem', { name: '工作區設定…' }).click();
  // From the ⋯ menu the settings open at 一般; the hint above went to 功能.
  await dialog.getByRole('heading', { name: '一般', level: 1 }).waitFor();
  await dialog.getByRole('button', { name: '功能', exact: true }).click();
  await dialog.getByRole('checkbox', { name: /理財/ }).check();
  await dialog.getByRole('status').filter({ hasText: '設定已儲存' }).waitFor();
  await dialog.getByRole('button', { name: '關閉工作區設定' }).click();
  await financeNav.waitFor();
  assert((await read()).markdown.includes(runner));
  assert.deepEqual(errors, []);
  console.log(
    'Workspace features: 刷題 and 理財 commands only where turned on; the hint opens the workspace settings; existing blocks stay.'
  );
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('close', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
