import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import {
  chmod,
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
import { promisify } from 'node:util';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

/** Who is viewing a page: in memory only, never a write to notes. */
const isPresence = (request) =>
  new URL(request.url()).pathname === '/api/workspace/presence';

const execute = promisify(execFile);
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-git-commit-browser-'))
);
const workspace = path.join(root, 'workspace'),
  pages = path.join(workspace, 'pages');
let server, browser;
const locked = new Set();
const stop = async () => {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exit = new Promise((resolve) => server.once('exit', resolve));
  process.kill(-server.pid, 'SIGTERM');
  await exit;
};
try {
  await mkdir(pages, { recursive: true });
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
          WORKSPACE_DIR: workspace,
          PUBLICATION_DIR: path.join(root, 'publications'),
          NOTES_HOST: '127.0.0.1',
          NOTES_PORT: String(port),
          // The daily card sweep writes an untracked state file into the fixture
          // repository a minute after start.
          NOTES_CARD_CACHE_SWEEP: '0',
          NOTES_FINANCE_AUTOSYNC: '0',
        },
        stdio: 'pipe',
        detached: true,
      }
    );
    let logs = '',
      output = '';
    server.stdout.on('data', (chunk) => {
      output += chunk;
    });
    server.stderr.on('data', (chunk) => {
      logs += chunk;
    });
    for (let i = 0; ; i++) {
      try {
        if (
          output.includes(`Notes server: ${origin} (workspace: ${pages}`) &&
          (await fetch(`${origin}/api/workspace/pages`)).ok
        )
          break;
      } catch {}
      if (i > 160 || server.exitCode !== null)
        throw new Error(logs || 'Server failed');
      await delay(100);
    }
  };
  await start();
  const api = async (route, payload) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: payload ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: payload && JSON.stringify(payload),
    });
    const data = await response.json();
    assert(response.ok, JSON.stringify(data));
    return data;
  };
  const git = async (...args) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: root })).stdout;
  await git('init', '-q');
  await git('config', 'user.name', 'Test Writer');
  await git('config', 'user.email', 'test@example.invalid');
  await writeFile(path.join(root, 'code.ts'), 'ORIGINAL_CODE');
  await git('add', 'code.ts');
  await git('commit', '-qm', 'Initial code');
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name();
    let note = (
      await api('page', {
        frontmatter: { title: `Commit ${name}`, workspaceId: 'personal' },
        markdown: 'ORIGINAL_NOTE\n\n<Unknown value={items.map(x => x)} />\n',
      })
    ).post;
    const file = `workspace/pages/${note.path}`;
    await git('add', '--', file);
    await git('commit', '-qm', `Seed ${name}`, '--only', '--', file);
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: {},
        markdown: `DISK_${name}\n\n<Unknown value={items.map(x => x)} />\n`,
      })
    ).post;
    await writeFile(path.join(root, 'code.ts'), `STAGED_UNRELATED_${name}`);
    await git('add', 'code.ts');
    const stagedCode = await git('show', ':code.ts');
    const beforeIndex = await readFile(path.join(root, '.git/index'));
    const beforeHead = await git('rev-parse', 'HEAD');
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [],
      writes = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (request.method() !== 'GET' && !isPresence(request))
        writes.push(new URL(request.url()).pathname);
    });
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
    );
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      `Commit ${name}`
    );
    await page
      .getByRole('button', { name: 'Git 版本與變更', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Git 版本與變更' });
    const selected = dialog.getByRole('checkbox', {
      name: `提交 ${file}`,
      exact: true,
    });
    const controls = dialog.getByRole('region', {
      name: '選定檔案提交',
      exact: true,
    });
    await selected.check();
    await controls.getByRole('button', { name: '檢視本次提交' }).click();
    const preview = controls.getByRole('region', { name: '本次提交確認' });
    await preview.getByText(`+DISK_${name}`, { exact: false }).waitFor();
    assert(!(await preview.textContent()).includes('STAGED_UNRELATED'));
    assert(!(await preview.textContent()).includes('code.ts'));
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex,
      'prepare does not stage'
    );
    const disk = await readFile(path.join(root, file), 'utf8');
    await writeFile(
      path.join(root, file),
      disk.replace(`DISK_${name}`, `NEWER_${name}`)
    );
    await preview
      .getByRole('textbox', { name: 'Git 提交訊息' })
      .fill(`docs: selected ${name}`);
    // An autosave still holding the workspace lock answers 503 busy on a
    // slow runner, and a click during the reload after the disk write sends
    // nothing; the user would press again, so the check does too.
    // Watch for the request leaving, then wait as long as the server needs:
    // a slow answer is not a lost click, and pressing again would find the
    // button already gone.
    // A busy workspace (503) starts nothing: the reviewed plan stays.
    await page.route(
      '**/api/workspace/git/apply',
      (route) =>
        route.fulfill({ status: 503, json: { error: '工作區忙碌中' } }),
      { times: 1 }
    );
    const busy = page.waitForResponse('**/api/workspace/git/apply');
    await preview.getByRole('button', { name: '確認提交這些檔案' }).click();
    assert.equal((await busy).status(), 503);
    await controls
      .getByRole('alert')
      .filter({ hasText: '工作區忙碌中' })
      .waitFor();
    await preview.getByRole('button', { name: '確認提交這些檔案' }).waitFor();
    let rejectedResponse;
    for (let i = 0; ; i++) {
      const sent = page
        .waitForRequest(
          (request) =>
            request.url().endsWith('/api/workspace/git/apply') &&
            request.method() === 'POST',
          { timeout: 5000 }
        )
        .catch((error) => {
          if (i >= 10) throw error;
        });
      await preview.getByRole('button', { name: '確認提交這些檔案' }).click();
      const request = await sent;
      rejectedResponse = request && (await request.response());
      if ((rejectedResponse && rejectedResponse.status() !== 503) || i >= 10)
        break;
      await page.waitForTimeout(500);
    }
    assert.equal(
      rejectedResponse.status(),
      409,
      `expected a 409 conflict, got: ${await rejectedResponse.text()}`
    );
    await controls
      .getByRole('alert')
      .filter({ hasText: '來源已變更' })
      .waitFor();
    assert.equal(await git('rev-parse', 'HEAD'), beforeHead);
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex
    );
    // The reload re-renders the file list, which can clear a box ticked
    // before it lands (seen in Firefox): wait for it, then tick and confirm.
    const reloaded = page.waitForResponse(
      (response) =>
        response.url().includes('/api/workspace/git/status') &&
        response.request().method() === 'GET'
    );
    await controls.getByRole('button', { name: '重新讀取提交狀態' }).click();
    await reloaded;
    for (let attempt = 0; !(await selected.isChecked()); attempt++) {
      if (attempt === 3) throw Error('selected file stays unticked');
      await selected.check().catch(() => {});
    }
    await controls.getByRole('button', { name: '檢視本次提交' }).click();
    await preview.getByText(`+NEWER_${name}`, { exact: false }).waitFor();
    await preview
      .getByRole('textbox', { name: 'Git 提交訊息' })
      .fill(`docs: selected ${name}`);
    // Real ref-directory failure happens after preparation and before the CAS.
    const refs = path.join(root, '.git/refs/heads');
    await chmod(refs, 0o500);
    locked.add(refs);
    const failedResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/workspace/git/apply') &&
        response.request().method() === 'POST'
    );
    await preview.getByRole('button', { name: '確認提交這些檔案' }).click();
    assert.equal((await failedResponse).status(), 409);
    await controls
      .getByRole('alert')
      .filter({ hasText: '尚未全部確認' })
      .waitFor();
    assert.equal(await git('rev-parse', 'HEAD'), beforeHead);
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex
    );
    await chmod(refs, 0o700);
    locked.delete(refs);
    await stop();
    await start();
    writes.length = 0;
    await page.reload();
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      `Commit ${name}`
    );
    await page
      .getByRole('button', { name: 'Git 版本與變更', exact: true })
      .click();
    const pending = dialog.getByRole('region', { name: '待核對的 Git 提交' });
    await pending.waitFor();
    assert.equal(writes.length, 0, 'restart does not replay Git writes');
    await pending.getByRole('button', { name: '核對並收尾此提交' }).click();
    await dialog
      .getByRole('status')
      .filter({ hasText: '此次準備已取消' })
      .waitFor();
    assert.equal(await git('rev-parse', 'HEAD'), beforeHead);
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex
    );
    await selected.check();
    await controls.getByRole('button', { name: '檢視本次提交' }).click();
    await preview.getByText(`+NEWER_${name}`, { exact: false }).waitFor();
    await preview
      .getByRole('textbox', { name: 'Git 提交訊息' })
      .fill(`docs: selected ${name}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark' });
    const confirm = preview.getByRole('button', { name: '確認提交這些檔案' });
    await confirm.scrollIntoViewIfNeeded();
    assert((await confirm.boundingBox()).height >= 44);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/git-commit-${name}-390-dark.png`,
    });
    const accepted = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/workspace/git/apply') &&
        response.request().method() === 'POST'
    );
    await confirm.focus();
    await page.keyboard.press('Enter');
    const response = await accepted;
    assert.equal(response.status(), 200);
    const result = await response.json();
    await dialog
      .getByRole('status')
      .filter({ hasText: '已確認提交' })
      .waitFor();
    assert.equal((await git('rev-parse', 'HEAD')).trim(), result.commit);
    assert.equal(await git('show', ':code.ts'), stagedCode);
    assert.equal(await git('show', 'HEAD:code.ts'), 'ORIGINAL_CODE');
    assert((await git('show', `HEAD:${file}`)).includes(`NEWER_${name}`));
    assert(
      (await git('show', `HEAD:${file}`)).includes(
        '<Unknown value={items.map(x => x)} />'
      )
    );
    assert.equal(
      await readFile(path.join(root, file), 'utf8'),
      disk.replace(`DISK_${name}`, `NEWER_${name}`)
    );
    assert(
      writes.every((url) => url.startsWith('/api/workspace/git/')),
      JSON.stringify(writes)
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: exact review, stale source rejected, explicit selected commit, unrelated staged code preserved, unchanged MDX, 390px keyboard and visible confirmation passed.`
    );
  }
} finally {
  await browser?.close();
  await stop();
  for (const directory of locked) await chmod(directory, 0o700);
  await rm(root, { recursive: true, force: true });
}
