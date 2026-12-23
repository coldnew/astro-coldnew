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
  const beforeRefs = await git('show-ref');
  const beforeConfig = await readFile(path.join(root, '.git/config'));
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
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
        !request.url().endsWith('/api/workspace/presence')
      )
        writes.push(request.url());
    });
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent('中文 renamed.mdx')}`
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Git fixture'
    );
    const open = page.getByRole('button', {
      name: 'Git 版本與變更',
      exact: true,
    });
    await open.click();
    const dialog = page.getByRole('dialog', { name: 'Git 版本與變更' });
    await dialog.getByRole('heading', { name: current, exact: true }).waitFor();
    const upstream = dialog.getByRole('region', { name: 'Git 上游狀態' });
    await upstream.getByText('目前提交與上游的本機記錄相同。').waitFor();
    await upstream.getByText(/本機獨有 0 個提交/).waitFor();
    assert((await upstream.textContent()).includes('不會連線檢查遠端'));
    assert((await upstream.textContent()).includes('整個 repository'));
    assert(!(await upstream.textContent()).includes(bare));
    await dialog.getByText('+STAGED_BODY', { exact: false }).waitFor();
    await dialog.getByText('+WORKING_BODY', { exact: false }).waitFor();
    assert(!(await dialog.textContent()).includes('server-settings'));
    assert(!(await dialog.textContent()).includes('SECRET_SENTINEL'));
    assert(!(await dialog.textContent()).includes('code.ts'));
    await dialog
      .getByRole('button', { name: /Start <script>literal<\/script>/ })
      .click();
    const commit = dialog.getByRole('region', { name: '選定提交差異' });
    await commit.getByText('+BASE_BODY', { exact: false }).waitFor();
    assert(
      (await commit.textContent()).includes(
        '<Unknown value={items.map(x => x)} />'
      )
    );
    assert.equal(await dialog.locator('script').count(), 0);
    await dialog
      .getByRole('navigation', { name: 'Git 來源變更' })
      .getByRole('button', { name: /workspace\/pages\/新檔.mdx/ })
      .click();
    await dialog
      .getByText('<Untracked value={x} />', { exact: false })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await dialog.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return bounds.left >= 15 && bounds.right <= innerWidth - 15;
      })
    );
    assert(
      (
        await dialog
          .getByRole('button', { name: '關閉 Git 面板' })
          .boundingBox()
      ).height >= 44
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await dialog.evaluate((element) => {
      element.scrollTop = 0;
    });
    await page.screenshot({ path: `agent-screenshots/git-${name}-390.png` });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() =>
      document.documentElement.classList.contains('dark')
    );
    await page.screenshot({
      path: `agent-screenshots/git-${name}-390-dark.png`,
    });
    await page.route('**/api/workspace/git/status', (route) =>
      route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error:
            '此工作區尚未位於可讀取的 Git repository，未初始化或修改任何檔案。',
        }),
      })
    );
    await dialog.getByRole('button', { name: '重新讀取 Git 狀態' }).click();
    await dialog.getByRole('alert').filter({ hasText: '尚未位於' }).waitFor();
    await page.unroute('**/api/workspace/git/status');
    await dialog.getByRole('button', { name: '重新讀取 Git 狀態' }).click();
    await dialog
      .getByRole('heading', { name: 'workspace/pages/新檔.mdx', exact: true })
      .waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(writes.length, 0);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: source-only staged/worktree diff, Chinese rename history, historical diff, inert MDX/subjects, 390px and Escape with zero writes passed.`
    );
  }
  const forbidden = await fetch(
    `${origin}/api/workspace/git/file?file=${encodeURIComponent('workspace/server-settings.json')}`
  );
  assert.equal(forbidden.status, 409);
  assert.equal(await git('rev-parse', 'HEAD'), beforeHead);
  assert.equal(await git('show-ref'), beforeRefs);
  assert.deepEqual(
    await readFile(path.join(root, '.git/config')),
    beforeConfig
  );
  await assert.rejects(readFile(path.join(root, '.git/FETCH_HEAD')), {
    code: 'ENOENT',
  });
  assert.deepEqual(await readFile(path.join(root, '.git/index')), beforeIndex);
  assert.deepEqual(await readFile(path.join(root, current)), beforeSource);
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const exit = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exit;
  }
  await rm(root, { recursive: true, force: true });
}
