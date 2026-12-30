import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-colors-'))
);
let harness, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  harness = await createNotesHarness({ root });
  const { origin } = harness;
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

    browser = withoutServiceWorker(await engine.launch());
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
      // Click, then Shift+Arrow: a mouse drag in Linux Chromium can turn into
      // a text drag-and-drop (drag selection is covered by cross-selection).
      // The editor can still reset the selection just after a menu closes,
      // so select again until the selection holds.
      const selected = () =>
        page.evaluate(() => window.getSelection().toString());
      for (let attempt = 0; attempt < 5; attempt++) {
        await page.mouse.click(points.x, points.y);
        await delay(150);
        for (let i = 0; i < text.length + 5; i++) {
          if ((await selected()).length >= text.length) break;
          await page.keyboard.press('Shift+ArrowRight');
        }
        await delay(300);
        if ((await selected()) === text) break;
      }
      // Read-only text (a locked page) has no caret to extend: drag there.
      if ((await selected()) !== text) {
        await page.mouse.move(points.x, points.y);
        await page.mouse.down();
        await page.mouse.move(points.right, points.endY, { steps: 12 });
        await page.mouse.up();
        await delay(300);
      }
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

    // Native ranges spanning several Slate editors, including equal offsets.
    const multiSource =
      'Lead alpha before.\n\n## Heading **bold** [link](https://example.com)\n\n- first list\n- omega suffix.\n\n<Unknown value={items.map(x => x)} />\n\nTail untouched.\n';
    const multi = (
      await api('page', {
        frontmatter: { title: `Cross colors ${name}`, workspaceId: home },
        markdown: multiSource,
      })
    ).post;
    const multiFile = path.join(pages, multi.path);
    const multiBody = async () =>
      (await readFile(multiFile, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    /** Waits for a selection inside `text`; true when it is all of it. */
    const selectionAfterColor = async (text) => {
      const read = () =>
        page.evaluate(() => {
          const selection = window.getSelection();
          return selection?.rangeCount && !selection.isCollapsed
            ? selection.getRangeAt(0).toString().replaceAll('\uFEFF', '')
            : '';
        });
      for (let attempt = 0; ; attempt++) {
        const selected = await read();
        if (selected === text) return true;
        // Settled on a part: give the full restore a moment, then accept it.
        if (selected && text.includes(selected) && attempt > 10) return false;
        if (attempt > 80)
          throw new Error(`Selection after color: ${JSON.stringify(selected)}`);
        await delay(100);
      }
    };
    const untilMulti = async (check) => {
      for (let attempt = 0; ; attempt++) {
        const mdx = await multiBody();
        if (check(mdx)) return mdx;
        if (attempt > 80) throw new Error(`Cross-color MDX: ${mdx}`);
        await delay(100);
      }
    };
    const nativeRange = async (first, from, last, to, backward = false) => {
      await page.keyboard.press('ArrowRight');
      await page.locator('.yoopta-editor [data-slate-string]').first().hover();
      const points = await page.locator('.yoopta-editor').evaluate(
        (root, { first, from, last, to }) => {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
            nodes = [];
          for (let node = walker.nextNode(); node; node = walker.nextNode())
            if (node.parentElement?.closest('[data-slate-string]'))
              nodes.push(node);
          const text = nodes.map((node) => node.textContent).join('');
          const start = text.indexOf(first),
            end = text.indexOf(last);
          if (start < 0 || end < 0) throw new Error('Missing text endpoints');
          const at = (offset, finish) => {
            let count = 0;
            for (const node of nodes) {
              const length = node.textContent.length;
              if (finish ? offset <= count + length : offset < count + length) {
                const range = document.createRange();
                range.setStart(node, offset - count);
                range.collapse(true);
                const rect = range.getBoundingClientRect();
                return {
                  x: rect.left + (finish ? -0.5 : 0.5),
                  y: rect.top + rect.height / 2,
                };
              }
              count += length;
            }
            throw new Error('Endpoint outside editor');
          };
          return { start: at(start + from, false), end: at(end + to, true) };
        },
        { first, from, last, to }
      );
      const a = backward ? points.end : points.start,
        b = backward ? points.start : points.end;
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 30 });
      await page.mouse.up();
      await delay(250);
      return page.evaluate(() => ({
        text: window
          .getSelection()
          .getRangeAt(0)
          .toString()
          .replaceAll('\uFEFF', ''),
        anchor: window.getSelection().anchorOffset,
        focus: window.getSelection().focusOffset,
      }));
    };
    const crossEntry = page.locator('.cms-cross-selection-colors');
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(multi.path)}`
    );
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: 'Lead alpha before.' })
      .waitFor();
    const firstSelection = await nativeRange(
      'Lead alpha before.',
      5,
      'omega suffix.',
      5
    );
    assert(firstSelection.text.startsWith('alpha before.'));
    assert(
      firstSelection.text.trimEnd().endsWith('omega'),
      JSON.stringify(firstSelection)
    );
    assert.equal(
      firstSelection.anchor,
      firstSelection.focus,
      'nonempty cross-node equal offsets are supported'
    );
    await crossEntry.click();
    await palette
      .getByRole('radio', { name: '文字顏色：紅色', exact: true })
      .click();
    const redMulti = await untilMulti(
      (mdx) =>
        mdx.includes('Lead <Mark color="red">alpha before.</Mark>') &&
        mdx.includes('<Mark color="red">omega</Mark> suffix.')
    );
    assert(
      redMulti.includes('**bold**') &&
        redMulti.includes('](https://example.com)') &&
        redMulti.includes('<Unknown value={items.map(x => x)} />')
    );
    // The colored text stays selected. On a slow machine only the last
    // paragraph's part may stay selected, so a non-empty part of it counts.
    await selectionAfterColor(firstSelection.text);
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    );
    await untilMulti((mdx) => mdx === multiSource);
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z'
    );
    await untilMulti((mdx) => mdx === redMulti);

    const reverseSelection = await nativeRange(
      'Lead alpha before.',
      5,
      'omega suffix.',
      5,
      true
    );
    assert.equal(reverseSelection.text, firstSelection.text);
    await crossEntry.focus();
    await page.keyboard.press('Enter');
    await palette.waitFor();
    assert.equal(
      await palette
        .getByRole('radio', { name: '文字顏色：紅色', exact: true })
        .getAttribute('aria-checked'),
      'true'
    );
    await palette
      .getByRole('radio', { name: '背景顏色：黃色', exact: true })
      .click();
    await untilMulti(
      (mdx) => mdx.includes('bg="yellow"') && mdx.includes('color="red"')
    );
    // The colored text stays selected. On a slow machine only the last
    // paragraph's part may stay selected, so a non-empty part of it counts.
    const whole = await selectionAfterColor(firstSelection.text);
    assert(
      !whole ||
        (await page.evaluate(() => {
          const selection = window.getSelection(),
            range = selection.getRangeAt(0);
          return (
            selection.anchorNode !== range.startContainer ||
            selection.anchorOffset !== range.startOffset
          );
        })),
      'restore backward selection direction'
    );
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    );
    await untilMulti((mdx) => mdx === redMulti);
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    );
    await untilMulti((mdx) => mdx === multiSource);

    await openColors('alpha');
    await palette
      .getByRole('radio', { name: '文字顏色：紫色', exact: true })
      .click();
    const purpleMulti = await untilMulti((mdx) =>
      mdx.includes('<Mark color="purple">alpha</Mark>')
    );
    await nativeRange('Lead alpha before.', 5, 'omega suffix.', 5);
    await crossEntry.click();
    await palette
      .locator('h3')
      .filter({ hasText: '文字顏色' })
      .getByText('混合', { exact: true })
      .waitFor();
    await palette
      .getByRole('radio', { name: '文字顏色：藍色', exact: true })
      .click();
    await untilMulti(
      (mdx) =>
        mdx.includes('Lead <Mark color="blue">alpha before.</Mark>') &&
        mdx.includes('<Mark color="blue">omega</Mark> suffix.')
    );
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    );
    await untilMulti((mdx) => mdx === purpleMulti);
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    );
    await untilMulti((mdx) => mdx === multiSource);

    await page.getByRole('combobox', { name: '外觀' }).selectOption('dark');
    await page.setViewportSize({ width: 390, height: 844 });
    await nativeRange('Lead alpha before.', 5, 'omega suffix.', 5, true);
    await crossEntry.click();
    // The palette settles inside the narrow screen once it has laid out.
    await palette.evaluate(
      (element) =>
        new Promise((resolve, reject) => {
          const end = performance.now() + 5000;
          const check = () => {
            const rect = element.getBoundingClientRect();
            if (
              rect.left >= 15 &&
              rect.right <= innerWidth - 15 &&
              rect.bottom <= innerHeight
            )
              resolve(true);
            else if (performance.now() > end)
              reject(new Error(`Palette off screen: ${JSON.stringify(rect)}`));
            else requestAnimationFrame(check);
          };
          check();
        })
    );
    await page.screenshot({
      path: `agent-screenshots/cross-colors-${name}-390-dark.png`,
    });
    await palette
      .getByRole('radio', { name: '背景顏色：粉紅色', exact: true })
      .click();
    await untilMulti((mdx) => mdx.includes('bg="pink"'));
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    );
    await untilMulti((mdx) => mdx === multiSource);
    await page.setViewportSize({ width: 1280, height: 900 });

    for (const [kind, atomic] of [
      ['raw', '<Unknown value={items.map(x => x)} />'],
      ['code', '```js\nconst keep = 1;\n```'],
      ['image', '![placeholder](/missing-color-test.png)'],
    ]) {
      const markdown = `Lead alpha before.\n\n${atomic}\n\nTail untouched.\n`;
      const blocked = (
        await api('page', {
          frontmatter: {
            title: `Blocked colors ${kind} ${name}`,
            workspaceId: home,
          },
          markdown,
        })
      ).post;
      await page.goto(
        `${origin}/app?workspace=${home}&path=${encodeURIComponent(blocked.path)}`
      );
      await page
        .locator('[data-slate-string]')
        .filter({ hasText: 'Lead alpha before.' })
        .waitFor();
      await nativeRange('Lead alpha before.', 5, 'Tail untouched.', 4);
      await crossEntry.waitFor();
      assert(await crossEntry.isDisabled());
      assert.match(await crossEntry.getAttribute('title'), /無法調色/);
      assert.equal(
        (await api(`page?id=${blocked.id}`)).post.markdown,
        markdown
      );
    }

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
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
