import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { withWriterLock } from '../workspace/writer-lock.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'workspace-paths-browser-'))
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
  let logs = '',
    startup = '';
  server.stderr.on('data', (c) => (logs += c));
  server.stdout.on('data', (c) => {
    startup = (startup + c).slice(-10000);
  });
  for (let i = 0; ; i++) {
    try {
      if (
        startup.includes(`Notes server: ${origin} (workspace: ${pages}`) &&
        server.exitCode === null &&
        (await fetch(`${origin}/api/workspace/pages`)).ok
      )
        break;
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
  const until = async (predicate) => {
    for (let i = 0; ; i++) {
      const posts = (await api('pages')).posts;
      const result = predicate(posts);
      if (result) return result;
      if (i > 140) {
        const tab = browser?.contexts()[0]?.pages()[0];
        throw Error(
          `Workspace path save timeout: ${JSON.stringify({
            url: tab?.url(),
            ui: tab
              ? await tab.evaluate(() => ({
                  title: document.querySelector('[aria-label="筆記標題"]')
                    ?.value,
                  state: document.querySelector('.cms-save-status')?.outerHTML,
                  errors: [...document.querySelectorAll('.cms-error')].map(
                    (node) => node.textContent
                  ),
                }))
              : undefined,
            posts: posts.map((post) => ({
              title: post.title,
              workspaceId: post.workspaceId,
            })),
          })}`
        );
      }
      await delay(100);
    }
  };
  for (const engine of [chromium, firefox]) {
    const workspace = (
      await api('workspaces', { name: `Paths ${engine.name()}` })
    ).workspace.id;
    await mkdir(path.join(pages, workspace, 'images'), { recursive: true });
    await writeFile(
      path.join(pages, workspace, 'images/diagram.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#9ab"/></svg>'
    );
    const initial = (
      await api('page', {
        frontmatter: { title: 'Personal Note', workspaceId: workspace },
        markdown:
          '## Structure\n\nBefore **bold**.\n\n![diagram](images/diagram.svg)\n\nAfter.\n',
      })
    ).post;
    assert.equal(initial.path, `${workspace}/personal-note.mdx`);
    const duplicate = (
      await api('page', {
        frontmatter: { title: 'Personal Note', workspaceId: workspace },
        markdown: 'Separate note.\n',
      })
    ).post;
    assert.equal(duplicate.path, `${workspace}/personal-note-2.mdx`);
    const accountId = randomUUID();
    await api('finance/accounts', {
      path: initial.path,
      id: accountId,
      name: 'Cash',
      currency: 'TWD',
      opening: '0',
    });
    await api('finance/transactions', {
      path: initial.path,
      id: randomUUID(),
      accountId,
      amount: '12.34',
      kind: 'expense',
      date: '2026-11-06',
    });
    const financeBefore = (
      await api(`finance/export?path=${encodeURIComponent(initial.path)}`)
    ).transactions;
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(initial.path)}`
    );
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    await title.waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Personal Note'
    );
    await delay(150);
    await title.fill('Updated Personal Note');
    const renamed = await until((posts) =>
      posts.find(
        (p) =>
          p.id === initial.id &&
          p.path === `${workspace}/updated-personal-note.mdx`
      )
    );
    assert.equal(
      (await api(`page?path=${encodeURIComponent(initial.path)}`)).post.path,
      renamed.path
    );
    assert.equal(
      (await api(`page?path=${encodeURIComponent(renamed.path)}`)).post
        .markdown,
      initial.markdown
    );
    const image = page
      .locator('[data-knowledge="note-image"] img, .cms-editor.visible img')
      .first();
    await image.waitFor();
    assert(await image.evaluate((img) => img.complete && img.naturalWidth > 0));
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    await page.reload();
    await title.waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Updated Personal Note'
    );
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      );
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    // Hold a real creation acknowledgement after its file exists. A second
    // creation must not look actionable while the first request still owns
    // the save lock.
    let releaseCreation, creationStarted, finishCreation;
    const creationGate = new Promise((resolve) => {
      releaseCreation = resolve;
    });
    const creationInFlight = new Promise((resolve) => {
      creationStarted = resolve;
    });
    const creationFinished = new Promise((resolve) => {
      finishCreation = resolve;
    });
    const holdCreation = async (route) => {
      if (route.request().postDataJSON().path) {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      creationStarted();
      await creationGate;
      await route.fulfill({ response });
      finishCreation();
    };
    await page.route('**/api/workspace/save', holdCreation);
    for (let count = 1; count <= 2; count++) {
      await page.locator('.cms-save-status[data-state="saved"]').waitFor();
      await page.getByRole('button', { name: '新增筆記', exact: true }).click();
      if (count === 1) {
        await Promise.race([
          creationInFlight,
          delay(15000).then(() => {
            throw new Error(
              'New-note request never started; verify save acknowledgement before navigation'
            );
          }),
        ]);
        const createButton = page.getByRole('button', {
          name: '新增筆記',
          exact: true,
        });
        try {
          assert(
            await createButton.isDisabled(),
            'new-note control must be disabled until the creation acknowledgement completes'
          );
          // Native activation of a disabled button cannot silently discard a
          // second intent or reset the pending document identity.
          await createButton.evaluate((element) => element.click());
          assert.equal(
            (await api('pages')).posts.filter(
              (post) =>
                post.workspaceId === workspace && post.title === '未命名筆記'
            ).length,
            1
          );
        } finally {
          releaseCreation();
          await creationFinished;
          await page.unroute('**/api/workspace/save', holdCreation);
        }
      }
      await until(
        (posts) =>
          posts.filter(
            (p) => p.workspaceId === workspace && p.title === '未命名筆記'
          ).length >= count
      );
      await page.locator('.cms-save-status[data-state="saved"]').waitFor();
      assert(
        await page
          .getByRole('button', { name: '新增筆記', exact: true })
          .isEnabled()
      );
    }
    const newNotes = (await api('pages')).posts.filter(
      (p) => p.workspaceId === workspace && p.title === '未命名筆記'
    );
    assert.equal(newNotes.length, 2);
    assert(newNotes.every((p) => !p.path.includes('note-')));
    const current = (await api(`page?path=${encodeURIComponent(renamed.path)}`))
      .post;
    const moved = (
      await api('transfer', {
        path: current.path,
        revision: current.revision,
        workspaceId: 'blog',
      })
    ).post;
    assert(moved.path.startsWith('blog/updated-personal-note'));
    assert.equal(moved.id, initial.id);
    assert.equal(
      await readFile(path.join(pages, 'blog/images/diagram.svg'), 'utf8'),
      await readFile(path.join(pages, workspace, 'images/diagram.svg'), 'utf8')
    );
    const finance = await api(
      `finance?path=${encodeURIComponent(duplicate.path)}&month=2026-11`
    );
    assert.equal(finance.entries[0].pageId, initial.id);
    assert.equal(finance.entries[0].pagePath, moved.path);
    assert.deepEqual(
      (await api(`finance/export?path=${encodeURIComponent(duplicate.path)}`))
        .transactions,
      financeBefore
    );
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(initial.path)}`
    );
    await title.waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Updated Personal Note'
    );
    const preview = await browser.newPage();
    await preview.goto(
      `${origin}/preview?page=${encodeURIComponent(initial.id)}`
    );
    await preview.locator('img').first().waitFor();
    assert(
      await preview
        .locator('img')
        .first()
        .evaluate((img) => img.complete && img.naturalWidth > 0)
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/workspace-paths-${engine.name()}.png`,
    });
    // A damaged recovery record must never turn a read/reload into deleting
    // the only note or automatically creating another page.
    const protectedFile = path.join(pages, moved.path);
    const protectedBytes = await readFile(protectedFile);
    const indexBefore = await readFile(path.join(pages, '.paths.json'));
    const journal = path.join(pages, '.move.json');
    const invalid = JSON.stringify({
      version: 1,
      id: moved.id,
      from: moved.path,
      to: moved.path,
      revision: moved.revision,
    });
    let recoveryWrites = 0;
    const countRecoveryWrites = (request) => {
      if (
        request.method() === 'POST' &&
        /\/api\/workspace\/(save|page|transfer|publish|unpublish)$/.test(
          new URL(request.url()).pathname
        )
      )
        recoveryWrites++;
    };
    page.on('request', countRecoveryWrites);
    // The verifier holds the lock in a different process from the API server.
    await withWriterLock(
      pages,
      async () => {
        const rejected = await fetch(`${origin}/api/workspace/page`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: moved.path,
            revision: moved.revision,
            markdown: 'MUST NOT WRITE WHILE A PEER IS ACTIVE',
          }),
        });
        assert.equal(rejected.status, 503);
        assert.equal((await rejected.json()).code, 'WORKSPACE_BUSY');
        await page.reload();
        await page
          .locator('.cms-error')
          .filter({ hasText: '另一個程序正在更新筆記工作區' })
          .first()
          .waitFor({ timeout: 15000 });
        assert.deepEqual(await readFile(protectedFile), protectedBytes);
        assert.deepEqual(
          await readFile(path.join(pages, '.paths.json')),
          indexBefore
        );
        assert.equal(recoveryWrites, 0);
      },
      {
        name: '.workspace-writer.sqlite',
        label: '筆記工作區',
        codePrefix: 'WORKSPACE',
        busyStatus: 503,
        createRoot: false,
      }
    );
    await writeFile(journal, invalid);
    await page.reload();
    const recoveryError = page
      .locator('.cms-error')
      .filter({ hasText: '筆記移動紀錄無效' })
      .first();
    await recoveryError.waitFor({ timeout: 15000 });
    assert.deepEqual(await readFile(protectedFile), protectedBytes);
    assert.deepEqual(
      await readFile(path.join(pages, '.paths.json')),
      indexBefore
    );
    assert.equal(await readFile(journal, 'utf8'), invalid);
    assert.equal(recoveryWrites, 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await recoveryError.scrollIntoViewIfNeeded();
    assert(
      await recoveryError.evaluate(
        (element) => element.getBoundingClientRect().width <= innerWidth
      )
    );
    await page.screenshot({
      path: `agent-screenshots/note-move-recovery-${engine.name()}-390.png`,
    });
    await rm(journal);
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Updated Personal Note'
    );
    assert.equal(recoveryWrites, 0);
    assert.deepEqual(await readFile(protectedFile), protectedBytes);
    page.off('request', countRecoveryWrites);
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: workspace directories, title autosave rename, duplicates, old bookmarks, attachment transfer/preview, stable financial references and RWD passed.`
    );
    await browser.close();
    browser = null;
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/workspace-paths-failure.png',
      fullPage: true,
    });
    await writeFile(
      'agent-screenshots/workspace-paths-failure.html',
      await page.content()
    );
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
