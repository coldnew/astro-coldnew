import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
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
  const beforeHead = await git('rev-parse', 'HEAD');
  const beforeConfig = await readFile(path.join(root, '.git/config'));

  const branch = (await git('branch', '--show-current')).trim();
  const tracking = `refs/remotes/fixture/${branch}`;
  const tree = (await git('rev-parse', 'HEAD^{tree}')).trim();
  const next = (
    await git('commit-tree', tree, '-p', beforeHead.trim(), '-m', 'Remote only')
  ).trim();
  await git('push', bare, `${next}:refs/heads/${branch}`);
  for (const engine of [chromium, firefox]) {
    await git('update-ref', tracking, beforeHead.trim());
    const name = engine.name();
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
          (button) =>
            button.textContent === '預覽取得遠端記錄' && !button.disabled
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
      name: '取得 Git 遠端記錄',
      exact: true,
    });
    assert.equal(
      writes.length,
      0,
      'opening the panel cannot start a remote operation'
    );
    const preview = controls.getByRole('region').filter({
      has: page.getByRole('heading', {
        name: '取得遠端記錄預覽',
        exact: true,
      }),
    });
    await controls
      .getByRole('button', { name: '預覽取得遠端記錄', exact: true })
      .click();
    await preview.waitFor();
    assert((await preview.textContent()).includes(bare));
    assert((await preview.textContent()).includes(`refs/heads/${branch}`));
    assert((await preview.textContent()).includes('有未提交內容'));
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/fetch')).length,
      0
    );
    await preview.getByRole('button', { name: '取消這份遠端預覽' }).click();
    await preview.waitFor({ state: 'hidden' });
    assert.equal((await git('rev-parse', tracking)).trim(), beforeHead.trim());
    await controls
      .getByRole('button', { name: '預覽取得遠端記錄', exact: true })
      .click();
    await preview.waitFor();
    const resultLabel = await preview.getAttribute('aria-label');
    const resultRecord = dialog.getByRole('region', {
      name: resultLabel,
      exact: true,
    });
    if (name === 'firefox') {
      await page.route('**/api/workspace/git/remote/fetch', async (route) => {
        await route.fetch();
        await route.abort('failed');
      });
    }
    await preview.getByRole('button', { name: '確認取得遠端記錄' }).click();
    if (name === 'firefox') {
      await controls.getByRole('alert').waitFor();
      await page.unroute('**/api/workspace/git/remote/fetch');
      await controls.getByRole('button', { name: '重讀遠端工作紀錄' }).click();
    }
    await resultRecord
      .getByRole('heading', { name: '已取得遠端記錄', exact: true })
      .first()
      .waitFor();
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/fetch')).length,
      1,
      'lost response cannot trigger a retry'
    );
    assert.equal((await git('rev-parse', tracking)).trim(), next);
    const count = writes.length;
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Git fixture'
    );
    await open();
    await resultRecord
      .getByRole('heading', { name: '已取得遠端記錄', exact: true })
      .first()
      .waitFor();
    assert.equal(writes.length, count, 'reload must not automatically POST');
    await page.setViewportSize({ width: 390, height: 844 });
    await controls
      .getByRole('heading', { name: '取得遠端記錄', exact: true })
      .scrollIntoViewIfNeeded();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    const buttons = await controls.getByRole('button').all();
    for (const button of buttons) {
      const bounds = await button.boundingBox();
      assert(
        await button.evaluate(
          (element) =>
            Number.parseFloat(getComputedStyle(element).minHeight) >= 44
        )
      );
      assert(
        bounds.height >= 44 - 0.001,
        `${name}: ${await button.textContent()} ${JSON.stringify(bounds)}`
      );
    }
    await mkdir('agent-screenshots', { recursive: true });
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      await page.waitForFunction(
        (dark) => document.documentElement.classList.contains('dark') === dark,
        theme === 'dark'
      );
      await page.screenshot({
        path: `agent-screenshots/git-fetch-${name}-390-${theme}.png`,
      });
    }
    const pull = dialog.getByRole('region', { name: '拉取 Git 版本預覽' });
    await pull.getByRole('button', { name: '檢視拉取變更' }).click();
    await pull
      .getByRole('alert')
      .filter({ hasText: '未提交或未追蹤' })
      .waitFor();
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/pull')).length,
      0
    );
    await resultRecord.getByRole('button', { name: '預覽清理紀錄' }).click();
    const cleanup = resultRecord.getByRole('region', { name: '清理預覽' });
    await cleanup.getByText(/refs\/notes-remote\//).waitFor();
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/cleanup')).length,
      0
    );
    await cleanup.getByRole('button', { name: '取消清理' }).click();
    await cleanup.waitFor({ state: 'hidden' });
    await resultRecord.getByRole('button', { name: '預覽清理紀錄' }).click();
    await cleanup.getByRole('button', { name: '確認清理這筆紀錄' }).click();
    await resultRecord.waitFor({ state: 'hidden' });
    assert.equal(
      writes.filter((url) => url.endsWith('/remote/cleanup')).length,
      1
    );
    assert.equal((await git('rev-parse', tracking)).trim(), next);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: explicit preview/cancel/fetch, frozen branch, preserved dirty note/index/HEAD, persistent result, reload zero POST, 390px/themes and lost-response recovery passed.`
    );
  }
  assert.equal(await git('rev-parse', 'HEAD'), beforeHead);
  assert.deepEqual(await readFile(path.join(root, '.git/index')), beforeIndex);
  assert.deepEqual(await readFile(path.join(root, current)), beforeSource);
  assert.deepEqual(
    await readFile(path.join(root, '.git/config')),
    beforeConfig
  );
  await assert.rejects(readFile(path.join(root, '.git/FETCH_HEAD')), {
    code: 'ENOENT',
  });
  // Use the same isolated repository to verify a real checkout and cross-tab drafts.
  const renamed = 'workspace/pages/拉取後的新路徑.mdx';
  await git(
    'restore',
    '--source=HEAD',
    '--staged',
    '--worktree',
    '--',
    current
  );
  await git('mv', '--', current, renamed);
  await writeFile(
    path.join(root, renamed),
    raw.replace('BASE_BODY', 'PULLED_BODY')
  );
  await git('add', '--', renamed);
  const candidateTree = (await git('write-tree')).trim();
  const candidate = (
    await git(
      'commit-tree',
      candidateTree,
      '-p',
      beforeHead.trim(),
      '-m',
      'Rename from upstream'
    )
  ).trim();
  const commitCandidate = async (label) =>
    (
      await git(
        'commit-tree',
        (await git('write-tree')).trim(),
        '-p',
        candidate,
        '-m',
        label
      )
    ).trim();
  await git('rm', '-f', '--', renamed);
  const deleted = await commitCandidate('Delete the note upstream');
  await git(
    'restore',
    `--source=${candidate}`,
    '--staged',
    '--worktree',
    '--',
    renamed
  );
  const transferred = 'workspace/pages/transferred-note.mdx';
  await git('mv', '--', renamed, transferred);
  await writeFile(
    path.join(root, transferred),
    raw.replace('workspaceId: personal', 'workspaceId: blog')
  );
  await git('add', '--', transferred);
  const moved = await commitCandidate('Move note to Blog workspace');
  await git(
    'restore',
    '--source=HEAD',
    '--staged',
    '--worktree',
    '--',
    current,
    transferred
  );
  const untracked = (
    await git('ls-files', '--others', '--exclude-standard', '-z')
  )
    .split('\0')
    .filter(Boolean);
  await writeFile(
    path.join(root, '.git/info/exclude'),
    [
      ...untracked.map((file) => `/${file}`),
      '/workspace/pages/.workspace-writer.sqlite*',
      '/workspace/pages/.workspace-transition.json',
      '/workspace/history/',
      '/workspace/operations/',
      '/isolated-remote.git/',
      '',
    ].join('\n')
  );
  for (const engine of [chromium, firefox]) {
    await git('reset', '--hard', beforeHead.trim());
    await git('update-ref', tracking, candidate);
    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 844 },
    });
    const clean = await context.newPage();
    const draft = await context.newPage();
    const currentPath = path.basename(current);
    const newPath = path.basename(renamed);
    const editorUrl = `${origin}/app?workspace=personal&path=${encodeURIComponent(currentPath)}`;
    const title = (page) =>
      page.getByRole('textbox', { name: '筆記標題', exact: true });
    await draft.route('**/api/workspace/**', (route) =>
      route.request().method() === 'GET' ? route.continue() : route.abort()
    );
    await draft.goto(editorUrl);
    await title(draft).waitFor();
    await title(draft).fill('Keep this cross-tab draft');
    await draft.waitForFunction(async (id) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('notes-drafts', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        if (!db.objectStoreNames.contains('drafts')) return false;
        const rows = await new Promise((resolve, reject) => {
          const request = db
            .transaction('drafts')
            .objectStore('drafts')
            .getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        return rows.some(
          (row) =>
            row.page === id && row.form.title === 'Keep this cross-tab draft'
        );
      } finally {
        db.close();
      }
    }, post.id);
    await clean.goto(editorUrl);
    await title(clean).waitFor();
    await clean
      .getByRole('button', { name: 'Git 版本與變更', exact: true })
      .click();
    const pull = clean.getByRole('region', { name: '拉取 Git 版本預覽' });
    const prepared = clean.waitForResponse((response) =>
      response.url().endsWith('/remote/prepare')
    );
    await pull.getByRole('button', { name: '檢視拉取變更' }).click();
    const previewResponse = await prepared;
    const plan = await previewResponse.json();
    assert(previewResponse.ok(), JSON.stringify(plan));
    const record = pull.getByRole('region', {
      name: `遠端工作 ${plan.id}`,
      exact: true,
    });
    await record.getByText(/個檔案變更/).click();
    await record.getByText(renamed, { exact: true }).waitFor();
    await pull.getByRole('button', { name: '確認快轉到候選版本' }).click();
    await record.getByRole('heading', { name: '已拉取版本' }).waitFor();
    await clean.waitForURL((url) => url.searchParams.get('path') === newPath);
    assert.equal(await title(clean).inputValue(), 'Git fixture');
    await clean
      .locator('[data-slate-string]')
      .filter({ hasText: 'PULLED_BODY' })
      .waitFor();
    assert.equal(await title(draft).inputValue(), 'Keep this cross-tab draft');
    assert.equal((await git('rev-parse', 'HEAD')).trim(), candidate);
    assert.match(
      await readFile(path.join(root, renamed), 'utf8'),
      /PULLED_BODY/
    );
    for (const [label, target] of [
      ['deleted', deleted],
      ['transferred', moved],
    ]) {
      await git('reset', '--hard', candidate);
      await git('update-ref', tracking, target);
      const recovery = await browser.newPage();
      await recovery.goto(
        `${origin}/app?workspace=personal&path=${encodeURIComponent(newPath)}`
      );
      await recovery
        .locator('[data-slate-string]')
        .filter({ hasText: 'PULLED_BODY' })
        .waitFor();
      await recovery
        .getByRole('button', { name: 'Git 版本與變更', exact: true })
        .click();
      const section = recovery.getByRole('region', {
        name: '拉取 Git 版本預覽',
      });
      const response = recovery.waitForResponse((res) =>
        res.url().endsWith('/remote/prepare')
      );
      await section.getByRole('button', { name: '檢視拉取變更' }).click();
      const preview = await response;
      const result = await preview.json();
      assert(preview.ok(), JSON.stringify(result));
      const job = section.getByRole('region', {
        name: `遠端工作 ${result.id}`,
        exact: true,
      });
      await job.getByRole('button', { name: '確認快轉到候選版本' }).click();
      await job.getByRole('heading', { name: '已拉取版本' }).waitFor();
      await recovery.keyboard.press('Escape');
      await recovery
        .getByRole('button', { name: '另存為私人筆記', exact: true })
        .waitFor();
      await recovery.waitForURL((url) =>
        Boolean(url.searchParams.get('draft'))
      );
      assert.equal((await git('rev-parse', 'HEAD')).trim(), target);
      await assert.rejects(readFile(path.join(root, renamed)), {
        code: 'ENOENT',
      });
      console.log(
        `${engine.name()}: ${label} note has a durable recovery entry after pull.`
      );
      await recovery.close();
    }
    await git('reset', '--hard', candidate);
    const setupPage = await browser.newPage();
    await setupPage.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(newPath)}`
    );
    await title(setupPage).waitFor();
    await setupPage
      .getByRole('button', { name: 'Git 版本與變更', exact: true })
      .click();
    await setupPage.setViewportSize({ width: 390, height: 844 });
    const confirm = async (button, action) => {
      const pending = setupPage.waitForResponse((response) =>
        response.url().endsWith(`/remote/${action}`)
      );
      await button.click();
      const response = await pending;
      const result = await response.json();
      assert(response.ok(), JSON.stringify(result));
      return result;
    };
    const remoteName = `onboard-${engine.name()}`;
    const firstBranch = `first-${engine.name()}`;
    await setupPage.getByText('遠端與上游設定', { exact: true }).click();
    const registration = setupPage.getByRole('region', {
      name: '登記遠端',
      exact: true,
    });
    await registration
      .getByRole('textbox', { name: '遠端名稱' })
      .fill(remoteName);
    await registration.getByRole('textbox', { name: '遠端位置' }).fill(bare);
    await confirm(
      registration.getByRole('button', { name: '預覽登記遠端' }),
      'setup-preview'
    );
    assert(!(await git('remote')).split('\n').includes(remoteName));
    await confirm(
      registration.getByRole('button', { name: '確認登記遠端' }),
      'setup'
    );
    const creation = setupPage.getByRole('region', {
      name: '建立 Git 遠端分支',
    });
    await creation.getByRole('textbox', { name: '遠端名稱' }).fill(remoteName);
    await creation.getByRole('textbox', { name: '遠端分支' }).fill(firstBranch);
    const first = await confirm(
      creation.getByRole('button', { name: '預覽建立分支' }),
      'prepare'
    );
    await assert.rejects(git('--git-dir', bare, 'rev-parse', first.targetRef));
    const creationRecord = creation.getByRole('region', {
      name: `遠端工作 ${first.id}`,
      exact: true,
    });
    assert.equal(
      (
        await confirm(
          creationRecord.getByRole('button', { name: '確認建立遠端分支' }),
          'create-branch'
        )
      ).state,
      'succeeded'
    );
    const fetchBranch = setupPage.getByRole('region', {
      name: '取得 Git 遠端記錄',
    });
    await fetchBranch.getByText('指定遠端與分支', { exact: true }).click();
    await fetchBranch
      .getByRole('textbox', { name: '遠端名稱' })
      .fill(remoteName);
    await fetchBranch
      .getByRole('textbox', { name: '遠端分支' })
      .fill(firstBranch);
    const selected = await confirm(
      fetchBranch.getByRole('button', { name: '預覽取得遠端記錄' }),
      'prepare'
    );
    const fetchRecord = fetchBranch.getByRole('region', {
      name: `遠端工作 ${selected.id}`,
      exact: true,
    });
    assert.equal(
      (
        await confirm(
          fetchRecord.getByRole('button', { name: '確認取得遠端記錄' }),
          'fetch'
        )
      ).state,
      'succeeded'
    );
    await setupPage.getByText('遠端與上游設定', { exact: true }).click();
    const upstream = setupPage.getByRole('region', {
      name: '設定上游',
      exact: true,
    });
    await upstream.getByRole('textbox', { name: '遠端名稱' }).fill(remoteName);
    await upstream.getByRole('textbox', { name: '遠端分支' }).fill(firstBranch);
    await confirm(
      upstream.getByRole('button', { name: '預覽設定上游' }),
      'upstream-preview'
    );
    await confirm(
      upstream.getByRole('button', { name: '確認設定上游' }),
      'upstream'
    );
    assert.equal(
      (await git('rev-parse', '--abbrev-ref', '@{upstream}')).trim(),
      `${remoteName}/${firstBranch}`
    );
    await git('branch', `--set-upstream-to=fixture/${branch}`);
    console.log(
      `${engine.name()}: remote registration, first branch, selected fetch and upstream confirmation passed at 390px.`
    );
    await browser.close();
    browser = null;
    console.log(
      `${engine.name()}: real pull reloads a renamed note by ID and preserves another tab's draft.`
    );
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const exit = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exit;
  }
  await rm(root, { recursive: true, force: true });
}
