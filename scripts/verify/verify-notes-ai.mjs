import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

/**
 * AI settings and inline AI safety: the key stays on the server, model text
 * becomes inert MDX, 停止 disconnects upstream, provider details stay
 * private, a changed note blocks 取代／插入, and applied results undo.
 */
const browserName = process.env.TEST_BROWSER || 'chromium';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-browser-'));
let harness, browser;
const requests = [];
let slow = false;
let reply = 'AI 建議草稿\n\n<Component run={danger()} />';
let canceled = false;
let failure = false;
const provider = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (req.url?.endsWith('/models')) {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ data: [{ id: 'fake-model' }] }));
    return;
  }
  requests.push({ body: JSON.parse(raw), key: req.headers.authorization });
  if (slow) {
    res.on('close', () => {
      canceled = true;
    });
    await delay(1500);
  }
  if (res.destroyed) return;
  if (failure) {
    res.writeHead(429);
    res.end('private provider detail');
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      choices: [{ message: { content: reply }, finish_reason: 'stop' }],
    })
  );
});
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  harness = await createNotesHarness({ root });
  const { origin } = harness;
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
  await api('page', {
    path: 'ai.mdx',
    frontmatter: { title: 'AI fixture', workspaceId: 'personal' },
    markdown: source,
  });
  await api('page', {
    path: 'other.mdx',
    frontmatter: { title: 'AI other page', workspaceId: 'personal' },
    markdown: 'Another note.\n',
  });
  const read = async () => (await api('page?path=ai.mdx')).post;
  const until = async (check, label) => {
    for (let i = 0; ; i++) {
      const note = await read();
      if (check(note.markdown)) return note;
      if (i > 100) throw new Error(`${label}:\n${note.markdown}`);
      await delay(100);
    }
  };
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
  await page.goto(`${origin}/app?workspace=personal&path=ai.mdx`);

  // 1. The API key is saved on the server and never comes back.
  await page.getByRole('button', { name: '設定', exact: true }).click();
  // Settings open at 偏好設定; AI has its own page.
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'AI', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'AI' });
  await dialog.waitFor();
  await page
    .getByLabel('Chat Completions API 網址', { exact: true })
    .fill(`http://127.0.0.1:${provider.address().port}/v1/chat/completions`);
  await page.getByLabel('API 金鑰', { exact: true }).fill('private-test-key');
  await page.getByRole('button', { name: /列出模型|重新整理/ }).click();
  await page.getByRole('button', { name: /fake-model/ }).click();
  await page
    .getByRole('button', { name: '儲存並測試連線', exact: true })
    .click();
  await page.getByText(/連線成功/).waitFor();
  assert.equal((await api('settings')).apiKey, undefined);
  assert.equal(
    await page.getByLabel('API 金鑰', { exact: true }).inputValue(),
    ''
  );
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
  await page.getByRole('button', { name: '關閉設定', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });

  const first = page
    .locator('[data-yoopta-block-id] [data-slate-string]')
    .filter({ hasText: 'Original private note.' });
  await first.waitFor();
  const prompt = page.getByRole('combobox', { name: '詢問 AI' });
  const preview = page.getByRole('region', { name: 'AI 預覽' });
  const option = (name) => page.getByRole('option', { name, exact: true });
  const openOnFirst = async () => {
    const box = await first.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(150);
    await page.keyboard.press(`${MOD}+j`);
    await prompt.waitFor();
  };

  // 2. Model text is inert MDX, sent with the key; 插入下方 can be undone.
  await openOnFirst();
  await option('摘要').click();
  await preview.getByText('AI 建議草稿').waitFor();
  assert.equal(requests.at(-1).key, 'Bearer private-test-key');
  assert(
    JSON.stringify(requests.at(-1).body.messages).includes(
      'Original private note.'
    )
  );
  await option('插入下方').click();
  const inserted = await until(
    (body) => body.includes('AI 建議草稿'),
    'AI result saved'
  );
  assert(inserted.markdown.startsWith('Original private note.'));
  assert(inserted.markdown.includes('\\<Component'));
  assert(!/<Component run=\{danger\(\)\}/.test(inserted.markdown));
  await page.keyboard.press('ControlOrMeta+z');
  await until((body) => body === source, 'undo restores the note');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await until((body) => body.includes('AI 建議草稿'), 'redo');
  await page.keyboard.press('ControlOrMeta+z');
  await until((body) => body === source, 'undo again');

  // A summary is native Yoopta list and link content before MDX is saved.
  reply =
    '重點摘要\n\n- [原始資料](https://example.com/source)：第一點\n- 第二點';
  await openOnFirst();
  await option('摘要').click();
  await preview.getByText('重點摘要').waitFor();
  await option('插入下方').click();
  await page.locator('[data-element-type="bulleted-list"]').first().waitFor();
  assert.equal(
    await page
      .locator('.cms-editor.visible')
      .getByRole('link', { name: '原始資料' })
      .getAttribute('href'),
    'https://example.com/source'
  );
  await until(
    (body) => body.includes('[原始資料](https://example.com/source)'),
    'native summary saved as MDX'
  );
  await page.keyboard.press('ControlOrMeta+z');
  await until((body) => body === source, 'summary undo restores note');

  // Whole-block selection sends only those blocks as the AI target.
  const selectBothBlocks = async () => {
    const block = (text) =>
      page.locator('[data-yoopta-block-id]').filter({ hasText: text }).first();
    const handle = page.getByRole('button', { name: '區塊選單' });
    const hover = async (text) => {
      const box = await block(text).boundingBox();
      await page.mouse.move(box.x + 40, box.y + box.height / 2);
      await delay(300);
    };
    await hover('Original private note.');
    await handle.click();
    const menu = page.getByRole('menu', { name: '區塊操作' });
    await menu.waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });
    await hover('Keep original component');
    await handle.click({ modifiers: ['Shift'] });
    const bar = page.getByRole('group', { name: '已選取區塊' });
    await bar.getByText('已選取 2 個區塊').waitFor();
    await bar.getByRole('button', { name: '問 AI（所選區塊）' }).click();
    await prompt.waitFor();
    await page.getByText('以所選 2 個區塊為範圍').waitFor();
  };
  await selectBothBlocks();
  await option('摘要').click();
  await preview.getByText('重點摘要').waitFor();
  const multiRequest = JSON.stringify(requests.at(-1).body.messages);
  assert.match(multiRequest, /target kind=\\?"blocks/);
  assert(multiRequest.includes('Original private note.'));
  assert(multiRequest.includes('Keep original component'));
  await option('插入下方').click();
  await until(
    (body) =>
      body.indexOf('Keep original component') < body.indexOf('重點摘要'),
    'multi-block summary follows selection'
  );
  await page.keyboard.press('ControlOrMeta+z');
  await until((body) => body === source, 'multi-block insert undo');

  await selectBothBlocks();
  await option('摘要').click();
  await preview.getByText('重點摘要').waitFor();
  await option('取代所選區塊').click();
  await until(
    (body) =>
      body.includes('重點摘要') &&
      !body.includes('Original private note.') &&
      !body.includes('Keep original component'),
    'multi-block replacement'
  );
  await page.keyboard.press('ControlOrMeta+z');
  await until((body) => body === source, 'multi-block replace undo');
  reply = 'AI 建議草稿\n\n<Component run={danger()} />';

  // 3. 停止 disconnects the provider and changes nothing.
  slow = true;
  canceled = false;
  await openOnFirst();
  await option('精簡').click();
  await page.getByRole('button', { name: '停止', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '已停止' }).waitFor();
  for (let i = 0; !canceled && i < 50; i++) await delay(100);
  assert(canceled, '停止 must disconnect upstream');
  slow = false;
  await prompt.press('Escape');
  await delay(800);
  assert.equal((await read()).markdown, source);

  // 3b. Leaving the page mid-answer cancels it; a late reply lands nowhere.
  slow = true;
  canceled = false;
  await openOnFirst();
  await option('精簡').click();
  await page
    .locator('.cms-sidebar')
    .getByText('AI other page', { exact: true })
    .first()
    .click();
  await page
    .locator('[data-slate-string]')
    .filter({ hasText: 'Another note.' })
    .waitFor();
  for (let i = 0; !canceled && i < 50; i++) await delay(100);
  assert(canceled, 'leaving the page must disconnect upstream');
  slow = false;
  await delay(800);
  assert.equal(await preview.count(), 0);
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.equal((await read()).markdown, source);
  assert.equal(
    (await api('page?path=other.mdx')).post.markdown,
    'Another note.\n'
  );
  await page
    .locator('.cms-sidebar')
    .getByText('AI fixture', { exact: true })
    .first()
    .click();
  await first.waitFor();

  // 4. Provider failures are classified without leaking their body.
  failure = true;
  await openOnFirst();
  await option('精簡').click();
  await page.getByRole('alert').waitFor();
  assert(!(await page.content()).includes('private provider detail'));
  failure = false;
  await prompt.press('Escape');

  // 5. A note changed after the result arrived blocks 取代 and 插入.
  reply = '改寫後的段落';
  await openOnFirst();
  await option('改善寫作').click();
  await preview.getByText('改寫後的段落').waitFor();
  await option('取代區塊').waitFor();
  // Editing the note after the result arrived makes it stale.
  const box = await first.boundingBox();
  await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
  await page.keyboard.press('End');
  // One input event: a pre-existing race can move the caret between keys.
  await page.keyboard.insertText(' edited');
  await until((body) => body.includes('note. edited'), 'edit saved');
  await page.getByText('筆記已變更，請再試一次以取得最新結果。').waitFor();
  assert(await option('取代區塊').isDisabled());
  assert(await option('插入下方').isDisabled());
  await page.keyboard.press('Escape');

  // The whole article is the target; a reviewed rewrite becomes a new private Yoopta page.
  const originalAfterEdit = (await read()).markdown;
  reply =
    '# 另一版本\n\n重寫的完整文章。\n\n- [來源](https://example.com/source)';
  // Reached from the one ✦ AI panel, which steps aside for the menu.
  await page.getByRole('button', { name: '✦ AI', exact: true }).click();
  await page.getByRole('button', { name: '整篇文章：詢問或另寫一版…' }).click();
  await page.locator('.cms-ai-drawer').waitFor({ state: 'detached' });
  assert.equal(
    await page.getByRole('button', { name: '✦ AI：整篇文章' }).count(),
    0
  );
  await prompt.waitFor();
  await page.getByText('以整篇文章為範圍；結果先預覽').waitFor();
  await option('寫另一版本草稿').click();
  await preview.getByText('另一版本').waitFor();
  const documentRequest = JSON.stringify(requests.at(-1).body.messages);
  assert.match(documentRequest, /target kind=\\?"document/);
  assert(documentRequest.includes('Original private note.'));
  assert(documentRequest.includes('Keep original component'));
  assert.equal((await read()).markdown, originalAfterEdit);
  assert(
    !(await api('pages')).posts.some(
      (post) => post.title === 'AI fixture（AI 草稿）'
    )
  );
  await option('另存為私人草稿').click();
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="筆記標題"]')?.value ===
      'AI fixture（AI 草稿）'
  );
  const draft = (await api('pages')).posts.find(
    (post) => post.title === 'AI fixture（AI 草稿）'
  );
  assert(draft);
  const created = (await api(`page?id=${draft.id}`)).post;
  assert.equal(created.frontmatter.published, false);
  assert.match(created.markdown, /\[來源\]\(https:\/\/example\.com\/source\)/);
  await page
    .locator('.cms-editor.visible')
    .getByRole('link', { name: '來源' })
    .waitFor();
  assert.equal((await read()).markdown, originalAfterEdit);
  assert.deepEqual(errors, []);
  console.log(
    `${browserName}: key privacy, inert MDX with undo/redo, 停止 and leaving the page disconnect, private provider errors and stale results passed.`
  );
} finally {
  await browser?.close();
  await harness?.close();
  provider.closeAllConnections();
  provider.close();
  await rm(root, { recursive: true, force: true });
}
