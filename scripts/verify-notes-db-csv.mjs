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
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-csv-'))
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

  // 5,000 rows through the HTTP API: import time and query time.
  const big = (await api('database', { workspaceId: 'blog', title: 'Big' }))
    .post;
  const lines = ['名稱,數字,狀態'];
  for (let i = 0; i < 5000; i++)
    lines.push(`Big ${i},${i},${i % 2 ? '進行中' : '完成'}`);
  let started = performance.now();
  const imported = (
    await api('database/import', { id: big.id, csv: lines.join('\n') })
  ).post;
  const importMs = performance.now() - started;
  assert.equal(imported.added, 5000);
  await api(`database?id=${big.id}`);
  const queries = [];
  for (let i = 0; i < 3; i++) {
    started = performance.now();
    const data = await api(`database?id=${big.id}`);
    queries.push(performance.now() - started);
    assert.equal(data.rows.length, 5000);
  }
  console.log(
    `5,000 rows: import ${Math.round(importMs)} ms, HTTP query ${queries.map(Math.round).join('/')} ms`
  );
  assert(Math.min(...queries) < 250, `slow query ${queries}`);

  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const db = (
      await api('database', { workspaceId: 'blog', title: `Tasks ${name}` })
    ).post;
    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(db.path)}`
    );
    const table = page.getByRole('region', { name: `資料庫：Tasks ${name}` });
    await table.getByRole('button', { name: '匯入 CSV' }).waitFor();

    // Import: 250 rows, a new number column, a matched status column.
    const csv = ['Name,狀態,分數,"備註, 說明"'];
    for (let i = 0; i < 250; i++)
      csv.push(
        `"Task ${i}, ${name}",${i % 2 ? '完成' : '進行中'},${i},"第 ${i} 列\n第二行"`
      );
    await table.getByLabel('選擇 CSV 檔案').setInputFiles({
      name: 'tasks.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(`\uFEFF${csv.join('\r\n')}\r\n`),
    });
    await table
      .getByRole('status')
      .filter({ hasText: '已匯入 250 列；新增屬性：分數、備註, 說明' })
      .waitFor();
    await table.getByLabel(`Task 0, ${name}：名稱`).waitFor();
    // Only the first page of rows is in the DOM.
    assert.equal(await table.locator('tbody tr').count(), 100);
    await table
      .getByRole('button', { name: '再顯示 100 筆（還有 150 筆）' })
      .click();
    assert.equal(await table.locator('tbody tr').count(), 200);
    await table.getByText('250 筆').waitFor();
    const files = (await api('pages')).posts.filter(
      (item) => item.parentId === db.id
    );
    assert.equal(files.length, 250);
    const row = await readFile(
      path.join(pages, files.find((f) => f.title === `Task 7, ${name}`).path),
      'utf8'
    );
    assert.match(row, /分數: 7\n/);
    assert.match(row, /狀態: 完成\n/);

    // Export the current view, filtered to 完成, as CSV.
    await api('database/schema', {
      id: db.id,
      action: {
        type: 'views',
        views: [
          {
            name: '表格',
            type: 'table',
            filter: [{ property: '狀態', op: 'is', value: '完成' }],
            sort: [{ property: '分數', direction: 'desc' }],
            hidden: ['標籤', '日期'],
          },
        ],
      },
    });
    await page.reload();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      table.getByRole('link', { name: '匯出 CSV' }).click(),
    ]);
    assert.equal(download.suggestedFilename(), `Tasks ${name}.csv`);
    const exported = await readFile(await download.path(), 'utf8');
    const exportedLines = exported.split('\r\n');
    assert.equal(exportedLines[0], '\uFEFF名稱,狀態,分數,"備註, 說明"');
    assert.equal(
      exportedLines[1],
      `"Task 249, ${name}",完成,249,"第 249 列\n第二行"`
    );
    assert.equal(exportedLines.length, 127);

    // Opening the 5,000-row database renders one page of rows.
    started = performance.now();
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(big.path)}`
    );
    const bigTable = page.getByRole('region', { name: '資料庫：Big' });
    await bigTable.getByText('5000 筆').waitFor();
    console.log(
      `${name}: 5,000-row table shown in ${Math.round(performance.now() - started)} ms`
    );
    assert.equal(await bigTable.locator('tbody tr').count(), 100);

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: CSV import (quoted fields, new and matched columns, row files), 100-row pages with load more, and export of the filtered/sorted view passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/db-csv-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
