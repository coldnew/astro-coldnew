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
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-views-'))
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
      },
      stdio: 'pipe',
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
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Views ${name}` })).workspace
      .id;
    const db = (
      await api('database', { workspaceId: home, title: `Projects ${name}` })
    ).post;
    for (const [title, values] of [
      ['Alpha', { 狀態: '完成', 日期: '2026-11-01' }],
      ['Bravo', { 狀態: '進行中', 日期: '2026-11-05' }],
      ['Charlie', { 狀態: '未開始' }],
    ])
      await api('database/row', { id: db.id, title, values });
    const dbFile = path.join(pages, db.path);
    const waitFile = async (check, label) => {
      for (let i = 0; ; i++) {
        const raw = await readFile(dbFile, 'utf8');
        if (check(raw)) return raw;
        if (i > 80) throw Error(`${label}:\n${raw}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on(
      'dialog',
      (dialog) =>
        void (dialog.type() === 'prompt'
          ? dialog.accept('進度看板')
          : dialog.accept())
    );
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(db.path)}`
    );
    const table = page.getByRole('region', {
      name: `資料庫：Projects ${name}`,
    });
    await table.getByLabel('Alpha：名稱').waitFor();
    const order = async () =>
      await table
        .locator('tbody th[scope="row"] input')
        .evaluateAll((list) => list.map((i) => i.value));

    // Sort by date, newest first; empty dates last.
    await table.getByRole('button', { name: '排序' }).click();
    const sort = table.getByRole('group', { name: '排序' });
    await sort.getByRole('button', { name: '新增排序' }).click();
    await sort.getByLabel('排序 1 屬性').selectOption('日期');
    await sort.getByLabel('排序 1 方向').selectOption('desc');
    await waitFile(
      (raw) => /sort:\n\s+- property: 日期\n\s+direction: desc/.test(raw),
      'sort saved'
    );
    for (let i = 0; (await order()).join() !== 'Bravo,Alpha,Charlie'; i++) {
      if (i > 50) throw Error((await order()).join());
      await delay(100);
    }

    // Filters: all, then any.
    await table.getByRole('button', { name: /^排序/ }).click();
    await table.getByRole('button', { name: '篩選' }).click();
    const filter = table.getByRole('group', { name: '篩選' });
    await filter.getByRole('button', { name: '新增條件' }).click();
    await filter.getByLabel('條件 1 屬性').selectOption('狀態');
    await filter.getByLabel('條件 1 值').fill('完成');
    await filter.getByLabel('條件 1 值').press('Enter');
    for (let i = 0; (await order()).join() !== 'Alpha'; i++) {
      if (i > 50) throw Error((await order()).join());
      await delay(100);
    }
    await filter.getByRole('button', { name: '新增條件' }).click();
    await filter.getByLabel('條件 2 屬性').selectOption('狀態');
    await filter.getByLabel('條件 2 值').fill('進行中');
    await filter.getByLabel('條件 2 值').press('Enter');
    await filter.getByLabel('符合條件').selectOption('any');
    for (let i = 0; (await order()).join() !== 'Bravo,Alpha'; i++) {
      if (i > 50) throw Error((await order()).join());
      await delay(100);
    }
    await waitFile((raw) => raw.includes('match: any'), 'match any');
    await filter.getByRole('button', { name: '移除條件 2' }).click();
    await filter.getByRole('button', { name: '移除條件 1' }).click();
    for (let i = 0; (await order()).length !== 3; i++) {
      if (i > 50) throw Error((await order()).join());
      await delay(100);
    }

    // Group by status; a row added in a group gets that status.
    await table.getByRole('button', { name: /^篩選/ }).click();
    await table.getByRole('button', { name: '分組' }).click();
    await table
      .getByRole('group', { name: '分組' })
      .getByLabel('分組依據')
      .selectOption('狀態');
    const done = table.getByRole('region', { name: '分組：完成' });
    await done.getByLabel('Alpha：名稱').waitFor();
    await table
      .getByRole('region', { name: '分組：進行中' })
      .getByLabel('Bravo：名稱')
      .waitFor();
    await done.getByRole('button', { name: '新增', exact: true }).click();
    await done.getByLabel('未命名：名稱').waitFor();
    const created = (await api('pages')).posts.find(
      (p) => p.parentId === db.id && p.title === '未命名'
    );
    assert.match(
      await readFile(path.join(pages, created.path), 'utf8'),
      /狀態: 完成/
    );

    // A second view copies the settings; it can be deleted again.
    await table.getByRole('button', { name: '新增檢視' }).click();
    await table.getByRole('tab', { name: '進度看板' }).waitFor();
    await waitFile((raw) => raw.includes('name: 進度看板'), 'new view');
    await table.getByRole('button', { name: '刪除此檢視' }).click();
    await table
      .getByRole('tab', { name: '進度看板' })
      .waitFor({ state: 'detached' });
    await waitFile((raw) => !raw.includes('進度看板'), 'view deleted');

    assert.deepEqual(errors, []);
    await page.screenshot({ path: `agent-screenshots/db-views-${name}.png` });
    await browser.close();
    browser = null;
    console.log(
      `${name}: database sort (empties last), filters all/any, group by status with new rows in a group, and adding/deleting views saved in MDX passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/db-views-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
