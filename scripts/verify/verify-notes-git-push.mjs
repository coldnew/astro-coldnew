import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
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

const execute = promisify(execFile);
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-git-'))
);
const workspace = path.join(root, 'workspace'),
  pages = path.join(workspace, 'pages');
let server, browser;
try {
  await mkdir(pages, { recursive: true });
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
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
  let logs = '';
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160 || server.exitCode !== null)
      throw new Error(logs || 'Server did not start');
    await delay(100);
  }
  const create = await fetch(`${origin}/api/workspace/page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      frontmatter: { title: 'Git fixture', workspaceId: 'personal' },
      markdown: 'BASE_BODY\n\n<Unknown value={items.map(x => x)} />\n',
    }),
  });
  assert(create.ok);
  const { post } = await create.json();
  const git = async (...args) =>
    (
      await execute('rtk', ['proxy', 'git', ...args], {
        cwd: root,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      })
    ).stdout;
  await git('init', '-q');
  await git('config', 'user.name', 'Test Writer');
  await git('config', 'user.email', 'test@example.invalid');
  const original = `workspace/pages/${post.path}`;
  await git('add', '--', original);
  await git('commit', '-qm', 'Start <script>literal</script>');
  const current = 'workspace/pages/中文 renamed.mdx';
  await git('mv', '--', original, current);
  await git('commit', '-qm', 'Rename fixture');
  const bare = path.join(root, 'isolated-remote.git');
  await git('init', '--bare', '-q', bare);
  await git('remote', 'add', 'fixture', bare);
  await git(
    'push',
    '-u',
    'fixture',
    (await git('branch', '--show-current')).trim()
  );
  const raw = await readFile(path.join(root, current), 'utf8');
  await writeFile(
    path.join(root, current),
    raw.replace('BASE_BODY', 'STAGED_BODY')
  );
  await git('add', '--', current);
  await writeFile(
    path.join(root, current),
    raw.replace('BASE_BODY', 'WORKING_BODY')
  );
  await writeFile(
    path.join(pages, '新檔.mdx'),
    '---\ntitle: 新檔\nid: untracked-git-fixture\npublished: false\n---\n\n<Untracked value={x} />\n'
  );
  await writeFile(
    path.join(workspace, 'server-settings.json'),
    '{"private":"SECRET_SENTINEL"}'
  );
  await writeFile(path.join(root, 'code.ts'), 'UNRELATED_CODE');
  const beforeIndex = await readFile(path.join(root, '.git/index'));
  const beforeSource = await readFile(path.join(root, current));
  const beforeConfig = await readFile(path.join(root, '.git/config'));

  const branch = (await git('branch', '--show-current')).trim();
  for (const engine of [chromium, firefox]) {
    const name = engine.name();
    const parent = (await git('rev-parse', 'HEAD')).trim();
    const tree = (await git('rev-parse', 'HEAD^{tree}')).trim();
    const fixed = (
      await git('commit-tree', tree, '-p', parent, '-m', `Push fixture ${name}`)
    ).trim();
    await git('update-ref', `refs/heads/${branch}`, fixed, parent);
    const oldRemote = (
      await git('--git-dir', bare, 'rev-parse', `refs/heads/${branch}`)
    ).trim();
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [],
      writes = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (
        request.method() !== 'GET' &&
        new URL(request.url()).pathname !== '/api/workspace/presence'
      )
        writes.push(request.url());
    });
    const open = async () => {
      await page
        .getByRole('button', { name: 'Git 版本與變更', exact: true })
        .click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll('button')].some(
          (button) => button.textContent === '預覽推送提交' && !button.disabled
        )
      );
    };
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent('中文 renamed.mdx')}`
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Git fixture'
    );
    await open();
    const dialog = page.getByRole('dialog', { name: 'Git 版本與變更' });
    const controls = dialog.getByRole('region', {
      name: '推送 Git 提交',
      exact: true,
    });
    assert.equal(writes.length, 0);
    assert((await controls.textContent()).includes('整個 repository'));
    const preview = controls.getByRole('region').filter({
      has: page.getByRole('heading', { name: '推送提交預覽', exact: true }),
    });
    await controls
      .getByRole('button', { name: '預覽推送提交', exact: true })
      .click();
    await preview.waitFor();
    assert((await preview.textContent()).includes(bare));
    assert((await preview.textContent()).includes(fixed.slice(0, 10)));
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/push')).length,
      0
    );
    await preview.getByRole('button', { name: '取消這份遠端預覽' }).click();
    await preview.waitFor({ state: 'hidden' });
    assert.equal(
      (
        await git('--git-dir', bare, 'rev-parse', `refs/heads/${branch}`)
      ).trim(),
      oldRemote
    );
    const acceptedMarker = path.join(root, '.git/push-accepted');
    const receiveHook = path.join(bare, 'hooks/post-receive');
    if (name === 'firefox') {
      const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
      await writeFile(
        receiveHook,
        `#!/bin/sh\nprintf x > ${quote(acceptedMarker)}\nexec rtk proxy ${quote(process.execPath)} -e 'setInterval(() => {}, 1000)'\n`
      );
      await chmod(receiveHook, 0o755);
    }
    await controls
      .getByRole('button', { name: '預覽推送提交', exact: true })
      .click();
    await preview.waitFor();
    const resultRecord = dialog.getByRole('region', {
      name: await preview.getAttribute('aria-label'),
      exact: true,
    });
    if (name === 'firefox')
      await page.route('**/api/workspace/git/remote/push', async (route) => {
        await route.fetch();
        await route.abort('failed');
      });
    await preview.getByRole('button', { name: '確認推送這個提交' }).click();
    if (name === 'firefox') {
      for (let i = 0; ; i++) {
        if (
          await readFile(acceptedMarker).then(
            () => true,
            () => false
          )
        )
          break;
        if (i > 200) throw new Error('Remote did not accept the push');
        await delay(50);
      }
      const label = await resultRecord.getAttribute('aria-label');
      const id = label.replace('遠端工作 ', '');
      const record = JSON.parse(
        await readFile(
          path.join(root, '.git/notes-remote-operations', `${id}.json`),
          'utf8'
        )
      );
      assert.equal(record.state, 'applying');
      assert.equal(record.phase, 'sending');
      assert.equal(
        (
          await git('--git-dir', bare, 'rev-parse', `refs/heads/${branch}`)
        ).trim(),
        fixed
      );
      const processes = (
        await execute('rtk', ['proxy', 'ps', '-axo', 'pgid=,stat='])
      ).stdout;
      assert(
        processes.split('\n').some((line) => {
          const match = /^\s*(\d+)\s+(\S+)/.exec(line);
          return (
            match &&
            Number(match[1]) === record.workerGroup &&
            !/^[ZX]/.test(match[2])
          );
        })
      );
      process.kill(-record.workerGroup, 'SIGKILL');
      await controls.getByRole('alert').waitFor();
      await page.unroute('**/api/workspace/git/remote/push');
      await rm(receiveHook);
      await controls.getByRole('button', { name: '重讀遠端工作紀錄' }).click();
      await resultRecord
        .getByRole('button', { name: '連線核對推送結果' })
        .click();
    }
    await resultRecord
      .getByRole('heading', { name: '已確認遠端接受提交', exact: true })
      .waitFor();
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/push')).length,
      1
    );
    assert.equal(
      (
        await git('--git-dir', bare, 'rev-parse', `refs/heads/${branch}`)
      ).trim(),
      fixed
    );
    assert.equal((await git('rev-parse', 'HEAD')).trim(), fixed);
    const count = writes.length;
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Git fixture'
    );
    await open();
    await resultRecord
      .getByRole('heading', { name: '已確認遠端接受提交', exact: true })
      .waitFor();
    assert.equal(writes.length, count, 'reload cannot resend a push');
    await page.setViewportSize({ width: 390, height: 844 });
    await controls.evaluate((element) =>
      element.scrollIntoView({ block: 'start' })
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    for (const button of await controls.getByRole('button').all()) {
      assert(
        await button.evaluate(
          (element) =>
            Number.parseFloat(getComputedStyle(element).minHeight) >= 44
        )
      );
      assert((await button.boundingBox()).height >= 44 - 0.001);
    }
    await mkdir('agent-screenshots', { recursive: true });
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      await page.waitForFunction(
        (dark) => document.documentElement.classList.contains('dark') === dark,
        theme === 'dark'
      );
      await page.screenshot({
        path: `agent-screenshots/git-push-${name}-390-${theme}.png`,
      });
    }
    // An unavailable destination leaves a real applying/unknown job. Explicit
    // closure must retain that uncertainty, not invent a successful push.
    const unavailable = path.join(root, `unavailable-${name}.git`);
    await rename(bare, unavailable);
    await controls
      .getByRole('button', { name: '預覽推送提交', exact: true })
      .click();
    await preview.waitFor();
    const unknown = dialog.getByRole('region', {
      name: await preview.getAttribute('aria-label'),
      exact: true,
    });
    await preview.getByRole('button', { name: '確認推送這個提交' }).click();
    await controls.getByRole('alert').waitFor();
    await controls.getByRole('button', { name: '重讀遠端工作紀錄' }).click();
    await unknown.getByRole('button', { name: '連線核對推送結果' }).click();
    await unknown
      .getByRole('button', { name: '結束追蹤並保留未確認紀錄' })
      .click();
    await unknown
      .getByRole('heading', { name: '已結束追蹤（結果未確認）', exact: true })
      .waitFor();
    assert.equal(
      await unknown
        .getByRole('heading', { name: '已確認遠端接受提交', exact: true })
        .count(),
      0
    );
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/push')).length,
      2
    );
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/review-push')).length,
      1
    );
    await rename(unavailable, bare);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex
    );
    assert.deepEqual(await readFile(path.join(root, current)), beforeSource);
    await browser.close();
    browser = null;
    console.log(
      `${name}: whole-repo scope review, cancel, actual pinned push, persistent verified result, lost response with no resend, preserved dirty source/index/HEAD, 390px/themes/Escape passed.`
    );
  }
  assert.deepEqual(
    await readFile(path.join(root, '.git/config')),
    beforeConfig
  );
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const exit = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exit;
  }
  await rm(root, { recursive: true, force: true });
}
