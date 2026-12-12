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
import { chromium, devices, firefox, webkit } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';
import { appErrors } from './lib/page-errors.mjs';
import { untilSteady } from './lib/steady.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-emoji-'))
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
  const BROWSERS = (
    process.env.TEST_BROWSER ?? 'chromium,firefox,webkit,ipad,ipad-landscape'
  ).split(',');
  for (const [name, engine, options] of [
    ['chromium', chromium, { viewport: { width: 1280, height: 900 } }],
    ['firefox', firefox, { viewport: { width: 1280, height: 900 } }],
    ['webkit', webkit, { viewport: { width: 1280, height: 900 } }],
    ['ipad', webkit, devices['iPad Pro 11']],
    ['ipad-landscape', webkit, devices['iPad Pro 11 landscape']],
  ].filter(([name]) => BROWSERS.includes(name))) {
    const home = (await api('workspaces', { name: `Emoji ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Emoji ${name}`, workspaceId: home },
        markdown: 'Start here.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const body = async () =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label = 'markdown') => {
      for (let i = 0; ; i++) {
        const text = await body();
        if (check(text)) return text;
        if (i > 80) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage(options);
    const errors = [];
    page.on('pageerror', appErrors(errors, origin));
    const pendingApi = new Set();
    page.on('request', (request) => {
      if (
        request.url().startsWith(`${origin}/api/workspace/`) &&
        ['fetch', 'xhr'].includes(request.resourceType())
      )
        pendingApi.add(request);
    });
    page.on('requestfinished', (request) => pendingApi.delete(request));
    page.on('requestfailed', (request) => pendingApi.delete(request));
    const settleApi = async () => {
      for (let i = 0; i < 100; i++) {
        if (!pendingApi.size) {
          await delay(200);
          if (!pendingApi.size) return;
        }
        await delay(100);
      }
      throw Error(
        `Unfinished fixture requests: ${[...pendingApi].map((request) => request.url()).join(', ')}`
      );
    };
    const dataRequests = [];
    page.on('request', (request) => {
      if (/compact|github/.test(request.url()))
        dataRequests.push(request.url());
    });
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Start here.' });
    await leaf.waitFor();
    assert.deepEqual(dataRequests, [], 'emoji data loads on first use only');
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(200);
    const picker = page.getByRole('listbox', { name: 'Emoji' });

    // Shortcode search; Enter replaces ":tada" with the emoji.
    await page.keyboard.type(' 好棒 :tada', { delay: 40 });
    await picker
      .getByRole('option', { name: /:tada:/ })
      .first()
      .waitFor();
    assert(dataRequests.length > 0);
    assert.match(await picker.getByRole('option').first().textContent(), /🎉/);
    await page.keyboard.press('Enter');
    await until((md) => md.includes('好棒 🎉'));
    assert(!(await body()).includes(':tada'));

    // Chinese names, committed by an input method.
    await page.keyboard.type(' :', { delay: 40 });
    if (name === 'chromium') {
      // A real IME composition, committed like Zhuyin/Pinyin input does.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.imeSetComposition', {
        text: '火箭',
        selectionStart: 2,
        selectionEnd: 2,
      });
      await cdp.send('Input.insertText', { text: '火箭' });
    } else {
      // Firefox has no IME automation: insert, then signal the commit.
      await page.keyboard.insertText('火箭');
      await page.evaluate(() =>
        document.activeElement?.dispatchEvent(
          new CompositionEvent('compositionend', { bubbles: true, data: '' })
        )
      );
    }
    await picker.getByRole('option', { name: /火箭/ }).first().waitFor();
    // This Enter selects an emoji, after the IME's confirming key/frame.
    await delay(50);
    await page.keyboard.press('Enter');
    await until((md) => md.includes('🎉 🚀'));

    // Times, unknown names and Escape leave the text alone.
    await page.keyboard.type(' 10:30 開會', { delay: 30 });
    await delay(300);
    assert.equal(await picker.count(), 0);
    await page.keyboard.type(' :zzqq', { delay: 40 });
    await delay(400);
    assert.equal(await picker.count(), 0);
    await page.keyboard.type(' :smile', { delay: 40 });
    await picker.waitFor();
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'detached' });
    await until((md) => md.includes('10:30 開會 :zzqq :smile'));

    // IP06: candidate keys must never become paragraph, delete or shortcut
    // commands, including Safari's missing flag and end-before-Enter order.
    const freshIme = async () => {
      const fixture = (
        await api('page', {
          frontmatter: {
            title: `IME ${name} ${Date.now()}`,
            workspaceId: home,
          },
          markdown: '前文保留。\n\n定位文字。\n\n後文保留。\n',
        })
      ).post;
      // Let catalog refreshes caused by creating the fixture finish before
      // navigating; WebKit reports cancelled fetches as access-control errors.
      await settleApi();
      await page.goto(
        `${origin}/app?workspace=${home}&path=${encodeURIComponent(fixture.path)}`
      );
      const middle = page
        .locator('[data-slate-string]')
        .filter({ hasText: '定位文字。' })
        .first();
      await middle.waitFor();
      await middle.click();
      // The click's own caret update can land after ours on a slow runner;
      // put the caret at the start until it stays there.
      const atStart = () => {
        const selection = getSelection();
        return (
          selection?.isCollapsed &&
          selection.anchorOffset === 0 &&
          selection.anchorNode?.textContent === '定位文字。'
        );
      };
      for (let attempt = 0; ; attempt++) {
        await middle.evaluate((element) => {
          element.closest('[data-slate-editor]').focus();
          const node = element.firstChild;
          getSelection().setBaseAndExtent(node, 0, node, 0);
          document.dispatchEvent(new Event('selectionchange'));
        });
        try {
          await untilSteady(page, atStart, undefined, { timeout: 2000 });
          break;
        } catch (error) {
          if (attempt > 4) throw error;
        }
      }
    };
    await freshIme();
    const protectedKeys = await page.evaluate(() => {
      const target = document.activeElement;
      const read = () =>
        [
          ...document.querySelectorAll('.yoopta-editor [data-yoopta-block-id]'),
        ].map((el) => el.textContent);
      const before = read();
      target.dispatchEvent(
        new CompositionEvent('compositionstart', { bubbles: true, data: '' })
      );
      const defaults = [];
      for (const key of [
        'Enter',
        'Backspace',
        'Delete',
        '/',
        '@',
        '[',
        ':',
        '*',
        ' ',
        'Tab',
      ]) {
        const event = new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          key,
          isComposing: false,
        });
        target.dispatchEvent(event);
        defaults.push(event.defaultPrevented);
      }
      target.dispatchEvent(
        new CompositionEvent('compositionend', { bubbles: true, data: '' })
      );
      const confirm = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
        keyCode: 13,
        isComposing: false,
      });
      target.dispatchEvent(confirm);
      return {
        before,
        after: read(),
        defaults,
        confirm: confirm.defaultPrevented,
      };
    });
    assert.deepEqual(
      protectedKeys.before,
      protectedKeys.after,
      `${name}: IME keys must preserve all paragraphs`
    );
    assert(
      protectedKeys.defaults.every((value) => !value),
      `${name}: active IME keeps its native defaults`
    );
    assert.equal(
      protectedKeys.confirm,
      true,
      `${name}: end-before-Enter must not insert a line`
    );
    await delay(150);
    assert.equal(await page.locator('.cms-slash-menu').count(), 0);
    const legacy = await page.evaluate(() => {
      const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
        keyCode: 229,
      });
      document.activeElement.dispatchEvent(event);
      return document.querySelectorAll('.yoopta-editor [data-yoopta-block-id]')
        .length;
    });
    assert.equal(legacy, protectedKeys.before.length);
    await page.keyboard.press('Enter');
    await delay(150);
    assert.equal(
      await page.locator('.yoopta-editor [data-yoopta-block-id]').count(),
      legacy + 1,
      `${name}: ordinary Enter resumes after composition`
    );

    for (const committed of ['/標題', '@', '[[', ':smile', '**粗體**']) {
      await freshIme();
      if (name === 'chromium') {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.imeSetComposition', {
          text: committed,
          selectionStart: committed.length,
          selectionEnd: committed.length,
        });
        await delay(100);
        assert.equal(
          await page.locator('.cms-slash-menu').count(),
          0,
          `${name}: ${committed} must not open while composing`
        );
        await cdp.send('Input.insertText', { text: committed });
        await cdp.detach();
      } else {
        await page.evaluate(() => {
          window.__imeEnded = false;
          document.addEventListener(
            'compositionend',
            () => {
              window.__imeEnded = true;
            },
            { once: true }
          );
        });
        await page.evaluate(() =>
          document.activeElement.dispatchEvent(
            new CompositionEvent('compositionstart', {
              bubbles: true,
              data: '',
            })
          )
        );
        await page.evaluate(
          (key) =>
            document.activeElement.dispatchEvent(
              new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                key,
                isComposing: false,
              })
            ),
          committed[0]
        );
        await delay(100);
        assert.equal(
          await page.locator('.cms-slash-menu').count(),
          0,
          `${name}: ${committed} must not open while composing`
        );
        // Firefox's insertText itself emits a composition commit. Do not
        // mistake a legitimately committed menu for an in-progress buffer.
        await page.keyboard.insertText(committed);
        if (!(await page.evaluate(() => window.__imeEnded)))
          await page.evaluate(() =>
            document.activeElement.dispatchEvent(
              new CompositionEvent('compositionend', {
                bubbles: true,
                data: '',
              })
            )
          );
      }
      if (committed === '**粗體**') {
        await delay(150);
        assert.equal(await page.locator('.yoopta-editor strong').count(), 0);
        assert.match(
          await page.locator('.yoopta-editor').textContent(),
          /\*\*粗體\*\*/
        );
      } else {
        await page.locator('.cms-slash-menu').waitFor();
        if (committed === '/標題')
          assert(
            await page
              .locator('.cms-slash-menu')
              .textContent()
              .then((text) => text.includes('標題'))
          );
      }
      assert.equal(
        (
          await page
            .locator('.yoopta-editor [data-slate-string]')
            .allTextContents()
        ).join(''),
        `前文保留。${committed}定位文字。後文保留。`,
        `${name}: committed text appears once, preserving surrounding text`
      );
      assert.match(
        await page.locator('.yoopta-editor').textContent(),
        /前文保留/
      );
      assert.match(
        await page.locator('.yoopta-editor').textContent(),
        /後文保留/
      );
    }
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: emoji search, IME candidate keys/229/confirm Enter, committed slash/mention/bracket/emoji triggers and exact surrounding text passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/emoji-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
