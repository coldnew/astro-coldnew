import assert from 'node:assert/strict';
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
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

/**
 * A scripted Chat Completions server: it calls the notes tools the way a
 * real model would, so the browser exercises the whole agent loop without a
 * paid model.
 */
let failNext = false;
const model = createHttpServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', async () => {
    const { messages } = JSON.parse(body);
    const lastUser = messages.findLast((m) => m.role === 'user').content;
    const after = messages.slice(
      messages.findLastIndex((m) => m.role === 'user') + 1
    );
    const tools = after.filter((m) => m.role === 'tool');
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
    let message;
    if (lastUser.includes('失敗') && failNext) {
      failNext = false;
      res.statusCode = 503;
      res.end(JSON.stringify({ error: { message: 'busy' } }));
      return;
    }
    if (lastUser.includes('慢')) await delay(4000);
    // A gateway refuses malformed tool arguments as answer text; the agent then
    // retries with an instruction, which this model answers slowly.
    const gatewayRetry = lastUser.startsWith('上一個工具呼叫');
    if (gatewayRetry) await delay(2500);
    if (lastUser.includes('牛肉湯')) {
      if (tools.length === 0)
        message = call('search_notes', { query: '牛肉湯' });
      else if (tools.length === 1) {
        const [hit] = JSON.parse(tools[0].content);
        message = call('read_note', { id: hit.id });
      } else {
        const note = JSON.parse(tools[1].content);
        message = {
          content: `有，見 [${note.title}](page:${note.id})：**阿村**要早上排隊。\n\n- 第一點\n- 第二點`,
        };
      }
    } else if (lastUser.includes('建立')) {
      message =
        tools.length === 0
          ? call('create_note', {
              title: '湯單',
              markdown: '## 湯\n\n- 牛肉湯 \\{早上\\}',
            })
          : { content: '我提出了一個新頁面建議。' };
    } else if (lastUser.includes('補充目前筆記')) {
      if (tools.length === 0) message = call('search_notes', { query: '湯單' });
      else if (tools.length === 1) {
        const [hit] = JSON.parse(tools[0].content);
        message = call('read_note', { id: hit.id });
      } else if (tools.length === 2) {
        const note = JSON.parse(tools[1].content);
        message = call('edit_note', {
          id: note.id,
          revision: note.revision,
          edits: [
            {
              old_text: '## 湯',
              new_text:
                '## 湯\n\nAI 新段落\n\n### AI 摘要\n\n- [資料來源](https://example.com/source)：重點',
            },
          ],
        });
      } else message = { content: '已提出補充建議。' };
    } else if (gatewayRetry) message = { content: '閘道重試後的回答' };
    else if (lastUser.includes('閘道'))
      message = {
        content:
          '⚠ Could not execute tool(s): edits: expected array, got string',
      };
    else message = { content: `收到：${lastUser}` };
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message }] }));
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-chat-'))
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
  const settings = await api('settings');
  await api('settings', {
    ...settings,
    enabled: true,
    endpoint: `http://127.0.0.1:${model.address().port}/v1/chat/completions`,
    model: 'fake',
  });

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    // Each browser starts in review mode; a previous run turned edits on.
    await api('settings', { ...(await api('settings')), allowEdits: false });
    const home = (await api('workspaces', { name: `Chat ${name}` })).workspace
      .id;
    const noteTitle = `台南牛肉湯 ${name}`;
    await api('page', {
      frontmatter: { title: noteTitle, workspaceId: home },
      markdown: '阿村牛肉湯要早上排隊。\n',
    });

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(`${origin}/app?workspace=${home}`);

    // New chat opens a full-page conversation with its own URL.
    await page.getByRole('button', { name: '新對話', exact: true }).click();
    const chat = page.getByRole('region', { name: 'AI 對話' });
    await chat.waitFor();
    await chat.getByText('今天想從筆記裡找什麼？').waitFor();
    const url = new URL(page.url());
    assert.equal(url.searchParams.get('view'), 'chat');
    // A draft: no file until the first message.
    assert.equal(url.searchParams.get('chat'), 'new');
    let chatId = '';
    const composer = chat.getByRole('textbox', { name: '詢問 AI' });

    // The agent searches, reads, and answers with a citation and a source chip.
    await composer.fill('我寫過牛肉湯嗎？');
    await composer.press('Enter');
    await chat.getByText('要早上排隊').waitFor();
    await page.waitForURL((next) =>
      /^[a-f0-9-]{36}$/.test(next.searchParams.get('chat') ?? '')
    );
    chatId = new URL(page.url()).searchParams.get('chat');
    assert.equal(await composer.inputValue(), '');
    assert.equal(
      await chat.locator('.cms-chat-markdown strong').first().textContent(),
      '阿村'
    );
    // The answer lists the tools that actually ran.
    const runLog = chat.locator('.cms-chat-tools').first();
    await runLog.getByText('執行紀錄（2）').click();
    await runLog.getByText(/搜尋筆記（筆記）：完成/).waitFor();
    await runLog.getByText(/讀取筆記（筆記）：完成/).waitFor();
    await runLog.getByText('執行紀錄（2）').click();
    await chat
      .getByRole('group', { name: '來源' })
      .getByRole('button', { name: noteTitle })
      .waitFor();
    await chat.locator('.cms-chat-page-link', { hasText: noteTitle }).click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      noteTitle
    );
    await page.goBack();
    await chat.getByText('要早上排隊').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('chat'), chatId);

    // The chat title comes from the first question and shows in the sidebar.
    const sidebarChats = page.getByRole('list', { name: '最近的 AI 對話' });
    await sidebarChats
      .getByRole('button', { name: '我寫過牛肉湯嗎？', exact: true })
      .waitFor();

    // Shift+Enter adds a line; proposals change nothing until approved.
    await composer.fill('幫我建立');
    await composer.press('Shift+Enter');
    await composer.pressSequentially('湯單');
    assert.equal(await composer.inputValue(), '幫我建立\n湯單');
    await composer.press('Enter');
    const proposal = chat.getByRole('group', { name: '建議：湯單' });
    await proposal.waitFor();
    assert(
      !(await api('pages')).posts.some(
        (p) => p.title === '湯單' && p.workspaceId === home
      ),
      'proposal must not write before approval'
    );
    await proposal.getByRole('button', { name: '套用' }).click();
    await proposal.getByText('已套用').waitFor();
    const created = (await api('pages')).posts.find(
      (p) => p.title === '湯單' && p.workspaceId === home
    );
    assert.equal(created.workspaceId, home);
    const raw = await readFile(path.join(pages, created.path), 'utf8');
    assert.match(raw, /published: false/);
    assert.match(raw, /- 牛肉湯 \\\{早上\\\}/);
    await proposal.getByRole('button', { name: '開啟頁面' }).click();
    await page.waitForFunction(
      () => document.querySelector('[aria-label="筆記標題"]')?.value === '湯單'
    );
    await api('settings', { ...(await api('settings')), allowEdits: true });
    await page.getByRole('button', { name: '✦ AI', exact: true }).click();
    const drawer = page.getByRole('complementary', { name: 'AI Agent 側欄' });
    const drawerComposer = drawer.getByRole('textbox', { name: '詢問 AI' });
    await drawerComposer.press('Escape');
    await drawer.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: '✦ AI', exact: true }).click();
    await drawerComposer.waitFor();
    const streamRequests = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/workspace/chat/stream')
        streamRequests.push(request.postDataJSON());
    });
    await drawerComposer.fill('補充目前筆記');
    await drawerComposer.press('Enter');
    const editProposal = drawer.getByRole('group', { name: /建議：修改/ });
    await editProposal.waitFor();
    assert.equal(streamRequests.at(-1)?.mode, 'suggest');
    // The open editor's text goes with the question.
    assert.equal(streamRequests.at(-1)?.draft?.pageId, created.id);
    assert.match(streamRequests.at(-1).draft.markdown, /## 湯/);
    assert(
      !(await api(`page?id=${created.id}`)).post.markdown.includes('AI 新段落')
    );
    await editProposal.getByRole('button', { name: '套用' }).click();
    await editProposal.getByText('已套用').waitFor();
    await page
      .locator('.cms-editor.visible')
      .getByRole('link', { name: '資料來源' })
      .waitFor();
    assert.equal(
      await page
        .locator('.cms-editor.visible')
        .getByRole('link', { name: '資料來源' })
        .getAttribute('href'),
      'https://example.com/source'
    );
    await page.locator('[data-element-type="bulleted-list"]').first().waitFor();
    // The editor applied it; its usual save writes the file.
    for (let i = 0; ; i++) {
      if (
        /\[資料來源\]\(https:\/\/example\.com\/source\)/.test(
          (await api(`page?id=${created.id}`)).post.markdown
        )
      )
        break;
      assert(i < 50, 'applied proposal was not saved by the editor');
      await delay(200);
    }

    // With unsaved edits, proposals start from the editor text and the
    // editor applies them without touching the file.
    await page.route('**/api/workspace/save', (route) => route.abort());
    await page.getByRole('textbox', { name: '筆記標題' }).fill('湯單草稿');
    const editorAi = page.locator('.cms-editor.visible').getByText('AI 新段落');
    const fileAiCount = async () =>
      (
        (await api(`page?id=${created.id}`)).post.markdown.match(
          /AI 新段落/g
        ) ?? []
      ).length;
    await drawerComposer.fill('補充目前筆記');
    await drawerComposer.press('Enter');
    const pendingEdit = drawer
      .getByRole('group', { name: /建議：修改/ })
      .last();
    await pendingEdit.getByRole('button', { name: '套用' }).waitFor();
    assert.equal(streamRequests.at(-1)?.draft?.pageId, created.id);
    assert(
      !(await pendingEdit.getByRole('button', { name: '套用' }).isDisabled()),
      'an editor-based proposal applies over unsaved edits'
    );
    await pendingEdit.getByRole('button', { name: '套用' }).click();
    await pendingEdit.getByText('已套用').waitFor();
    await editorAi.nth(1).waitFor();
    assert.equal(await fileAiCount(), 1, 'the server must not write it');
    await pendingEdit.getByRole('button', { name: '復原' }).click();
    await pendingEdit.getByText('已復原').waitFor();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.cms-editor.visible *')].filter(
          (node) =>
            node.childElementCount === 0 && node.textContent === 'AI 新段落'
        ).length === 1
    );

    // Text typed after the proposal makes it stale: refused, still pending.
    await drawerComposer.fill('補充目前筆記');
    await drawerComposer.press('Enter');
    const staleEdit = drawer.getByRole('group', { name: /建議：修改/ }).last();
    await staleEdit.getByRole('button', { name: '套用' }).waitFor();
    await editorAi.first().click();
    await page.keyboard.press('End');
    await page.keyboard.type('X');
    await staleEdit.getByRole('button', { name: '套用' }).click();
    await drawer.getByText(/編輯器內容在 AI 提出建議後已變更/).waitFor();
    await staleEdit.getByRole('button', { name: '套用' }).waitFor();
    assert.equal(await fileAiCount(), 1);
    await page.unroute('**/api/workspace/save');
    await page.goBack();
    await chat
      .getByRole('group', { name: '建議：湯單' })
      .getByText('已套用')
      .waitFor();

    await page.screenshot({
      path: `agent-screenshots/chat-${name}-conversation.png`,
    });

    // A failed answer keeps the question and can be retried.
    failNext = true;
    await composer.fill('這次會失敗嗎');
    await composer.press('Enter');
    await chat.locator('.cms-chat-message.assistant .cms-chat-error').waitFor();
    await chat.getByRole('button', { name: '重試' }).click();
    await chat.getByText('收到：這次會失敗嗎').waitFor();
    await chat
      .locator('.cms-chat-message .cms-chat-error')
      .first()
      .waitFor({ state: 'detached' });
    assert.equal(
      await chat.locator('.cms-chat-message .cms-chat-error').count(),
      0
    );

    // A gateway error streamed before the retry does not stay on screen.
    await composer.fill('閘道測試');
    await composer.press('Enter');
    await chat
      .locator('.cms-chat-thinking', { hasText: '整理回覆中' })
      .waitFor();
    assert.equal(
      await chat.getByText('Could not execute', { exact: false }).count(),
      0
    );
    await chat.getByText('閘道重試後的回答').waitFor();

    // Stop cancels a slow answer; the question stays in the chat.
    await composer.fill('慢慢回答');
    await composer.press('Enter');
    await chat
      .locator('.cms-chat-thinking', { hasText: /思考中|搜尋筆記|連線中/ })
      .waitFor();
    await chat.getByRole('button', { name: '停止' }).click();
    await chat.getByRole('button', { name: '送出' }).waitFor();
    await chat.locator('.cms-chat-question', { hasText: '慢慢回答' }).waitFor();

    // The conversation is an MDX file in workspace/chats.
    const file = await readFile(
      path.join(root, 'chats', `${chatId}.mdx`),
      'utf8'
    );
    assert.match(file, /^---\n/);
    assert.match(
      file,
      /<Message role="user" at="[^"]+">\n\n我寫過牛肉湯嗎？\n\n<\/Message>/
    );
    assert.match(file, /sources="/);

    // Rename in the header; reload restores the chat from the URL.
    const titleInput = chat.getByRole('textbox', { name: '對話名稱' });
    await titleInput.fill(`牛肉湯對話 ${name}`);
    // The file changing on disk meanwhile reloads the chat (CI, once): the
    // name being typed must survive it.
    const chatFile = path.join(root, 'chats', `${chatId}.mdx`);
    await writeFile(chatFile, `${await readFile(chatFile, 'utf8')}\n`);
    await delay(1500);
    assert.equal(await titleInput.inputValue(), `牛肉湯對話 ${name}`);
    await titleInput.press('Enter');
    await sidebarChats
      .getByRole('button', { name: `牛肉湯對話 ${name}`, exact: true })
      .waitFor();
    await page.reload();
    await chat.getByText('要早上排隊').waitFor();

    // The Library lists chats; Back returns to the Library.
    await page.getByRole('button', { name: '頁面庫', exact: true }).click();
    const library = page.getByRole('region', { name: '頁面庫' });
    await library.getByRole('tab', { name: 'AI 對話', exact: true }).click();
    await library
      .getByRole('button', { name: new RegExp(`^牛肉湯對話 ${name}`) })
      .click();
    await chat.getByText('要早上排隊').waitFor();
    await page.goBack();
    await library.waitFor();

    // Phone width: the chat fits without sideways scrolling.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/app?workspace=${home}&view=chat&chat=${chatId}`);
    await chat.getByText('要早上排隊').waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      ),
      'chat overflows at 390px'
    );
    await page.screenshot({ path: `agent-screenshots/chat-${name}-390.png` });
    await page.setViewportSize({ width: 1280, height: 900 });

    // Delete moves the file aside.
    const deleteOriginal = sidebarChats.getByRole('button', {
      name: `刪除對話 牛肉湯對話 ${name}`,
    });
    await deleteOriginal.click();
    await deleteOriginal.waitFor({ state: 'detached' });
    assert(
      (await readdir(path.join(root, 'chats', '.deleted'))).includes(
        `${chatId}.mdx`
      )
    );

    await page.screenshot({ path: `agent-screenshots/chat-${name}-1280.png` });
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: new chat, tool-using answer with sources and page links, Back, proposal approval to private MDX, retry, stop, MDX chat file, rename, reload, Library tab and delete passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/chat-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  model.close();
  await rm(root, { recursive: true, force: true });
}
