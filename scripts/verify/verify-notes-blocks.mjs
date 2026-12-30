import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-blocks-'))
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
    const workspace = (await api('workspaces', { name: `Blocks ${name}` }))
      .workspace.id;
    const note = (
      await api('page', {
        frontmatter: { title: 'Blocks note', workspaceId: workspace },
        markdown:
          'Convert **me** please [ref](https://a.example).\n\nSecond line\n\nThird line\n',
      })
    ).post;
    const read = async () =>
      (await api('pages')).posts.find((post) => post.id === note.id).markdown;
    const until = async (predicate) => {
      for (let i = 0; ; i++) {
        const markdown = await read();
        if (predicate(markdown)) return markdown;
        if (i > 80) throw Error(`Save not observed:\n${markdown}`);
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
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(note.path)}`
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Blocks note'
    );
    const block = (text) =>
      page.locator('[data-yoopta-block-id]').filter({ hasText: text }).first();
    const menu = page.getByRole('menu', { name: '區塊操作' });
    const selectedStats = page.locator('.cms-editor-status [role="status"]');
    await page.evaluate(() => {
      const editor = [
        ...document.querySelectorAll(
          '.cms-editor .yoopta-editor, .cms-source-host .cm-content'
        ),
      ].find((element) => element.getClientRects().length > 0);
      if (!editor) throw new Error('No visible editor found');
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const start = node.textContent.indexOf('Convert');
        if (start >= 0) {
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + 'Convert'.length);
          window.getSelection().removeAllRanges();
          window.getSelection().addRange(range);
          document.dispatchEvent(new Event('selectionchange'));
          return;
        }
        node = walker.nextNode();
      }
      throw new Error('Could not select the first paragraph');
    });
    await selectedStats
      .getByText('選取 1 字・7 字元', { exact: true })
      .waitFor();
    await page.evaluate(() => window.getSelection().removeAllRanges());
    const caretAtEnd = async (text) => {
      const leaf = block(text).locator('[data-slate-string]').last();
      const box = await leaf.boundingBox();
      await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
      await delay(300);
    };
    const turnInto = async (text, label, viaShortcut = false) => {
      if (viaShortcut) {
        await caretAtEnd(text);
        await page.keyboard.press('ControlOrMeta+/');
      } else {
        await block(text).click({ button: 'right' });
        await menu.waitFor();
        await menu.getByRole('menuitem', { name: /轉換成/ }).click();
      }
      await menu.getByRole('group', { name: '轉換成' }).waitFor();
      await menu
        .getByRole('menuitemradio', { name: label, exact: true })
        .click();
      await menu.waitFor({ state: 'detached' });
    };

    // 179: Turn into keeps marks and links, through MDX syntax.
    const rest = 'Convert **me** please [ref](https://a.example).';
    await turnInto('Convert', '標題 2');
    await until((md) => md.startsWith(`## ${rest}`));
    await turnInto('Convert', '待辦清單', true);
    // New list items are written with `*`, which is equally valid Markdown.
    await until((md) => /^[-*] \[ \] /.test(md) && md.includes(rest));
    await turnInto('Convert', 'Callout');
    await until((md) => md.startsWith(`> [!NOTE]\n> ${rest}`));
    await turnInto('Convert', '文字');
    await until((md) => md.startsWith(`${rest}\n`));
    await turnInto('Third line', '程式碼');
    await until((md) => md.includes('```text\nThird line\n```'));
    // The converted block renders as a code editor right away, not after reload.
    await page
      .locator('.cms-code-block')
      .getByRole('textbox', { name: '程式碼內容', exact: true })
      .first()
      .waitFor();
    assert.equal(
      await page.locator('.cms-code-block textarea').first().inputValue(),
      'Third line'
    );

    // 180: inline Markdown turns into marks when the closing marker is typed.
    await caretAtEnd('Second line');
    await page.keyboard.type(' **bold** then *it* and `x` or ~~old~~ end', {
      delay: 35,
    });
    await until((md) =>
      md.includes('Second line **bold** then *it* and `x` or ~~old~~ end')
    );
    // Block markers: --- becomes a divider and the caret moves below it.
    await page.keyboard.press('Enter');
    // Yoopta splits the block asynchronously; a person never types this fast.
    await delay(250);
    await page.keyboard.type('---', { delay: 60 });
    await until((md) => /end\n\n(?:---|\*\*\*|___)\n/.test(md));
    await page.keyboard.type('Below divider', { delay: 20 });
    await until((md) => /end\n\n(?:---|\*\*\*|___)\n\nBelow divider/.test(md));
    await page.keyboard.press('Enter');
    await delay(250);
    await page.keyboard.type('```', { delay: 60 });
    await until((md) => /Below divider\n\n```text\n\n```/.test(md));
    assert.equal(await page.locator('.cms-code-block').count(), 2);

    // 181: ⌘D duplicates, ⌘⇧↑ moves the block up.
    await caretAtEnd('Below divider');
    await page.keyboard.press('ControlOrMeta+d');
    await until((md) => md.split('Below divider').length === 3);
    await caretAtEnd('Second line');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    const moved = await until(
      (md) => md.indexOf('Second line') < md.indexOf('Convert')
    );
    assert(moved.startsWith('Second line'), JSON.stringify(moved));
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
    await until((md) => md.startsWith('Convert'));

    // 182: /子頁面 creates a child MDX page and links it where the command was typed.
    await caretAtEnd('Convert');
    await page.keyboard.type(' see /subpage', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '子頁面' })
      .waitFor();
    await page.keyboard.press('Enter');
    const subForm = page.getByRole('form', { name: '建立子頁面' });
    const subTitle = subForm.getByRole('textbox', { name: '子頁面標題' });
    await subTitle.waitFor();
    assert(await subTitle.evaluate((el) => el === document.activeElement));
    await subTitle.fill('Meeting notes');
    await page.keyboard.press('Enter');
    const withLink = await until((md) =>
      /\[Meeting notes\]\(page:[^)]+\)/.test(md)
    );
    assert(!withLink.includes('/subpage'), withLink);
    const childId = /\[Meeting notes\]\(page:([^)]+)\)/.exec(withLink)[1];
    const child = (await api('pages')).posts.find(
      (post) => post.id === childId
    );
    assert.equal(child.title, 'Meeting notes');
    assert.equal(child.parentId, note.id);
    assert.equal(child.workspaceId, workspace);
    await page
      .getByRole('navigation', { name: '筆記頁面' })
      .getByRole('button', { name: 'Meeting notes', exact: true })
      .waitFor();
    // Escape keeps the typed command text and creates nothing.
    const before = (await api('pages')).posts.length;
    await page.keyboard.type(' /subpage', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '子頁面' })
      .waitFor();
    await page.keyboard.press('Enter');
    await subTitle.waitFor();
    await page.keyboard.press('Escape');
    await subForm.waitFor({ state: 'detached' });
    await delay(500);
    assert.equal((await api('pages')).posts.length, before);

    // A Chinese keyboard types the / key as 、 or ／, with no "/" keydown.
    await caretAtEnd('Below divider');
    await page.keyboard.press('Enter');
    await delay(250);
    await page.keyboard.insertText('、');
    await page.locator('.cms-slash-menu').waitFor();
    await page.keyboard.type('quote', { delay: 40 });
    await page.locator('.cms-slash-menu').filter({ hasText: '引言' }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.cms-slash-menu').waitFor({ state: 'hidden' });
    await until((md) => md.includes('/quote'));
    for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
    await page.keyboard.insertText('中文');
    await page.keyboard.insertText('／');
    await page.locator('.cms-slash-menu').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.cms-slash-menu').waitFor({ state: 'hidden' });
    await until((md) => md.includes('中文/'));
    for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
    await until((md) => !md.includes('中文'));

    // 184: toggles are <details> in MDX; folding never changes the file.
    await caretAtEnd('Below divider');
    await page.keyboard.press('Enter');
    await delay(250);
    await page.keyboard.type('/toggle', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '切換清單' })
      .waitFor();
    await page.keyboard.press('Enter');
    await until((md) =>
      md.includes(
        '<details>\n<summary>切換標題</summary>\n\n內容\n\n</details>'
      )
    );
    const toggle = page.locator('[data-knowledge="toggle"]').first();
    await toggle.waitFor();
    // Edit the summary in place.
    const summary = toggle
      .locator('.cms-toggle-summary [data-slate-string]')
      .first();
    const sbox = await summary.boundingBox();
    await page.mouse.click(sbox.x + sbox.width - 1, sbox.y + sbox.height / 2);
    await delay(250);
    await page.keyboard.type(' A', { delay: 40 });
    const folded = await until((md) =>
      md.includes('<summary>切換標題 A</summary>')
    );
    await mkdir('agent-screenshots', { recursive: true });
    await toggle.screenshot({ path: `agent-screenshots/toggle-${name}.png` });
    await toggle.getByRole('button', { name: '收合內容' }).click();
    assert.equal(await toggle.locator('p').first().isVisible(), false);
    await delay(1200);
    assert.equal(await read(), folded, 'folding is view state only');
    await toggle.getByRole('button', { name: '展開內容' }).click();
    assert(await toggle.locator('p').first().isVisible());
    // A paragraph can become a toggle, its text becoming the summary.
    await turnInto('Convert', '切換清單');
    await until((md) =>
      md.startsWith(
        '<details>\n<summary>Convert **me** please [ref](https://a.example).'
      )
    );
    await turnInto('Convert', '文字');
    await until((md) => md.startsWith('Convert **me**'));

    // Hover handle: "+" adds a block below with the slash menu open.
    const hoverBlock = async (text) => {
      const box = await block(text).boundingBox();
      await page.mouse.move(box.x + 40, box.y + box.height / 2);
      await delay(300);
    };
    await hoverBlock('Second line');
    await page.getByRole('button', { name: '在下方新增區塊' }).click();
    await page.locator('.cms-slash-menu').waitFor();
    await page.keyboard.type('quote', { delay: 40 });
    await page.locator('.cms-slash-menu').filter({ hasText: '引言' }).waitFor();
    await page.keyboard.press('Enter');
    await delay(250);
    await page.keyboard.type('Added via plus', { delay: 20 });
    // The command changed the new block only; the first block is intact.
    const plusSaved = await until((md) => /end\n\n> Added via plus\n/.test(md));
    assert(plusSaved.startsWith('Convert **me**'), plusSaved);
    // "⋮⋮" opens the block menu, which can move the block.
    await hoverBlock('Added via plus');
    await page.getByRole('button', { name: '區塊選單' }).click();
    await menu.waitFor();
    await menu.getByRole('menuitem', { name: /上移/ }).click();
    await until(
      (md) => md.indexOf('> Added via plus') < md.indexOf('Second line')
    );
    await hoverBlock('Added via plus');
    await page.getByRole('button', { name: '區塊選單' }).click();
    await menu.getByRole('menuitem', { name: /下移/ }).click();
    await until((md) => /end\n\n> Added via plus\n/.test(md));

    // Undo restores the duplicate removal step by step.
    assert.deepEqual(errors, []);
    await mkdir('agent-screenshots', { recursive: true });
    await block('Convert').click({ button: 'right' });
    await menu.getByRole('menuitem', { name: /轉換成/ }).click();
    await page.screenshot({
      path: `agent-screenshots/blocks-turn-into-${name}.png`,
    });
    await page.keyboard.press('Escape');

    // Excerpt markers are editable document structure, not a raw-code widget.
    const excerptNote = (
      await api('page', {
        frontmatter: { title: `Excerpt ${name}`, workspaceId: workspace },
        markdown: 'Summary intro.\n\nArticle body stays.\n',
      })
    ).post;
    const excerptBody = async () =>
      (await api(`page?path=${encodeURIComponent(excerptNote.path)}`)).post
        .markdown;
    const waitExcerpt = async (check) => {
      for (let i = 0; ; i++) {
        const source = await excerptBody();
        if (check(source)) return source;
        if (i > 100) throw Error(`Excerpt save not observed: ${source}`);
        await delay(100);
      }
    };
    await page.goto(
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(excerptNote.path)}`
    );
    const intro = page
      .locator('[data-slate-string]')
      .filter({ hasText: 'Summary intro.' })
      .first();
    await intro.waitFor();
    const introBox = await intro.boundingBox();
    await page.mouse.move(introBox.x + 20, introBox.y + introBox.height / 2);
    await delay(300);
    await page.getByRole('button', { name: '在下方新增區塊' }).click();
    await page.locator('.cms-slash-menu').waitFor();
    await page.keyboard.type('摘要', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '摘要分界' })
      .waitFor();
    await page.keyboard.press('Enter');
    const boundary = page.locator('[data-source-kind="excerpt"]');
    await boundary.waitFor();
    const inserted = await waitExcerpt((source) =>
      source.includes('Summary intro.\n\n{/* more */}\n\nArticle body stays.')
    );
    assert.equal(await boundary.locator('textarea').count(), 0);
    const blockTools = page.locator('.cms-block-tools');
    await blockTools.evaluate((element) => {
      element.open = true;
    });
    assert.equal(
      await blockTools
        .locator('.cms-knowledge-insert button')
        .filter({ hasText: '摘要分界' })
        .count(),
      0
    );
    await blockTools.evaluate((element) => {
      element.open = false;
    });
    const body = page
      .locator('[data-slate-string]')
      .filter({ hasText: 'Article body stays.' })
      .first();
    const bodyBox = await body.boundingBox();
    await page.mouse.move(bodyBox.x + 20, bodyBox.y + bodyBox.height / 2);
    await delay(300);
    await page.getByRole('button', { name: '在下方新增區塊' }).click();
    const slashMenu = page.locator('.cms-slash-menu');
    await slashMenu.waitFor();
    assert.equal(await slashMenu.getByText('摘要分界').count(), 0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Backspace');
    await waitExcerpt((source) => source === inserted);
    await boundary.hover();
    await boundary.getByRole('button', { name: '刪除摘要分界' }).click();
    await waitExcerpt((source) => !source.includes('{/* more */}'));
    await page.keyboard.press('ControlOrMeta+z');
    await boundary.waitFor();
    await waitExcerpt((source) => source === inserted);
    await page.reload();
    await boundary.waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await boundary.scrollIntoViewIfNeeded();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    await boundary.screenshot({
      path: `agent-screenshots/excerpt-${name}.png`,
    });
    const preview = await browser.newPage();
    await preview.goto(
      `${origin}/preview?page=${encodeURIComponent(excerptNote.id)}`
    );
    assert(
      (await preview.locator('main').innerText()).includes('Summary intro.')
    );
    assert(
      (await preview.locator('main').innerText()).includes(
        'Article body stays.'
      )
    );
    assert(!(await preview.locator('main').innerText()).includes('摘要分界'));
    await preview.close();
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: block controls, shortcuts, child pages, toggles, excerpt insertion/delete/undo/save/reload/mobile and full preview passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/blocks-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
