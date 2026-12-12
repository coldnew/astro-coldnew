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
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * Inline AI (⌘J, /ai, Space on an empty line, selection 「問 AI」): a
 * streamed preview in the page that changes the note only on 取代／插入.
 * A scripted streaming gateway answers by instruction.
 */
const requests = [];
const gateway = createHttpServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', async () => {
    // The settings page lists models.
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: [{ id: 'fake-inline' }] }));
      return;
    }
    const parsed = JSON.parse(body);
    requests.push(parsed);
    const users = parsed.messages.filter((m) => m.role === 'user');
    const first = String(users[0]?.content ?? '');
    const last = String(users.at(-1)?.content ?? '');
    let answer = `收到：${last.slice(0, 20)}`;
    if (last === '再短一點') answer = '短版。';
    else if (first.includes('改善這段文字')) answer = '改寫後的第二段。';
    else if (first.includes('接續撰寫')) answer = '- 接續第一點\n- 接續第二點';
    else if (first.includes('翻成英文')) answer = 'Translated first paragraph.';
    const chunks = [answer.slice(0, 3), answer.slice(3)];
    if (!parsed.stream) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: answer } }] }));
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    for (const [index, chunk] of chunks.entries()) {
      if (res.destroyed) return;
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: chunk }, ...(index === chunks.length - 1 ? { finish_reason: 'stop' } : {}) }] })}\n\n`
      );
      // A visible pause between chunks: the preview is streamed.
      await delay(first.includes('慢') ? 3000 : 250);
    }
    res.write('data: [DONE]\n\n');
    res.end();
  });
});
await new Promise((resolve) => gateway.listen(0, '127.0.0.1', resolve));

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-inline-ai-'))
);
let server;
let browser;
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
  await api('settings', {
    ...(await api('settings')),
    enabled: true,
    endpoint: `http://127.0.0.1:${gateway.address().port}/v1/chat/completions`,
    model: 'fake-inline',
  });
  await mkdir('agent-screenshots', { recursive: true });

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  const VIEWPORTS = [
    { width: 1440, height: 900, label: '1440' },
    { width: 390, height: 844, label: '390' },
  ];
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    browser = withoutServiceWorker(await engine.launch());
    for (const viewport of VIEWPORTS) {
      const run = `${name}-${viewport.label}`;
      const home = (await api('workspaces', { name: `Inline ${run}` }))
        .workspace.id;
      const note = (
        await api('page', {
          frontmatter: { title: `行內 AI ${run}`, workspaceId: home },
          markdown: '第一段原文。\n\n第二段要改寫的句子。\n',
        })
      ).post;
      const file = path.join(pages, note.path);
      const raw = () => readFile(file, 'utf8');
      const until = async (check, label) => {
        for (let i = 0; ; i++) {
          const text = await raw();
          if (check(text)) return text;
          if (i > 100) throw Error(`${label}:\n${text}`);
          await delay(100);
        }
      };
      const page = await browser.newPage({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.width < 600,
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(
        `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
      );
      const paragraph = (text) =>
        page
          .locator('[data-yoopta-block-id] [data-slate-string]')
          .filter({ hasText: text });
      const clickEnd = async (text) => {
        const box = await paragraph(text).boundingBox();
        await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
        await delay(150);
      };
      await paragraph('第二段要改寫的句子。').waitFor();
      const inline = page.getByRole('dialog', { name: '✦ AI', exact: true });
      const prompt = page.getByRole('combobox', { name: '詢問 AI' });
      const preview = page.getByRole('region', { name: 'AI 預覽' });
      const option = (label) =>
        page.getByRole('option', { name: label, exact: true });

      // 1. ⌘J on a block: filter the actions, stream a preview, 取代區塊.
      await clickEnd('第二段要改寫的句子。');
      await page.keyboard.press(`${MOD}+j`);
      await prompt.waitFor();
      assert(await option('摘要').isVisible(), 'action list shows');
      await prompt.pressSequentially('改善');
      assert.equal(await option('摘要').count(), 0, 'actions filter');
      await option('改善寫作').click();
      await preview.getByText('改寫').waitFor();
      // Streamed: the first chunk shows before the answer is complete.
      assert.notEqual(
        (await preview.innerText()).trim(),
        '改寫後的第二段。',
        'preview streams before it completes'
      );
      await preview.getByText('改寫後的第二段。').waitFor();
      assert.match(await raw(), /第二段要改寫的句子/);
      if (viewport.width < 600) {
        await page
          .getByRole('dialog', { name: '✦ AI 提示', exact: true })
          .waitFor();
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          ),
          'inline AI overflows at 390px'
        );
      }
      await page.screenshot({
        path: `agent-screenshots/inline-ai-${run}-preview.png`,
      });
      await option('取代區塊').click();
      await inline.waitFor({ state: 'detached' });
      await until(
        (md) =>
          md.includes('改寫後的第二段。') && !md.includes('第二段要改寫的句子'),
        '取代 saves the result in place'
      );

      // 2. Esc discards: the note stays byte-identical.
      const beforeDiscard = await raw();
      await clickEnd('第一段原文。');
      await page.keyboard.press(`${MOD}+j`);
      await prompt.waitFor();
      await option('精簡').click();
      await preview.getByText(/收到/).waitFor();
      await option('取代區塊').waitFor();
      await prompt.press('Escape');
      await inline.waitFor({ state: 'detached' });
      await delay(1500);
      assert.equal(await raw(), beforeDiscard, 'Esc leaves the note unchanged');

      // 3. Selection 「問 AI」: a custom request, 再試一次, a follow-up, 捨棄.
      await clickEnd('第一段原文。');
      await page.keyboard.press('Shift+Home');
      if (viewport.width < 600) {
        await page.evaluate(() => {
          // Touch has no Shift+Home; select the paragraph's text directly.
          const text = [
            ...document.querySelectorAll('[data-slate-string]'),
          ].find((node) => node.textContent === '第一段原文。');
          const range = document.createRange();
          range.selectNodeContents(text);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        });
      }
      await page.getByRole('button', { name: '問 AI', exact: true }).click();
      await prompt.waitFor();
      await prompt.fill('翻成英文');
      await prompt.press('Enter');
      await preview.getByText('Translated first paragraph.').waitFor();
      const beforeRetry = requests.length;
      await option('再試一次').click();
      await preview.getByText('Translated first paragraph.').waitFor();
      await option('取代選取文字').waitFor();
      assert(requests.length > beforeRetry, '再試一次 asks again');
      await prompt.fill('再短一點');
      await prompt.press('Enter');
      await preview.getByText('短版。').waitFor();
      const followUp = requests
        .at(-1)
        .messages.filter((m) => m.role !== 'system');
      assert.equal(followUp.at(-1).content, '再短一點');
      assert(
        followUp.some(
          (m) => m.role === 'assistant' && m.content.includes('Translated')
        ),
        'follow-up keeps the previous result'
      );
      const beforeDismiss = await raw();
      await option('捨棄').click();
      await inline.waitFor({ state: 'detached' });
      await delay(1200);
      assert.equal(
        await raw(),
        beforeDismiss,
        '捨棄 leaves the note unchanged'
      );

      // 4. /ai on a new line: 接續撰寫 and 插入 real blocks.
      await clickEnd('改寫後的第二段。');
      await page.keyboard.press('Enter');
      await delay(200);
      await page.keyboard.type('/ai', { delay: 60 });
      await page.locator('.cms-slash-menu').filter({ hasText: 'AI' }).waitFor();
      await page.keyboard.press('Enter');
      await prompt.waitFor();
      assert.equal(
        await option('精簡').count(),
        0,
        'empty line: write actions'
      );
      await option('接續撰寫').click();
      await preview.getByText('接續第二點').waitFor();
      await option('插入').click();
      await inline.waitFor({ state: 'detached' });
      await until(
        (md) => /- 接續第一點\n- 接續第二點/.test(md) && !md.includes('/ai'),
        '/ai inserts list blocks'
      );

      // 5. Space at the start of an empty line, with a visible hint.
      await clickEnd('第一段原文。');
      await page.keyboard.press('Enter');
      await delay(300);
      const hint = await page.evaluate(() => {
        const node = getSelection()?.anchorNode;
        const element = node instanceof Element ? node : node?.parentElement;
        return element
          ?.closest('[data-yoopta-block-id]')
          ?.querySelector('[data-placeholder]')
          ?.getAttribute('data-placeholder');
      });
      assert.match(String(hint), /按空白鍵使用 AI/, 'empty line hint');
      const beforeSpace = requests.length;
      await page.keyboard.press(' ');
      await prompt.waitFor();
      await page.screenshot({
        path: `agent-screenshots/inline-ai-${run}-empty-line.png`,
      });
      await prompt.press('Escape');
      await inline.waitFor({ state: 'detached' });
      await page.waitForFunction(() =>
        document.activeElement?.closest('.yoopta-editor')
      );
      // After dismissal the next Space types a space, then text as usual.
      await page.keyboard.press(' ');
      await page.keyboard.type('一般文字');
      assert.equal(await inline.count(), 0, 'second Space types normally');
      assert.equal(requests.length, beforeSpace, 'nothing was sent');
      await until((md) => md.includes('一般文字'), 'typed text saves');

      // 6. IME: Space and ⌘J while composing never open inline AI.
      await page.keyboard.press('Enter');
      await delay(200);
      const opened = await page.evaluate(() => {
        const target = getSelection()?.anchorNode;
        const element =
          target instanceof Element ? target : target?.parentElement;
        const editable = element?.closest('[contenteditable="true"]');
        if (!editable) return 'no editable';
        for (const init of [
          { key: ' ', code: 'Space', keyCode: 229, isComposing: true },
          {
            key: 'j',
            code: 'KeyJ',
            metaKey: true,
            ctrlKey: true,
            keyCode: 229,
            isComposing: true,
          },
        ])
          editable.dispatchEvent(
            new KeyboardEvent('keydown', {
              ...init,
              bubbles: true,
              cancelable: true,
            })
          );
        return document.querySelector('.cms-inline-ai') ? 'opened' : 'closed';
      });
      assert.equal(opened, 'closed', 'IME composition does not trigger');
      await delay(300);
      assert.equal(await inline.count(), 0);

      if (viewport.width >= 600) {
        await clickEnd('第一段原文。');
        await page.keyboard.press(`${MOD}+j`);
        await prompt.waitFor();
        await page.screenshot({
          path: `agent-screenshots/inline-ai-${run}-actions.png`,
        });
        await prompt.press('Escape');
        await inline.waitFor({ state: 'detached' });

        // 7. Discoverable: ⌘J in the shortcut list and in ⌘K.
        await page.keyboard.press(`${MOD}+Shift+Slash`);
        const help = page.getByRole('dialog', { name: '鍵盤快捷鍵' });
        await help.getByText('行內 AI：選取文字、目前區塊或空行').waitFor();
        await page.keyboard.press('Escape');
        await help.waitFor({ state: 'hidden' });
        await page.keyboard.press(`${MOD}+k`);
        const palette = page.locator('dialog.cms-quick-switcher');
        await palette.waitFor();
        await page.keyboard.type('>AI');
        await palette.getByText('✦ AI：在此頁撰寫或改寫').click();
        await prompt.waitFor();
        await prompt.press('Escape');
        await inline.waitFor({ state: 'detached' });

        // 8. Turning the Space trigger off removes the hint; Space types.
        await page.getByRole('button', { name: '設定', exact: true }).click();
        // Settings open at 偏好設定; AI has its own page.
        await page
          .getByRole('dialog')
          .getByRole('button', { name: 'AI', exact: true })
          .click();
        await page
          .getByLabel('空行按空白鍵開啟 ✦ AI，並顯示提示（此裝置）')
          .uncheck();
        await page
          .getByRole('button', { name: '關閉設定', exact: true })
          .click();
        await clickEnd('第一段原文。');
        await page.keyboard.press('Enter');
        await delay(300);
        const plain = await page.evaluate(() => {
          const node = getSelection()?.anchorNode;
          const element = node instanceof Element ? node : node?.parentElement;
          return element
            ?.closest('[data-yoopta-block-id]')
            ?.querySelector('[data-placeholder]')
            ?.getAttribute('data-placeholder');
        });
        assert.doesNotMatch(String(plain), /空白鍵/);
        await page.keyboard.press(' ');
        await page.keyboard.type('關閉後');
        assert.equal(await inline.count(), 0, 'Space trigger turned off');
        await until((md) => md.includes('關閉後'), 'Space types when off');
        await page.evaluate(() =>
          localStorage.removeItem('notes-ai-space-trigger')
        );
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        `${run}: ⌘J actions and streamed preview, 取代, Esc byte-identical, selection 問 AI with 再試一次 and follow-up, 捨棄, /ai 插入, Space on empty line with hint and second Space, IME${viewport.width >= 600 ? ', shortcut help, ⌘K and the Space setting' : ''} passed.`
      );
    }
    await browser.close();
    browser = null;
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/inline-ai-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  gateway.close();
  await rm(root, { recursive: true, force: true });
}
