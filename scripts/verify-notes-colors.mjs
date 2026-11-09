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
  await mkdtemp(path.join(os.tmpdir(), 'notes-colors-'))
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
    const home = (await api('workspaces', { name: `Colors ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Colors ${name}`, workspaceId: home },
        markdown:
          'Paint this word and underline that word.\n\nKeep <Mark color="teal">unknown</Mark> as is.\n\nBefore **bold [colored link](https://example.com)** after.\n',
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

    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    await page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Paint this word' })
      .waitFor();
    const selectText = async (text) => {
      await page.keyboard.press('ArrowRight');
      // Let responsive header/font layout settle before using native drag coordinates.
      await page.locator('.yoopta-editor [data-slate-string]').first().hover();
      const points = await page
        .locator('.yoopta-editor')
        .evaluate((element, text) => {
          const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT
          );
          const nodes = [];
          for (let node = walker.nextNode(); node; node = walker.nextNode())
            if (node.parentElement?.closest('[data-slate-string]'))
              nodes.push(node);
          const start = nodes
            .map((node) => node.textContent)
            .join('')
            .indexOf(text);
          if (start < 0) throw new Error(`Text to select not found: ${text}`);
          const range = document.createRange();
          let offset = 0,
            began = false;
          for (const node of nodes) {
            const end = offset + node.textContent.length;
            if (!began && start < end) {
              range.setStart(node, start - offset);
              began = true;
            }
            if (began && start + text.length <= end) {
              range.setEnd(node, start + text.length - offset);
              break;
            }
            offset = end;
          }
          const rects = [...range.getClientRects()].filter(
            (rect) => rect.width > 0
          );
          const first = rects[0],
            last = rects.at(-1);
          return {
            x: first.left + 0.5,
            right: last.right - 0.5,
            y: first.top + first.height / 2,
            endY: last.top + last.height / 2,
          };
        }, text);
      await page.mouse.move(points.x, points.y);
      await page.mouse.down();
      await page.mouse.move(points.right, points.endY, { steps: 12 });
      await page.mouse.up();
      await delay(300);
      assert.equal(
        await page.evaluate(() => window.getSelection().toString()),
        text,
        JSON.stringify(
          await page.evaluate(
            (points) => ({
              start: document
                .elementFromPoint(points.x, points.y)
                ?.outerHTML.slice(0, 700),
              end: document
                .elementFromPoint(points.right, points.endY)
                ?.outerHTML.slice(0, 700),
              points,
            }),
            points
          )
        )
      );
      return points;
    };
    const menu = page.getByRole('menu', { name: '區塊操作' });
    const rightClick = async (text) => {
      const points = await selectText(text);
      await page.mouse.click((points.x + points.right) / 2, points.y, {
        button: 'right',
      });
      await menu.waitFor();
    };

    // Text color and background from the right-click menu.
    await rightClick('this word');
    await menu
      .getByRole('group', { name: '文字顏色' })
      .getByRole('menuitemradio', { name: '文字顏色：紅色' })
      .click();
    await until((md) => md.includes('<Mark color="red">this word</Mark>'));
    const painted = page.locator('.yoopta-editor .note-color-red', {
      hasText: 'this word',
    });
    await painted.waitFor();
    const red = await painted.evaluate((el) => getComputedStyle(el).color);
    assert.equal(red, 'rgb(212, 76, 71)');
    await rightClick('this word');
    assert.equal(
      await menu
        .getByRole('menuitemradio', { name: '文字顏色：紅色' })
        .getAttribute('aria-checked'),
      'true'
    );
    await menu.getByRole('menuitemradio', { name: '背景顏色：黃色' }).click();
    await until((md) =>
      md.includes('<Mark color="red" bg="yellow">this word</Mark>')
    );

    // Underline from the menu, then ⌘U toggles it off again.
    await rightClick('that word');
    await menu
      .getByRole('group', { name: '文字格式' })
      .getByRole('menuitemcheckbox', { name: '底線' })
      .click();
    await until((md) => md.includes('<u>that word</u>'));
    await selectText('that word');
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+u' : 'Control+u'
    );
    await until((md) => md.includes('underline that word.'));
    // The floating toolbar has underline too.
    await selectText('underline');
    await page
      .locator('.cms-format-toolbar')
      .getByRole('button', { name: '底線' })
      .click();
    await until((md) => md.includes('<u>underline</u> that word.'));
    await selectText('underline');
    await page
      .locator('.cms-format-toolbar')
      .getByRole('button', { name: '底線' })
      .click();
    await until((md) => md.includes('and underline that word.'));

    // Back to the default color removes the attribute; clearing removes the rest.
    await rightClick('this word');
    await menu.getByRole('menuitemradio', { name: '文字顏色：預設' }).click();
    await until((md) => md.includes('<Mark bg="yellow">this word</Mark>'));
    await rightClick('this word');
    await menu.getByRole('menuitem', { name: '清除格式' }).click();
    const cleared = await until((md) =>
      md.startsWith('Paint this word and underline that word.')
    );
    // The unknown color stayed exactly as written.
    assert(cleared.includes('Keep <Mark color="teal">unknown</Mark> as is.'));

    // The normal selection toolbar exposes colors without a right click.
    const palette = page.getByRole('dialog', {
      name: '文字顏色與背景',
      exact: true,
    });
    const openColors = async (text) => {
      await selectText(text);
      await page
        .locator('.cms-format-toolbar')
        .getByRole('button', { name: '文字顏色與背景', exact: true })
        .click();
      await palette.waitFor();
    };
    const undo = async (check) => {
      await page.keyboard.press(
        process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
      );
      await until(check, 'single undo');
    };
    await openColors('this word');
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/selection-colors-${name}-desktop.png`,
    });
    assert.equal(
      await palette
        .getByRole('radio', { name: '文字顏色：預設', exact: true })
        .getAttribute('aria-checked'),
      'true'
    );
    await palette
      .getByRole('radio', { name: '文字顏色：紅色', exact: true })
      .click();
    await until((md) => md.includes('<Mark color="red">this word</Mark>'));
    await page.waitForFunction(
      () => window.getSelection()?.toString() === 'this word'
    );
    await undo((md) =>
      md.startsWith('Paint this word and underline that word.')
    );

    await openColors('Paint');
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    assert.equal(
      await page.evaluate(() =>
        document.activeElement?.getAttribute('aria-label')
      ),
      '文字顏色：藍色'
    );
    await page.keyboard.press('Enter');
    await until((md) =>
      md.includes('<Mark color="blue">Paint</Mark> this word')
    );
    await openColors('Paint this word');
    await palette
      .locator('h3')
      .filter({ hasText: '文字顏色' })
      .getByText('混合', { exact: true })
      .waitFor();
    assert.equal(
      await palette
        .getByRole('radiogroup', { name: '文字顏色', exact: true })
        .locator('[aria-checked="true"]')
        .count(),
      0
    );
    await palette
      .getByRole('radio', { name: '文字顏色：綠色', exact: true })
      .click();
    await until((md) =>
      md.includes(
        '<Mark color="green">Paint this word</Mark> and underline that word.'
      )
    );
    await undo((md) =>
      md.includes('<Mark color="blue">Paint</Mark> this word')
    );
    await undo((md) =>
      md.startsWith('Paint this word and underline that word.')
    );

    await openColors('colored link');
    await palette
      .getByRole('radio', { name: '文字顏色：紫色', exact: true })
      .click();
    await until(
      (md) =>
        md.includes('color="purple"') &&
        md.includes('](https://example.com)') &&
        md.includes('**colored link**')
    );
    await page
      .locator('.note-color-purple a, a .note-color-purple')
      .filter({ hasText: 'colored link' })
      .waitFor();
    await undo(
      (md) =>
        !md.includes('color="purple"') &&
        md.includes(
          'Before **bold [colored link](https://example.com)** after.'
        )
    );

    const beforeCancel = await body();
    await openColors('this word');
    await page.keyboard.press('Tab');
    assert(
      await palette.evaluate((element) =>
        element.contains(document.activeElement)
      )
    );
    await page.keyboard.press('Escape');
    await palette.waitFor({ state: 'detached' });
    await page.waitForFunction(
      () => window.getSelection()?.toString() === 'this word'
    );
    assert.equal(await body(), beforeCancel);

    await selectText('Paint');
    await page
      .locator('.cms-format-toolbar')
      .getByRole('button', { name: '文字顏色與背景', exact: true })
      .focus();
    await page.keyboard.press('Enter');
    await palette.waitFor();
    await page.keyboard.press('Escape');
    await palette.waitFor({ state: 'detached' });

    await page.getByRole('combobox', { name: '外觀' }).selectOption('dark');
    await page.setViewportSize({ width: 390, height: 844 });
    await openColors('Paint');
    assert(
      await palette.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return (
          rect.left >= 15 &&
          rect.right <= innerWidth - 15 &&
          rect.bottom <= innerHeight &&
          rect.top >= 0 &&
          [...element.querySelectorAll('button')].every(
            (button) => button.getBoundingClientRect().height >= 44
          )
        );
      })
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/selection-colors-${name}-390-dark.png`,
    });
    await palette
      .getByRole('radio', { name: '背景顏色：黃色', exact: true })
      .click();
    await until((md) => md.includes('<Mark bg="yellow">Paint</Mark>'));
    await undo((md) =>
      md.startsWith('Paint this word and underline that word.')
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('combobox', { name: '外觀' }).selectOption('light');

    // A source refresh while the palette is open closes the stale target.
    await openColors('this word');
    const latest = (await api(`page?id=${note.id}`)).post;
    await api('page', {
      path: latest.path,
      revision: latest.revision,
      frontmatter: {},
      markdown: latest.markdown.replace('that word', 'changed externally'),
    });
    await palette.waitFor({ state: 'detached' });
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: 'changed externally' })
      .waitFor();
    assert.equal(
      await body(),
      beforeCancel.replace('that word', 'changed externally')
    );

    // The preview renders the same colors.
    await rightClick('Paint');
    await menu.getByRole('menuitemradio', { name: '背景顏色：藍色' }).click();
    await until((md) => md.includes('<Mark bg="blue">Paint</Mark>'));
    const preview = await browser.newPage({ javaScriptEnabled: false });
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const mark = preview.locator('.note-bg-blue', { hasText: 'Paint' });
    await mark.waitFor();
    assert.equal(
      await mark.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(231, 243, 248)'
    );
    await preview.close();

    // Dark theme uses the dark palette.
    await page.getByRole('combobox', { name: '外觀' }).selectOption('dark');
    const blue = page.locator('.yoopta-editor .note-bg-blue');
    assert.equal(
      await blue.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(20, 58, 78)'
    );
    await page.screenshot({ path: `agent-screenshots/colors-${name}.png` });

    // A newly created note can acquire its disk ID while the palette is open.
    // The source document is the same; the selection must remain usable.
    await page.getByRole('button', { name: '新增筆記', exact: true }).click();
    let releaseCreate, creationStarted;
    const creationGate = new Promise((resolve) => {
      releaseCreate = resolve;
    });
    const creating = new Promise((resolve) => {
      creationStarted = resolve;
    });
    const holdCreation = async (route) => {
      const response = await route.fetch();
      creationStarted();
      await creationGate;
      await route.fulfill({ response });
    };
    await page.route('**/api/workspace/save', holdCreation, { times: 1 });
    const freshTitle = `Fresh colors ${name}`;
    await page
      .getByRole('textbox', { name: '筆記標題', exact: true })
      .fill(freshTitle);
    await page
      .locator('.yoopta-editor [contenteditable="true"]')
      .first()
      .click();
    await page.keyboard.type('Fresh note text.');
    await creating;
    await openColors('Fresh');
    releaseCreate();
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert(await palette.isVisible());
    await palette
      .getByRole('radio', { name: '文字顏色：紅色', exact: true })
      .click();
    const fresh = (await api('pages')).posts.find(
      (post) => post.title === freshTitle
    );
    assert(fresh);
    const freshFile = path.join(pages, fresh.path);
    for (let attempt = 0; ; attempt++) {
      const raw = await readFile(freshFile, 'utf8');
      if (raw.includes('<Mark color="red">Fresh</Mark> note text.')) break;
      if (attempt > 80)
        throw new Error(`New note palette did not save: ${raw}`);
      await delay(100);
    }
    await page.unroute('**/api/workspace/save', holdCreation);

    let locked = (await api(`page?id=${fresh.id}`)).post;
    locked = (
      await api('page', {
        path: locked.path,
        revision: locked.revision,
        frontmatter: { locked: true },
      })
    ).post;
    await page.getByText('此頁已鎖定', { exact: false }).waitFor();
    await selectText('Fresh');
    assert.equal(
      await page
        .locator('.cms-format-toolbar')
        .getByRole('button', { name: '文字顏色與背景', exact: true })
        .isVisible(),
      false
    );
    assert.equal(
      (await api(`page?id=${fresh.id}`)).post.revision,
      locked.revision
    );
    const unlocked = (
      await api('page', {
        path: locked.path,
        revision: locked.revision,
        frontmatter: { locked: false },
      })
    ).post;
    await page.waitForFunction(
      () => !document.querySelector('[aria-label="筆記標題"]')?.readOnly
    );
    await api('trash', unlocked);
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(fresh.path)}`
    );
    await page.locator('.cms-trash-banner').waitFor();
    await selectText('Fresh');
    assert.equal(
      await page
        .locator('.cms-format-toolbar')
        .getByRole('button', { name: '文字顏色與背景', exact: true })
        .isVisible(),
      false
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: context and selection-toolbar colors, mixed values, exact range, keyboard and Escape, single Undo, bold links, 390px dark palette, stale source, no-JS preview, new-note ID acknowledgement and locked/trash guards passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/colors-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
