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
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-layouts-'))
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
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Layouts ${name}` }))
      .workspace.id;
    const db = (
      await api('database', { workspaceId: home, title: `Tasks DB ${name}` })
    ).post;
    for (const [title, values] of [
      ['Alpha', { 狀態: '進行中', 日期: `${month}-10` }],
      ['Bravo', { 狀態: '未開始', 日期: `${month}-12` }],
      ['Charlie', { 狀態: '未開始' }],
    ])
      await api('database/row', { id: db.id, title, values });
    const rowFile = async (title) =>
      path.join(
        pages,
        (await api('pages')).posts.find(
          (p) => p.parentId === db.id && p.title === title
        ).path
      );
    const waitRaw = async (file, check, label) => {
      for (let i = 0; ; i++) {
        const raw = await readFile(file, 'utf8');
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
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(db.path)}`
    );
    const table = page.getByRole('region', {
      name: `資料庫：Tasks DB ${name}`,
    });
    await table.getByLabel('Alpha：名稱').waitFor();

    // Board: columns by status; dragging a card changes its status.
    await table.getByLabel('版面').selectOption('board');
    const column = (label) =>
      table.getByRole('region', { name: `欄：${label}` });
    await column('進行中')
      .getByRole('article', { name: '卡片：Alpha' })
      .waitFor();
    await column('未開始')
      .getByRole('article', { name: '卡片：Bravo' })
      .waitFor();
    await waitRaw(
      path.join(pages, db.path),
      (raw) => raw.includes('type: board'),
      'board saved'
    );
    await column('未開始')
      .getByRole('article', { name: '卡片：Bravo' })
      .dragTo(column('完成'));
    await waitRaw(
      await rowFile('Bravo'),
      (raw) => raw.includes('狀態: 完成'),
      'drag'
    );
    await column('完成')
      .getByRole('article', { name: '卡片：Bravo' })
      .waitFor();
    await column('進行中').getByRole('button', { name: '新增' }).click();
    await column('進行中')
      .getByRole('article', { name: '卡片：未命名' })
      .waitFor();
    assert.match(
      await readFile(await rowFile('未命名'), 'utf8'),
      /狀態: 進行中/
    );

    await page.screenshot({ path: `agent-screenshots/db-board-${name}.png` });

    // Calendar: rows on their dates; + on a day adds a row there.
    await table.getByLabel('版面').selectOption('calendar');
    const day = (d) => table.getByRole('region', { name: `${month}-${d}` });
    await day('10').getByRole('button', { name: 'Alpha' }).waitFor();
    await day('12').getByRole('button', { name: 'Bravo' }).waitFor();
    await day('15').hover();
    await day('15')
      .getByRole('button', { name: `在 ${month}-15 新增` })
      .click();
    await day('15').getByRole('button', { name: '未命名' }).waitFor();
    await table.getByText(/筆沒有日期/).waitFor();

    await page.screenshot({
      path: `agent-screenshots/db-calendar-${name}.png`,
    });

    // Timeline: bars for dated rows from start to end (or one day).
    await table.getByLabel('版面').selectOption('timeline');
    const bar = table.locator('.cms-db-bar-item', { hasText: 'Alpha' });
    // The window starts on the Sunday a week before today; page back if
    // the 10th is earlier than that (late in the month).
    await table.locator('.cms-db-timeline-grid').waitFor();
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - now.getDay() - 7
    );
    if (new Date(now.getFullYear(), now.getMonth(), 10) < start)
      await table.getByRole('button', { name: '往前' }).click();
    await bar.waitFor();
    assert.equal(await bar.getAttribute('title'), `${month}-10`);
    await page.screenshot({
      path: `agent-screenshots/db-timeline-${name}.png`,
    });

    // Chart: rows per status, then a sum of a number property.
    await table.getByLabel('版面').selectOption('chart');
    const chart = table.getByRole('figure');
    await chart.getByText('計算筆數').waitFor();
    const bars = async () =>
      chart
        .locator('.cms-db-chart-row')
        .evaluateAll((list) =>
          list.map(
            (row) =>
              `${row.children[0].textContent}=${row.children[2].textContent}`
          )
        );
    for (let i = 0; !(await bars()).includes('進行中=2'); i++) {
      if (i > 50) throw Error((await bars()).join());
      await delay(100);
    }
    assert((await bars()).includes('完成=1'));
    await page.screenshot({ path: `agent-screenshots/db-chart-${name}.png` });

    // List and gallery show the same rows.
    await table.getByLabel('版面').selectOption('list');
    await table.locator('.cms-db-list li', { hasText: 'Charlie' }).waitFor();
    await table.getByLabel('版面').selectOption('gallery');
    await table.getByRole('article', { name: '卡片：Charlie' }).waitFor();
    await table
      .getByRole('article', { name: '卡片：Charlie' })
      .getByRole('button', { name: 'Charlie' })
      .click();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value === 'Charlie'
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: board columns with drag to change status and add in a column, calendar by date with add on a day, list and gallery opening a row passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/db-layouts-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
