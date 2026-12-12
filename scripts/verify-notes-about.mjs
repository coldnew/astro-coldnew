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
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * 設定 › 關於: the notes app's build (a development build never shows as a
 * release) and each version's notes from CHANGELOG.md, built into the app.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-about-'))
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
  const served = await fetch(`${origin}/build-info.json`).then((r) => r.json());
  const changelog = await readFile('CHANGELOG.md', 'utf8');
  const released = [...changelog.matchAll(/^## (v\d+\.\d+\.\d+) — (\S+)$/gm)];
  assert(released.length > 0);
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const buildInfoRequests = [];
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/build-info.json')
        buildInfoRequests.push(r.url());
    });
    await page.goto(`${origin}/app?workspace=blog`);
    await page.locator('.cms-topbar').waitFor();
    await page.getByRole('button', { name: '設定', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('navigation', { name: '設定分類' })
      .getByRole('button', { name: '關於', exact: true })
      .click();
    await dialog.getByRole('heading', { name: '關於', exact: true }).waitFor();
    const build = dialog.locator('.notes-about-build');
    await build.waitFor();
    const text = await build.textContent();
    // The checkout this runs in is a development build: it says so.
    assert.equal(served.channel, 'development');
    assert.match(
      text,
      new RegExp(`開發版 ${served.version.replace(/\./g, '\\.')}`)
    );
    assert.match(text, /不是正式版/);
    assert(!/正式版 v/.test(text), text);
    assert.match(text, new RegExp(served.commit.slice(0, 12)));
    // Built in, not fetched.
    assert.deepEqual(buildInfoRequests, []);

    // Every released version, newest first, with its date; unreleased
    // notes open on top for a development build.
    const summaries = await dialog
      .locator('.notes-about-version > summary')
      .allTextContents();
    const versions = summaries.filter((s) => s.startsWith('v'));
    assert.deepEqual(
      versions.map((s) => s.split(' · ')[0]),
      released.map((m) => m[1])
    );
    assert.equal(versions[0].split(' · ')[1].slice(0, 10), released[0][2]);
    if (/^## Unreleased\n+###/m.test(changelog)) {
      assert.match(summaries[0], /^尚未發布/);
      assert.equal(
        await dialog
          .locator('.notes-about-version')
          .first()
          .getAttribute('open'),
        ''
      );
    }
    // A released version opens to its grouped items, inline code kept.
    const latest = dialog
      .locator('.notes-about-version')
      .filter({ has: page.locator('summary', { hasText: released[0][1] }) });
    if ((await latest.getAttribute('open')) === null)
      await latest.locator('summary').click();
    await latest.getByRole('heading', { level: 3 }).first().waitFor();
    assert((await latest.locator('li').count()) > 3);
    assert((await latest.locator('li code').count()) > 0);

    assert.deepEqual(errors, []);
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({ path: `agent-screenshots/about-${name}.png` });
    await browser.close();
    browser = null;
    console.log(
      `${name}: 關於 shows the development build and commit without fetching, and every released version's notes.`
    );
  }
} finally {
  await browser?.close();
  server?.kill();
  await rm(root, { recursive: true, force: true });
}
