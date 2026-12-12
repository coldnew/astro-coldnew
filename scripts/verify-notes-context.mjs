import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-context-'));
let server, browser;
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_PORT: String(port),
        NOTES_HOST: '127.0.0.1',
      },
      stdio: 'pipe',
    }
  );
  let logs = '';
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  const response = await fetch(`${origin}/api/workspace/page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: 'context.mdx',
      frontmatter: { title: 'Context fixture', workspaceId: 'personal' },
      markdown:
        'Target paragraph.\n\nA [context link](https://example.com).\n\n```js\nconst value = 1;\n```\n',
    }),
  });
  assert(response.ok);
  const initial = (await response.json()).post;
  for (const [name, engine] of Object.entries({ chromium, firefox })) {
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/app?workspace=personal&path=context.mdx`);
    await page.locator('[data-element-type="paragraph"]').first().waitFor();
    await page.evaluate(() => {
      window.contextEvents = [];
      window.addEventListener(
        'contextmenu',
        (event) => {
          setTimeout(
            () =>
              window.contextEvents.push({
                prevented: event.defaultPrevented,
                shift: event.shiftKey,
              }),
            0
          );
        },
        true
      );
    });
    const check = async (locator, label, options = {}) => {
      await locator.click({ button: 'right', ...options });
      await page.getByRole('menu', { name: label, exact: true }).waitFor();
      await page.waitForFunction(
        () => window.contextEvents.at(-1)?.prevented === true
      );
    };
    const paragraph = page.locator('[data-element-type="paragraph"]').first();
    // A child stopping bubbling must not restore the browser menu.
    await paragraph.evaluate((element) =>
      element.addEventListener('contextmenu', (event) =>
        event.stopPropagation()
      )
    );
    await check(paragraph, '區塊操作');
    await page.keyboard.press('Escape');
    await check(
      page.getByRole('link', { name: 'context link', exact: true }),
      '連結操作'
    );
    assert(
      await page
        .getByRole('menuitem', { name: '複製連結網址', exact: true })
        .isVisible()
    );
    await page.keyboard.press('Escape');
    await check(
      page.getByRole('button', { name: '複製程式碼', exact: true }),
      '區塊操作'
    );
    await page.keyboard.press('Escape');
    await check(page.locator('.cms-note-title'), '文字操作');
    await page.keyboard.press('Escape');
    await check(
      page.getByRole('textbox', { name: '程式碼內容', exact: true }),
      '文字操作'
    );
    await page.keyboard.press('Escape');
    await check(page.locator('[data-page-path="context.mdx"]'), '工作區操作');
    assert(
      await page
        .getByRole('menuitem', { name: '開啟這個頁面', exact: true })
        .isVisible()
    );
    await page.keyboard.press('Escape');
    await check(page.locator('.cms-main'), '工作區操作', {
      position: { x: 5, y: 90 },
    });
    await page.keyboard.press('End');
    assert.equal(
      await page.evaluate(() => document.activeElement.textContent),
      '設定'
    );
    await page.keyboard.press('Escape');
    // Controlled inputs continue to receive native input events and undo.
    const search = page.getByRole('textbox', {
      name: 'Search posts',
      exact: true,
    });
    await search.fill('needle');
    await check(search, '文字操作', { position: { x: 8, y: 12 } });
    await page.getByRole('menuitem', { name: '全選', exact: true }).click();
    await check(search, '文字操作', { position: { x: 8, y: 12 } });
    await page
      .getByRole('menuitem', { name: '刪除選取文字', exact: true })
      .click();
    assert.equal(await search.inputValue(), '');
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Search posts"]').value ===
        'needle',
      undefined,
      { timeout: 3000 }
    );
    await search.fill('');
    await search.press('Shift+F10');
    await page.getByRole('menu', { name: '文字操作', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    // Menus inside a modal must be in its top layer rather than behind it.
    await page
      .getByRole('button', { name: '設定', exact: true })
      .first()
      .click();
    // Settings open at 偏好設定; AI has its own page.
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'AI', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'AI', exact: true });
    await dialog.waitFor();
    // A text field of the AI settings form (the model ID field).
    await check(page.getByLabel('Agent 主模型', { exact: true }), '文字操作');
    assert(await dialog.getByRole('menu', { name: '文字操作' }).isVisible());
    await page.keyboard.press('Escape');
    assert(await dialog.isVisible());
    await page.getByRole('button', { name: '關閉設定', exact: true }).click();
    if (name === 'firefox') {
      const before = await page.evaluate(() => window.contextEvents.length);
      await paragraph.click({ button: 'right', modifiers: ['Shift'] });
      await delay(200);
      assert.equal(
        await page.evaluate(() => window.contextEvents.length),
        before,
        'Firefox Shift-right-click bypasses contextmenu events'
      );
      assert.equal(await page.getByRole('menu').count(), 0);
      await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await check(page.locator('.cms-main'), '工作區操作', {
      position: { x: 370, y: 700 },
    });
    const rect = await page
      .getByRole('menu', { name: '工作區操作' })
      .boundingBox();
    assert(
      rect.x >= 0 && rect.x + rect.width <= 390 && rect.y + rect.height <= 844
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/context-${name}-mobile.png`,
    });
    await page.keyboard.press('Escape');
    const note = (
      await (
        await fetch(`${origin}/api/workspace/page?path=context.mdx`)
      ).json()
    ).post;
    assert.equal(
      note.revision,
      initial.revision,
      'Context actions must not rewrite the note'
    );
    assert.deepEqual(errors, []);
    console.log(
      `${name}: paragraph, stopped bubbling, link, title, code input, sidebar, blank space, input undo, modal, keyboard and mobile context menus passed.`
    );
    await browser.close();
    browser = null;
  }
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
