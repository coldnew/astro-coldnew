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
  await mkdtemp(path.join(os.tmpdir(), 'notes-toc-'))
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
    const home = (await api('workspaces', { name: `Toc ${name}` })).workspace
      .id;
    const longText = Array.from({ length: 30 }, (_, i) => `段落 ${i}。`).join(
      '\n\n'
    );
    const source = `<TableOfContents   depth="2"/>\n\n## 第一章\n\n${longText}\n\n### 小節\n\nText.\n\n## 第二章\n\nEnd.\n`;
    const note = (
      await api('page', {
        frontmatter: { title: `Toc ${name}`, workspaceId: home },
        markdown: source,
      })
    ).post;
    const file = path.join(pages, note.path);
    const body = async () =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await body();
        if (check(text)) return text;
        if (i > 80) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const toc = page.locator('[data-knowledge="knowledge-toc"]');
    await toc.getByRole('link', { name: '第二章' }).waitFor();
    // depth="2" hides the H3.
    assert.equal(await toc.getByRole('link', { name: '小節' }).count(), 0);

    // Clicking scrolls to the heading instead of navigating.
    const url = page.url();
    await toc.getByRole('link', { name: '第二章' }).click();
    await page.waitForFunction(() => {
      const heading = [...document.querySelectorAll('h2')].find(
        (h) => h.textContent === '第二章'
      );
      const box = heading?.getBoundingClientRect();
      return box && box.top >= 0 && box.top < window.innerHeight;
    });
    assert.equal(page.url(), url);

    // Editing elsewhere keeps the component byte-for-byte.
    const end = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'End.' });
    await delay(800); // let the smooth scroll finish
    await end.scrollIntoViewIfNeeded();
    const box = await end.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(250);
    await page.keyboard.type(' More.');
    const saved = await until((md) => md.includes('End. More.'), 'edit saved');
    assert(saved.startsWith('<TableOfContents   depth="2"/>\n\n## 第一章'));

    // A new heading shows up in the table of contents while typing.
    await page.keyboard.press('Enter');
    await delay(200);
    await page.keyboard.type('## 第三章', { delay: 30 });
    await toc.getByRole('link', { name: '第三章' }).waitFor();

    // Insert another one with the / menu; it is written canonically.
    await page.keyboard.press('Enter');
    await delay(250);
    await page.keyboard.type('/目錄', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '依本頁標題自動產生' })
      .waitFor();
    await page.keyboard.press('Enter');
    await until(
      (md) => md.includes('## 第三章\n\n<TableOfContents />'),
      'inserted toc'
    );
    assert((await toc.count()) >= 2);

    // A command typed after text keeps the text and adds the block below.
    const end2 = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'End. More.' });
    const box2 = await end2.boundingBox();
    await page.mouse.click(box2.x + box2.width - 1, box2.y + box2.height / 2);
    await delay(250);
    await page.keyboard.type(' /目錄', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '依本頁標題自動產生' })
      .waitFor();
    await page.keyboard.press('Enter');
    await until(
      (md) => md.includes('End. More.\n\n<TableOfContents />'),
      'command after text'
    );

    // The private preview renders links to real heading ids.
    const preview = await browser.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const nav = preview.locator('nav.toc-block').first();
    await nav.waitFor();
    const hrefs = await nav
      .locator('a')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    assert.deepEqual(hrefs, ['#第一章', '#第二章', '#第三章']);
    for (const href of hrefs)
      assert.equal(
        await preview
          .locator(`[id="${decodeURIComponent(href.slice(1))}"]`)
          .count(),
        1,
        href
      );
    await preview.close();

    // Phone width: no sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    );
    await page.screenshot({ path: `agent-screenshots/toc-${name}-390.png` });

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: table of contents renders live headings, scrolls, keeps its source exactly, inserts from /, and links to preview heading ids.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/toc-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
