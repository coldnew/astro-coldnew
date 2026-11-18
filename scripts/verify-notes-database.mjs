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
  await mkdtemp(path.join(os.tmpdir(), 'notes-database-'))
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
    const home = (await api('workspaces', { name: `Database ${name}` }))
      .workspace.id;
    const parent = (
      await api('page', {
        frontmatter: { title: `Reading ${name}`, workspaceId: home },
        markdown: 'Books.\n',
      })
    ).post;
    const parentFile = path.join(pages, parent.path);
    const read = async (file) => readFile(file, 'utf8');
    const waitFile = async (file, check, label) => {
      for (let i = 0; ; i++) {
        const raw = await read(file);
        if (check(raw)) return raw;
        if (i > 80) throw Error(`${label}:\n${raw}`);
        await delay(100);
      }
    };
    const pagesOf = async () =>
      (await api('pages')).posts.filter((p) => p.workspaceId === home);

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(parent.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Books.' });
    await leaf.waitFor();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('Enter');
    await delay(200);

    // /資料庫 creates a child database and links it here.
    await page.keyboard.type('/資料庫', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '在此頁下建立表格資料庫' })
      .waitFor();
    await page.keyboard.press('Enter');
    let db;
    for (let i = 0; !db; i++) {
      db = (await pagesOf()).find((p) => p.frontmatter?.database);
      if (i > 80) throw Error('database not created');
      if (!db) await delay(100);
    }
    assert.equal(db.parentId, parent.id);
    await waitFile(
      parentFile,
      (raw) => raw.includes(`[未命名資料庫](page:${db.id})`),
      'link'
    );

    // Open it; the table shows the default properties.
    await page.locator('.yoopta-editor a[data-element-type="link"]').click({
      modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'],
    });
    const table = page.getByRole('region', { name: '資料庫：未命名資料庫' });
    await table.waitFor();
    for (const header of ['名稱', '狀態', '標籤', '日期'])
      await table.getByRole('columnheader', { name: header }).waitFor();

    // Add a row and fill its cells.
    await table.getByRole('button', { name: '新增', exact: true }).click();
    const titleCell = table.getByRole('textbox', { name: '未命名：名稱' });
    await titleCell.fill('DDIA');
    await titleCell.press('Enter');
    let row;
    for (let i = 0; !row; i++) {
      row = (await pagesOf()).find((p) => p.title === 'DDIA');
      if (i > 80) throw Error('row title not saved');
      if (!row) await delay(100);
    }
    const rowFile = path.join(pages, row.path);
    const status = table.getByLabel('DDIA：狀態', { exact: true });
    await status.fill('進行中');
    await status.press('Enter');
    await waitFile(rowFile, (raw) => raw.includes('狀態: 進行中'), 'status');
    const tags = table.getByLabel('DDIA：標籤', { exact: true });
    await tags.fill('技術');
    await tags.press('Enter');
    await waitFile(rowFile, (raw) => /標籤:\n {4}- 技術/.test(raw), 'tags');
    await table.locator('.cms-db-tag', { hasText: '技術' }).waitFor();
    await table.getByLabel('DDIA：日期').fill('2026-11-07');
    await waitFile(
      rowFile,
      (raw) => raw.includes("日期: '2026-11-07'"),
      'date'
    );
    const dbFile = path.join(pages, db.path);
    await waitFile(
      dbFile,
      (raw) => /options:\n\s+- 技術/.test(raw),
      'new option in schema'
    );

    // Add, rename, hide and delete a property.
    await table.getByRole('button', { name: '新增屬性' }).click();
    const addForm = table.getByRole('form', { name: '新增屬性' });
    await addForm.getByRole('textbox', { name: '新屬性名稱' }).fill('評分');
    await addForm
      .getByRole('combobox', { name: '新屬性類型' })
      .selectOption('number');
    await addForm.getByRole('button', { name: '新增' }).click();
    const score = table.getByRole('spinbutton', { name: 'DDIA：評分' });
    await score.fill('5');
    await score.press('Enter');
    await waitFile(rowFile, (raw) => raw.includes('評分: 5'), 'score');
    // A previously unsupported destination key is real source data. A
    // rename must refuse it without changing either the row or the schema.
    const latestRow = (await api(`page?id=${row.id}`)).post;
    await api('page', {
      path: latestRow.path,
      revision: latestRow.revision,
      frontmatter: {
        properties: {
          ...latestRow.frontmatter.properties,
          分數: { opaque: 'keep 中文🙂' },
        },
      },
    });
    const rowBeforeCollision = await readFile(rowFile, 'utf8');
    const schemaBeforeCollision = await readFile(dbFile, 'utf8');
    await table.getByRole('button', { name: '評分', exact: true }).click();
    const menu = table.getByRole('group', { name: '屬性：評分' });
    await menu.getByRole('textbox', { name: '屬性名稱' }).fill('分數');
    await menu.getByRole('textbox', { name: '屬性名稱' }).press('Enter');
    await table
      .getByRole('alert')
      .filter({ hasText: '已有「分數」資料' })
      .waitFor();
    assert.equal(await readFile(rowFile, 'utf8'), rowBeforeCollision);
    assert.equal(await readFile(dbFile, 'utf8'), schemaBeforeCollision);
    const collided = (await api(`page?id=${row.id}`)).post;
    const cleaned = { ...collided.frontmatter.properties };
    delete cleaned.分數;
    await api('page', {
      path: collided.path,
      revision: collided.revision,
      frontmatter: { properties: cleaned },
    });
    // Reload the same source before making a new, explicit rename attempt.
    await page.reload();
    await table.waitFor();
    await table.getByRole('button', { name: '評分', exact: true }).click();
    await menu.getByRole('textbox', { name: '屬性名稱' }).fill('分數');
    await menu.getByRole('textbox', { name: '屬性名稱' }).press('Enter');
    await waitFile(
      rowFile,
      (raw) => raw.includes('分數: 5') && !raw.includes('評分'),
      'rename'
    );
    await table.getByRole('button', { name: '日期', exact: true }).click();
    await table
      .getByRole('group', { name: '屬性：日期' })
      .getByRole('button', { name: '在此檢視隱藏' })
      .click();
    await table
      .getByRole('columnheader', { name: '日期' })
      .waitFor({ state: 'detached' });
    await table.getByRole('button', { name: '顯示 1 個隱藏的屬性' }).click();
    await table.getByRole('columnheader', { name: '日期' }).waitFor();
    await table.getByRole('button', { name: '分數', exact: true }).click();
    await table
      .getByRole('group', { name: '屬性：分數' })
      .getByRole('button', { name: '刪除屬性' })
      .click();
    await waitFile(rowFile, (raw) => !raw.includes('分數'), 'delete property');

    // The row page shows its properties; editing them and the body never conflicts.
    // Let the reloads after the schema change settle before clicking.
    await delay(800);
    await table.getByLabel('DDIA：名稱').hover();
    await table.getByRole('button', { name: '開啟 DDIA' }).click();
    await page.waitForFunction(
      () => document.querySelector('[aria-label="筆記標題"]')?.value === 'DDIA'
    );
    const props = page.getByRole('region', { name: '屬性' });
    const panelStatus = props.getByLabel('狀態', { exact: true });
    assert.equal(await panelStatus.inputValue(), '進行中');
    await panelStatus.fill('完成');
    await panelStatus.press('Enter');
    await waitFile(
      rowFile,
      (raw) => raw.includes('狀態: 完成'),
      'panel status'
    );
    const body = page
      .locator('.yoopta-editor [contenteditable="true"]')
      .first();
    await body.click();
    await page.keyboard.type('Great book.');
    await waitFile(
      rowFile,
      (raw) => raw.includes('Great book.') && raw.includes('狀態: 完成'),
      'body after property'
    );
    assert.equal(await page.locator('.cms-error').count(), 0);

    assert.deepEqual(errors, []);
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    await page.goBack();
    await table.getByLabel('DDIA：狀態', { exact: true }).waitFor();
    assert.equal(
      await table.getByLabel('DDIA：狀態', { exact: true }).inputValue(),
      '完成'
    );
    await page.screenshot({ path: `agent-screenshots/database-${name}.png` });
    await browser.close();
    browser = null;
    console.log(
      `${name}: /資料庫 child database, table cells (title/status/tags/date/number) to MDX, new options, add/rename/hide/delete property, row property panel with body edits passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/database-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
