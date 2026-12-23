import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-deletion-'))
);
const pages = path.join(root, 'pages');
let server, browser;
const locked = new Set();
const stop = async () => {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = new Promise((resolve) => server.once('exit', resolve));
  process.kill(-server.pid, 'SIGTERM');
  await exited;
};
try {
  await mkdir(pages);
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const start = async () => {
    server = spawn(
      'rtk',
      ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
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
    let stdout = '';
    server.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    server.stderr.on('data', (chunk) => {
      logs += chunk;
    });
    for (let i = 0; ; i++) {
      try {
        if (
          stdout.includes(`Notes server: ${origin} (workspace: ${pages}`) &&
          (await fetch(`${origin}/api/workspace/pages`)).ok
        )
          break;
      } catch {}
      if (i > 160 || server.exitCode !== null) throw new Error(logs);
      await delay(100);
    }
  };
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
  await start();
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name();
    const db = (
      await api('database', {
        workspaceId: 'personal',
        title: `Delete ${name}`,
      })
    ).post;
    const rows = [];
    for (const title of ['first', 'second', 'third']) {
      const row = (
        await api('database/row', {
          id: db.id,
          title,
          values: { 狀態: '完成', 標籤: ['保留'] },
        })
      ).post;
      await api('page', {
        path: row.path,
        revision: row.revision,
        markdown: '<Unknown value="中文🙂" />\n\nKeep body.\n',
        frontmatter: { custom: { future: null } },
      });
      rows.push(row);
    }
    // Real unwritable directory: first row commits, second replacement fails.
    const faultDirectory = path.join(pages, `z-locked-${name}`);
    await mkdir(faultDirectory);
    const paths = [
      `a-first-${name}.mdx`,
      `z-locked-${name}/second.mdx`,
      `zz-third-${name}.mdx`,
    ];
    for (let i = 0; i < rows.length; i++)
      await rename(path.join(pages, rows[i].path), path.join(pages, paths[i]));
    const before = await Promise.all(
      paths.map((p) => readFile(path.join(pages, p), 'utf8'))
    );
    const schemaBefore = await readFile(path.join(pages, db.path), 'utf8');
    await chmod(faultDirectory, 0o500);
    locked.add(faultDirectory);
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => void dialog.accept());
    let schemaWrites = 0;
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        request.url().endsWith('/api/workspace/database/schema')
      )
        schemaWrites++;
    });
    const table = page.getByRole('region', { name: `資料庫：Delete ${name}` });
    const remove = async () => {
      await table.getByRole('button', { name: '狀態', exact: true }).click();
      await table
        .getByRole('group', { name: '屬性：狀態' })
        .getByRole('button', { name: '刪除屬性', exact: true })
        .click();
    };
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(db.path)}`
    );
    const result = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/api/workspace/database/schema')
    );
    await remove();
    const failed = await result;
    assert.equal(failed.status(), 500);
    assert.equal((await failed.json()).code, 'DATABASE_SCHEMA_PARTIAL');
    await table.getByRole('alert').filter({ hasText: '已確認 1 列' }).waitFor();
    const completed = (await api(`page?id=${rows[0].id}`)).post;
    assert.equal(completed.frontmatter.properties.狀態, undefined);
    assert.deepEqual(completed.frontmatter.properties.標籤, ['保留']);
    assert.deepEqual(completed.frontmatter.custom, { future: null });
    assert.equal(
      completed.markdown,
      '<Unknown value="中文🙂" />\n\nKeep body.\n'
    );
    for (const i of [1, 2])
      assert.equal(
        await readFile(path.join(pages, paths[i]), 'utf8'),
        before[i]
      );
    assert.equal(
      await readFile(path.join(pages, db.path), 'utf8'),
      schemaBefore
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/db-delete-partial-${name}-390.png`,
      fullPage: true,
    });
    await stop();
    await start();
    await page.reload();
    await table.getByRole('button', { name: '狀態', exact: true }).waitFor();
    const recovery = table.getByRole('complementary', {
      name: '待核對的資料庫操作',
    });
    await recovery.waitFor();
    await recovery.locator('summary').click();
    await recovery
      .getByText('目前符合最後預期版本', { exact: false })
      .waitFor();
    const [operation] = (await api(`database?id=${db.id}`)).recovery;
    assert.equal(operation.confirmed, 1);
    assert.equal(operation.prepared, 2);
    assert.equal(
      operation.targets.filter((target) => target.status === 'written').length,
      1
    );
    assert.equal(
      operation.targets.filter((target) => target.status === 'unchanged')
        .length,
      3
    );
    await page.screenshot({
      path: `agent-screenshots/db-recovery-${name}-390.png`,
      fullPage: true,
    });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      ),
      'recovery panel must fit a 390px viewport'
    );
    await delay(1100);
    assert.equal(
      schemaWrites,
      1,
      'reload must not automatically retry deletion'
    );
    for (const i of [1, 2])
      assert.equal(
        await readFile(path.join(pages, paths[i]), 'utf8'),
        before[i]
      );
    await chmod(faultDirectory, 0o700);
    locked.delete(faultDirectory);
    await page.setViewportSize({ width: 1280, height: 900 });
    await remove();
    await table
      .getByRole('button', { name: '狀態', exact: true })
      .waitFor({ state: 'detached' });
    assert.equal(schemaWrites, 2);
    assert.equal(
      (await api(`page?id=${rows[0].id}`)).post.revision,
      completed.revision
    );
    for (const row of rows) {
      const current = (await api(`page?id=${row.id}`)).post;
      assert.equal(current.id, row.id);
      assert.equal(current.frontmatter.parentId, db.id);
      assert.equal(current.frontmatter.published, false);
      assert.equal(current.frontmatter.properties.狀態, undefined);
      assert.deepEqual(current.frontmatter.properties.標籤, ['保留']);
      assert.deepEqual(current.frontmatter.custom, { future: null });
      assert.equal(current.markdown, completed.markdown);
    }
    // Review only hides the pending notice; it must not claim or perform repair.
    const sourceBeforeReview = await Promise.all(
      paths.map((p) => readFile(path.join(pages, p), 'utf8'))
    );
    await recovery.getByRole('button', { name: '已核對，停止追蹤' }).click();
    await recovery.waitFor({ state: 'detached' });
    assert.deepEqual((await api(`database?id=${db.id}`)).recovery, []);
    assert.deepEqual(
      await Promise.all(
        paths.map((p) => readFile(path.join(pages, p), 'utf8'))
      ),
      sourceBeforeReview
    );
    assert.equal(schemaWrites, 2);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: real partial disk failure, actionable report, restart without automatic retry, explicit deletion, unchanged completed row and unknown MDX preserved passed.`
    );
  }
} finally {
  await browser?.close();
  await stop();
  for (const directory of locked) await chmod(directory, 0o700);
  await rm(root, { recursive: true, force: true });
}
