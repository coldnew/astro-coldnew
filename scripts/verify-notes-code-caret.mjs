import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, devices, firefox, webkit } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'code-caret-'))
);
let server, browser;
try {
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
        NOTES_FINANCE_AUTOSYNC: '0',
      },
      stdio: 'pipe',
      detached: true,
    }
  );
  let logs = '';
  server.stderr.on('data', (chunk) => (logs += chunk));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160 || server.exitCode !== null) throw Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const result = await response.json();
    assert(response.ok, JSON.stringify(result));
    return result;
  };
  for (const [name, engine, options] of [
    ['chromium', chromium, { viewport: { width: 1280, height: 900 } }],
    ['firefox', firefox, { viewport: { width: 1280, height: 900 } }],
    ['webkit', webkit, { viewport: { width: 1280, height: 900 } }],
    ['ipad', webkit, devices['iPad Pro 11']],
    ['ipad-landscape', webkit, devices['iPad Pro 11 landscape']],
  ]) {
    const initial = Array.from(
      { length: 80 },
      (_, index) =>
        `const sample${String(index).padStart(2, '0')} = "${'long text '.repeat(16)}";`
    ).join('\n');
    const note = (
      await api('page', {
        frontmatter: { title: `Code caret ${name}`, workspaceId: 'blog' },
        markdown: `Before code.\n\n\`\`\`javascript title="keep.js"\n${initial}\n\`\`\`\n\nAfter code.\n`,
      })
    ).post;
    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const input = page.getByRole('textbox', {
      name: '程式碼內容',
      exact: true,
    });
    await input.waitFor();
    await page
      .locator('.cms-code-canvas pre code span[style]')
      .first()
      .waitFor();
    const metrics = await input.evaluate((element) => {
      const pre = element.parentElement.querySelector('pre');
      const keys = [
        'fontSize',
        'fontFamily',
        'lineHeight',
        'letterSpacing',
        'tabSize',
        'paddingLeft',
        'paddingTop',
        'whiteSpace',
      ];
      return keys.map((key) => [
        key,
        getComputedStyle(element)[key],
        getComputedStyle(pre)[key],
      ]);
    });
    for (const [key, actual, expected] of metrics)
      assert.equal(
        actual,
        expected,
        `${name}: textarea and visible code must share ${key}`
      );
    await input.focus();
    await input.evaluate((element) => {
      element.setSelectionRange(element.value.length, element.value.length);
      element.scrollTop = element.scrollHeight;
      element.scrollLeft = element.scrollWidth;
      element.dispatchEvent(new Event('scroll'));
    });
    const beforeScroll = await input.evaluate((element) => element.scrollTop);
    await input.press('Backspace');
    await delay(200);
    let expected = initial.slice(0, -1);
    const state = () =>
      input.evaluate((element) => {
        const pre = element.parentElement.querySelector('pre');
        return {
          value: element.value,
          start: element.selectionStart,
          end: element.selectionEnd,
          top: element.scrollTop,
          left: element.scrollLeft,
          preTop: pre.scrollTop,
          preLeft: pre.scrollLeft,
          focused: document.activeElement === element,
        };
      });
    const current = await state();
    assert.equal(current.value, expected);
    assert.equal(current.start, expected.length, `${name}: Backspace caret`);
    assert(
      current.top >= beforeScroll - 30,
      `${name}: Backspace must not jump to the first line`
    );
    assert(
      Math.abs(current.top - current.preTop) < 1 &&
        Math.abs(current.left - current.preLeft) < 1,
      `${name}: highlight scroll must follow the native caret`
    );
    await input.press('ArrowLeft');
    await input.press('ArrowLeft');
    assert.equal((await state()).start, expected.length - 2);
    await input.press('Backspace');
    expected = expected.slice(0, -3) + expected.slice(-2);
    await delay(150);
    assert.equal((await state()).start, expected.length - 2);
    assert.equal(await input.inputValue(), expected);
    // Click a visible highlighted character boundary and check the native caret.
    await input.evaluate((element) => {
      element.scrollTop = 0;
      element.scrollLeft = 0;
      element.dispatchEvent(new Event('scroll'));
    });
    await page.locator('.cms-code-block').scrollIntoViewIfNeeded();
    const point = await page
      .locator('.cms-code-canvas pre code')
      .evaluate((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let remaining = 14;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (remaining <= node.textContent.length) {
            const range = document.createRange();
            range.setStart(node, remaining);
            range.collapse(true);
            const rect = range.getBoundingClientRect();
            return { x: rect.left + 0.1, y: rect.top + rect.height / 2 };
          }
          remaining -= node.textContent.length;
        }
        throw Error('No visible code position');
      });
    if (options.hasTouch) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    assert.equal(
      (await state()).start,
      14,
      `${name}: clicking highlighted text must place the caret at that character`
    );
    await input.press('ArrowRight');
    assert.equal((await state()).start, 15);
    await input.press('Backspace');
    expected = expected.slice(0, 14) + expected.slice(15);
    await delay(150);
    assert.equal((await state()).start, 14);
    assert.equal(await input.inputValue(), expected);
    await input.press('ArrowDown');
    assert.equal(
      (await state()).start,
      expected.indexOf('\n') + 1 + 14,
      `${name}: moving down keeps the visible column`
    );
    await input.press('ArrowUp');
    assert.equal((await state()).start, 14);
    await input.evaluate((element) =>
      element.setSelectionRange(18, 24, 'backward')
    );
    await input.press('Backspace');
    expected = expected.slice(0, 18) + expected.slice(24);
    await delay(150);
    assert.equal(
      (await state()).start,
      18,
      `${name}: deleting a backward selection keeps its start`
    );
    assert.equal(await input.inputValue(), expected);
    await page.getByRole('button', { name: '程式碼自動換行' }).click();
    await input.focus();
    assert.equal(
      (await state()).start,
      18,
      `${name}: wrapping must preserve selection`
    );
    await input.evaluate((element) => element.setSelectionRange(0, 0));
    await input.press('Tab');
    assert.equal((await state()).start, 2);
    await input.press('Shift+Tab');
    assert.equal((await state()).start, 0);
    assert.equal(await input.inputValue(), expected);
    await delay(1000);
    await page.reload();
    await input.waitFor();
    assert.equal(
      await input.inputValue(),
      expected,
      `${name}: edited code survives reload`
    );
    assert.equal(
      await page.locator('.cms-code-filename').textContent(),
      'keep.js'
    );
    if (name === 'chromium') {
      const beforeIme = await input.inputValue();
      await input.focus();
      await input.evaluate((element) =>
        element.setSelectionRange(element.value.length, element.value.length)
      );
      const cdp = await context.newCDPSession(page);
      await cdp.send('Input.imeSetComposition', {
        text: '中',
        selectionStart: 1,
        selectionEnd: 1,
      });
      assert.equal(await input.inputValue(), `${beforeIme}中`);
      await cdp.send('Input.imeSetComposition', {
        text: '中文',
        selectionStart: 2,
        selectionEnd: 2,
      });
      assert.equal(await input.inputValue(), `${beforeIme}中文`);
      await cdp.send('Input.insertText', { text: '中文' });
      assert.equal(await input.inputValue(), `${beforeIme}中文`);
      await delay(1300);
      await page.reload();
      await input.waitFor();
      assert.equal(
        await input.inputValue(),
        `${beforeIme}中文`,
        'Chinese IME commit survives the code block save and reload'
      );
    }
    assert.deepEqual(errors, []);
    // A code block at the end of a scrolled page: editing must not scroll
    // the page (resizing the textarea briefly shortened the document).
    const tail = (
      await api('page', {
        frontmatter: { title: `Code scroll ${name}`, workspaceId: 'blog' },
        markdown: `${Array.from(
          { length: 40 },
          (_, index) => `Paragraph ${index} keeps the page long.`
        ).join('\n\n')}\n\n\`\`\`javascript\n${Array.from(
          { length: 30 },
          (_, index) => `const value${index} = ${index};`
        ).join('\n')}\n\`\`\`\n`,
      })
    ).post;
    const endPage = await context.newPage();
    const endErrors = [];
    endPage.on('pageerror', (error) => endErrors.push(error.message));
    const endInput = endPage.getByRole('textbox', {
      name: '程式碼內容',
      exact: true,
    });
    await endPage.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(tail.path)}`
    );
    await endInput.waitFor();
    await endPage
      .locator('.cms-code-canvas pre code span[style]')
      .first()
      .waitFor();
    await endInput.focus();
    await endInput.evaluate((element) => {
      const caret = element.value.split('\n').slice(0, 20).join('\n').length;
      element.setSelectionRange(caret, caret);
    });
    await endPage.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight)
    );
    const codeTop = () =>
      endInput.evaluate((element) => element.getBoundingClientRect().top);
    await endPage.waitForFunction(
      (height) => window.scrollY + innerHeight >= height - 2,
      await endPage.evaluate(() => document.documentElement.scrollHeight)
    );
    const topBefore = await codeTop();
    for (let index = 0; index < 3; index++) {
      await endInput.press('Backspace');
      // The textarea resizes in a layout effect after the edit renders.
      await endPage.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))
          )
      );
      assert(
        Math.abs((await codeTop()) - topBefore) < 2,
        `${name}: Backspace near the page end must not scroll the page (${topBefore} -> ${await codeTop()})`
      );
    }
    assert.deepEqual(endErrors, []);
    await endPage.close();
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: overlay metrics, Backspace, arrow/click caret, scroll, wrapping, indentation and persisted code and page scroll while editing passed.`
    );
  }
} finally {
  await browser?.close();
  if (server?.pid) {
    process.kill(-server.pid, 'SIGTERM');
    await delay(200);
  }
  await rm(root, { recursive: true, force: true });
}
