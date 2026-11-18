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

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-tags-'))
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
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Layout ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: {
          title: `Layout ${name}`,
          workspaceId: home,
          custom: 'keep',
          tags: ['Astro'],
        },
        markdown: 'Some text to read.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const raw = () => readFile(file, 'utf8');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await raw();
        if (check(text)) return text;
        if (i > 80) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };

    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const text = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Some text to read.' });
    await text.waitFor();

    assert.equal(await page.locator('.cms-note-tags input:visible').count(), 0);
    const box = await text.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(200);
    await page.keyboard.press('Enter');
    await delay(300);
    await page.keyboard.type('/tag', { delay: 60 });
    await page.locator('.cms-slash-menu').filter({ hasText: '標籤' }).waitFor();
    await page.keyboard.press('Enter');
    const picker = page.getByRole('dialog', { name: '頁面標籤', exact: true });
    await picker.waitFor();
    const tags = picker.getByRole('textbox', { name: '搜尋或新增標籤' });
    await tags.fill('React');
    await tags.press('Enter');
    await until(
      (md) => /- React/.test(md) && !md.includes('/tag'),
      'slash tag saved and command removed'
    );
    await tags.fill('TypeScript');
    await tags.press('Enter');
    await until((md) => /- TypeScript/.test(md), 'second tag saved');
    await tags.fill('React');
    await tags.press('Enter');
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/tags-picker-${name}.png`,
    });
    assert.equal((await raw()).match(/- React/g)?.length, 1);
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    await page.screenshot({
      path: `agent-screenshots/tags-header-${name}.png`,
    });
    await page
      .getByRole('button', { name: '移除標籤 React', exact: true })
      .click();
    await until((md) => !/- React/.test(md), 'tag removed');
    await page.reload();
    await text.waitFor();
    await page
      .getByRole('button', { name: '編輯標籤 TypeScript', exact: true })
      .waitFor();
    const settings = page.getByRole('dialog', { name: '頁面設定' });
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await settings.getByRole('checkbox', { name: '鎖定頁面' }).check();
    await until((md) => /locked: true/.test(md), 'locked');
    await page.keyboard.press('Escape');
    assert.equal(
      await page
        .getByRole('button', { name: '移除標籤 Astro', exact: true })
        .isDisabled(),
      true
    );
    await page.getByRole('button', { name: '解除鎖定' }).click();
    await page
      .getByRole('button', { name: '移除標籤 Astro', exact: true })
      .click();
    await page
      .getByRole('button', { name: '移除標籤 TypeScript', exact: true })
      .click();
    const cleaned = await until(
      (md) => !/\ntags:/.test(md),
      'all tags removed'
    );
    assert.match(cleaned, /\ncustom: keep\n/);
    assert.match(cleaned, /Some text to read/);
    assert.equal(await page.locator('.cms-note-tag-row').count(), 0);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /tag opens picker, tags added without duplicates, saved, removed, reloaded and locked; body and custom frontmatter preserved.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/tags-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
