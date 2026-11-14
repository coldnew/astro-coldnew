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
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

/**
 * AI direct editing in real browsers: a scripted model reads a note and
 * edits it; the open editor reloads in place, the chat lists the change,
 * 還原 restores it, and an editor with unsaved text is never overwritten.
 * No paid model, no deploy: temporary workspace only.
 */
const model = createHttpServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', async () => {
    const { messages } = JSON.parse(body);
    const lastUser = messages.findLast((m) => m.role === 'user').content;
    const tools = messages
      .slice(messages.findLastIndex((m) => m.role === 'user') + 1)
      .filter((m) => m.role === 'tool')
      .map((m) => JSON.parse(m.content));
    const call = (name, args) => ({
      content: '',
      tool_calls: [
        {
          id: `call-${tools.length}`,
          type: 'function',
          function: { name, arguments: JSON.stringify(args) },
        },
      ],
    });
    const [, word, id] = lastUser.match(/^(\S+) (\S+)$/) ?? [];
    let message;
    if (!id) message = { content: `收到：${lastUser}` };
    else if (tools.length === 0) message = call('read_note', { id });
    else if (tools.length === 1)
      message = call('edit_note', {
        id,
        revision: tools[0].revision,
        edits: [
          {
            old_text: word === '衝突改' ? '第一段再改。' : '第一段原文。',
            new_text: `第一段${word}。`,
          },
        ],
      });
    else {
      // A slow answer leaves time to see the AI marked on the open page.
      if (word === '慢改') await delay(2500);
      message = tools[1].ok
        ? { content: `已修改 [${tools[0].title}](page:${id})。` }
        : { content: `失敗：${tools[1].error}` };
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message }] }));
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-ai-edit-'))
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
  const settings = await api('settings');
  await api('settings', {
    ...settings,
    enabled: true,
    endpoint: `http://127.0.0.1:${model.address().port}/v1/chat/completions`,
    model: 'fake',
    allowEdits: true,
  });

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        frontmatter: { title: `AI 編輯 ${name}`, workspaceId: 'personal' },
        markdown: '第一段原文。\n\n第二段。\n',
      })
    ).post;
    const browser = await engine.launch();
    browsers.push(browser);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    const open = async (url) => {
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`));
      await page.goto(url);
      return page;
    };
    const editor = await open(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
    );
    const text = (value) =>
      editor.locator('[data-slate-string]').filter({ hasText: value });
    await text('第一段原文。').waitFor();
    await editor.evaluate(() => {
      window.__aiEditMarker = 'same-document';
    });

    const chat = await open(
      `${origin}/app?workspace=personal&view=chat&chat=new`
    );
    await chat
      .locator('.cms-chat-notice.edits')
      .filter({ hasText: 'AI 可直接修改' })
      .waitFor();
    const ask = async (question) => {
      const box = chat.getByRole('textbox', { name: '詢問 AI' });
      await box.fill(question);
      await box.press('Enter');
    };
    await ask(`AI改寫 ${note.id}`);
    const card = chat.getByRole('group', { name: `AI 修改：AI 編輯 ${name}` });
    await card.first().waitFor();
    assert.match(await card.first().innerText(), /\+1\s*−1/);
    // The open editor reloads in place.
    await text('第一段AI改寫。').waitFor();
    assert.equal(
      await editor.evaluate(() => window.__aiEditMarker),
      'same-document'
    );
    const file = path.join(pages, note.path);
    assert((await readFile(file, 'utf8')).includes('第一段AI改寫。'));

    // Undo from the chat restores the note everywhere.
    await card.first().getByRole('button', { name: '還原' }).click();
    await card.first().filter({ hasText: '已還原' }).waitFor();
    await text('第一段原文。').waitFor();
    assert((await readFile(file, 'utf8')).includes('第一段原文。'));

    // While an answer is changing the page, the editor says so.
    await ask(`慢改 ${note.id}`);
    const presence = editor.locator('.cms-page-presence[data-ai]');
    await presence.filter({ hasText: 'AI 正在修改此頁' }).waitFor();
    await text('第一段慢改。').waitFor();
    await presence.waitFor({ state: 'detached' });
    await chat
      .getByRole('group', { name: `AI 修改：AI 編輯 ${name}` })
      .nth(1)
      .getByRole('button', { name: '還原' })
      .click();
    await text('第一段原文。').waitFor();

    // An editor with unsaved text is never overwritten by the AI. Place the
    // caret first, then freeze its timers so the text stays unsaved.
    await text('第二段。').click();
    await editor.evaluate(() => {
      const leaf = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent === '第二段。'
      );
      const node = leaf?.firstChild;
      if (node) window.getSelection()?.setBaseAndExtent(node, 3, node, 3);
    });
    await delay(200);
    await editor.clock.install();
    await editor.clock.pauseAt(new Date());
    await editor.route('**/api/workspace/**', (route) =>
      route.request().method() === 'GET' ||
      route.request().url().endsWith('/presence')
        ? route.continue()
        : route.abort()
    );
    await editor.keyboard.type('本機草稿');
    await text('本機草稿')
      .waitFor()
      .catch(async (error) => {
        console.log(
          name,
          JSON.stringify(
            await editor.locator('[data-slate-editor]').first().innerText()
          ),
          await editor.evaluate(() =>
            document.activeElement?.outerHTML.slice(0, 200)
          )
        );
        throw error;
      });
    await ask(`再改 ${note.id}`);
    await chat
      .getByRole('group', { name: `AI 修改：AI 編輯 ${name}` })
      .nth(2)
      .waitFor();
    await text('第一段再改。').waitFor();
    await text('本機草稿').waitFor();
    assert.equal(await editor.locator('.cms-error').count(), 0);
    assert((await readFile(file, 'utf8')).includes('第一段再改。'));
    assert(!(await readFile(file, 'utf8')).includes('本機草稿'));
    await editor.unroute('**/api/workspace/**');
    await editor.clock.resume();
    await editor.keyboard.press(
      process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
    );
    await editor.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert((await readFile(file, 'utf8')).includes('本機草稿'));

    // Settle Slate's selection before freezing the debounce/animation clock.
    await text('第一段再改。').click();
    await editor.evaluate(() => {
      const leaf = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent === '第一段再改。'
      );
      const node = leaf?.firstChild;
      if (node)
        window
          .getSelection()
          ?.setBaseAndExtent(
            node,
            node.textContent.length,
            node,
            node.textContent.length
          );
    });
    await delay(200);
    // AI edits a genuinely overlapping paragraph: preserve both sides.
    await editor.clock.pauseAt(new Date());
    await editor.route('**/api/workspace/**', (route) =>
      route.request().method() === 'GET' ||
      route.request().url().endsWith('/presence')
        ? route.continue()
        : route.abort()
    );
    await editor.keyboard.type('同段本機');
    await text('同段本機').waitFor();
    assert(
      (await text('同段本機').first().innerText()).includes('第一段再改。'),
      'Fixture must edit the same paragraph as AI'
    );
    await ask(`衝突改 ${note.id}`);
    await chat
      .getByRole('group', { name: `AI 修改：AI 編輯 ${name}` })
      .nth(3)
      .waitFor();
    await editor
      .locator('.cms-error')
      .filter({ hasText: '此頁已在其他地方修改' })
      .waitFor()
      .catch(async (error) => {
        console.log(
          'Overlap',
          name,
          await editor
            .locator('.cms-save-status, .cms-error, .cms-save-error')
            .allTextContents(),
          await editor.locator('[data-slate-string]').allTextContents(),
          await readFile(file, 'utf8'),
          await chat
            .getByRole('group', { name: `AI 修改：AI 編輯 ${name}` })
            .nth(3)
            .innerText()
        );
        throw error;
      });
    await text('同段本機').waitFor();
    const conflictDisk = await readFile(file, 'utf8');
    assert(conflictDisk.includes('第一段衝突改。'));
    assert(!conflictDisk.includes('同段本機'));

    // The chat fits a phone.
    await chat.setViewportSize({ width: 390, height: 844 });
    await chat.waitForFunction(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    assert.deepEqual(errors, []);
    await browser.close();
  }
  console.log(
    'AI direct edit passed in Chromium and Firefox: open editor reloads in place and shows 「AI 正在修改此頁」 during the answer, change card, undo restores, disjoint unsaved edits automatically merge and save, overlapping edits preserve both sides, 390px.'
  );
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  model.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exited;
  }
  await rm(root, { recursive: true, force: true });
}
