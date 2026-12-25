import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-versions-'))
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
        // Every save checkpoints, so versions appear without waiting.
        NOTES_HISTORY_WINDOW_MS: '0',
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
    const workspace = (await api('workspaces', { name: `Versions ${name}` }))
      .workspace.id;
    let note = (
      await api('page', {
        frontmatter: { title: 'Versioned', workspaceId: workspace },
        markdown: 'Version one.\n\nShared line.\n',
      })
    ).post;
    for (const markdown of [
      'Version two.\n\nShared line.\n',
      'Version three.\n\nShared line.\n',
    ])
      note = (
        await api('page', {
          path: note.path,
          revision: note.revision,
          frontmatter: { title: 'Versioned' },
          markdown,
        })
      ).post;
    const versions = async () =>
      (await api(`history?path=${encodeURIComponent(note.path)}`)).versions;
    assert.equal((await versions()).length, 2);

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(note.path)}`
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value === 'Versioned'
    );
    await page.getByLabel('筆記工具', { exact: true }).click();
    await page.getByRole('button', { name: '版本紀錄', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '版本紀錄' });
    const list = dialog.getByRole('navigation', { name: '版本列表' });
    await list.getByRole('button').nth(1).waitFor();
    assert.equal(await list.getByRole('button').count(), 2);
    // Oldest version: the diff shows what restoring would change.
    await list.getByRole('button').nth(1).click();
    const diff = dialog.locator('.cms-history-diff');
    await diff.locator('.removed', { hasText: 'Version one.' }).waitFor();
    await diff.locator('.added', { hasText: 'Version three.' }).waitFor();
    assert.equal(await diff.locator('.added, .removed').count(), 2);
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({ path: `agent-screenshots/versions-${name}.png` });
    await dialog.getByRole('button', { name: '還原這個版本' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page
      .locator('[data-yoopta-block-id]')
      .filter({ hasText: 'Version one.' })
      .waitFor();
    const restored = (await api(`page?path=${encodeURIComponent(note.path)}`))
      .post;
    assert.equal(restored.markdown, 'Version one.\n\nShared line.\n');
    // The text before restoring is kept, so the restore can itself be undone.
    const after = await versions();
    assert.equal(after.length, 3);
    const latest = (
      await api(
        `history/version?path=${encodeURIComponent(note.path)}&id=${encodeURIComponent(after[0].id)}`
      )
    ).version;
    assert.equal(latest.markdown, 'Version three.\n\nShared line.\n');

    // Unsaved edits block restoring until they are saved.
    const paragraph = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .first();
    await paragraph.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' Edited');
    await page.getByLabel('筆記工具', { exact: true }).click();
    await page.getByRole('button', { name: '版本紀錄', exact: true }).click();
    await dialog.waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 900 });
    for (let i = 0; ; i++) {
      const current = (await api(`page?path=${encodeURIComponent(note.path)}`))
        .post;
      if (current.markdown.includes('Edited')) break;
      if (i > 80) throw Error('edit not saved');
      await delay(100);
    }
    // The UI save checkpointed the restored text too.
    assert.equal((await versions()).length, 4);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: version list, diff, restore as new revision, pre-restore checkpoint, UI-save checkpoint and mobile passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/versions-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
