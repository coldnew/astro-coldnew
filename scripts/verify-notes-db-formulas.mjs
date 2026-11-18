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
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-formulas-'))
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
    const home = (await api('workspaces', { name: `Formulas ${name}` }))
      .workspace.id;
    const db = (
      await api('database', { workspaceId: home, title: `訂單 ${name}` })
    ).post;
    for (const prop of ['價格', '數量'])
      await api('database/schema', {
        id: db.id,
        action: { type: 'add', property: { name: prop, type: 'number' } },
      });
    await api('database/row', {
      id: db.id,
      title: '咖啡',
      values: { 價格: 120, 數量: 3 },
    });
    await api('database/row', {
      id: db.id,
      title: '贈品',
      values: { 價格: 10, 數量: 0 },
    });

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(db.path)}`
    );
    const table = page.getByRole('region', { name: `資料庫：訂單 ${name}` });
    await table.getByRole('columnheader', { name: '數量' }).waitFor();
    const addFormula = async (title, expression) => {
      await table.getByRole('button', { name: '新增屬性' }).click();
      const add = table.getByRole('form', { name: '新增屬性' });
      await add.getByLabel('新屬性名稱').fill(title);
      await add.getByLabel('新屬性類型').selectOption('formula');
      await add.getByLabel('公式', { exact: true }).fill(expression);
      await add.getByRole('button', { name: '新增' }).click();
    };
    const cell = (row, prop) =>
      table
        .locator('tbody tr', { has: page.getByLabel(`${row}：名稱`) })
        .locator(`td[data-type="formula"]`)
        .nth(prop);

    // A computed column; values never get written to the rows.
    await addFormula('小計', 'prop("價格") * prop("數量")');
    await cell('咖啡', 0).getByText('360').waitFor();

    // A syntax error is refused with its position.
    await addFormula('壞', '1 +');
    await table
      .getByRole('alert')
      .getByText('公式錯誤：第 4 個字元：公式在這裡意外結束')
      .waitFor();
    assert.equal(
      await table.getByRole('columnheader', { name: '壞' }).count(),
      0
    );
    await table.getByRole('button', { name: '新增屬性' }).click();

    // Edit the expression from the column menu.
    await table.getByRole('button', { name: '小計', exact: true }).click();
    const editor = table
      .getByRole('group', { name: '屬性：小計' })
      .getByLabel('公式內容');
    await editor.fill('prop("價格") * prop("數量") * 2');
    await editor.press('Enter');
    await cell('咖啡', 0).getByText('720').waitFor();

    // A runtime problem shows on that row only.
    await addFormula('單價', 'prop("價格") / prop("數量")');
    await cell('咖啡', 1).getByText('40').waitFor();
    await cell('贈品', 1).getByText('⚠ 不能除以 0').waitFor();
    const rows = (await api('pages')).posts.filter((p) => p.parentId === db.id);
    for (const row of rows)
      assert.doesNotMatch(
        await readFile(path.join(pages, row.path), 'utf8'),
        /小計|單價/
      );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: formula columns computed on read (never stored), position-specific syntax errors, editing the expression and per-row runtime errors passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/db-formulas-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
