import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createPublicationStore } from '../publish/publication-store.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-authorship-'))
);
let server, browser;
try {
  const pages = path.join(root, 'pages');
  const publicationRoot = path.join(root, 'publications');
  await mkdir(pages);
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
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: publicationRoot,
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
    if (attempt > 160) throw new Error(logs);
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
  const publications = createPublicationStore(publicationRoot, {
    notesRoot: pages,
  });
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    let note = (
      await api('page', {
        frontmatter: {
          title: `Authorship ${engine.name()}`,
          workspaceId: 'blog',
          notByAi: { version: 99, opaque: 'keep' },
          custom: { keep: ['中文', '🙂'] },
          customNull: null,
          customEmpty: '',
        },
        preserveEmptyFields: ['customNull', 'customEmpty'],
        markdown: '# Author body\n\n<Unknown value={{ keep: "中文🙂" }} />\n',
      })
    ).post;
    const originalBody = note.markdown;
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    if (!process.env.CI) page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const read = async () => (await api(`page?id=${note.id}`)).post;
    const waitSaved = async (condition) => {
      for (let attempt = 0; attempt < 120; attempt++) {
        const current = await read();
        if (condition(current)) {
          await page.locator('.cms-save-status[data-state="saved"]').waitFor();
          note = current;
          return;
        }
        await delay(100);
      }
      throw new Error('Authorship save did not settle');
    };
    const open = async () => {
      await page.goto(
        `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
      );
      await page.getByLabel('筆記標題', { exact: true }).waitFor();
      await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    };
    const checkbox = page.getByRole('checkbox', {
      name: '本文符合 Not By AI 人工作品規則',
      exact: true,
    });
    const panel = page.locator('.cms-publication-panel');
    const declaration = page.getByRole('region', { name: '人工作品宣告版本' });
    const showPublication = async () => {
      if (!(await panel.evaluate((element) => element.open)))
        await panel.locator('> summary').click();
      const settings = panel.locator('.cms-publication-settings');
      if (
        (await settings.count()) > 0 &&
        !(await settings.evaluate((element) => element.open))
      )
        await settings.locator('> summary').click();
    };
    const publish = async () => {
      await showPublication();
      const before = (await publications.active()).find(
        (entry) => entry.pageId === note.id
      )?.snapshot;
      await panel
        .getByRole('button', {
          name: before
            ? /發布更新|更新 Blog 發布版本/
            : /發布到網站|建立 Blog 發布版本/,
          exact: true,
        })
        .click();
      for (let attempt = 0; attempt < 120; attempt++) {
        const current = (await publications.active()).find(
          (entry) => entry.pageId === note.id
        );
        if (current && current.snapshot !== before) return current;
        await delay(100);
      }
      throw new Error(await panel.innerText());
    };
    await open();
    assert.equal(await checkbox.isChecked(), false);
    await page
      .getByText('此文件使用尚未支援的宣告格式', { exact: false })
      .waitFor();
    await page
      .getByLabel('筆記標題', { exact: true })
      .fill(`Edited ${engine.name()}`);
    await waitSaved((current) =>
      current.frontmatter.title.startsWith('Edited')
    );
    assert.deepEqual(note.frontmatter.notByAi, { version: 99, opaque: 'keep' });
    await showPublication();
    await page
      .getByLabel('Blog slug', { exact: true })
      .fill(`authorship-${engine.name()}`);
    const first = await publish();
    // Unknown formats are preserved but never read as a declaration.
    assert.equal(first.data.metadata.notByAi, false);
    await checkbox.focus();
    await page.keyboard.press('Space');
    // Declared is the default: re-checking removes the field instead of writing it.
    await waitSaved((current) => current.frontmatter.notByAi === undefined);
    assert.equal(note.markdown, originalBody);
    assert.equal(
      (await publications.active()).find((entry) => entry.pageId === note.id)
        .snapshot,
      first.snapshot
    );
    await declaration
      .getByText('私人工作版本：已由作者確認。', { exact: false })
      .waitFor();
    await declaration
      .getByText('目前公開快照：未啟用宣告', { exact: false })
      .waitFor();
    const second = await publish();
    assert.equal(second.data.metadata.notByAi, undefined);
    assert.equal(second.url, first.url);
    await declaration
      .getByText('目前公開快照：含人工作品宣告', { exact: false })
      .waitFor();
    await checkbox.uncheck();
    await waitSaved((current) => current.frontmatter.notByAi === false);
    assert.deepEqual(note.frontmatter.custom, { keep: ['中文', '🙂'] });
    assert.equal(note.frontmatter.customNull, null);
    assert.equal(note.frontmatter.customEmpty, '');
    assert.equal(note.markdown, originalBody);
    assert.equal(
      (await publications.active()).find((entry) => entry.pageId === note.id)
        .snapshot,
      second.snapshot
    );
    await open();
    assert.equal(await checkbox.isChecked(), false);
    await showPublication();
    await declaration
      .getByText('目前公開快照：含人工作品宣告', { exact: false })
      .waitFor();
    const third = await publish();
    assert.equal(third.data.metadata.notByAi, false);
    assert.equal(third.url, first.url);
    assert.equal(
      (await publications.snapshot(second)).metadata.notByAi,
      undefined
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark' });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    assert(
      await checkbox
        .locator('..')
        .evaluate((element) => element.getBoundingClientRect().height >= 44)
    );
    await mkdir('agent-screenshots', { recursive: true });
    await checkbox.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `agent-screenshots/authorship-${engine.name()}-390-dark.png`,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: { locked: true },
      })
    ).post;
    await open();
    assert(await checkbox.isDisabled());
    note = (
      await api('page', {
        path: note.path,
        revision: note.revision,
        frontmatter: { locked: null },
      })
    ).post;
    note = (await api('trash', note)).post;
    await open();
    assert(await checkbox.isDisabled());
    assert.equal((await read()).markdown, originalBody);
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: default declaration with keyboard opt-out, opaque metadata preservation, private saves isolated from snapshots, explicit publication and removal, reload, stable URLs, locked/trash guards and 390px layout passed.`
    );
    await browser.close();
    browser = undefined;
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exited;
  }
  await rm(root, { recursive: true, force: true });
}
