import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-page-links-'))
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
    const workspace = (await api('workspaces', { name: `Links ${name}` }))
      .workspace.id;
    const create = async (title, markdown) =>
      (
        await api('page', {
          frontmatter: { title, workspaceId: workspace },
          markdown,
        })
      ).post;
    const target = await create('Rust 筆記', 'Target body.\n');
    const advanced = await create('Rust 進階', 'Advanced body.\n');
    const source = await create('Source page', 'Intro text.\n');
    const citer = await create(
      'Citer page',
      `${Array.from({ length: 30 }, (_, i) => `Filler ${i + 1}.`).join('\n\n')}\n\n這段引用 [Rust 筆記](page:${target.id}) 的所有權。\n\n\`\`\`md\n[ignored](page:${target.id})\n\`\`\`\n`
    );
    const read = async (id) =>
      (await api('pages')).posts.find((post) => post.id === id);
    const until = async (id, predicate) => {
      for (let i = 0; ; i++) {
        const post = await read(id);
        if (predicate(post)) return post;
        if (i > 80) throw Error(`Save not observed: ${post.markdown}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const menu = page.getByRole('listbox', { name: '連結到頁面' });
    const showing = (title) =>
      page.waitForFunction(
        (value) =>
          document.querySelector('[aria-label="筆記標題"]')?.value === value,
        title
      );

    await page.goto(
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(source.path)}`
    );
    await showing('Source page');
    const paragraph = page.locator('[data-yoopta-block-id]').filter({
      hasText: 'Intro text.',
    });
    const end = await paragraph
      .locator('[data-slate-string]')
      .last()
      .boundingBox();
    await page.mouse.click(end.x + end.width - 1, end.y + end.height / 2);
    // Slate adopts the DOM caret after its throttled selectionchange.
    await delay(300);
    const blocks = await page.locator('[data-yoopta-block-id]').count();

    // Type [[ mid-sentence, filter, choose with the keyboard.
    await page.keyboard.type(' 見 [[');
    await menu.waitFor();
    await page.keyboard.type('rust 筆');
    // Title matches only; this workspace's page first, others labelled.
    await page.waitForFunction(() => {
      const options = [
        ...document.querySelectorAll('[aria-label="連結到頁面"] [role=option]'),
      ];
      return (
        options.length > 0 &&
        options.every((option) => option.textContent.includes('Rust 筆記'))
      );
    });
    assert.equal(
      await menu.getByRole('option').first().locator('strong').textContent(),
      'Rust 筆記'
    );
    assert.equal(
      (
        await menu.getByRole('option').first().locator('small').textContent()
      ).trim(),
      ''
    );
    await page.keyboard.press('Enter');
    await menu.waitFor({ state: 'detached' });
    await page.keyboard.type('之後。');
    let saved = await until(source.id, (post) =>
      post.markdown.includes('之後')
    );
    assert.equal(
      saved.markdown.trim(),
      `Intro text. 見 [Rust 筆記](page:${target.id}) 之後。`
    );
    assert.equal(await page.locator('[data-yoopta-block-id]').count(), blocks);

    // Escape keeps the typed brackets; typing on does not reopen the picker.
    await page.keyboard.type(' [[abc');
    await menu.waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });
    await page.keyboard.type('d');
    await delay(200);
    assert.equal(await menu.count(), 0);
    // Literal brackets are kept, escaped by the MDX serializer.
    saved = await until(source.id, (post) =>
      post.markdown.includes('\\[\\[abcd')
    );

    // Full-width IME brackets open it too; mouse selection inserts in place.
    await page.keyboard.insertText(' 【【');
    await menu.waitFor();
    await page.keyboard.insertText('進階');
    // Other workspaces' pages may match too; pick this workspace's page.
    await menu.getByRole('option', { name: 'Rust 進階', exact: true }).click();
    await menu.waitFor({ state: 'detached' });
    saved = await until(source.id, (post) =>
      post.markdown.includes(`(page:${advanced.id})`)
    );
    assert(!saved.markdown.includes('【【'));
    assert(
      saved.markdown.includes(`\\[\\[abcd [Rust 進階](page:${advanced.id})`),
      saved.markdown
    );
    await delay(1200);

    // Source mode completes [[ the same way; code fences stay literal.
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    const sourceEditor = page.getByRole('textbox', { name: 'MDX 原始碼' });
    await sourceEditor.click();
    await delay(200);
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End'
    );
    await page.keyboard.type('\n\n參見 [[進階');
    const completion = page.locator('.cm-tooltip-autocomplete');
    await completion.getByText('Rust 進階').first().waitFor();
    await completion.getByRole('option', { selected: true }).waitFor();
    // CodeMirror ignores Enter for 75ms after the list updates, and a slow
    // machine can still be answering the last keystroke: wait until the list
    // has stayed the same for 300ms.
    await page.waitForFunction(
      () =>
        new Promise((resolve) => {
          const html = () =>
            document.querySelector('.cm-tooltip-autocomplete')?.innerHTML;
          const before = html();
          setTimeout(
            () => resolve(before !== undefined && before === html()),
            300
          );
        })
    );
    await page.keyboard.press('Enter');
    const sourceLink = `參見 [Rust 進階](page:${advanced.id})`;
    saved = await until(source.id, (post) =>
      post.markdown.includes(sourceLink)
    );
    assert(!saved.markdown.includes(`${sourceLink}]]`), saved.markdown);
    await page.keyboard.type('\n\n```text\n[[Rust');
    await delay(400);
    assert.equal(await completion.count(), 0, 'no page links inside code');
    await page.keyboard.press('Escape');
    await page.keyboard.type('\n```\n');
    await until(source.id, (post) => post.markdown.includes('[[Rust\n```'));
    await delay(1200);

    // Backlinks: two pages, with the citing paragraph; code is not counted.
    await page.goto(
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(target.path)}`
    );
    await showing('Rust 筆記');
    const section = page.getByRole('region', { name: '反向連結' });
    await section.getByText('2 個反向連結，來自 2 頁').click();
    await section.getByText('這段引用 Rust 筆記 的所有權。').waitFor();
    assert.equal(await section.getByRole('button').count(), 2);
    const mobileCheck = async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      );
      await section.scrollIntoViewIfNeeded();
      await mkdir('agent-screenshots', { recursive: true });
      await page.screenshot({
        path: `agent-screenshots/page-links-backlinks-${name}-390.png`,
      });
      await page.setViewportSize({ width: 1440, height: 900 });
    };
    await mobileCheck();
    // Backlinks sit close below short pages on phones too.
    await page.setViewportSize({ width: 390, height: 844 });
    const gap = await page.evaluate(
      () =>
        document.querySelector('.cms-backlinks').getBoundingClientRect().top -
        [...document.querySelectorAll('[data-yoopta-block-id]')]
          .at(-1)
          .getBoundingClientRect().bottom
    );
    assert(gap < 320, `backlinks gap ${gap}px`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await section
      .getByRole('button', { name: /開啟 Citer page 的引用/ })
      .click();
    await showing('Citer page');
    const hit = page.locator('.cms-search-hit');
    await hit.waitFor();
    assert((await hit.textContent()).includes('這段引用'));
    assert(await page.evaluate(() => window.scrollY > 200));

    // A page with no backlinks shows nothing.
    await page.goto(
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(citer.path)}`
    );
    await showing('Citer page');
    await delay(500);
    assert.equal(await section.count(), 0);

    assert.equal((await read(target.id)).revision, target.revision);
    assert.equal((await read(citer.id)).revision, citer.revision);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: [[ picker filter/keyboard/mouse/IME/Escape, inline insertion, source-mode completion without caret resets, AST backlinks with context, jump to citation and mobile passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/page-links-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
