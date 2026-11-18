import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const browserName = process.env.TEST_BROWSER || 'chromium';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-browser-'));
let server, browser;
const requests = [];
let slow = false;
let reply = 'AI 建議草稿\n\n<Component run={danger()} />';
let canceled = false;
let failure = false;
const provider = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  requests.push({ body: JSON.parse(raw), key: req.headers.authorization });
  if (slow) {
    res.on('close', () => {
      canceled = true;
    });
    await delay(1000);
  }
  if (!res.destroyed) {
    if (failure) {
      res.writeHead(429);
      res.end('private provider detail');
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [
          {
            message: { content: reply },
            finish_reason: 'stop',
          },
        ],
      })
    );
  }
});
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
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
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const res = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(res.ok, await res.clone().text());
    return res.json();
  };
  const source =
    'Original private note.\n\n<Callout type="note">Keep original component</Callout>\n';
  const initial = (
    await api('page', {
      path: 'ai.mdx',
      frontmatter: { title: 'AI fixture', workspaceId: 'personal' },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=ai.mdx')).post;
  const reference = (
    await api('page', {
      path: 'reference.mdx',
      frontmatter: { title: '引用指南', workspaceId: 'personal' },
      markdown: 'REFERENCE_CHOSEN_ONLY\n\n<Unknown preserve={true} />',
    })
  ).post;
  const crossReference = (
    await api('page', {
      path: 'cross-reference.mdx',
      frontmatter: { title: 'Blog 參考文章', workspaceId: 'blog' },
      markdown: 'EXPLICIT_CROSS_WORKSPACE_ONLY',
    })
  ).post;
  await api('page', {
    path: 'unselected.mdx',
    frontmatter: { title: '未選取的筆記', workspaceId: 'personal' },
    markdown: 'NEVER_SEND_UNSELECTED_NOTE',
  });
  browser = withoutServiceWorker(
    await { chromium, firefox }[browserName].launch()
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  // Private-network HTTP does not expose randomUUID.
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', {
      value: undefined,
      configurable: true,
    });
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  console.log('AI fixture ready');
  await page.goto(`${origin}/app?workspace=personal&path=ai.mdx`);
  await page.getByRole('button', { name: 'AI 助手', exact: true }).waitFor();
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  await page
    .getByRole('button', { name: '開啟伺服器設定', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'AI 助手' });
  await dialog.waitFor();
  await page.getByLabel('啟用 AI 助手', { exact: true }).check();
  await page
    .getByLabel('Chat Completions API 網址', { exact: true })
    .fill(`http://127.0.0.1:${provider.address().port}/v1/chat/completions`);
  await page.getByLabel('模型名稱', { exact: true }).fill('fake-model');
  await page.getByLabel('API 金鑰', { exact: true }).fill('private-test-key');
  await page.getByRole('button', { name: '儲存設定', exact: true }).click();
  await page.getByText('設定已儲存', { exact: true }).waitFor();
  console.log('AI settings saved');
  assert.equal((await api('settings')).apiKey, undefined);
  assert.equal(
    await page.getByLabel('API 金鑰', { exact: true }).inputValue(),
    ''
  );
  await page
    .getByRole('button', { name: '測試已儲存的連線', exact: true })
    .click();
  await page.getByText('連線成功，模型已回覆', { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await dialog.evaluate(
      (el) =>
        el.getBoundingClientRect().right <= innerWidth &&
        el.scrollWidth <= el.clientWidth
    )
  );
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({ path: 'agent-screenshots/ai-settings-mobile.png' });
  await page
    .getByRole('button', { name: '關閉伺服器設定', exact: true })
    .click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  const panel = page.getByRole('region', { name: 'AI 助手', exact: true });
  assert.equal(
    await panel.evaluate((el) => getComputedStyle(el).position),
    'fixed'
  );
  await page
    .getByRole('group', { name: '快捷寫作任務' })
    .getByRole('button', { name: '整理文字', exact: true })
    .click();
  assert(
    (await page.getByLabel('AI 指令', { exact: true }).inputValue()).includes(
      '整理'
    )
  );
  await page
    .getByLabel('AI 指令', { exact: true })
    .fill('保留技術細節與所有網址');
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  await page.getByLabel('建議草稿', { exact: true }).waitFor();
  assert.equal(
    (await read()).revision,
    initial.revision,
    'generation must not save'
  );
  assert.equal(requests.at(-1).key, 'Bearer private-test-key');
  assert(
    requests.at(-1).body.messages[1].content.includes('保留技術細節與所有網址')
  );
  // Follow-up carries the previous answer and the fixed source, without writing.
  await page.getByLabel('建議草稿', { exact: true }).fill('上一版人工修正');
  reply = '精簡的第二版';
  await page.getByLabel('AI 指令', { exact: true }).fill('再短一點');
  await page.getByRole('button', { name: '送出追問', exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="建議草稿"]')?.value ===
      '精簡的第二版'
  );
  assert.equal(requests.at(-1).body.messages.length, 4);
  assert.equal(requests.at(-1).body.messages[2].content, '上一版人工修正');
  assert.equal(requests.at(-1).body.messages[3].content, '再短一點');
  assert.equal((await read()).revision, initial.revision);
  // Cancelling a follow-up keeps the previous draft and excludes unfinished turns.
  slow = true;
  const beforeFollowupCancel = requests.length;
  await page.getByLabel('AI 指令', { exact: true }).fill('這輪不要完成');
  await page.getByRole('button', { name: '送出追問', exact: true }).click();
  for (let i = 0; requests.length === beforeFollowupCancel; i++) {
    if (i > 100) throw new Error('Follow-up did not reach provider');
    await delay(10);
  }
  await page.getByRole('button', { name: '取消產生', exact: true }).click();
  await delay(1200);
  assert.equal(
    await page.getByLabel('建議草稿', { exact: true }).inputValue(),
    '精簡的第二版'
  );
  assert.equal(await page.locator('.notes-ai-conversation li').count(), 4);
  slow = false;
  // A failed follow-up preserves the last accepted conversation turn and draft.
  failure = true;
  await page.getByLabel('AI 指令', { exact: true }).fill('保留例子');
  await page.getByRole('button', { name: '送出追問', exact: true }).click();
  await page.getByText(/AI 服務暫時限制請求（HTTP 429）/).waitFor();
  assert.equal(
    await page.getByLabel('建議草稿', { exact: true }).inputValue(),
    '精簡的第二版'
  );
  assert.equal(
    await page.getByLabel('AI 指令', { exact: true }).inputValue(),
    '保留例子'
  );
  failure = false;
  reply = '重試完成';
  await page.getByRole('button', { name: '重試產生', exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="建議草稿"]')?.value === '重試完成'
  );
  assert.equal(
    requests.at(-1).body.messages.length,
    6,
    'failed turn must not be duplicated'
  );
  assert.equal((await read()).revision, initial.revision);
  await page.getByRole('button', { name: '捨棄草稿', exact: true }).click();
  assert.equal((await read()).revision, initial.revision);
  await page.getByRole('button', { name: '重新開始', exact: true }).click();
  reply = 'AI 建議草稿\n\n<Component run={danger()} />';
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  await page.getByLabel('建議草稿', { exact: true }).waitFor();

  assert(requests.at(-1).body.messages[1].content.includes(source.trim()));
  await page.screenshot({ path: 'agent-screenshots/ai-draft-desktop.png' });
  await page.getByRole('button', { name: '加入筆記末尾', exact: true }).click();
  for (let i = 0; ; i++) {
    const note = await read();
    if (note.markdown.includes('AI 建議草稿')) {
      assert(note.markdown.startsWith(source));
      assert(note.markdown.includes('\\<Component'));
      break;
    }
    if (i > 100) throw new Error('AI draft not saved');
    await delay(100);
  }
  // Accepted drafts participate in native Yoopta undo/redo.
  await page.locator('[contenteditable="true"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  for (let i = 0; ; i++) {
    if ((await read()).markdown === source) break;
    if (i > 100) throw new Error('AI undo did not restore original source');
    await delay(100);
  }
  await page.keyboard.press('ControlOrMeta+Shift+z');
  for (let i = 0; ; i++) {
    if ((await read()).markdown.includes('AI 建議草稿')) break;
    if (i > 100) throw new Error('AI redo failed');
    await delay(100);
  }
  // A new edit invalidates a generated draft even after the request completed.
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  await page.getByLabel('建議草稿', { exact: true }).waitFor();
  const editable = page.locator('[contenteditable="true"]').first();
  await editable.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' changed');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('button')).some(
      (button) => button.textContent === '加入筆記末尾' && button.disabled
    )
  );
  assert(
    await page
      .getByRole('button', { name: '送出追問', exact: true })
      .isDisabled()
  );
  await page
    .getByRole('button', { name: '使用最新筆記重新開始', exact: true })
    .click();
  slow = true;
  const beforeCancel = requests.length;
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  for (let i = 0; requests.length === beforeCancel; i++) {
    if (i > 100) throw new Error('Request did not reach provider');
    await delay(10);
  }
  await page.getByRole('button', { name: '取消產生', exact: true }).click();
  await delay(1200);
  assert.equal(await page.getByLabel('建議草稿', { exact: true }).count(), 0);
  assert(canceled, 'cancel must disconnect upstream');
  // Scoped AI sends only the explicitly selected text or block.
  slow = false;
  await page.getByRole('button', { name: '關閉 AI 助手', exact: true }).click();
  const scopedSource =
    'Before **selected words** after.\n\nNever send this private sibling.\n\n> [!NOTE] Keep component\n> Original callout.\n';
  const current = await read();
  await api('page', {
    path: 'ai.mdx',
    revision: current.revision,
    frontmatter: current.frontmatter,
    markdown: scopedSource,
  });
  await page.reload();
  await page.locator('[data-element-type="paragraph"]').first().waitFor();
  const saved = async (predicate) => {
    for (let i = 0; ; i++) {
      const note = await read();
      if (predicate(note.markdown)) return note;
      if (i > 120) throw new Error(`Scoped save failed: ${note.markdown}`);
      await delay(100);
    }
  };
  const selectText = async (text) => {
    const points = await page
      .locator('.yoopta-editor')
      .evaluate((element, text) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = node.textContent.indexOf(text);
          if (start < 0) continue;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + text.length);
          const rect = range.getBoundingClientRect();
          return {
            x: rect.x + 0.5,
            right: rect.right - 0.5,
            y: rect.y + rect.height / 2,
          };
        }
        throw new Error('Text to select not found');
      }, text);
    await page.mouse.move(points.x, points.y);
    await page.mouse.down();
    await page.mouse.move(points.right, points.y, { steps: 12 });
    await page.mouse.up();
    await delay(300);
    assert.equal(
      await page.evaluate(() => window.getSelection().toString()),
      text
    );
  };
  const generate = async () => {
    await page.getByRole('button', { name: '產生草稿', exact: true }).click();
    await page.getByLabel('建議草稿', { exact: true }).waitFor();
  };
  reply = 'Rewritten selection';
  await selectText('selected words');
  await page
    .getByRole('button', { name: 'AI 處理選取文字', exact: true })
    .click();
  await generate();
  assert(requests.at(-1).body.messages[1].content.includes('selected words'));
  assert(!requests.at(-1).body.messages[1].content.includes('Never send'));
  await page.locator('.notes-ai-comparison summary').click();
  assert(
    (await page.locator('.notes-ai-comparison del').innerText()) ===
      'selected words'
  );
  assert.equal(
    await page.locator('.notes-ai-panel').getAttribute('data-inline'),
    'true'
  );
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await delay(150);
    assert(
      await panel.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left >= 0 &&
          r.right <= innerWidth &&
          r.top >= 0 &&
          r.bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth
        );
      })
    );
    assert(
      await page.getByLabel('AI 指令', { exact: true }).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight;
      }),
      'composer must remain visible with a draft'
    );
    await page.screenshot({
      path: `agent-screenshots/ai-proposal-${browserName}-${width}.png`,
    });
  }
  await page.getByRole('button', { name: '取代選取文字', exact: true }).click();
  await saved((body) => body.includes('Rewritten selection'));
  assert(
    (await read()).markdown.includes('Before **Rewritten selection** after.'),
    (await read()).markdown
  );
  assert(
    (await read()).markdown.includes(
      '> [!NOTE] Keep component\n> Original callout.'
    )
  );
  await page.locator('[data-element-type="paragraph"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === scopedSource);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => body.includes('Rewritten selection'));
  const openBlockAi = async (locator) => {
    await locator.click();
    await page.keyboard.press('ArrowRight');
    await locator.click({ button: 'right' });
    await page
      .getByRole('menu', { name: '區塊操作' })
      .getByRole('menuitem', { name: /AI 助手/ })
      .click();
  };
  // Closing without applying destroys this session and never writes a proposal.
  reply = 'BLOCK INSERTION';
  await openBlockAi(page.locator('[data-element-type="paragraph"]').first());
  await generate();
  assert(!requests.at(-1).body.messages[1].content.includes('Never send'));
  await page.getByRole('button', { name: '插入區塊下方', exact: true }).click();
  const inserted = await saved((body) => body.includes('BLOCK INSERTION'));
  assert(
    inserted.markdown.indexOf('BLOCK INSERTION') <
      inserted.markdown.indexOf('Never send')
  );
  reply = 'New callout body';
  await openBlockAi(page.locator('.cms-knowledge-body p').first());
  await generate();
  assert(requests.at(-1).body.messages[1].content.includes('Keep component'));
  assert(!requests.at(-1).body.messages[1].content.includes('Never send'));
  await page.getByRole('button', { name: '取代區塊正文', exact: true }).click();
  await saved((body) => body.includes('> New callout body'));
  assert((await read()).markdown.includes('> [!NOTE] Keep component'));
  // A selected range cannot be reused after another part of the note changes.
  await selectText('Rewritten selection');
  await page
    .getByRole('button', { name: 'AI 處理選取文字', exact: true })
    .click();
  await generate();
  const sibling = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Never send' });
  const siblingBox = await sibling.boundingBox();
  await sibling.click({
    position: { x: siblingBox.width - 4, y: siblingBox.height / 2 },
  });
  await page.keyboard.press('End');
  await page.keyboard.type(' changed');
  await page
    .getByText('選取範圍已過期，請重新選取文字後開啟助手。', { exact: true })
    .waitFor();
  assert(
    await page
      .getByRole('button', { name: '取代選取文字', exact: true })
      .isDisabled()
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const scopedPanel = page.locator('.notes-ai-panel[data-scoped="true"]');
  assert(
    await scopedPanel.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return (
        rect.x >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
      );
    })
  );
  await page.screenshot({
    path: `agent-screenshots/ai-scoped-mobile-${browserName}.png`,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({
    path: `agent-screenshots/ai-scoped-desktop-${browserName}.png`,
  });
  await page.getByRole('button', { name: '關閉 AI 助手', exact: true }).click();
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  assert.equal(await page.getByRole('list', { name: '本次對話' }).count(), 0);
  assert.equal(await page.getByLabel('建議草稿', { exact: true }).count(), 0);
  // @ adds explicit snapshots; searching alone never sends document content.
  const beforeReferences = requests.length;
  await page.getByLabel('AI 指令', { exact: true }).fill('比較 @');
  const picker = page.getByRole('region', {
    name: '引用筆記搜尋',
    exact: true,
  });
  await picker.waitFor();
  assert.equal(
    await picker.getByRole('button', { name: /Blog 參考文章/ }).count(),
    0
  );
  await page.getByLabel('搜尋引用筆記', { exact: true }).fill('引用指南');
  await page.getByLabel('搜尋引用筆記', { exact: true }).press('ArrowDown');
  assert(
    (await page.evaluate(() => document.activeElement?.textContent)).includes(
      '引用指南'
    )
  );
  await page.keyboard.press('Enter');
  const references = page.getByRole('group', {
    name: '已加入的參考筆記',
    exact: true,
  });
  await references.waitFor();
  assert.equal(
    await page.getByLabel('AI 指令', { exact: true }).inputValue(),
    '比較 「引用指南」'
  );
  await references.locator('summary').click();
  assert(
    (await references.locator('pre').innerText()).includes(
      '<Unknown preserve={true} />'
    )
  );
  assert.equal(
    requests.length,
    beforeReferences,
    'selecting a source must not call the model'
  );
  // Removal takes effect before a request; adding again reads a fresh snapshot.
  await references
    .getByRole('button', { name: '移除引用 引用指南', exact: true })
    .click();
  assert.equal(await references.count(), 0);
  await page.getByRole('button', { name: '@ 引用筆記', exact: true }).click();
  await page.getByLabel('搜尋引用筆記', { exact: true }).fill('引用指南');
  await picker.getByRole('button', { name: /引用指南/ }).click();
  await page.getByRole('button', { name: '@ 引用筆記', exact: true }).click();
  await page.getByLabel('包含其他工作區', { exact: true }).check();
  await page.getByLabel('搜尋引用筆記', { exact: true }).fill('Blog');
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await delay(100);
    assert(
      await picker.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left >= 0 &&
          r.right <= innerWidth &&
          el.scrollWidth <= el.clientWidth
        );
      })
    );
    await page.screenshot({
      path: `agent-screenshots/ai-references-${browserName}-${width}.png`,
    });
  }
  await picker.getByRole('button', { name: /Blog 參考文章/ }).click();
  await references.locator('details').nth(1).waitFor();
  assert.equal(await references.locator('details').count(), 2);
  reply = '參考建議';
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="建議草稿"]')?.value === '參考建議'
  );
  const contextSent = requests.at(-1).body.messages[1].content;
  assert(contextSent.includes('REFERENCE_CHOSEN_ONLY'));
  assert(contextSent.includes('EXPLICIT_CROSS_WORKSPACE_ONLY'));
  assert(contextSent.includes(`page:${reference.id}`));
  assert(!contextSent.includes('NEVER_SEND_UNSELECTED_NOTE'));
  assert.equal(
    await references.getByRole('button').count(),
    0,
    'conversation sources are frozen'
  );
  await page.getByLabel('AI 指令', { exact: true }).fill('以第一篇為主');
  await page.getByRole('button', { name: '送出追問', exact: true }).click();
  await page
    .getByRole('button', { name: '取消產生', exact: true })
    .waitFor({ state: 'hidden' });
  assert.equal(requests.at(-1).body.messages[1].content, contextSent);
  // Source changes are rejected before contacting the provider; prior draft stays.
  const changed = (
    await api('page', {
      path: reference.path,
      revision: reference.revision,
      frontmatter: reference.frontmatter,
      markdown: 'UPDATED_REFERENCE_NOT_PREVIEWED',
    })
  ).post;
  const beforeStale = requests.length;
  await page.getByLabel('AI 指令', { exact: true }).fill('再比較一次');
  await page.getByRole('button', { name: '送出追問', exact: true }).click();
  await page
    .getByText('引用筆記已變更或移至垃圾桶，請重新開始並重新加入來源', {
      exact: true,
    })
    .waitFor();
  assert.equal(requests.length, beforeStale);
  assert.equal(
    await page.getByLabel('建議草稿', { exact: true }).inputValue(),
    '參考建議'
  );
  assert.equal(
    (await api(`page?path=${encodeURIComponent(crossReference.path)}`)).post
      .revision,
    crossReference.revision
  );
  await page.getByRole('button', { name: '重新開始', exact: true }).click();
  assert.equal(await references.count(), 0);
  // A mode switch cancels in-flight source loading without locking the composer.
  const sourceRoute = '**/api/workspace/page?path=reference.mdx';
  await page.route(sourceRoute, async (route) => {
    await delay(500);
    await route.continue().catch(() => {});
  });
  await page.getByRole('button', { name: '@ 引用筆記', exact: true }).click();
  await page.getByLabel('搜尋引用筆記', { exact: true }).fill('引用指南');
  await picker.getByRole('button', { name: /引用指南/ }).click();
  await page.getByText('讀取筆記快照…', { exact: true }).waitFor();
  await page
    .getByRole('button', { name: 'X／Twitter 貼文卡', exact: true })
    .click();
  await page.getByRole('button', { name: '對話與寫作', exact: true }).click();
  await delay(600);
  assert.equal(await references.count(), 0);
  assert(await page.getByLabel('AI 指令', { exact: true }).isEnabled());
  await page.unroute(sourceRoute);
  await picker.getByRole('button', { name: /引用指南/ }).click();
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  await page.getByLabel('建議草稿', { exact: true }).waitFor();
  assert(
    requests
      .at(-1)
      .body.messages[1].content.includes('UPDATED_REFERENCE_NOT_PREVIEWED')
  );
  assert.equal(
    (await api(`page?path=${encodeURIComponent(reference.path)}`)).post
      .revision,
    changed.revision
  );
  // Reference content never becomes part of the selection replacement target.
  await page.getByRole('button', { name: '關閉 AI 助手', exact: true }).click();
  const beforeReferencedEdit = (await read()).markdown;
  await selectText('Rewritten selection');
  await page
    .getByRole('button', { name: 'AI 處理選取文字', exact: true })
    .click();
  await page.getByRole('button', { name: '@ 引用筆記', exact: true }).click();
  await page.getByLabel('搜尋引用筆記', { exact: true }).fill('引用指南');
  await picker.getByRole('button', { name: /引用指南/ }).click();
  reply = 'Reference-informed replacement';
  await generate();
  await page.locator('.notes-ai-comparison summary').click();
  assert.equal(
    await page.locator('.notes-ai-comparison del').innerText(),
    'Rewritten selection'
  );
  await page.getByRole('button', { name: '取代選取文字', exact: true }).click();
  await saved(
    (body) =>
      body ===
      beforeReferencedEdit.replace(
        'Rewritten selection',
        'Reference-informed replacement'
      )
  );
  assert.equal(
    (await api(`page?path=${encodeURIComponent(reference.path)}`)).post
      .revision,
    changed.revision
  );
  await page.locator('[data-element-type="paragraph"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === beforeReferencedEdit);
  // Cross-origin writes cannot change settings.
  const forbidden = await fetch(`${origin}/api/workspace/settings`, {
    method: 'POST',
    headers: {
      Origin: 'https://untrusted.example',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(forbidden.status, 403);
  assert.equal((await api('publication?path=ai.mdx')).publication, null);
  assert.deepEqual(errors, []);
  console.log(
    `${browserName} AI browser: explicit references, keyboard search, workspace isolation, snapshot revision checks, loading cancellation, referenced selection replacement, multi-turn, failure/retry, comparison, undo/redo, stale guard and mobile passed.`
  );
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page) {
      console.log((await page.locator('body').innerText()).slice(-6000));
      await page.screenshot({ path: 'agent-screenshots/ai-failure.png' });
    }
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  provider.closeAllConnections();
  await new Promise((resolve) => provider.close(resolve));
  await rm(root, { recursive: true, force: true });
}
