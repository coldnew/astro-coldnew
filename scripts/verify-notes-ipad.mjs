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
import { devices, webkit } from 'playwright';
import sharp from 'sharp';
import { checkIpadKeyboard } from './ipad-keyboard-checks.mjs';
import { checkIpadSave } from './ipad-save-checks.mjs';
import { checkIpadSelection } from './ipad-selection-checks.mjs';

/**
 * The editor on an iPad (Playwright WebKit with the iPad Pro 11 profile,
 * portrait and landscape): no sideways scrolling, finger-sized controls,
 * fields that do not make Safari zoom, block controls beside the text and
 * clear of the sidebar, a long press on text left to the system while ⋮⋮
 * opens the block menu, and a / menu that fits on screen.
 * Mobile WebKit here has no on-screen keyboard, native selection or
 * scrolling gestures; those are checked on a real iPad. Temporary workspace.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-ipad-'))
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
        NOTES_FINANCE_AUTOSYNC: '0',
      },
      stdio: 'pipe',
      detached: true,
    }
  );
  let logs = '';
  server.stderr.on('data', (c) => (logs += c));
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
    const data = await response.json();
    assert(response.ok, JSON.stringify(data));
    return data;
  };

  const paragraphs = Array.from(
    { length: 12 },
    (_, i) => `第 ${i + 1} 段文字。`
  );
  const note = (
    await api('page', {
      frontmatter: { title: 'iPad 編輯', workspaceId: 'blog' },
      markdown: `第一段文字。\n\n> [!NOTE]\n> 提示內容\n\n${paragraphs.join('\n\n')}\n\n最後一段。\n`,
    })
  ).post;
  // Home-screen app (PWA): manifest, icons and Safari's tags are served.
  const manifestResponse = await fetch(`${origin}/manifest.webmanifest`);
  assert.equal(manifestResponse.status, 200);
  assert.match(
    manifestResponse.headers.get('content-type'),
    /application\/manifest\+json/
  );
  const manifest = await manifestResponse.json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/app');
  for (const icon of [
    ...manifest.icons.map((item) => item.src),
    '/apple-touch-icon.png',
  ]) {
    const response = await fetch(`${origin}${icon}`);
    assert.equal(response.status, 200, icon);
    assert.equal(response.headers.get('content-type'), 'image/png', icon);
  }
  const html = await (await fetch(`${origin}/app`)).text();
  for (const tag of [
    'rel="manifest"',
    'rel="apple-touch-icon"',
    'name="apple-mobile-web-app-capable" content="yes"',
    'name="apple-mobile-web-app-title"',
  ])
    assert(html.includes(tag), tag);

  const MIN_TARGET = 36;
  // WebKit reports a same-origin request cut off by a navigation as an
  // "access control checks" error even when the app handles the rejection;
  // those are not app errors. Anything else is.
  const appError = (errors) => (error) => {
    const aborted =
      /due to access control checks\.?$/.test(error.message) &&
      error.message.includes(`${new URL(origin).host}/api/`);
    if (!aborted) errors.push(error.message);
  };
  for (const device of ['iPad Pro 11', 'iPad Pro 11 landscape']) {
    browser = await webkit.launch();
    const context = await browser.newContext({ ...devices[device] });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', appError(errors));
    const focusedCheck = {
      keyboard: checkIpadKeyboard,
      selection: checkIpadSelection,
      save: checkIpadSave,
    }[process.env.IPAD_CHECK];
    if (focusedCheck) {
      await focusedCheck({ page, api, origin, device });
      assert.deepEqual(errors, [], `${device}: browser errors`);
      await browser.close();
      browser = null;
      continue;
    }
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    await page.locator('.cms-shell').waitFor();
    assert.equal(
      await page
        .locator('#cms-root')
        .evaluate((root) => root.classList.contains('cms-boot')),
      false
    );
    assert(
      (await page.locator('.cms-shell').boundingBox())?.width > 0,
      `${device}: app shell has no width`
    );
    const text = (value) =>
      page.locator('[data-slate-string]').filter({ hasText: value }).first();
    await text('第一段文字。').waitFor();
    await delay(500);

    // Tapping text puts the caret there and shows the block controls.
    await text('第一段文字。').tap();
    const handle = page.getByRole('button', { name: '區塊選單' });
    await handle.waitFor();
    assert.equal(
      await page.evaluate(() => getSelection().anchorNode?.textContent),
      '第一段文字。'
    );

    const report = await page.evaluate((min) => {
      const shown = (el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return (
          box.width > 0 &&
          box.height > 0 &&
          box.bottom > 0 &&
          box.top < innerHeight &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0' &&
          // WebKit gives boxes to content of closed <details>.
          !el.parentElement?.closest('details:not([open]) > :not(summary)') &&
          !el.closest('details:not([open]) > :not(summary)')
        );
      };
      const label = (el) =>
        (el.getAttribute('aria-label') || el.textContent || el.tagName)
          .trim()
          .slice(0, 24);
      const small = [
        ...document.querySelectorAll(
          'button, summary, select, a[href], [role="button"], [role="menuitem"]'
        ),
      ]
        .filter(shown)
        // Links inside the note's own text are text, not controls.
        .filter(
          (el) =>
            !el.closest(
              '[data-slate-editor] [data-slate-node="text"], [data-slate-string]'
            )
        )
        .map((el) => {
          const box = el.getBoundingClientRect();
          return [label(el), Math.round(box.width), Math.round(box.height)];
        })
        .filter(([, w, h]) => Math.min(w, h) < min);
      const zoomingFields = [
        ...document.querySelectorAll('input, select, textarea'),
      ]
        .filter(shown)
        .filter(
          (el) => !['checkbox', 'radio', 'range', 'color'].includes(el.type)
        )
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
        .map(label);
      const sidebar = document.querySelector('.cms-sidebar');
      const sidebarRight =
        sidebar && getComputedStyle(sidebar).display !== 'none'
          ? sidebar.getBoundingClientRect().right
          : 0;
      const controls = document
        .querySelector('.cms-block-floating-actions')
        ?.getBoundingClientRect();
      const title = document.querySelector('.cms-note-title');
      const first = [...document.querySelectorAll('[data-slate-string]')]
        .find((item) => item.textContent === '第一段文字。')
        ?.getBoundingClientRect();
      return {
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        titleOffset: Math.round(
          title.getBoundingClientRect().left - first.left
        ),
        overflow: document.documentElement.scrollWidth - innerWidth,
        small,
        zoomingFields,
        controlsLeft: controls ? Math.round(controls.left) : null,
        sidebarRight: Math.round(sidebarRight),
      };
    }, MIN_TARGET);
    assert.equal(report.overflow, 0, `${device}: no sideways scrolling`);
    // The note title keeps its headline size and lines up with the text.
    assert(report.titleSize >= 24, `${device}: title is ${report.titleSize}px`);
    assert(
      Math.abs(report.titleOffset) <= 2,
      `${device}: title is ${report.titleOffset}px off the text`
    );
    assert.deepEqual(
      report.small,
      [],
      `${device}: controls under ${MIN_TARGET}px`
    );
    assert.deepEqual(
      report.zoomingFields,
      [],
      `${device}: fields under 16px make Safari zoom`
    );
    assert(
      report.controlsLeft >= report.sidebarRight,
      `${device}: block controls (${report.controlsLeft}) overlap the sidebar (${report.sidebarRight})`
    );

    // A long press on text is left to the system (word selection), not our
    // menu. Mobile WebKit here has no long-press gesture, so send the
    // touch pointer events the app listens to.
    const longPress = async (locator) => {
      const box = await locator.boundingBox();
      await page.evaluate(
        ({ x, y }) => {
          const target = document.elementFromPoint(x, y);
          const init = {
            bubbles: true,
            pointerType: 'touch',
            isPrimary: true,
            clientX: x,
            clientY: y,
          };
          target.dispatchEvent(new PointerEvent('pointerdown', init));
          window.__pressTarget = target;
        },
        { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      );
      await delay(900);
      await page.evaluate(() =>
        window.__pressTarget.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerType: 'touch',
            isPrimary: true,
          })
        )
      );
    };
    const menu = page.locator('.cms-context-menu');
    await longPress(text('第一段文字。'));
    await delay(300);
    assert.equal(
      await menu.count(),
      0,
      `${device}: long press on text opened our menu`
    );
    // A long press on a non-text part of a block still opens it.
    await longPress(page.locator('.cms-callout-icon').first());
    await menu.first().waitFor();
    await page.keyboard.press('Escape');
    await menu.first().waitFor({ state: 'detached' });
    // Tapping ⋮⋮ opens the block menu.
    await text('第一段文字。').tap();
    await handle.tap();
    await menu.first().waitFor();
    // Simulate a keyboard and a panned visual viewport while the menu is open.
    await page.evaluate(() => {
      for (const [key, value] of Object.entries({ height: 260, offsetTop: 60 }))
        Object.defineProperty(visualViewport, key, {
          configurable: true,
          value,
        });
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await delay(150);
    const keyboardMenu = await menu.first().boundingBox();
    assert(
      keyboardMenu.y >= 68 && keyboardMenu.y + keyboardMenu.height <= 312,
      `${device}: context menu outside keyboard viewport: ${JSON.stringify(keyboardMenu)}`
    );
    assert(
      await menu.first().evaluate((el) => el.scrollHeight > el.clientHeight),
      `${device}: short context menu must scroll`
    );
    await page.evaluate(() => {
      delete visualViewport.height;
      delete visualViewport.offsetTop;
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await page.keyboard.press('Escape');
    await menu.first().waitFor({ state: 'detached' });

    // The / menu fits on screen, even for the last line of the page.
    await text('最後一段。').tap();
    await page.evaluate(() => {
      const node = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent === '最後一段。'
      ).firstChild;
      getSelection().setBaseAndExtent(node, node.length, node, node.length);
    });
    await delay(200);
    await page.keyboard.press('Enter');
    await delay(200);
    await page.keyboard.type('/');
    const slash = page.locator('.cms-slash-menu');
    await slash.waitFor();
    await delay(300);
    const box = await slash.boundingBox();
    const viewport = page.viewportSize();
    assert(
      box.y >= 0 && box.y + box.height <= viewport.height + 1,
      `${device}: / menu ${JSON.stringify(box)} outside ${JSON.stringify(viewport)}`
    );
    await page.evaluate(() => {
      for (const [key, value] of Object.entries({ height: 280, offsetTop: 30 }))
        Object.defineProperty(visualViewport, key, {
          configurable: true,
          value,
        });
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await delay(250);
    const keyboardSlash = await slash.boundingBox();
    assert(
      keyboardSlash.y >= 37 && keyboardSlash.y + keyboardSlash.height <= 303,
      `${device}: slash menu outside keyboard viewport: ${JSON.stringify(keyboardSlash)}`
    );
    await page.evaluate(() => {
      delete visualViewport.height;
      delete visualViewport.offsetTop;
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await page.keyboard.press('Escape');

    // IP02: menus follow keyboard opening, panning and closing without a reload.
    const keyboardView = async (height, offsetTop = 0) => {
      await page.evaluate(
        ({ height, offsetTop }) => {
          for (const [key, value] of Object.entries({ height, offsetTop })) {
            if (height === null) delete visualViewport[key];
            else
              Object.defineProperty(visualViewport, key, {
                configurable: true,
                value,
              });
          }
          visualViewport.dispatchEvent(new Event('resize'));
          visualViewport.dispatchEvent(new Event('scroll'));
        },
        { height, offsetTop }
      );
      await delay(250);
    };
    const insideKeyboard = async (locator, height, offsetTop = 0) => {
      const bounds = await locator.boundingBox();
      assert(
        bounds &&
          bounds.y >= offsetTop + 7 &&
          bounds.y + bounds.height <= offsetTop + height - 7,
        `${device}: popup outside visual viewport: ${JSON.stringify(bounds)}`
      );
    };
    await text('第一段文字。').tap();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    const toolbar = page.locator('.cms-format-toolbar');
    await toolbar.waitFor();
    await keyboardView(300, 40);
    await insideKeyboard(toolbar, 300, 40);
    await toolbar
      .getByRole('button', { name: '文字顏色與背景', exact: true })
      .click();
    const palette = page.getByRole('dialog', { name: '文字顏色與背景' });
    await palette.waitFor();
    await insideKeyboard(palette, 300, 40);
    await keyboardView(220, 60);
    await insideKeyboard(palette, 220, 60);
    assert(await palette.evaluate((el) => el.scrollHeight > el.clientHeight));
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/ip02-${device.replaceAll(' ', '-')}-keyboard.png`,
    });
    await keyboardView(null);
    const restoredPalette = await palette.boundingBox();
    assert(
      restoredPalette.y >= 0 &&
        restoredPalette.y + restoredPalette.height <= page.viewportSize().height
    );
    await page.getByRole('button', { name: '關閉顏色選單' }).click();

    // Only typing/focus and keyboard resize reveal the caret; selected text
    // and ordinary page scrolling do not get pulled back to the editor.
    await text('最後一段。').tap();
    await page.evaluate(() => {
      const node = [...document.querySelectorAll('[data-slate-string]')].find(
        (el) => el.textContent === '最後一段。'
      ).firstChild;
      getSelection().setBaseAndExtent(node, node.length, node, node.length);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await keyboardView(300);
    await page.keyboard.type('keyboard');
    await delay(250);
    const caret = await page.evaluate(() => {
      const rect = getSelection().getRangeAt(0).getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    });
    assert(
      caret.top >= 0 && caret.bottom <= 300,
      `${device}: hidden input caret ${JSON.stringify(caret)}`
    );
    const readingScroll = await page.evaluate(() => {
      window.scrollBy(0, -40);
      return scrollY;
    });
    await delay(200);
    assert.equal(
      await page.evaluate(() => scrollY),
      readingScroll,
      `${device}: keyboard caret handling must not undo manual reading scroll`
    );
    await page.keyboard.type(' @');
    const mentions = page.locator('.cms-page-link-menu');
    await mentions.waitFor();
    await keyboardView(260, 20);
    await insideKeyboard(mentions, 260, 20);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(' [[');
    await mentions.waitFor();
    await keyboardView(300, 10);
    await insideKeyboard(mentions, 300, 10);
    await page.keyboard.press('Escape');
    await keyboardView(null);
    assert.equal(
      await page
        .locator('[data-keyboard-spacer]')
        .evaluate((el) => el.offsetHeight),
      0
    );

    // IP12: use a separate temporary page for touch selection and history.
    const pickingNote = (
      await api('page', {
        frontmatter: { title: `iPad 多選 ${device}`, workspaceId: 'blog' },
        markdown: 'Alpha.\n\nBravo.\n\nCharlie.\n\nDelta.\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(pickingNote.path)}`
    );
    await text('Alpha.').waitFor();
    await text('Alpha.').tap();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await page.getByRole('button', { name: '選取整段', exact: true }).click();
    await page.waitForFunction(() => getSelection()?.toString() === 'Alpha.');
    await page
      .getByRole('button', { name: '延伸到下一段（整段）', exact: true })
      .click();
    await page.getByText('已選取 2 個區塊', { exact: true }).waitFor();
    await page
      .getByRole('button', { name: '延伸到下一段（整段）', exact: true })
      .click();
    await page.getByText('已選取 3 個區塊', { exact: true }).waitFor();
    await page.getByRole('button', { name: '取消區塊選取' }).click();
    await text('Alpha.').tap();
    await handle.tap();
    await page.getByRole('menuitem', { name: '多選區塊', exact: true }).click();
    const selectionBar = page.getByRole('group', { name: '已選取區塊' });
    await selectionBar.getByText('已選取 1 個區塊').waitFor();
    await page
      .getByRole('button', { name: '選取第 2 個區塊', exact: true })
      .tap();
    const selectionBox = await selectionBar.boundingBox();
    assert(
      selectionBox.x >= 0 &&
        selectionBox.x + selectionBox.width <= page.viewportSize().width
    );
    for (const button of await selectionBar.getByRole('button').all()) {
      const rect = await button.boundingBox();
      assert(
        rect.x >= selectionBox.x &&
          rect.x + rect.width <= selectionBox.x + selectionBox.width + 1,
        `${device}: selection action must wrap inside its bar`
      );
    }
    await text('Charlie.').tap();
    await selectionBar.getByText('已選取 3 個區塊').waitFor();
    await page
      .getByRole('button', { name: '選取第 2 個區塊', exact: true })
      .tap();
    await selectionBar.getByText('已選取 2 個區塊').waitFor();
    await page
      .getByRole('button', { name: '選取第 2 個區塊', exact: true })
      .tap();
    await page.screenshot({
      path: `agent-screenshots/ip12-${device.replaceAll(' ', '-')}-selection.png`,
    });
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (value) => {
        window.__pickedCopy = value;
      };
    });
    await selectionBar.getByRole('button', { name: '複製為 MDX' }).tap();
    assert.equal(
      (await page.evaluate(() => window.__pickedCopy)).trim(),
      'Alpha.\n\nBravo.\n\nCharlie.'
    );
    const blockText = () =>
      page.locator('.yoopta-editor [data-slate-string]').allTextContents();
    await selectionBar.getByRole('button', { name: '下移所選區塊' }).tap();
    assert.deepEqual(await blockText(), [
      'Delta.',
      'Alpha.',
      'Bravo.',
      'Charlie.',
    ]);
    const undo = () =>
      page.keyboard.press(
        process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
      );
    await undo();
    await delay(200);
    assert.deepEqual(await blockText(), [
      'Alpha.',
      'Bravo.',
      'Charlie.',
      'Delta.',
    ]);
    await selectionBar.getByRole('button', { name: '刪除所選區塊' }).tap();
    await delay(200);
    assert.deepEqual(await blockText(), ['Delta.']);
    await undo();
    await delay(200);
    assert.deepEqual(await blockText(), [
      'Alpha.',
      'Bravo.',
      'Charlie.',
      'Delta.',
    ]);
    await text('Alpha.').tap();
    await handle.tap();
    await page.getByRole('menuitem', { name: '多選區塊', exact: true }).click();
    await text('Bravo.').tap();
    await text('Charlie.').tap();
    await selectionBar
      .getByRole('combobox', { name: '轉換所選區塊' })
      .selectOption('HeadingTwo');
    assert.equal(await page.locator('.yoopta-editor h2').count(), 3);
    await undo();
    await delay(200);
    assert.equal(await page.locator('.yoopta-editor h2').count(), 0);
    assert.deepEqual(await blockText(), [
      'Alpha.',
      'Bravo.',
      'Charlie.',
      'Delta.',
    ]);
    await text('Alpha.').tap();
    await handle.tap();
    await page.getByRole('menuitem', { name: '多選區塊', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(
      () => !document.querySelector('.cms-block-pick-mode')
    );
    assert.equal(await page.locator('.cms-block-pick-toggle').count(), 0);
    await delay(1000);
    await page.reload();
    await text('Delta.').waitFor();
    assert.deepEqual(await blockText(), [
      'Alpha.',
      'Bravo.',
      'Charlie.',
      'Delta.',
    ]);
    assert.equal(await page.locator('.cms-block-pick-toggle').count(), 0);
    // IP04: synthetic touch lists exercise the app's hold/move listeners.
    // Mobile WebKit cannot generate a trusted long-drag or native scrolling gesture.
    const dragNote = (
      await api('page', {
        frontmatter: { title: `iPad 拖曳 ${device}`, workspaceId: 'blog' },
        markdown:
          'Alpha drag.\n\nBravo drag.\n\nCharlie drag.\n\nDelta drag.\n\n' +
          Array.from(
            { length: 30 },
            (_, index) => `捲動段落 ${index + 1}。`
          ).join('\n\n') +
          '\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(dragNote.path)}`
    );
    await text('Alpha drag.').waitFor();
    await text('Alpha drag.').tap();
    await handle.tap();
    await page.getByRole('menuitem', { name: /^下移/ }).click();
    const dragTexts = () =>
      page.locator('.yoopta-editor [data-slate-string]').allTextContents();
    assert.deepEqual((await dragTexts()).slice(0, 4), [
      'Bravo drag.',
      'Alpha drag.',
      'Charlie drag.',
      'Delta drag.',
    ]);
    await undo();
    await delay(150);
    await text('Bravo drag.').tap();
    await handle.tap();
    await page.getByRole('menuitem', { name: /^上移/ }).click();
    assert.deepEqual((await dragTexts()).slice(0, 4), [
      'Bravo drag.',
      'Alpha drag.',
      'Charlie drag.',
      'Delta drag.',
    ]);
    await undo();
    await delay(150);
    const touchDrag = async (type, x, y) =>
      page.evaluate(
        ({ type, x, y }) => {
          const target =
            type === 'touchstart'
              ? document.querySelector('[data-block-target]')
              : window.__dragTouchTarget;
          if (type === 'touchstart') {
            window.__dragTouchTarget = target;
            target.dispatchEvent(
              new PointerEvent('pointerdown', {
                bubbles: true,
                pointerType: 'touch',
                pointerId: 55,
                isPrimary: true,
                clientX: x,
                clientY: y,
              })
            );
          }
          const event = new Event(type, { bubbles: true, cancelable: true });
          const point = { identifier: 55, clientX: x, clientY: y, target };
          Object.defineProperties(event, {
            touches: {
              value:
                type === 'touchend' || type === 'touchcancel' ? [] : [point],
            },
            changedTouches: { value: [point] },
          });
          target.dispatchEvent(event);
          return event.defaultPrevented;
        },
        { type, x, y }
      );
    const holdAlpha = async () => {
      await page.keyboard.press('Escape');
      await page.evaluate(() => {
        getSelection()?.removeAllRanges();
        window.scrollTo(0, 0);
      });
      await delay(100);
      await text('Alpha drag.').tap();
      const rect = await handle.boundingBox();
      const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      await touchDrag('touchstart', point.x, point.y);
      return point;
    };
    const dragPreview = page.locator('.cms-touch-drag-preview');
    let finger = await holdAlpha();
    // Moving before the 500ms hold does not activate drag or prevent native scroll.
    assert.equal(await touchDrag('touchmove', finger.x, finger.y + 30), false);
    await delay(600);
    assert.equal(await dragPreview.count(), 0);
    await touchDrag('touchend', finger.x, finger.y + 30);
    assert.deepEqual((await dragTexts()).slice(0, 4), [
      'Alpha drag.',
      'Bravo drag.',
      'Charlie drag.',
      'Delta drag.',
    ]);
    finger = await holdAlpha();
    await dragPreview.waitFor();
    const charlieRect = await text('Charlie drag.').boundingBox();
    assert.equal(
      await touchDrag(
        'touchmove',
        finger.x,
        charlieRect.y + charlieRect.height + 4
      ),
      true
    );
    await touchDrag(
      'touchend',
      finger.x,
      charlieRect.y + charlieRect.height + 4
    );
    assert.deepEqual((await dragTexts()).slice(0, 4), [
      'Bravo drag.',
      'Charlie drag.',
      'Alpha drag.',
      'Delta drag.',
    ]);
    await undo();
    await delay(150);
    assert.deepEqual((await dragTexts()).slice(0, 4), [
      'Alpha drag.',
      'Bravo drag.',
      'Charlie drag.',
      'Delta drag.',
    ]);
    finger = await holdAlpha();
    await dragPreview.waitFor();
    const beforeScroll = await page.evaluate(() => scrollY);
    await touchDrag('touchmove', finger.x, page.viewportSize().height - 4);
    await delay(500);
    assert(
      (await page.evaluate(() => scrollY)) > beforeScroll + 50,
      `${device}: active touch drag must auto-scroll`
    );
    const insertionLine = await page
      .locator('.cms-touch-drag-line')
      .boundingBox();
    assert(
      insertionLine.y >= 0 &&
        insertionLine.y + insertionLine.height <= page.viewportSize().height,
      `${device}: insertion line must remain visible during edge scrolling`
    );
    await page.screenshot({
      path: `agent-screenshots/ip04-${device.replaceAll(' ', '-')}-drag.png`,
    });
    const scrolledDown = await page.evaluate(() => scrollY);
    await touchDrag('touchmove', finger.x, 4);
    await delay(300);
    assert(
      (await page.evaluate(() => scrollY)) < scrolledDown - 30,
      `${device}: moving to the top must reverse auto-scroll, even after the handle unmounts`
    );
    await touchDrag('touchcancel', finger.x, page.viewportSize().height - 4);
    await dragPreview.waitFor({ state: 'detached' });
    assert.deepEqual((await dragTexts()).slice(0, 4), [
      'Alpha drag.',
      'Bravo drag.',
      'Charlie drag.',
      'Delta drag.',
    ]);
    finger = await holdAlpha();
    await dragPreview.waitFor();
    await touchDrag('touchmove', finger.x, page.viewportSize().height - 4);
    await delay(500);
    await touchDrag('touchend', finger.x, page.viewportSize().height - 4);
    await dragPreview.waitFor({ state: 'detached' });
    assert(
      (await dragTexts()).indexOf('Alpha drag.') > 4,
      `${device}: release after auto-scroll must commit the new position`
    );
    await undo();
    await delay(150);
    assert.deepEqual(await dragTexts(), [
      'Alpha drag.',
      'Bravo drag.',
      'Charlie drag.',
      'Delta drag.',
      ...Array.from({ length: 30 }, (_, index) => `捲動段落 ${index + 1}。`),
    ]);
    // Cancellation removes the preview and never commits a reorder.
    finger = await holdAlpha();
    await dragPreview.waitFor();
    await page.keyboard.press('Escape');
    await dragPreview.waitFor({ state: 'detached' });
    await touchDrag('touchend', finger.x, finger.y);
    assert.deepEqual((await dragTexts()).slice(0, 4), [
      'Alpha drag.',
      'Bravo drag.',
      'Charlie drag.',
      'Delta drag.',
    ]);
    await checkIpadKeyboard({ page, api, origin, device });
    await checkIpadSelection({ page, api, origin, device });
    // IP09: empty/octet-stream MIME from a Files provider, a real HEIC,
    // file-drop dispatch and carousel error/reload behavior.
    const pngBytes = await sharp({
      create: { width: 4, height: 3, channels: 3, background: '#fc7645' },
    })
      .png()
      .toBuffer();
    const jpegBytes = await sharp(pngBytes).jpeg().toBuffer();
    const heicBytes = await readFile(
      new URL('./fixtures/image.heic', import.meta.url)
    );
    let heicSupported = process.platform === 'darwin';
    if (!heicSupported) {
      try {
        await sharp(heicBytes).jpeg().toBuffer();
        heicSupported = true;
      } catch {}
    }
    const imageNote = (
      await api('page', {
        frontmatter: {
          title: `iPad 圖片 ${device}`,
          workspaceId: 'blog',
          custom: { keep: true },
        },
        markdown: 'Image before.\n\nImage after.\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(imageNote.path)}`
    );
    await text('Image before.').waitFor();
    await page.getByLabel('上傳圖片', { exact: true }).setInputFiles([
      { name: 'empty-mime.PNG', mimeType: '', buffer: pngBytes },
      {
        name: 'generic-mime.JPEG',
        mimeType: 'application/octet-stream',
        buffer: jpegBytes,
      },
    ]);
    const carousel = page.locator('.cms-image-carousel');
    await carousel.waitFor();
    await page.waitForFunction(
      () =>
        document.querySelectorAll(
          '.cms-image-carousel [data-knowledge="image"]'
        ).length === 2
    );
    assert.equal(await carousel.count(), 1);
    await page.getByLabel('上傳圖片', { exact: true }).setInputFiles({
      name: 'iPad-photo.HEIC',
      mimeType: '',
      buffer: heicBytes,
    });
    if (heicSupported) {
      await page.waitForFunction(() =>
        [...document.querySelectorAll('img')].some(
          (img) =>
            img.src.includes('ipad-photo.jpg') &&
            img.naturalWidth === 4 &&
            img.naturalHeight === 3
        )
      );
    } else {
      await page
        .locator('.cms-error')
        .filter({ hasText: 'HEIC' })
        .first()
        .waitFor();
    }
    const imagesBeforeDrop = await page
      .locator('[data-knowledge="image"]')
      .count();
    await text('Image after.').evaluate((element, data) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File(
          [Uint8Array.from(atob(data), (char) => char.charCodeAt(0))],
          'dropped-no-mime.png',
          { type: '' }
        )
      );
      element.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer: transfer,
        })
      );
    }, pngBytes.toString('base64'));
    await page.waitForFunction(
      (count) =>
        document.querySelectorAll('[data-knowledge="image"]').length ===
        count + 1,
      imagesBeforeDrop
    );
    // A bad HEIC added to a carousel must report the failure, preserving its images.
    await carousel.getByLabel('輪播新增圖片', { exact: true }).setInputFiles({
      name: 'broken.heic',
      mimeType: 'image/heic',
      buffer: Buffer.from('not an image'),
    });
    await carousel.getByRole('alert').filter({ hasText: 'HEIC' }).waitFor();
    assert.equal(await carousel.locator('[data-knowledge="image"]').count(), 2);
    assert.equal(
      await page.locator('[data-knowledge="image"]').count(),
      imagesBeforeDrop + 1
    );
    await delay(1000);
    await page.reload();
    await text('Image after.').waitFor();
    await page.waitForFunction((count) => {
      const images = [
        ...document.querySelectorAll(
          '[data-knowledge="image"] .cms-image-open > img'
        ),
      ];
      return (
        images.length === count &&
        images.every((img) => img.complete && img.naturalWidth > 0)
      );
    }, imagesBeforeDrop + 1);
    assert.equal(await carousel.locator('[data-knowledge="image"]').count(), 2);
    assert.match(
      await page.locator('.yoopta-editor').textContent(),
      /Image before\./
    );
    assert.match(
      await page.locator('.yoopta-editor').textContent(),
      /Image after\./
    );
    assert.deepEqual(
      (await api(`page?id=${imageNote.id}`)).post.frontmatter.custom,
      { keep: true }
    );
    // Saves are intercepted with page.route, which does not see requests
    // from a page a service worker controls (installed above): a fresh
    // context without one.
    const saveContext = await browser.newContext({
      ...devices[device],
      serviceWorkers: 'block',
    });
    const savePage = await saveContext.newPage();
    savePage.setDefaultTimeout(20000);
    savePage.on('pageerror', appError(errors));
    await checkIpadSave({ page: savePage, api, origin, device });
    await saveContext.close();
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${device}: no sideways scroll, controls ≥ ${MIN_TARGET}px, fields 16px, block controls clear of the sidebar, long press on text left to the system, ⋮⋮ opens the menu, / menu on screen; home-screen manifest and icons served.`
    );
  }
  // Split View / Stage Manager widths: the layout adapts without sideways
  // scrolling, tiny controls or zooming fields.
  for (const width of [507, 678, 1024]) {
    browser = await webkit.launch();
    const context = await browser.newContext({
      ...devices['iPad Pro 11'],
      viewport: { width, height: 834 },
    });
    const page = await context.newPage();
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: '第一段文字。' })
      .first()
      .waitFor();
    await delay(500);
    const result = await page.evaluate((min) => {
      const shown = (el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return (
          box.width > 0 &&
          box.height > 0 &&
          box.bottom > 0 &&
          box.top < innerHeight &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0' &&
          !el.closest('details:not([open]) > :not(summary)')
        );
      };
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        small: [
          ...document.querySelectorAll(
            'button, summary, select, [role="button"]'
          ),
        ]
          .filter(shown)
          .filter((el) => {
            const box = el.getBoundingClientRect();
            return Math.min(box.width, box.height) < min;
          })
          .map((el) =>
            (el.getAttribute('aria-label') || el.textContent).trim()
          ),
        zooming: [...document.querySelectorAll('input, select, textarea')]
          .filter(shown)
          .filter(
            (el) => !['checkbox', 'radio', 'range', 'color'].includes(el.type)
          )
          .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => el.getAttribute('aria-label') || el.tagName),
      };
    }, MIN_TARGET);
    assert.equal(result.overflow, 0, `${width}px: sideways scrolling`);
    assert.deepEqual(
      result.small,
      [],
      `${width}px: controls under ${MIN_TARGET}px`
    );
    assert.deepEqual(result.zooming, [], `${width}px: zooming fields`);
    await browser.close();
    browser = undefined;
  }
  console.log(
    'Split View widths 507, 678 and 1024px: no sideways scroll, controls and fields sized for touch.'
  );
  // Opening a page goes straight to the visual editor; the MDX source pane
  // never shows while the page loads (a slow network makes that visible).
  browser = await webkit.launch();
  {
    const page = await browser.newPage({ ...devices['iPad Pro 11'] });
    await page.route('**/api/workspace/**', async (route) => {
      if (route.request().method() === 'GET') await delay(600);
      await route.continue();
    });
    await page.addInitScript(() => {
      window.__sourceShown = false;
      const check = () => {
        const source = document.querySelector('.cms-markdown.visible');
        const box = source?.getBoundingClientRect();
        if (box && box.width > 0 && box.height > 0) window.__sourceShown = true;
        requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
    for (const open of ['link', 'home']) {
      if (open === 'link')
        await page.goto(
          `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
        );
      else {
        await page.goto(`${origin}/app?workspace=blog`);
        await page
          .getByText('iPad 編輯', { exact: true })
          .filter({ visible: true })
          .first()
          .click();
      }
      await page
        .locator('[data-slate-string]')
        .filter({ hasText: '第一段文字。' })
        .first()
        .waitFor();
      assert.equal(
        await page.evaluate(() => window.__sourceShown),
        false,
        `opening from ${open}: the MDX source pane showed before the editor`
      );
    }
  }
  await browser.close();
  browser = undefined;
  console.log(
    'Opening a page (by link or from home, on a slow network) shows the visual editor, never the MDX source first.'
  );
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('close', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
