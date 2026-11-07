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

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-relations-'))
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
    const home = (await api('workspaces', { name: `Relations ${name}` }))
      .workspace.id;
    const projects = (
      await api('database', { workspaceId: home, title: `專案 ${name}` })
    ).post;
    await api('database/schema', {
      id: projects.id,
      action: { type: 'add', property: { name: '預算', type: 'number' } },
    });
    await api('database/row', {
      id: projects.id,
      title: '網站',
      values: { 預算: 100 },
    });
    await api('database/row', {
      id: projects.id,
      title: 'App',
      values: { 預算: 50 },
    });
    const tasks = (
      await api('database', { workspaceId: home, title: `任務 ${name}` })
    ).post;
    await api('page', {
      frontmatter: {
        title: `任務範本 ${name}`,
        workspaceId: home,
        template: true,
      },
      markdown: '## 步驟\n\n- [ ] 第一步\n',
    });

    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(tasks.path)}`
    );
    const table = page.getByRole('region', { name: `資料庫：任務 ${name}` });
    await table.getByRole('columnheader', { name: '狀態' }).waitFor();

    // A two-way relation to the projects database.
    await table.getByRole('button', { name: '新增屬性' }).click();
    const add = table.getByRole('form', { name: '新增屬性' });
    await add.getByLabel('新屬性名稱').fill('所屬專案');
    await add.getByLabel('新屬性類型').selectOption('relation');
    await add
      .getByLabel('關聯到資料庫')
      .selectOption({ label: `專案 ${name}` });
    await add.getByRole('button', { name: '新增' }).click();
    await table.getByRole('columnheader', { name: '所屬專案' }).waitFor();

    // A row linked to both projects, by title.
    await table.getByRole('button', { name: '新增', exact: true }).click();
    const titleCell = table.getByLabel('未命名：名稱');
    await titleCell.fill('設計');
    await titleCell.press('Enter');
    const relation = table.getByLabel('設計：所屬專案');
    await relation.fill('網站');
    await relation.press('Enter');
    await table.locator('.cms-db-tag', { hasText: '網站' }).waitFor();
    await relation.fill('App');
    await relation.press('Enter');
    await table.locator('.cms-db-tag', { hasText: 'App' }).waitFor();

    // A rollup: the total budget of the linked projects.
    await table.getByRole('button', { name: '新增屬性' }).click();
    await add.getByLabel('新屬性名稱').fill('總預算');
    await add.getByLabel('新屬性類型').selectOption('rollup');
    await add.getByLabel('彙總的關聯').selectOption('所屬專案');
    await add.getByLabel('彙總的屬性').selectOption('預算');
    await add.getByLabel('彙總方式').selectOption('sum');
    await add.getByRole('button', { name: '新增' }).click();
    await table
      .locator('td[data-type="rollup"] .cms-db-readonly', { hasText: '150' })
      .waitFor();

    // The projects database shows the link back.
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(projects.path)}`
    );
    const other = page.getByRole('region', { name: `資料庫：專案 ${name}` });
    await other.getByRole('columnheader', { name: `任務 ${name}` }).waitFor();
    assert.equal(
      await other.locator('.cms-db-tag', { hasText: '設計' }).count(),
      2
    );

    // New rows start from the template and default values.
    await page.goBack();
    await table.getByRole('columnheader', { name: '總預算' }).waitFor();
    await table.getByRole('button', { name: '新列設定' }).click();
    const settings = table.getByRole('group', { name: '新列設定' });
    await settings
      .getByLabel('新列範本')
      .selectOption({ label: `任務範本 ${name}` });
    const def = settings.getByLabel('預設值：狀態');
    await def.fill('進行中');
    await def.press('Enter');
    for (let i = 0; ; i++) {
      const raw = await readFile(path.join(pages, tasks.path), 'utf8');
      if (raw.includes('rowTemplate:') && raw.includes('狀態: 進行中')) break;
      if (i > 80) throw Error(raw);
      await delay(100);
    }
    await table.getByRole('button', { name: '新列設定' }).click();
    await table.getByRole('button', { name: '新增', exact: true }).click();
    let fresh;
    for (let i = 0; !fresh; i++) {
      fresh = (await api('pages')).posts.find(
        (p) => p.parentId === tasks.id && p.title === '未命名'
      );
      if (i > 80) throw Error('row not created');
      if (!fresh) await delay(100);
    }
    const raw = await readFile(path.join(pages, fresh.path), 'utf8');
    assert.match(raw, /狀態: 進行中/);
    assert.match(raw, /## 步驟\n\n- \[ \] 第一步/);

    assert.deepEqual(errors, []);
    await page.screenshot({
      path: `agent-screenshots/db-relations-${name}.png`,
    });
    await browser.close();
    browser = null;
    console.log(
      `${name}: two-way relation by title, rollup sum, back links in the related database, and new rows from template and defaults passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/db-relations-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
