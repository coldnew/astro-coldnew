import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-multi-browser-'))
);
let server;
const browsers = [];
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
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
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
    if (i > 160 || server.exitCode !== null || server.signalCode !== null)
      throw Error(logs || 'Test server stopped');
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

  const note = (
    await api('page', {
      frontmatter: { title: 'Shared browser fixture', workspaceId: 'blog' },
      // Long enough to scroll, so a remote reload can be checked for keeping
      // the reader's place.
      markdown: `First paragraph.\n\nSecond paragraph.\n\n${Array.from(
        { length: 40 },
        (_, index) => `Filler paragraph ${index + 1}.\n\n`
      ).join('')}Reading target.\n`,
    })
  ).post;
  const errors = [];
  const clients = [];
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    browsers.push(browser);
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    // Pages on a LAN address are not a secure context: no randomUUID.
    await page.addInitScript(() => {
      delete Crypto.prototype.randomUUID;
    });
    page.on('pageerror', (error) =>
      errors.push(`${engine.name()}: ${error.message}`)
    );
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: 'First paragraph.' })
      .waitFor();
    await page.evaluate(() => {
      window.__multiBrowserMarker = 'same-document';
    });
    clients.push(page);
  }
  const [a, b] = clients;
  for (const client of clients)
    await client
      .locator('.cms-page-presence')
      .filter({ hasText: '其他視窗正在檢視' })
      .waitFor();

  const title = (page) =>
    page.getByRole('textbox', { name: '筆記標題', exact: true });
  const text = (page, value) =>
    page.locator('[data-slate-string]').filter({ hasText: value });
  const endOfParagraph = async (page, fragment) => {
    await text(page, fragment).first().click();
    await page.evaluate((fragment) => {
      const leaf = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent.includes(fragment)
      );
      const range = document.createRange();
      range.selectNodeContents(leaf);
      range.collapse(false);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }, fragment);
    await delay(150);
  };
  const append = async (page, value, prepared = false) => {
    if (!prepared) await endOfParagraph(page, 'First paragraph.');
    await page.keyboard.type(value);
  };
  await title(a).fill('Title synchronized from Chromium');
  await b.waitForFunction(
    () =>
      document.querySelector('[aria-label="筆記標題"]')?.value ===
      'Title synchronized from Chromium'
  );
  const savedNote = (await api(`page?id=${note.id}`)).post;
  note.path = savedNote.path;

  // MB03: a clean remote reload keeps B's caret, focus and reading place.
  // Put the caret after "Reading" the way a click there would.
  const caret = (page, selector) =>
    page.evaluate((selector) => {
      const element = [...document.querySelectorAll(selector)].find(
        (item) => item.textContent === 'Reading target.'
      );
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const node = walker.nextNode();
      window.getSelection()?.setBaseAndExtent(node, 7, node, 7);
    }, selector);
  await text(b, 'Reading target.').click();
  await caret(b, '[data-slate-string]');
  await delay(100);
  await b.evaluate(() => window.scrollBy(0, -120));
  const place = (page) =>
    page.evaluate(() => {
      const selection = window.getSelection();
      const node = selection?.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      const target = [...document.querySelectorAll('[data-slate-string]')]
        .find((leaf) => leaf.textContent === 'Reading target.')
        ?.getBoundingClientRect().top;
      return {
        text: node?.textContent,
        offset: selection?.anchorOffset,
        focused: Boolean(element && document.activeElement?.contains(element)),
        top: Math.round(target ?? -1),
      };
    });
  const before = await place(b);
  assert.deepEqual(
    { text: before.text, offset: before.offset, focused: before.focused },
    { text: 'Reading target.', offset: 7, focused: true }
  );
  const blockIds = (page) =>
    page
      .locator('[data-yoopta-block-id]')
      .evaluateAll((elements) =>
        elements.map((element) => element.dataset.yooptaBlockId)
      );
  const idsBefore = await blockIds(b);
  const receivedRequests = [];
  const sentSaves = [];
  b.on('request', (request) => {
    if (
      request.method() === 'GET' &&
      /\/api\/workspace\/(?:page|pages)(?:\?|$)/.test(request.url())
    )
      receivedRequests.push(request.url());
  });
  a.on('request', (request) => {
    if (
      request.url().endsWith('/api/workspace/save') &&
      request.method() === 'POST'
    )
      sentSaves.push(request.postDataJSON());
  });
  await a.locator('.cms-save-status[data-state="saved"]').waitFor();
  receivedRequests.length = 0;
  await append(a, ' Saved from Chromium.');
  await text(b, 'Saved from Chromium.').waitFor();
  assert.deepEqual(
    await blockIds(b),
    idsBefore,
    'An ordinary remote text edit keeps every live block ID'
  );
  assert(
    sentSaves.some((input) => input.patch && input.markdown === undefined),
    'Expected an incremental save request'
  );
  assert(
    !receivedRequests.some((url) => /\/page\?/.test(url)),
    'A matching SSE delta avoids a full page GET'
  );
  assert(
    !receivedRequests.some((url) => /\/pages$/.test(url)),
    'A same-page edit must not download the workspace body list'
  );
  const timing = await b.evaluate(() =>
    performance
      .getEntriesByName('notes:sync-apply')
      .map((entry) => ({ duration: entry.duration, ...entry.detail }))
  );
  assert(
    timing.some((entry) => entry.kind === 'incremental' && entry.changed === 1),
    JSON.stringify(timing)
  );
  console.log(
    'Incremental sync:',
    JSON.stringify({
      blockIdsRetained: idsBefore.length,
      requests: receivedRequests.map(
        (url) => new URL(url).pathname + new URL(url).search
      ),
      apply: timing.at(-1),
    })
  );
  await delay(600);
  const after = await place(b);
  assert.equal(after.text, 'Reading target.', JSON.stringify(after));
  assert.equal(after.offset, 7, JSON.stringify(after));
  assert(after.focused, JSON.stringify(after));
  assert(
    Math.abs(after.top - before.top) <= 4,
    JSON.stringify({ before, after })
  );
  await b.keyboard.type('X');
  await text(b, 'ReadingX target.').waitFor();
  await b.keyboard.press('Backspace');
  await text(b, 'Reading target.').waitFor();
  await b.locator('.cms-save-status[data-state="saved"]').waitFor();
  await text(a, 'Reading target.').waitFor();

  // The same in the MDX source editor.
  const sourceButton = (page, name) =>
    page.getByRole('button', { name, exact: true }).first();
  await sourceButton(b, 'MDX 原始碼').click();
  await b.locator('.cm-content').waitFor();
  // CodeMirror renders only the lines on screen; scroll to the last one.
  await b.evaluate(() => {
    const scroller = document.querySelector('.cm-scroller');
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  const line = b.locator('.cm-line').filter({ hasText: 'Reading target.' });
  await line.click();
  await caret(b, '.cm-line');
  await delay(100);
  const sourcePlace = () =>
    b.evaluate(() => {
      const selection = window.getSelection();
      const node = selection?.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      return {
        text: element?.closest('.cm-line')?.textContent,
        offset: selection?.anchorOffset,
        focused: document.activeElement?.classList.contains('cm-content'),
        top: Math.round(
          [...document.querySelectorAll('.cm-line')]
            .find((item) => item.textContent === 'Reading target.')
            ?.getBoundingClientRect().top ?? -1
        ),
      };
    });
  const sourceBefore = await sourcePlace();
  assert.equal(sourceBefore.offset, 7, JSON.stringify(sourceBefore));
  const sourceLength = () =>
    b.evaluate(() =>
      Number(document.querySelector('.cms-mdx-source')?.dataset.documentLength)
    );
  const lengthBefore = await sourceLength();
  await append(a, ' Source refresh.');
  // The changed first line is off screen, so CodeMirror may not render it.
  await b.waitForFunction(
    (length) =>
      Number(
        document.querySelector('.cms-mdx-source')?.dataset.documentLength
      ) > length,
    lengthBefore
  );
  await delay(600);
  const sourceAfter = await sourcePlace();
  assert.deepEqual(
    { ...sourceAfter, top: undefined },
    { ...sourceBefore, top: undefined },
    JSON.stringify({ sourceBefore, sourceAfter })
  );
  assert(
    Math.abs(sourceAfter.top - sourceBefore.top) <= 4,
    JSON.stringify({ sourceBefore, sourceAfter })
  );
  await sourceButton(b, '視覺編輯').click();
  await text(b, 'Source refresh.').waitFor();
  await a.locator('.cms-save-status[data-state="saved"]').waitFor();
  await a.locator('.cms-save-status[data-state="saved"]').waitFor();
  assert.equal(
    await b.evaluate(() => window.__multiBrowserMarker),
    'same-document'
  );

  // Two independent browser connections edit different paragraphs before either saves.
  await endOfParagraph(b, 'Second paragraph.');
  await b.clock.install();
  await b.clock.pauseAt(new Date());
  await b.keyboard.type(' Firefox disjoint edit.');
  await append(a, ' Chromium disjoint edit.');
  await a.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await text(b, 'Chromium disjoint edit.').waitFor();
  await text(b, 'Firefox disjoint edit.').waitFor();
  assert.equal(await b.locator('.cms-error').count(), 0);
  await text(b, 'Firefox disjoint edit.').first().click();
  await b.getByLabel('區塊工具', { exact: true }).click();
  await b.getByRole('button', { name: '撤銷', exact: true }).click();
  await text(b, 'Firefox disjoint edit.').waitFor({ state: 'detached' });
  await text(b, 'Chromium disjoint edit.').waitFor();
  await b.getByRole('button', { name: '重做', exact: true }).click();
  await b.getByLabel('區塊工具', { exact: true }).click();
  await text(b, 'Firefox disjoint edit.').waitFor();
  await b.clock.resume();
  await b.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await text(a, 'Firefox disjoint edit.').waitFor();
  await b.locator('.cms-save-status[data-state="saved"]').waitFor();
  let shared = (await api(`page?id=${note.id}`)).post;
  assert(shared.markdown.includes('Chromium disjoint edit.'));
  assert(shared.markdown.includes('Firefox disjoint edit.'));

  // Force a true revision race: hold A's event stream while B commits, then
  // let A submit its older revision. A must rebase a definite 409 rejection.
  const raceTitle = 'Title after revision race';
  await a.context().setOffline(true);
  await title(a).fill(raceTitle);
  await text(b, 'Second paragraph.').first().click();
  await b.keyboard.press(
    process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
  );
  await b.keyboard.type(' Remote during disconnect.');
  await b.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await b.locator('.cms-save-status[data-state="saved"]').waitFor();
  await a.context().setOffline(false);
  await a.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await title(b).waitFor();
  await b
    .waitForFunction(
      (value) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === value,
      raceTitle
    )
    .catch(async (error) => {
      console.log(
        'Race A',
        await a
          .locator('.cms-save-status, .cms-error, .cms-save-error')
          .allTextContents()
      );
      console.log(
        'Race B',
        await b
          .locator('.cms-save-status, .cms-error, .cms-save-error')
          .allTextContents()
      );
      console.log('Race disk', (await api(`page?id=${note.id}`)).post);
      throw error;
    });
  await text(a, 'Remote during disconnect.').waitFor();
  await a.locator('.cms-save-status[data-state="saved"]').waitFor();
  shared = (await api(`page?id=${note.id}`)).post;
  assert.equal(shared.frontmatter.title, raceTitle);
  assert(shared.markdown.includes('Remote during disconnect.'));
  note.path = shared.path;

  // Deterministically submit an older revision: pause A's POST after its
  // immutable request is persisted, commit B, then release the held request.
  let releaseSave;
  let signalSave;
  let held = false;
  const saveGate = new Promise((resolve) => {
    releaseSave = resolve;
  });
  const saveStarted = new Promise((resolve) => {
    signalSave = resolve;
  });
  let rejectedRevisions = 0;
  a.on('response', (response) => {
    if (
      response.url().endsWith('/api/workspace/save') &&
      response.status() === 409
    )
      rejectedRevisions++;
  });
  await a.route('**/api/workspace/save', async (route) => {
    if (!held) {
      held = true;
      signalSave();
      await saveGate;
    }
    await route.continue();
  });
  await title(a).fill('Title after concurrent save');
  await a.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await saveStarted;
  await text(b, 'Second paragraph.').first().click();
  await b.keyboard.press(
    process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
  );
  await b.keyboard.type(' Concurrent remote edit.');
  await b.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await b.locator('.cms-save-status[data-state="saved"]').waitFor();
  releaseSave();
  await b.waitForFunction(
    () =>
      document.querySelector('[aria-label="筆記標題"]')?.value ===
      'Title after concurrent save'
  );
  await text(a, 'Concurrent remote edit.').waitFor();
  await a.locator('.cms-save-status[data-state="saved"]').waitFor();
  assert(
    rejectedRevisions >= 1,
    'Expected an actual 409 followed by automatic rebase'
  );
  await a.unroute('**/api/workspace/save');
  shared = (await api(`page?id=${note.id}`)).post;
  assert.equal(shared.frontmatter.title, 'Title after concurrent save');
  assert(shared.markdown.includes('Concurrent remote edit.'));
  note.path = shared.path;

  // Settle the Slate selection before freezing its animation/debounce timers.
  await endOfParagraph(b, 'First paragraph.');
  // Freeze B's debounce timers so A can save while B has unsaved edits.
  await b.clock.pauseAt(new Date());
  await b.route('**/api/workspace/**', (route) =>
    route.request().method() === 'GET' ||
    route.request().url().endsWith('/presence')
      ? route.continue()
      : route.abort()
  );
  await append(b, ' Firefox local draft.', true);
  await a
    .locator('.cms-page-presence')
    .filter({ hasText: '其他視窗正在編輯' })
    .waitFor();
  await append(a, ' Chromium remote change.');
  await a.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await text(a, 'Chromium remote change.').waitFor();
  await b
    .locator('.cms-error')
    .filter({ hasText: '此頁已在其他地方修改' })
    .waitFor()
    .catch(async (error) => {
      console.log(
        'A',
        await a.locator('.cms-save-status, .cms-error').allTextContents()
      );
      console.log(
        'B',
        await b
          .locator('.cms-save-status, .cms-error, .cms-save-error')
          .allTextContents()
      );
      console.log('B text', (await b.locator('body').innerText()).slice(-7000));
      throw error;
    });
  await text(b, 'Firefox local draft.').waitFor();
  const disk = await readFile(path.join(pages, note.path), 'utf8');
  assert(disk.includes('Chromium remote change.'));
  assert(!disk.includes('Firefox local draft.'));

  // A clean browser follows the stable ID after an external rename.
  const moved = 'blog/renamed-between-browsers.mdx';
  await rename(path.join(pages, note.path), path.join(pages, moved));
  await a.waitForURL((url) => url.searchParams.get('path') === moved);
  await text(a, 'Chromium remote change.').waitFor();
  await text(b, 'Firefox local draft.').waitFor();
  assert.equal(
    await a.evaluate(() => window.__multiBrowserMarker),
    'same-document'
  );
  await a
    .locator('.cms-page-presence')
    .filter({ hasText: '其他視窗正在編輯' })
    .waitFor();
  await b.clock.resume();
  await b.context().setOffline(true);
  await b
    .locator('.cms-page-presence')
    .filter({ hasText: '同頁連線確認中' })
    .waitFor();
  await b.context().setOffline(false);
  await b
    .locator('.cms-page-presence')
    .filter({ hasText: '其他視窗正在檢視' })
    .waitFor();
  await b.close();
  await a.waitForFunction(() => !document.querySelector('.cms-page-presence'));
  assert.deepEqual(errors, []);
  console.log(
    'Chromium + Firefox simultaneously (without crypto.randomUUID): incremental requests and scoped SSE deltas, stable live block IDs, no redundant full page/workspace download, title/body live sync, disjoint body/metadata auto-merge, local undo/redo retains remote edits, definite 409 rebases automatically, disconnected edits converge, caret/focus/scroll kept on remote reload in visual and MDX source, same-paragraph conflict preserves local input and disk, stable-ID rename, presence, reconnect and closing a peer passed.'
  );
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exited;
  }
  await rm(root, { recursive: true, force: true });
}
