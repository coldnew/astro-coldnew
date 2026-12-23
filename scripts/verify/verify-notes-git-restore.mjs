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

/** Who is viewing a page: in memory only, never a write to notes. */
// POSTs that write nothing: presence, and the publication summary preview
// (a reloaded Blog page may ask for it, sooner or later on a slow runner).
const isReadOnlyPost = (request) =>
  ['/api/workspace/presence', '/api/workspace/publication-preview'].includes(
    new URL(request.url()).pathname
  );

const execute = promisify(execFile);
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'git-restore-browser-'))
);
const workspace = path.join(root, 'workspace'),
  pages = path.join(workspace, 'pages');
let browser, server;
try {
  await mkdir(pages, { recursive: true });
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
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
      detached: true,
      stdio: 'pipe',
    }
  );
  let logs = '';
  server.stdout.on('data', (chunk) => {
    logs += chunk;
  });
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if (
        logs.includes(`Notes server: ${origin} (workspace: ${pages}`) &&
        (await fetch(`${origin}/api/workspace/pages`)).ok
      )
        break;
    } catch {}
    if (i > 160 || server.exitCode !== null)
      throw new Error(logs || 'Server failed');
    await delay(100);
  }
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
  await git('config', 'user.name', 'Test');
  await git('config', 'user.email', 'test@example.invalid');
  await writeFile(path.join(root, 'code.ts'), 'ORIGINAL CODE');
  await git('add', 'code.ts');
  await git('commit', '-qm', 'Initial');
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name(),
      title = `Original ${name}`;
    const markdown = `ORIGINAL_${name}\n\n<Unknown value={items.map(x => x)} />\n\n![photo](${name}-media/a.png)\n`;
    let note = (
      await api('page', {
        frontmatter: {
          title,
          workspaceId: 'blog',
          date: '2020-01-01',
          description: 'Synthetic published snapshot',
          custom: { keep: true },
          tags: ['current'],
        },
        markdown,
      })
    ).post;
    const originalPath = note.path;
    await mkdir(path.join(pages, `blog/${name}-media`), {
      recursive: true,
    });
    await writeFile(
      path.join(pages, `blog/${name}-media/a.png`),
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5NsAAAAASUVORK5CYII=',
        'base64'
      )
    );
    await api('publish', { path: note.path, revision: note.revision });
    const publicationFile = path.join(root, 'publications/manifest.json');
    const publicationBefore = await readFile(publicationFile);
    await git('add', '--', `workspace/pages/${note.path}`);
    await git(
      'commit',
      '-qm',
      `Seed ${name}`,
      '--only',
      '--',
      `workspace/pages/${note.path}`
    );
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: { title: `Current ${name}` },
        markdown,
      })
    ).post;
    await git(
      'add',
      '--',
      `workspace/pages/${originalPath}`,
      `workspace/pages/${note.path}`
    );
    await git(
      'commit',
      '-qm',
      `Rename ${name}`,
      '--only',
      '--',
      `workspace/pages/${originalPath}`,
      `workspace/pages/${note.path}`
    );
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: {},
        markdown: `CURRENT_${name}\n`,
      })
    ).post;
    await writeFile(path.join(root, 'code.ts'), `STAGED ${name}`);
    await git('add', 'code.ts');
    const beforeIndex = await readFile(path.join(root, '.git/index')),
      beforeHead = await git('rev-parse', 'HEAD');
    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    // Playwright's Firefox driver loses the page once the notes service
    // worker serves a later /app navigation. Nothing here covers the worker
    // (verify-notes-pwa/offline-* do). The dom.serviceWorkers.enabled pref is
    // not usable: it also stops page.route from intercepting.
    if (name === 'firefox')
      await page.addInitScript(() => {
        delete Navigator.prototype.serviceWorker;
      });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const open = async () => {
      await page.goto(
        `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
      );
      await page.waitForFunction(
        (title) =>
          document.querySelector('[aria-label="筆記標題"]')?.value === title,
        note.frontmatter.title
      );
      if (page.viewportSize().width < 768)
        await page
          .getByRole('button', { name: '開啟筆記側欄', exact: true })
          .click();
      await page
        .getByRole('button', { name: 'Git 版本與變更', exact: true })
        .click();
      const dialog = page.getByRole('dialog', { name: 'Git 版本與變更' });
      await dialog
        .getByRole('button')
        .filter({ hasText: `Seed ${name}` })
        .click();
      return dialog;
    };
    let dialog = await open();
    let controls = dialog.getByRole('region', {
      name: '還原目前筆記的 Git 版本',
    });
    const prepared = page.waitForResponse((response) =>
      response.url().endsWith('/git/restore/prepare')
    );
    await controls.getByRole('button', { name: '檢視還原預覽' }).click();
    const preparation = await prepared;
    assert.equal(preparation.status(), 200, await preparation.text());
    await controls
      .getByRole('button', { name: '確認還原正文與標題' })
      .waitFor();
    assert((await controls.textContent()).includes(`+ ORIGINAL_${name}`));
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex
    );
    // Change the real file after the click has captured its reviewed plan.
    await page.route(
      '**/api/workspace/git/restore/apply',
      async (route) => {
        const file = path.join(pages, note.path);
        await writeFile(
          file,
          (await readFile(file, 'utf8')).replace(
            `CURRENT_${name}`,
            `NEWER_${name}`
          )
        );
        await route.continue();
      },
      { times: 1 }
    );
    const rejected = page.waitForResponse((r) =>
      r.url().endsWith('/git/restore/apply')
    );
    await controls.getByRole('button', { name: '確認還原正文與標題' }).click();
    assert.equal((await rejected).status(), 409);
    await dialog.getByRole('alert').waitFor();
    assert(
      (await api(`page?id=${note.id}`)).post.markdown.includes(`NEWER_${name}`)
    );
    note = (await api(`page?id=${note.id}`)).post;
    dialog = await open();
    controls = dialog.getByRole('region', { name: '還原目前筆記的 Git 版本' });
    await controls.getByRole('button', { name: '檢視還原預覽' }).click();
    const confirm = controls.getByRole('button', {
      name: '確認還原正文與標題',
    });
    await confirm.waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await confirm.scrollIntoViewIfNeeded();
    // Firefox may report 43.999999px for a 44px control after scrolling.
    assert(
      await confirm.evaluate(
        (element) =>
          Number.parseFloat(getComputedStyle(element).minHeight) >= 44
      )
    );
    assert((await confirm.boundingBox()).height >= 44 - 0.001);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/git-restore-${name}-390-dark.png`,
    });
    const accepted = page.waitForResponse((r) =>
      r.url().endsWith('/git/restore/apply')
    );
    await confirm.focus();
    await page.keyboard.press('Enter');
    const response = await accepted;
    assert.equal(response.status(), 200);
    const result = await response.json();
    await page
      .getByRole('textbox', { name: '筆記標題', exact: true })
      .filter({ visible: true })
      .waitFor();
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      title
    );
    const restored = (await api(`page?id=${note.id}`)).post;
    assert.equal(restored.id, note.id);
    assert.equal(restored.path, originalPath);
    assert.deepEqual(restored.frontmatter.custom, { keep: true });
    assert.deepEqual(restored.frontmatter.tags, ['current']);
    assert(restored.markdown.includes('<Unknown value={items.map(x => x)} />'));
    assert(restored.markdown.includes(`/blog/blog/${name}-media/a.png`));
    assert.deepEqual(
      await readFile(publicationFile),
      publicationBefore,
      'restoring a published note cannot replace its selected public snapshot'
    );
    assert.equal(result.requestId.length, 36);
    const versions = (
      await api(`history?path=${encodeURIComponent(restored.path)}`)
    ).versions;
    let checkpointed = false;
    for (const version of versions)
      if (
        (
          await api(
            `history/version?path=${encodeURIComponent(restored.path)}&id=${version.id}`
          )
        ).version.markdown.includes(`NEWER_${name}`)
      )
        checkpointed = true;
    assert(
      checkpointed,
      'forced checkpoint preserves the exact pre-restore body'
    );
    assert.equal(await git('rev-parse', 'HEAD'), beforeHead);
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex
    );
    assert.equal(await git('show', ':code.ts'), `STAGED ${name}`);
    await page.reload();
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      title
    );
    assert.equal(
      (await api(`page?id=${note.id}`)).post.markdown,
      restored.markdown
    );
    note = (
      await api('page', {
        path: restored.path,
        revision: restored.revision,
        frontmatter: {},
        markdown: `BEFORE_LOST_ACK_${name}\n`,
      })
    ).post;
    dialog = await open();
    controls = dialog.getByRole('region', { name: '還原目前筆記的 Git 版本' });
    await controls.getByRole('button', { name: '檢視還原預覽' }).click();
    await controls
      .getByRole('button', { name: '確認還原正文與標題' })
      .waitFor();
    await page.route(
      '**/api/workspace/git/restore/apply',
      async (route) => {
        const applied = await route.fetch();
        assert.equal(applied.status(), 200, await applied.text());
        await route.abort('failed');
      },
      { times: 1 }
    );
    await controls.getByRole('button', { name: '確認還原正文與標題' }).click();
    await dialog
      .getByRole('alert')
      .filter({ hasText: '不會自動重送' })
      .waitFor();
    note = (await api(`page?id=${note.id}`)).post;
    assert.equal(
      note.markdown,
      restored.markdown,
      'server really wrote before the acknowledgement was lost'
    );
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: {},
        markdown: `AFTER_LOST_ACK_${name}\n`,
      })
    ).post;
    const reloadWrites = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET' && !isReadOnlyPost(request))
        reloadWrites.push(request.url());
    });
    await page.reload();
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      title
    );
    assert.equal(
      (await api(`page?id=${note.id}`)).post.markdown,
      `AFTER_LOST_ACK_${name}\n`
    );
    assert.deepEqual(reloadWrites, [], 'reload cannot replay an old restore');
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: { locked: true },
        markdown: note.markdown,
      })
    ).post;
    dialog = await open();
    controls = dialog.getByRole('region', { name: '還原目前筆記的 Git 版本' });
    assert(
      await controls.getByRole('button', { name: '檢視還原預覽' }).isDisabled()
    );
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: { locked: false },
        markdown: note.markdown,
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      title
    );
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    await page.route('**/api/workspace/{page,save}', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'synthetic write unavailable' }),
          })
        : route.continue()
    );
    const local = page.getByLabel('MDX 原始碼', { exact: true });
    await local.fill(`UNSAVED_LOCAL_${name}\n`);
    await page.getByRole('button', { name: '重試儲存', exact: true }).waitFor();
    await page
      .getByRole('button', { name: '開啟筆記側欄', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Git 版本與變更', exact: true })
      .click();
    dialog = page.getByRole('dialog', { name: 'Git 版本與變更' });
    await dialog
      .getByRole('button')
      .filter({ hasText: `Seed ${name}` })
      .click();
    controls = dialog.getByRole('region', { name: '還原目前筆記的 Git 版本' });
    assert(
      await controls.getByRole('button', { name: '檢視還原預覽' }).isDisabled()
    );
    assert((await local.textContent()).includes(`UNSAVED_LOCAL_${name}`));
    assert.equal(
      (await api(`page?id=${note.id}`)).post.markdown,
      `AFTER_LOST_ACK_${name}\n`
    );
    assert.equal(await git('rev-parse', 'HEAD'), beforeHead);
    assert.deepEqual(await readFile(publicationFile), publicationBefore);
    assert.deepEqual(
      await readFile(path.join(root, '.git/index')),
      beforeIndex
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: reviewed historical rename, real stale-source rejection, explicit keyboard restore, checkpoint, unchanged identity/metadata/HEAD/index, unknown MDX, mapped image, lost acknowledgement without replay, locked/unsaved protection, reload and 390px dark passed.`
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
