import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { appErrors } from '../lib/page-errors.mjs';
import { withPublicationLock } from '../publish/publication-lock.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-publication-recovery-'))
);
const pages = path.join(root, 'pages');
const publications = path.join(root, 'publications');
const manifest = path.join(publications, 'manifest.json');
let server, browser;
const locked = new Set();
const stop = async () => {
  if (!server || server.exitCode !== null) return;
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
          PUBLICATION_DIR: publications,
          NOTES_HOST: '127.0.0.1',
          NOTES_PORT: String(port),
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
    for (let attempt = 0; ; attempt++) {
      try {
        if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
      } catch {}
      if (attempt > 160 || server.exitCode !== null) throw new Error(logs);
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
  await writeFile(
    path.join(pages, 'image.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>'
  );
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        frontmatter: {
          workspaceId: 'blog',
          title: `Recovery ${name}`,
          custom: { keep: null },
        },
        markdown: 'Old public body 中文🙂\n',
      })
    ).post;
    const first = (
      await api('publish', {
        path: note.path,
        revision: note.revision,
        publicationRevision: null,
        settings: { slug: `recovery-${name}` },
      })
    ).publication;
    const changed = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        markdown: 'New working body 中文🙂\n\n![image](/blog/image.svg)\n',
      })
    ).post;
    const original = await readFile(manifest, 'utf8');
    const noteBytes = await readFile(path.join(pages, changed.path), 'utf8');
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', appErrors(errors, origin));
    let writes = 0;
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        /\/api\/workspace\/(publish|unpublish)$/.test(request.url())
      )
        writes++;
    });
    const panel = page.locator('.cms-publication-panel');
    const openPanel = async () => {
      if (!(await page.locator('#note-page-settings').isVisible()))
        await page
          .getByRole('button', { name: '頁面設定', exact: true })
          .click();
      await panel.waitFor();
      if (!(await panel.evaluate((element) => element.open)))
        await panel.locator(':scope > summary').click();
      await panel
        .getByRole('button', { name: '發布更新', exact: true })
        .waitFor();
    };
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(changed.path)}`
    );
    // This verifier is a different process from the notes server. A held
    // OS lock must reject the API writer before it prepares any snapshot.
    await withPublicationLock(publications, async () => {
      await openPanel();
      const result = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith('/api/workspace/publish')
      );
      await panel
        .getByRole('button', { name: '發布更新', exact: true })
        .click();
      const busy = await result;
      assert.equal(busy.status(), 409);
      assert.equal((await busy.json()).code, 'PUBLICATION_BUSY');
      await panel
        .getByRole('alert')
        .filter({ hasText: '另一個程序正在更新公開快照' })
        .waitFor();
      assert.equal(await readFile(manifest, 'utf8'), original);
      assert.equal(
        await readFile(path.join(pages, changed.path), 'utf8'),
        noteBytes
      );
    });
    for (const [directory, code, message] of [
      [
        path.join(publications, 'snapshots'),
        'PUBLICATION_PREPARATION_FAILED',
        '本次尚未切換公開清單',
      ],
      [publications, 'PUBLICATION_WRITE_UNCONFIRMED', '切換結果尚未全部確認'],
    ]) {
      await openPanel();
      await chmod(directory, 0o500);
      locked.add(directory);
      try {
        const result = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            response.url().endsWith('/api/workspace/publish')
        );
        await panel
          .getByRole('button', { name: '發布更新', exact: true })
          .click();
        const failed = await result;
        assert.equal(failed.status(), 503);
        assert.equal((await failed.json()).code, code);
        await panel.getByRole('alert').filter({ hasText: message }).waitFor();
        assert.equal(await readFile(manifest, 'utf8'), original);
        assert.equal(
          await readFile(path.join(pages, changed.path), 'utf8'),
          noteBytes
        );
        await page.setViewportSize({ width: 390, height: 844 });
        const alert = panel.getByRole('alert');
        await alert.scrollIntoViewIfNeeded();
        assert(
          await alert.evaluate(
            (element) => element.getBoundingClientRect().width <= innerWidth
          )
        );
        await mkdir('agent-screenshots', { recursive: true });
        await page.screenshot({
          path: `agent-screenshots/publication-recovery-${name}-${code}-390.png`,
        });
      } finally {
        await chmod(directory, 0o700);
        locked.delete(directory);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.reload();
    }
    assert.equal(writes, 3);
    await stop();
    await start();
    await page.reload();
    await openPanel();
    await delay(1100);
    assert.equal(writes, 3, 'restart and reload must not replay publication');
    assert.equal(await readFile(manifest, 'utf8'), original);
    assert.match(
      await panel
        .getByRole('link', { name: '預覽固定公開快照' })
        .getAttribute('href'),
      new RegExp(first.snapshot)
    );
    const result = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/api/workspace/publish')
    );
    await panel.getByRole('button', { name: '發布更新', exact: true }).click();
    const success = await result;
    assert.equal(success.status(), 200);
    const selected = (await success.json()).publication;
    assert.notEqual(selected.snapshot, first.snapshot);
    assert.equal(selected.url, first.url);
    const snapshot = JSON.parse(
      await readFile(
        path.join(publications, 'snapshots', `${selected.snapshot}.json`),
        'utf8'
      )
    );
    assert.equal(snapshot.markdown, changed.markdown);
    assert.equal(snapshot.noteRevision, changed.revision);
    assert.equal(
      await readFile(path.join(pages, changed.path), 'utf8'),
      noteBytes
    );
    await page.waitForFunction(
      (hash) =>
        document
          .querySelector('.cms-publication-panel a[href*="snapshot="]')
          ?.getAttribute('href')
          ?.includes(hash),
      selected.snapshot
    );
    assert.equal(writes, 4);
    // Withdrawal uses the same atomic manifest boundary and does not touch the note.
    await chmod(publications, 0o500);
    locked.add(publications);
    try {
      const result = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith('/api/workspace/unpublish')
      );
      await panel
        .getByRole('button', { name: '從網站撤下', exact: true })
        .click();
      const failed = await result;
      assert.equal(failed.status(), 503);
      assert.equal((await failed.json()).code, 'PUBLICATION_WRITE_UNCONFIRMED');
      await panel
        .getByRole('alert')
        .filter({ hasText: '撤下本機公開快照' })
        .waitFor();
      assert.equal(
        JSON.parse(await readFile(manifest, 'utf8')).entries[note.id].snapshot,
        selected.snapshot
      );
    } finally {
      await chmod(publications, 0o700);
      locked.delete(publications);
    }
    await page.reload();
    await openPanel();
    const withdrawn = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/api/workspace/unpublish')
    );
    await panel
      .getByRole('button', { name: '從網站撤下', exact: true })
      .click();
    assert.equal((await withdrawn).status(), 200);
    const final = JSON.parse(await readFile(manifest, 'utf8'));
    assert.equal(final.entries[note.id], undefined);
    assert.equal(final.withdrawn[note.id].snapshot, selected.snapshot);
    assert.equal(
      await readFile(path.join(pages, changed.path), 'utf8'),
      noteBytes
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: actual snapshot/manifest disk failure, actionable 390px errors, restart without replay, explicit publish/withdraw and immutable source passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/publication-recovery-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await stop();
  for (const directory of locked) await chmod(directory, 0o700);
  await rm(root, { recursive: true, force: true });
}
