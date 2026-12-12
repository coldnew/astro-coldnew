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
 * Settings › 卡片快取: stored card files, which are unused and when they
 * go; turning cleaning off and choosing the grace period save; 立即檢查
 * keeps used files and starts counting for unused ones. Temporary
 * workspace with made-up card files; nothing is fetched.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-card-cache-'))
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

  const hash = (c) => c.repeat(64);
  for (const folder of ['_twitter', '_github'])
    await mkdir(path.join(pages, folder), { recursive: true });
  await writeFile(
    path.join(pages, '_twitter', `${hash('a')}.webp`),
    'x'.repeat(2000)
  );
  await writeFile(
    path.join(pages, '_twitter', `${hash('b')}.webp`),
    'x'.repeat(3000)
  );
  await writeFile(
    path.join(pages, '_github', `${hash('c')}.webp`),
    'x'.repeat(500)
  );
  await api('page', {
    frontmatter: { title: 'Cards', workspaceId: 'blog' },
    markdown: `![](/blog/_twitter/${hash('a')}.webp)\n`,
  });
  browser = await webkit.launch();
  const page = await browser.newPage({
    viewport: { width: 1180, height: 820 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/app?workspace=blog`);
  await page.getByRole('button', { name: '設定', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '卡片快取' }).click();
  await dialog.getByRole('heading', { name: '卡片快取' }).waitFor();
  const summary = dialog.locator('.notes-card-cache-summary');
  await summary.waitFor();
  assert.match(
    await summary.innerText(),
    /共 3 個檔案（5.5 KB），其中 2 個目前沒有使用（3.5 KB）/
  );
  // Not checked yet: the unused files have no removal date.
  assert.equal(
    await dialog
      .locator('.notes-card-cache-list li')
      .filter({ hasText: '下次檢查起開始計算' })
      .count(),
    2
  );
  await dialog.getByRole('button', { name: '立即檢查' }).click();
  await dialog
    .getByRole('status')
    .filter({ hasText: '沒有到期需要清除的檔案' })
    .waitFor();
  const expected = new Intl.DateTimeFormat('zh-TW', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).format(new Date(Date.now() + 30 * 86400000));
  assert.equal(
    await dialog
      .locator('.notes-card-cache-list li')
      .filter({ hasText: `${expected} 清除` })
      .count(),
    2
  );
  assert.match(
    await dialog.locator('.notes-ai-actions small').innerText(),
    /上次檢查/
  );
  // The used file and both unused ones are all still there.
  for (const file of [
    `_twitter/${hash('a')}.webp`,
    `_twitter/${hash('b')}.webp`,
    `_github/${hash('c')}.webp`,
  ])
    await readFile(path.join(pages, file));
  // Settings save on change.
  await dialog.getByLabel('沒有使用多久後清除').selectOption('7');
  await dialog.getByRole('status').filter({ hasText: '設定已儲存' }).waitFor();
  await dialog
    .getByRole('checkbox', { name: '自動清除沒有使用的卡片檔案' })
    .uncheck();
  await dialog
    .locator('.notes-card-cache-list li')
    .filter({ hasText: '自動清除已關閉' })
    .first()
    .waitFor();
  // Saved on the server, not only shown.
  let stored;
  for (let i = 0; ; i++) {
    stored = JSON.parse(
      await readFile(path.join(root, 'card-cache.json'), 'utf8')
    );
    if (stored.enabled === false) break;
    if (i > 50) throw new Error(JSON.stringify(stored));
    await delay(100);
  }
  assert.equal(stored.graceDays, 7);
  assert.equal(stored.enabled, false);
  assert.equal(Object.keys(stored.unused).length, 2);
  // The AI page is still there.
  await dialog.getByRole('button', { name: 'AI', exact: true }).click();
  await dialog.getByRole('heading', { name: 'AI', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Settings › 卡片快取: counts, unused files with their removal date, 立即檢查, grace period and switch saved; the AI page still opens.'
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
