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

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-daily-'))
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
  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const today = dayOf(0);
  const tomorrow = dayOf(1);
  const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Daily ${name}` })).workspace
      .id;
    const other = (
      await api('page', {
        frontmatter: { title: `Other ${name}`, workspaceId: home },
        markdown: 'Elsewhere.\n',
      })
    ).post;
    await api('page', {
      frontmatter: {
        title: `日記範本 ${name}`,
        workspaceId: home,
        template: true,
        dailyTemplate: true,
      },
      markdown: '## <TemplateValue name="weekday" />\n\n- [ ] 今天要做\n',
    });

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(other.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    const title = () =>
      page.evaluate(
        () => document.querySelector('[aria-label="筆記標題"]')?.value
      );

    // 今天 opens today's note, created from the daily template.
    await page.getByRole('button', { name: '今天', exact: true }).click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      today
    );
    await page
      .locator('[data-slate-string]', { hasText: '今天要做' })
      .waitFor();
    const daily = () =>
      api('pages').then((data) =>
        data.posts.filter((p) => p.workspaceId === home && p.frontmatter?.daily)
      );
    assert.equal((await daily()).length, 1);
    await page.locator('.cms-tree-page', { hasText: '每日筆記' }).waitFor();

    // ⌘⇧D from another page opens the same note; nothing is duplicated.
    await page.locator('.cms-tree-page', { hasText: `Other ${name}` }).click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `Other ${name}`
    );
    await page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .first()
      .click();
    await page.keyboard.press(`${MOD}+Shift+d`);
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      today
    );
    assert.equal((await daily()).length, 1);

    // The calendar sits behind 今天's date button, not in the sidebar; it
    // marks days with notes, and clicking a day opens or creates it.
    const picker = page.getByRole('group', { name: '每日筆記日曆' });
    const openPicker = async () => {
      await page.locator('.cms-side-row').hover();
      await page.getByLabel('選擇每日筆記日期').click();
    };
    assert.equal(await picker.isVisible(), false);
    await openPicker();
    const calendar = picker;
    await calendar
      .getByRole('button', { name: `${today}（有筆記）` })
      .waitFor();
    if (tomorrow.slice(0, 7) !== today.slice(0, 7))
      await calendar.getByRole('button', { name: '下個月' }).click();
    await calendar.getByRole('button', { name: tomorrow, exact: true }).click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      tomorrow
    );
    // Picking a day closes the picker; reopening shows the new note.
    assert.equal(await picker.isVisible(), false);
    await openPicker();
    await calendar
      .getByRole('button', { name: `${tomorrow}（有筆記）` })
      .waitFor();
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    const notes = await daily();
    assert.equal(notes.length, 2);
    assert.equal(new Set(notes.map((p) => p.parentId)).size, 1);
    const raw = await readFile(
      path.join(pages, notes.find((p) => p.title === tomorrow).path),
      'utf8'
    );
    assert.match(raw, new RegExp(`daily: '?${tomorrow}'?`));
    assert.match(raw, /## 週[日一二三四五六]/);
    assert.equal(await title(), tomorrow);

    assert.deepEqual(errors, []);
    await page.screenshot({ path: `agent-screenshots/daily-${name}.png` });
    await browser.close();
    browser = null;
    console.log(
      `${name}: 今天 button and ⌘⇧D open one daily note from the template, calendar marks days and creates tomorrow under the same parent passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/daily-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
