import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';
import { appErrors } from '../lib/page-errors.mjs';
import { settleFocus } from '../lib/steady.mjs';

// Text selection across paragraphs: drag, Shift+click and Shift+arrows
// select partial text over several blocks in every engine, and deleting,
// typing over and formatting that selection edit the note through the
// editor (one undo step each).

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-cross-selection-'))
);
const SOURCE =
  'Alpha first line here.\n\nBravo second line here.\n\nCharlie third line here.\n';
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
  const BROWSERS = (
    process.env.TEST_BROWSER ?? 'chromium,firefox,webkit'
  ).split(',');
  for (const engine of [chromium, firefox, webkit].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Cross ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Cross ${name}`, workspaceId: home },
        markdown: SOURCE,
      })
    ).post;
    const saved = async (check, label) => {
      for (let i = 0; ; i++) {
        const markdown = (await api(`page?id=${note.id}`)).post.markdown;
        if (check(markdown)) return markdown;
        if (i > 100) throw Error(`${name} ${label}:\n${markdown}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    // Only Chromium lets a test read the clipboard.
    const clipboard = name === 'chromium';
    if (clipboard)
      await page
        .context()
        .grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    if (!process.env.CI) page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', appErrors(errors, origin));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const leaf = (text) =>
      page
        .locator('.yoopta-editor [data-slate-string]')
        .filter({ hasText: text })
        .first();
    await leaf('Charlie').waitFor();
    const selected = () =>
      page.evaluate(() =>
        getSelection().toString().replaceAll('﻿', '').replace(/\n+/g, '|')
      );
    /** The screen point of a character offset inside a paragraph. */
    const at = (text, offset) =>
      leaf(text).evaluate((element, offset) => {
        const node = element.firstChild;
        const range = document.createRange();
        range.setStart(node, offset);
        range.collapse(true);
        const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
        return { x: rect.left + 0.5, y: rect.top + rect.height / 2 };
      }, offset);
    const clickAt = async (text, offset, modifiers) => {
      const point = await at(text, offset);
      if (modifiers) await page.keyboard.down(modifiers);
      await page.mouse.click(point.x, point.y);
      if (modifiers) await page.keyboard.up(modifiers);
      await settleFocus(page);
    };
    const drag = async ([fromText, from], [toText, to]) => {
      // Start from a caret, with no toolbar left over the text (undo can
      // restore a selection, and Escape does not collapse it everywhere).
      await page.keyboard.press('ArrowRight');
      await page
        .locator('.cms-format-toolbar')
        .waitFor({ state: 'hidden', timeout: 3000 })
        .catch(() => {});
      const a = await at(fromText, from),
        b = await at(toText, to);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 25 });
      await page.mouse.up();
      await settleFocus(page);
    };
    const stays = async (expected, label) => {
      await page
        .waitForFunction(
          (text) =>
            getSelection()
              .toString()
              .replaceAll('﻿', '')
              .replace(/\n+/g, '|') === text,
          expected,
          { timeout: 5000 }
        )
        .catch(async () => {
          assert.equal(await selected(), expected, `${name}: ${label}`);
        });
      await delay(400);
      assert.equal(await selected(), expected, `${name}: ${label} stays`);
    };
    // Ask the page, not the host: Playwright's WebKit reports a Mac on Linux.
    const mac = await page.evaluate(() => navigator.platform.startsWith('Mac'));
    const undo = () => page.keyboard.press(mac ? 'Meta+z' : 'Control+z');

    // A drag from the middle of one paragraph into another selects the text
    // between them, not just the first paragraph and not whole blocks.
    await drag(['Alpha', 6], ['Charlie', 7]);
    await stays(
      'first line here.|Bravo second line here.|Charlie',
      'drag across three paragraphs'
    );
    assert.equal(
      await page.locator('[data-block-selected="true"]').count(),
      0,
      `${name}: a text selection, not a block selection`
    );
    // Backwards too.
    await drag(['Charlie', 7], ['Bravo', 6]);
    await stays('second line here.|Charlie', 'backward drag');

    // Deleting joins the two ends into one paragraph, as one undo step.
    await drag(['Alpha', 6], ['Charlie', 8]);
    await stays(
      'first line here.|Bravo second line here.|Charlie ',
      'drag before delete'
    );
    await page.keyboard.press('Backspace');
    await saved(
      (md) => md === 'Alpha third line here.\n',
      'backspace joins paragraphs'
    );
    // The caret sits at the join and typing goes there.
    await page.keyboard.type('X');
    await saved(
      (md) => md === 'Alpha Xthird line here.\n',
      'caret at the join'
    );
    await undo();
    await saved((md) => md === 'Alpha third line here.\n', 'undo typing');
    await undo();
    await saved((md) => md === SOURCE, 'one undo restores the paragraphs');
    await leaf('Charlie').waitFor();

    // Typing over a cross-paragraph selection replaces it.
    await drag(['Bravo', 6], ['Charlie', 8]);
    await stays('second line here.|Charlie ', 'drag before typing');
    await page.keyboard.type('Z');
    await saved(
      (md) => md === 'Alpha first line here.\n\nBravo Zthird line here.\n',
      'typing replaces the selection'
    );
    await undo();
    await saved(
      (md) => md.includes('Bravo Z') === false,
      'undo the typed letter'
    );
    await undo();
    await saved((md) => md === SOURCE, 'undo the replacement');
    await leaf('Charlie').waitFor();

    // ⌘B formats every selected part and keeps the selection.
    await drag(['Alpha', 6], ['Bravo', 5]);
    await stays('first line here.|Bravo', 'drag before bold');
    await page.keyboard.press(mac ? 'Meta+b' : 'Control+b');
    await saved(
      (md) =>
        md ===
        'Alpha **first line here.**\n\n**Bravo** second line here.\n\nCharlie third line here.\n',
      'bold across paragraphs'
    );
    await stays('first line here.|Bravo', 'selection kept after bold');
    await undo();
    await saved((md) => md === SOURCE, 'undo bold');
    await leaf('Charlie').waitFor();

    if (clipboard) {
      const mod = mac ? 'Meta' : 'Control';
      const read = () => page.evaluate(() => navigator.clipboard.readText());
      // Copy keeps the text and the paragraph breaks.
      await drag(['Alpha', 6], ['Bravo', 5]);
      await stays('first line here.|Bravo', 'drag before copy');
      await page.keyboard.press(`${mod}+c`);
      assert.match(await read(), /^first line here\.\n+Bravo$/);
      // Cut takes the text out as one undo step.
      await page.keyboard.press(`${mod}+x`);
      await saved(
        (md) => md === 'Alpha  second line here.\n\nCharlie third line here.\n',
        'cut joins paragraphs'
      );
      assert.match(await read(), /^first line here\.\n+Bravo$/);
      await undo();
      await saved((md) => md === SOURCE, 'undo cut');
      await leaf('Charlie').waitFor();
      // Paste replaces a cross-paragraph selection.
      await page.evaluate(() => navigator.clipboard.writeText('PASTED'));
      await drag(['Bravo', 6], ['Charlie', 8]);
      await stays('second line here.|Charlie ', 'drag before paste');
      await page.keyboard.press(`${mod}+v`);
      await saved(
        (md) =>
          md === 'Alpha first line here.\n\nBravo PASTEDthird line here.\n',
        'paste replaces the selection'
      );
      await undo();
      await saved((md) => md === SOURCE, 'undo paste');
      await leaf('Charlie').waitFor();
    }

    // Shift+click extends from the caret into another paragraph.
    await clickAt('Alpha', 6);
    await clickAt('Charlie', 7, 'Shift');
    await stays(
      'first line here.|Bravo second line here.|Charlie',
      'shift+click across paragraphs'
    );
    assert.equal(
      await page.locator('[data-block-selected="true"]').count(),
      0,
      `${name}: shift+click selects text, not blocks`
    );

    // Shift+arrows cross the paragraph edge and keep extending.
    await clickAt('Alpha', 17);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    const down = await selected();
    assert(
      // From before "here.", each line down keeps the column.
      down.startsWith('here.|Bravo second line here.|Charlie '),
      `${name}: shift+down twice: ${JSON.stringify(down)}`
    );
    await clickAt('Bravo', 23);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
    // Firefox leaves out the paragraph break at either end of the text.
    const trimmed = async () => (await selected()).replace(/^\||\|$/g, '');
    await page.waitForFunction(() => getSelection().toString().includes('Ch'));
    assert.equal(await trimmed(), 'Ch', `${name}: shift+right past the end`);
    assert(
      await page.evaluate(() =>
        getSelection()
          .anchorNode.parentElement.closest('[data-yoopta-block-id]')
          .textContent.startsWith('Bravo')
      ),
      `${name}: the selection still starts in the paragraph it left`
    );
    // Firefox can drop the click into the previous cross-block selection:
    // start over until the selection reaches the paragraph above.
    for (let attempt = 0; attempt < 3; attempt++) {
      await clickAt('Bravo', 0);
      for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft');
      const reached = await page
        .waitForFunction(
          () => getSelection().toString().includes('here.'),
          undefined,
          { timeout: 5000 }
        )
        .then(
          () => true,
          () => false
        );
      if (reached) break;
    }
    assert.equal(
      await trimmed(),
      'here.',
      `${name}: shift+left past the start`
    );

    // An arrow collapses it and the caret edits a single paragraph again.
    await page.keyboard.press('ArrowRight');
    await settleFocus(page);
    await page.keyboard.type('Q');
    await saved(
      (md) => md.includes('\n\nQBravo second') || md.includes('here.Q\n'),
      'arrow collapses back to normal editing'
    );
    await undo();
    await saved((md) => md === SOURCE, 'undo the normal edit');

    // Mouse events a touch or Pencil sends afterwards are not a mouse drag:
    // the selection the touch made stays, and no shared host appears.
    for (const pointerType of ['touch', 'pen']) {
      // WebKit only keeps a script's selection in the focused paragraph.
      await clickAt('Alpha', 2);
      const shared = await leaf('Alpha').evaluate((element, pointerType) => {
        const node = element.firstChild;
        const rect = element.getBoundingClientRect();
        const at = { clientX: rect.left + 8, clientY: rect.top + 8 };
        element.dispatchEvent(
          new PointerEvent('pointerdown', { bubbles: true, pointerType, ...at })
        );
        getSelection().setBaseAndExtent(node, 0, node, 5);
        element.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, button: 0, ...at })
        );
        document.dispatchEvent(
          new MouseEvent('mousemove', {
            bubbles: true,
            buttons: 1,
            clientX: rect.left + 120,
            clientY: rect.bottom + 80,
          })
        );
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return document
          .querySelector('.yoopta-editor')
          .hasAttribute('contenteditable');
      }, pointerType);
      assert.equal(
        shared,
        false,
        `${name}: ${pointerType} is not a mouse drag`
      );
      await stays('Alpha', `${pointerType} selection kept`);
    }
    // A real mouse press afterwards drags across paragraphs again.
    await drag(['Alpha', 6], ['Bravo', 5]);
    await stays('first line here.|Bravo', 'mouse drag after touch');

    // Inside one paragraph nothing changes.
    await clickAt('Bravo', 0);
    // After the cross-paragraph drag the paragraph comes back first; a key
    // pressed before its caret is there was lost once in CI (WebKit).
    await page.waitForFunction(() => {
      const caret = getSelection();
      return (
        caret?.isCollapsed &&
        caret.anchorOffset === 0 &&
        caret.anchorNode?.textContent?.startsWith('Bravo')
      );
    });
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
    await stays('Bravo', 'shift+right inside one paragraph');
    assert.equal(
      await page.locator('.yoopta-editor[contenteditable="true"]').count(),
      0,
      `${name}: one-paragraph selections keep the paragraph editor`
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: drag, shift+click and shift+arrows select across paragraphs; delete joins, typing replaces and ⌘B formats them${clipboard ? ', copy, cut and paste work' : ''} with one undo each; arrows return to normal editing passed.`
    );
  }
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
