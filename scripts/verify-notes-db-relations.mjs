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
    const foreignWorkspace = (
      await api('workspaces', { name: `Foreign ${name}` })
    ).workspace.id;
    const foreign = (
      await api('database', {
        workspaceId: foreignWorkspace,
        title: `外部 ${name}`,
      })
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
    // Playwright's Firefox driver loses frame tracking when the notes service
    // worker serves a later /app navigation (crash in frames.js or a page that
    // stops answering), so Firefox runs as a browser without that API. The
    // worker is covered by verify-notes-pwa/offline-*.
    if (name === 'firefox')
      await page.addInitScript(() => {
        delete Navigator.prototype.serviceWorker;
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
    await add.getByLabel('關聯到資料庫').selectOption(foreign.id);
    const twoWay = add.getByRole('checkbox', {
      name: '雙向（對方也顯示此關聯）',
    });
    assert(await twoWay.isDisabled());
    assert(!(await twoWay.isChecked()));
    await add
      .getByText('跨工作區僅支援單向關聯，不修改對方的資料庫。')
      .waitFor();
    const beforeForeign = (await api(`page?id=${foreign.id}`)).post;
    const beforeTasks = (await api(`page?id=${tasks.id}`)).post;
    const rejected = await fetch(`${origin}/api/workspace/database/schema`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: tasks.id,
        action: {
          type: 'add',
          property: {
            name: 'Rejected foreign',
            type: 'relation',
            database: foreign.id,
            twoWay: true,
          },
        },
      }),
    });
    assert.equal(rejected.status, 409);
    assert.match((await rejected.json()).error, /跨工作區/);
    assert.equal(
      (await api(`page?id=${foreign.id}`)).post.revision,
      beforeForeign.revision
    );
    assert.equal(
      (await api(`page?id=${tasks.id}`)).post.revision,
      beforeTasks.revision
    );
    await add
      .getByLabel('關聯到資料庫')
      .selectOption({ label: `專案 ${name}` });
    assert(!(await twoWay.isDisabled()));
    assert(await twoWay.isChecked());
    await add.getByRole('button', { name: '新增' }).click();
    await table.getByRole('columnheader', { name: '所屬專案' }).waitFor();

    // A row linked to both projects, by title.
    await table.getByRole('button', { name: '新增', exact: true }).click();
    const titleCell = table.getByLabel('未命名：名稱');
    await titleCell.fill('設計');
    await titleCell.press('Enter');
    const relation = table.getByLabel('設計：所屬專案', { exact: true });
    await relation.fill('網站');
    await relation.press('Enter');
    await table.locator('.cms-db-tag', { hasText: '網站' }).waitFor();
    await relation.fill('App');
    await relation.press('Enter');
    await table.locator('.cms-db-tag', { hasText: 'App' }).waitFor();

    // Reconstruct an interrupted inverse update without changing the forward
    // choice. Reload must not silently repair it; the explicit action does.
    const taskRow = (await api('pages')).posts.find(
      (row) => row.parentId === tasks.id && row.title === '設計'
    );
    const projectRows = (await api('pages')).posts.filter(
      (row) => row.parentId === projects.id
    );
    const website = projectRows.find((row) => row.title === '網站');
    const app = projectRows.find((row) => row.title === 'App');
    const inverseName = `任務 ${name}`;
    for (let attempt = 0; ; attempt++) {
      const current = (await api(`page?id=${website.id}`)).post;
      if (current.frontmatter.properties?.[inverseName]?.includes(taskRow.id))
        break;
      if (attempt > 100)
        throw new Error('Initial reverse update was not confirmed');
      await delay(50);
    }
    const target = (await api(`page?id=${website.id}`)).post;
    await api('page', {
      path: target.path,
      revision: target.revision,
      frontmatter: {
        properties: {
          ...target.frontmatter.properties,
          [inverseName]: ['unrelated-link'],
          custom: { keep: '中文🙂' },
        },
      },
    });
    const missing = (await api(`page?id=${website.id}`)).post;
    const forwardBefore = (await api(`page?id=${taskRow.id}`)).post;
    const appBefore = (await api(`page?id=${app.id}`)).post;
    let repairPosts = 0;
    const isRepair = (request) =>
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/workspace/database/cell';
    const captureRepair = (request) => {
      if (isRepair(request)) repairPosts++;
    };
    page.on('request', captureRepair);
    await page.reload();
    const reconcile = table.getByRole('button', {
      name: '設計：所屬專案：核對雙向關聯',
      exact: true,
    });
    await reconcile.waitFor();
    await delay(1100);
    assert.equal(repairPosts, 0, 'reload never guesses a repair write');
    assert.equal(
      (await api(`page?id=${website.id}`)).post.revision,
      missing.revision
    );
    await reconcile.focus();
    // The server can finish before Firefox reports the request to Playwright.
    const repairSeen = page.waitForRequest(isRepair);
    await page.keyboard.press('Enter');
    for (let attempt = 0; ; attempt++) {
      const repaired = (await api(`page?id=${website.id}`)).post;
      if (
        repaired.frontmatter.properties?.[inverseName]?.includes(taskRow.id)
      ) {
        assert.deepEqual(repaired.frontmatter.properties[inverseName], [
          'unrelated-link',
          taskRow.id,
        ]);
        assert.deepEqual(repaired.frontmatter.properties.custom, {
          keep: '中文🙂',
        });
        break;
      }
      if (attempt > 100)
        throw new Error('Explicit inverse reconciliation did not complete');
      await delay(50);
    }
    await repairSeen;
    assert.equal(repairPosts, 1);
    page.off('request', captureRepair);
    assert.equal(
      (await api(`page?id=${taskRow.id}`)).post.revision,
      forwardBefore.revision
    );
    assert.equal(
      (await api(`page?id=${app.id}`)).post.revision,
      appBefore.revision,
      'already correct inverse rows are not rewritten'
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await reconcile.scrollIntoViewIfNeeded();
    assert(
      await reconcile.evaluate(
        (element) =>
          element.getBoundingClientRect().height >= 44 &&
          element.getBoundingClientRect().width >= 44
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/db-reconcile-${name}-390.png`,
    });
    await page.setViewportSize({ width: 1280, height: 900 });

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
    // Delete only the selected column. The partner stays usable as one-way,
    // and none of its existing row bytes are rewritten by this operation.
    const inverseBeforeDelete = await Promise.all(
      projectRows.map((row) => readFile(path.join(pages, row.path), 'utf8'))
    );
    let confirmation = '';
    page.once('dialog', (dialog) => {
      confirmation = dialog.message();
      void dialog.accept();
    });
    await table.getByRole('button', { name: '所屬專案', exact: true }).click();
    await table
      .getByRole('group', { name: '屬性：所屬專案' })
      .getByRole('button', { name: '刪除屬性', exact: true })
      .click();
    await table
      .getByRole('button', { name: '所屬專案', exact: true })
      .waitFor({ state: 'detached' });
    assert.match(confirmation, /另一側的欄位與值會保留，改為單向關聯/);
    const remaining = (
      await api(`database?id=${projects.id}`)
    ).schema.properties.find((property) => property.name === inverseName);
    assert.equal(remaining.database, tasks.id);
    assert.equal(remaining.reverse, undefined);
    assert.deepEqual(
      await Promise.all(
        projectRows.map((row) => readFile(path.join(pages, row.path), 'utf8'))
      ),
      inverseBeforeDelete
    );
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(projects.path)}`
    );
    const oneWay = other.getByLabel(`網站：${inverseName}`, { exact: true });
    await oneWay.waitFor();
    assert.equal(
      await other
        .getByRole('button', {
          name: `網站：${inverseName}：核對雙向關聯`,
          exact: true,
        })
        .count(),
      0
    );
    await other
      .getByRole('row')
      .filter({ has: page.getByLabel(`網站：${inverseName}`, { exact: true }) })
      .getByRole('button', { name: '移除 設計', exact: true })
      .click();
    for (let attempt = 0; ; attempt++) {
      const current = (await api(`page?id=${website.id}`)).post;
      if (!current.frontmatter.properties[inverseName].includes(taskRow.id)) {
        assert.deepEqual(current.frontmatter.properties[inverseName], [
          'unrelated-link',
        ]);
        assert.deepEqual(current.frontmatter.properties.custom, {
          keep: '中文🙂',
        });
        break;
      }
      if (attempt > 80)
        throw new Error('Detached relation did not remain editable');
      await delay(100);
    }
    assert.deepEqual(errors, []);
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
