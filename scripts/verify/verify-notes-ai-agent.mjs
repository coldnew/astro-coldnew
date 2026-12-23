import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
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
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

/**
 * The ✦ AI panel: gateway setup, streamed answers that read note images,
 * the selection and @ page chips, review-first diff cards (套用／全部套用／
 * 復原) and ⤢／⤡ between the docked and full-page panel.
 */
const ONE_BY_ONE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

let sawMultimodalImage = false;
const gateway = createHttpServer((req, res) => {
  if (req.url === '/v1/models' && req.method === 'GET') {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        data: [
          { id: 'vision-agent-model', owned_by: 'gateway' },
          { id: 'fast-tag-model', owned_by: 'gateway' },
        ],
      })
    );
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    const parsed = JSON.parse(body);
    const messages = parsed.messages ?? [];
    const lastUserIndex = messages.findLastIndex(
      (m) => m.role === 'user' && typeof m.content === 'string'
    );
    const question = String(messages[lastUserIndex]?.content ?? '');
    const tools = messages
      .slice(lastUserIndex + 1)
      .filter((m) => m.role === 'tool');
    const system = String(messages[0]?.content ?? '');
    if (parsed.stream === false && question.includes('只回答 OK')) {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
        })
      );
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    const sse = (delta, finish) =>
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta, ...(finish ? { finish_reason: finish } : {}) }] })}\n\n`
      );
    const reply = (text) => {
      sse({ content: text.slice(0, 4) });
      sse({ content: text.slice(4) }, 'stop');
      res.end('data: [DONE]\n\n');
    };
    const call = (...calls) => {
      sse(
        {
          tool_calls: calls.map(([name, args], index) => ({
            index,
            id: `call_${tools.length}_${index}`,
            function: { name, arguments: JSON.stringify(args) },
          })),
        },
        'tool_calls'
      );
      res.end('data: [DONE]\n\n');
    };
    if (question.includes('選取了什麼')) {
      reply(
        question.includes('<selection>') ? 'SEL_SEEN 已讀取選取' : 'NO_SEL'
      );
      return;
    }
    if (question.includes('參考了什麼')) {
      reply(
        system.includes('page:ref-note') ? 'REF_SEEN 已讀取參考' : 'NO_REF'
      );
      return;
    }
    if (question.includes('請修改這篇')) {
      if (!tools.length) call(['read_note', { id: 'note-with-image' }]);
      else if (tools.length === 1) {
        const note = JSON.parse(tools[0].content);
        call(
          [
            'edit_note',
            {
              id: note.id,
              revision: note.revision,
              edits: [
                {
                  old_text: '這是一篇包含圖片的筆記：',
                  new_text: '這是一篇已由 AI 修改的筆記：',
                },
              ],
            },
          ],
          [
            'create_note',
            {
              // One new page per browser run: titles name their files.
              title: `AI 新頁 ${question.split(' ').at(-1)}`,
              markdown: '- 新頁內容',
            },
          ]
        );
      } else reply('我提出了兩項修改，請檢視後套用。');
      return;
    }
    const hasImagePart = messages.some(
      (m) =>
        Array.isArray(m.content) &&
        m.content.some(
          (p) =>
            p.type === 'image_url' &&
            String(p.image_url?.url).startsWith('data:image/png;base64,')
        )
    );
    if (hasImagePart) {
      sawMultimodalImage = true;
      reply('我已讀取這篇筆記與裡面的截圖，圖片是一張 1×1 的測試 PNG。');
      return;
    }
    if (!tools.length) call(['read_note', { id: 'note-with-image' }]);
    else call(['read_note_images', { id: 'note-with-image' }]);
  });
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-ai-agent-'))
);
let server;
let browser;

try {
  await new Promise((resolve) => gateway.listen(0, '127.0.0.1', resolve));
  const gwBaseUrl = `http://127.0.0.1:${gateway.address().port}`;
  const blogDir = path.join(root, 'pages');
  await mkdir(path.join(blogDir, 'diagram-note'), { recursive: true });
  await writeFile(
    path.join(blogDir, 'diagram-note', 'arch.png'),
    ONE_BY_ONE_PNG
  );
  const original = [
    '---',
    'id: note-with-image',
    'title: 架構圖筆記',
    'workspaceId: personal',
    '---',
    '',
    '這是一篇包含圖片的筆記：',
    '',
    '![架構圖](diagram-note/arch.png)',
    '',
  ].join('\n');
  const noteFile = path.join(blogDir, 'diagram-note.mdx');
  await writeFile(noteFile, original);
  await writeFile(
    path.join(blogDir, 'reference.mdx'),
    [
      '---',
      'id: ref-note',
      'title: 參考資料',
      'workspaceId: personal',
      '---',
      '',
      '參考內容',
      '',
    ].join('\n')
  );

  const port = await freePort();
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
      stdio: 'ignore',
    }
  );
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error('notes server did not start');
    await delay(100);
  }
  const api = async (route) =>
    (await fetch(`${origin}/api/workspace/${route}`)).json();
  await mkdir('agent-screenshots', { recursive: true });

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  let configured = false;
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    await writeFile(noteFile, original);
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(`${origin}/app?workspace=personal&path=diagram-note.mdx`);
    const aiButton = page.getByRole('button', { name: '✦ AI', exact: true });
    await aiButton.waitFor();

    // 1. Gateway Base URL, model list and one-click save & test.
    if (!configured) {
      await page.getByRole('button', { name: '設定', exact: true }).click();
      // Settings open at 偏好設定; AI has its own page.
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'AI', exact: true })
        .click();
      await page
        .getByLabel('Chat Completions API 網址', { exact: true })
        .fill(gwBaseUrl);
      await page.getByRole('button', { name: /列出模型|重新整理/ }).click();
      await page.getByRole('button', { name: /vision-agent-model/ }).click();
      await page
        .getByPlaceholder('留空則與 Agent 主模型相同')
        .fill('fast-tag-model');
      await page
        .getByRole('button', { name: '儲存並測試連線', exact: true })
        .click();
      await page.getByText(/連線成功，vision-agent-model 已就緒/).waitFor();
      await page.getByRole('button', { name: '關閉設定', exact: true }).click();
      configured = true;
    }

    // 2. Opened with a selection, the selection chip survives focusing the input.
    const text = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: '這是一篇包含圖片的筆記：' });
    await text.waitFor();
    await text.dblclick();
    await page.evaluate(() => {
      const node = [...document.querySelectorAll('[data-slate-string]')].find(
        (item) => item.textContent === '這是一篇包含圖片的筆記：'
      );
      const range = document.createRange();
      range.selectNodeContents(node);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await aiButton.click();
    const panel = page.locator('.cms-ai-drawer');
    await panel.waitFor();
    const context = panel.getByRole('group', { name: '對話上下文' });
    await context.getByText(/已選取 \d+ 字/).waitFor();
    const composer = panel.getByRole('textbox', { name: '詢問 AI' });
    await composer.click();
    await delay(200);
    await context.getByText(/已選取 \d+ 字/).waitFor();
    await composer.fill('我選取了什麼？');
    await composer.press('Enter');
    await panel.getByText('SEL_SEEN 已讀取選取').waitFor();
    await context.getByRole('button', { name: '清除選取範圍' }).click();

    // 3. A streamed answer that reads the note's image.
    await panel.getByRole('button', { name: '開新對話' }).click();
    await panel
      .getByRole('group', { name: '協助寫作' })
      .getByRole('button', { name: '畫架構圖' })
      .click();
    // A task runs at once and is shown by its name, not its long prompt.
    await panel
      .locator('.cms-chat-message.user .cms-chat-task-name')
      .filter({ hasText: '畫架構圖' })
      .waitFor();
    assert.equal(await composer.inputValue(), '');
    assert.equal(
      await panel.getByText(/根據文中的元件與關係草擬一張架構圖/).count(),
      0
    );
    await panel.getByRole('button', { name: '送出' }).waitFor();
    await panel.getByRole('button', { name: '開新對話' }).click();
    await panel.locator('.cms-chat-message.user').first().waitFor({
      state: 'detached',
    });
    await composer.fill('@參考');
    await panel.getByRole('option', { name: /參考資料/ }).waitFor();
    await composer.press('Escape');
    await panel.waitFor({ state: 'detached' });
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '✦ AI'
    );
    await aiButton.click();
    await composer.waitFor();
    assert.equal(await panel.locator('.cms-chat-message.user').count(), 0);
    await composer.fill('總結這篇筆記的重點（包含圖片內容）');
    await composer.press('Enter');
    await panel
      .getByText(/我已讀取這篇筆記與裡面的截圖，圖片是一張 1×1 的測試 PNG。/)
      .waitFor();
    assert.equal(sawMultimodalImage, true);
    // Any answer can go into the note, and come out again.
    const answer = panel.locator('.cms-chat-message.assistant').last();
    const inNote = (text) =>
      page.evaluate(
        (needle) =>
          [...document.querySelectorAll('[data-yoopta-block-id]')].some(
            (block) => block.textContent.includes(needle)
          ),
        text
      );
    await answer.getByRole('button', { name: '加入筆記' }).click();
    await answer.getByText('已加入筆記').waitFor();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('[data-yoopta-block-id]')].some((block) =>
          block.textContent.includes('圖片是一張 1×1 的測試 PNG')
        ),
      undefined,
      { timeout: 5000 }
    );
    await answer.getByRole('button', { name: '復原' }).click();
    await answer.getByRole('button', { name: '加入筆記' }).waitFor();
    assert.equal(await inNote('圖片是一張 1×1 的測試 PNG'), false);
    await answer.getByRole('button', { name: '複製' }).waitFor();

    // 4. @ adds another page as a chip and as context.
    await composer.fill('@參考');
    await panel.getByRole('option', { name: /參考資料/ }).waitFor();
    await composer.press('Enter');
    await context.getByText('參考資料').waitFor();
    assert.equal(await composer.inputValue(), '');
    await composer.fill('我參考了什麼？');
    await composer.press('Enter');
    await panel.getByText('REF_SEEN 已讀取參考').waitFor();
    await context.getByRole('button', { name: '移除參考 參考資料' }).click();
    // No mode switch in the composer; the scope is a chip.
    assert.equal(await panel.getByText('自動編輯').count(), 0);
    await context.getByRole('button', { name: '全部工作區' }).waitFor();

    // The panel sits beside the note on wide screens instead of over it,
    // and the top bar keeps its full width.
    const layout = await page.evaluate(() => {
      const heading = document
        .querySelector('.cms-page-heading')
        .getBoundingClientRect();
      const drawer = document
        .querySelector('.cms-ai-drawer')
        .getBoundingClientRect();
      const bar = document.querySelector('.cms-topbar').getBoundingClientRect();
      return {
        overlap: heading.right - drawer.left,
        bar: bar.right,
        width: innerWidth,
      };
    });
    assert(layout.overlap <= 0, `note under the panel by ${layout.overlap}px`);
    assert.equal(Math.round(layout.bar), layout.width);
    // Earlier chats are one menu away, without leaving the note.
    await panel.locator('.cms-chat-history > summary').click();
    await panel
      .getByRole('list', { name: '對話紀錄' })
      .getByRole('button', { name: /^畫架構圖：/ })
      .first()
      .click();
    await panel
      .locator('.cms-chat-message.user .cms-chat-task-name')
      .filter({ hasText: '畫架構圖' })
      .waitFor();
    await panel.getByRole('button', { name: '開新對話' }).click();
    await panel.locator('.cms-chat-message.user').first().waitFor({
      state: 'detached',
    });

    // 5. Review first: diff cards change nothing until 套用.
    const newPages = async () =>
      (await api('pages')).posts.filter(
        (p) => p.title === `AI 新頁 ${name}` && !p.deletedAt
      ).length;
    const createdBefore = await newPages();
    await composer.fill(`請修改這篇 ${name}`);
    await composer.press('Enter');
    const edit = panel.getByRole('group', {
      name: '建議：修改「架構圖筆記」',
    });
    await edit.waitFor();
    await edit.getByText('+ 這是一篇已由 AI 修改的筆記：').waitFor();
    await panel.getByRole('group', { name: `建議：AI 新頁 ${name}` }).waitFor();
    assert.equal(await readFile(noteFile, 'utf8'), original);
    assert.equal(
      await newPages(),
      createdBefore,
      'create proposal must wait for 套用'
    );
    await page.screenshot({
      path: `agent-screenshots/ai-panel-${name}-1440-review.png`,
    });
    await panel.getByRole('button', { name: /全部套用（2）/ }).click();
    await edit.getByText('已套用').waitFor();
    await panel
      .getByRole('group', { name: `建議：AI 新頁 ${name}` })
      .getByText('已套用')
      .waitFor();
    // The open note's edit is applied by the editor and saved by it.
    for (let i = 0; ; i++) {
      if ((await readFile(noteFile, 'utf8')).includes('已由 AI 修改')) break;
      if (i > 50) throw new Error('the editor did not save the applied edit');
      await delay(100);
    }
    assert((await readdir(path.join(root, 'history'))).length > 0);
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: '這是一篇已由 AI 修改的筆記：' })
      .waitFor();
    // 復原 restores the version before 套用.
    await edit.getByRole('button', { name: '復原' }).click();
    await edit.getByText('已復原').waitFor();
    for (let i = 0; ; i++) {
      if (
        (await readFile(noteFile, 'utf8')).includes('這是一篇包含圖片的筆記：')
      )
        break;
      if (i > 50) throw new Error('復原 did not restore the note');
      await delay(100);
    }
    // Let the open editor take the restored note first: its late reload
    // would otherwise reopen the note right after ⤢ (seen in Firefox).
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: '這是一篇包含圖片的筆記：' })
      .first()
      .waitFor();
    await page.getByText('筆記已儲存', { exact: true }).first().waitFor();

    // 6. ⤢ expands the same chat to the full page; ⤡ docks it again.
    await panel.getByRole('button', { name: '展開為全頁' }).click();
    await page.waitForURL((url) => url.searchParams.get('view') === 'chat');
    const full = page.getByRole('region', { name: 'AI 對話' });
    await full.getByText('我提出了兩項修改，請檢視後套用。').waitFor();
    await full
      .getByRole('group', { name: '對話上下文' })
      .getByRole('button', { name: '架構圖筆記' })
      .waitFor();
    await page.screenshot({
      path: `agent-screenshots/ai-panel-${name}-1440-full.png`,
    });
    await full.getByRole('textbox', { name: '詢問 AI' }).press('Escape');
    await page.getByRole('textbox', { name: '筆記標題' }).waitFor();
    await panel.waitFor({ state: 'detached' });
    await aiButton.click();
    await panel.getByText('我提出了兩項修改，請檢視後套用。').waitFor();
    await panel.getByRole('button', { name: '展開為全頁' }).click();
    await full.getByRole('button', { name: '收合為側欄' }).click();
    await panel.getByText('我提出了兩項修改，請檢視後套用。').waitFor();
    await page.getByRole('textbox', { name: '筆記標題' }).waitFor();

    // 7. Phone width: a bottom sheet without sideways scrolling.
    await page.setViewportSize({ width: 390, height: 844 });
    await delay(300);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      ),
      false
    );
    await page.screenshot({
      path: `agent-screenshots/ai-panel-${name}-390.png`,
    });
    assert.deepEqual(pageErrors, []);
    await browser.close();
    browser = null;
    console.log(
      `verify-notes-ai-agent ${name}: gateway setup, streamed image reading, selection and @ chips, review-first 全部套用 and 復原, ⤢/⤡ and 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page)
    await page.screenshot({ path: 'agent-screenshots/ai-panel-failure.png' });
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  gateway.close();
  await rm(root, { recursive: true, force: true });
}
