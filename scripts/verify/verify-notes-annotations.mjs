import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const browserName = process.env.TEST_BROWSER || 'chromium';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-browser-'));
let harness, browser;
const requests = [];
const failure = false;
const slow = false;
const reply = 'AI 建議草稿\n\n<Component run={danger()} />';

const provider = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  requests.push({ body: JSON.parse(raw), key: req.headers.authorization });
  if (slow) await delay(2000);
  if (failure) {
    res.writeHead(429);
    res.end('fixture provider failure');
    return;
  }
  if (!res.destroyed) {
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
    '## 原文\n\n這是一段 **中文重點**，以及 [資料來源](https://example.com)。😀 最後的說明。\n\n另一段不需要被改寫。\n';
  await api('page', {
    path: 'context.mdx',
    frontmatter: {
      title: 'Context fixture',
      workspaceId: 'personal',
      custom: 'keep',
    },
    markdown: source,
  });
  browser = await { chromium, firefox, webkit }[browserName].launch();
  // Playwright's Firefox driver loses frame tracking when the notes service
  // worker serves a later /app navigation (crash in frames.js or a page that
  // stops answering), so Firefox runs as a browser without that API. The
  // worker is covered by verify-notes-pwa/offline-*. The
  // dom.serviceWorkers.enabled pref is not usable here: it also stops
  // page.route from intercepting.
  const withoutServiceWorker = async (target) => {
    if (browserName === 'firefox')
      await target.addInitScript(() => {
        delete Navigator.prototype.serviceWorker;
      });
  };
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await withoutServiceWorker(page);
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log('PAGEERROR', e.message);
  });
  await page.goto(`${origin}/app?workspace=personal&path=context.mdx`);
  await page.getByLabel('筆記標題', { exact: true }).waitFor();
  const leaf = page
    .locator('[data-slate-string]')
    .filter({ hasText: '中文重點' })
    .first();
  const selectLeaf = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    assert(box);
    await page.mouse.move(box.x + 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, {
      steps: 8,
    });
    await page.mouse.up();
    // Linux Chromium can end this drag with nothing selected: select the
    // same text with the keyboard instead.
    const text = await locator.textContent();
    if (await page.evaluate(() => window.getSelection().isCollapsed)) {
      await page.mouse.click(box.x + 1, box.y + box.height / 2);
      for (let i = 0; i < text.length + 5; i++) {
        const length = await page.evaluate(
          () => window.getSelection().toString().length
        );
        if (length >= text.length) break;
        await page.keyboard.press('Shift+ArrowRight');
      }
    }
  };
  await selectLeaf(leaf);
  await page
    .getByRole('button', { name: '＋ 批注選取內容', exact: true })
    .click();
  const thought = page.getByLabel('批注想法', { exact: true });
  await thought.fill('這裡需要補上來源。');
  const selectSource = async () => {
    // The box can still move the caret to the end just after fill(): select
    // again until the selection survives two frames.
    for (let attempt = 0; attempt < 10; attempt++) {
      const held = await thought.evaluate(
        (element) =>
          new Promise((resolve) => {
            element.focus();
            element.setSelectionRange(6, 8);
            element.dispatchEvent(new Event('select', { bubbles: true }));
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                resolve(
                  element.selectionStart === 6 && element.selectionEnd === 8
                )
              )
            );
          })
      );
      if (held) break;
    }
    assert.deepEqual(
      await thought.evaluate((element) => [
        element.selectionStart,
        element.selectionEnd,
      ]),
      [6, 8]
    );
  };
  await selectSource();
  const nativePasteMenu = await thought.evaluate((element) => {
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.equal(
    nativePasteMenu,
    false,
    'Right click keeps the browser paste menu'
  );
  const linkAction = page.getByRole('button', { name: /加入連結/ });
  assert.match(await linkAction.getAttribute('class'), /selected/);
  await linkAction.click();
  await page.getByLabel('批注連結網址').fill('https://wejn.org/reference');
  await page.getByRole('button', { name: '套用連結' }).click();
  assert.equal(
    await thought.inputValue(),
    '這裡需要補上[來源](https://wejn.org/reference)。'
  );
  assert.equal(
    await page
      .getByLabel('批注連結預覽')
      .getByRole('link', { name: '來源' })
      .getAttribute('href'),
    'https://wejn.org/reference'
  );
  await thought.fill('這裡需要補上來源。');
  await selectSource();
  await thought.press('ControlOrMeta+K');
  await page.getByLabel('批注連結網址').fill('https://example.com/source');
  await page.getByRole('button', { name: '套用連結' }).click();
  assert.equal(
    await thought.inputValue(),
    '這裡需要補上[來源](https://example.com/source)。'
  );
  await page.getByRole('button', { name: '儲存批注', exact: true }).click();
  const until = async (predicate) => {
    for (let i = 0; i < 100; i++) {
      const current = (await api('page?path=context.mdx')).post;
      if (predicate(current)) return current;
      await delay(100);
    }
    throw Error('Save timed out');
  };
  const saved = await until((p) => p.frontmatter.annotations?.length === 1);
  assert.equal(
    saved.frontmatter.annotations[0].text,
    '這裡需要補上[來源](https://example.com/source)。'
  );
  assert.equal(saved.frontmatter.annotations[0].target.quote.exact, '中文重點');
  assert.equal(saved.frontmatter.annotations[0].export, false);
  assert.equal(saved.markdown, source);
  assert.equal(saved.frontmatter.custom, 'keep');
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .getByText('已儲存', { exact: true })
    .waitFor();
  assert.equal(await page.locator('.cms-annotation-list textarea').count(), 0);
  // A browser may deny IndexedDB while still allowing the per-tab journal.
  // Reload an unconfirmed edit: the old disk record is not its acknowledgement.
  const recoveryContext = await browser.newContext();
  await withoutServiceWorker(recoveryContext);
  await recoveryContext.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...args) {
      if (name === 'notes-drafts')
        throw new DOMException('Fixture storage denied', 'SecurityError');
      return open.call(this, name, ...args);
    };
  });
  const recoveryPage = await recoveryContext.newPage();
  recoveryPage.setDefaultTimeout(8000);
  recoveryPage.on('pageerror', (error) => errors.push(error.message));
  recoveryPage.on('dialog', (dialog) => dialog.accept());
  let releaseSave;
  const saveGate = new Promise((resolve) => {
    releaseSave = resolve;
  });
  const holdSave = async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await saveGate;
    await route.abort().catch(() => {});
  };
  try {
    await recoveryPage.goto(
      `${origin}/app?workspace=personal&path=context.mdx`
    );
    await recoveryPage
      .getByRole('button', { name: '批注', exact: true })
      .click();
    const recoveryCard = recoveryPage.getByRole('article', {
      name: '關於：中文重點',
      exact: true,
    });
    await recoveryCard.getByLabel('批注操作', { exact: true }).click();
    await recoveryCard
      .getByRole('button', { name: '編輯', exact: true })
      .click();
    await recoveryPage
      .getByLabel('批注想法', { exact: true })
      .fill('重載前尚未確認的編輯');
    await recoveryPage.route('**/api/workspace/{page,save}', holdSave);
    const sending = recoveryPage.waitForRequest(
      (request) =>
        request.method() === 'POST' &&
        ['/api/workspace/page', '/api/workspace/save'].includes(
          new URL(request.url()).pathname
        )
    );
    await recoveryPage
      .getByRole('button', { name: '儲存批注', exact: true })
      .click();
    await sending;
    assert.equal(
      (await api('page?path=context.mdx')).post.frontmatter.annotations[0].text,
      '這裡需要補上[來源](https://example.com/source)。'
    );
    await recoveryPage.reload();
    await recoveryPage
      .getByRole('button', { name: '批注', exact: true })
      .click();
    await recoveryPage.getByLabel('批注想法', { exact: true }).waitFor();
    assert.equal(
      await recoveryPage.getByLabel('批注想法', { exact: true }).inputValue(),
      '重載前尚未確認的編輯'
    );
    await recoveryPage.unroute('**/api/workspace/{page,save}', holdSave);
    releaseSave();
    await recoveryPage
      .getByRole('button', { name: '儲存批注', exact: true })
      .click();
    const recovered = await until(
      (p) => p.frontmatter.annotations[0].text === '重載前尚未確認的編輯'
    );
    assert.equal(recovered.frontmatter.annotations.length, 1);
    assert.equal(
      recovered.frontmatter.annotations[0].id,
      saved.frontmatter.annotations[0].id
    );
    await recoveryCard.getByText('已儲存', { exact: true }).waitFor();
  } finally {
    releaseSave();
    await recoveryContext.close();
  }
  const afterRecovery = (await api('page?path=context.mdx')).post;
  await api('page', {
    path: afterRecovery.path,
    revision: afterRecovery.revision,
    markdown: source,
    frontmatter: { annotations: saved.frontmatter.annotations },
  });
  await page.reload();
  await page.getByRole('button', { name: '批注', exact: true }).click();
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .waitFor();
  await page
    .getByRole('button', { name: '中文重點', exact: true })
    .press('Enter');
  await page.locator('.cms-annotation-card.active').waitFor();
  await page.getByRole('button', { name: '關閉批注', exact: true }).click();
  await page
    .getByRole('button', { name: '查看此段 1 則批注', exact: true })
    .click();
  await page.locator('.cms-annotation-card.active').waitFor();
  await page
    .getByRole('button', { name: '關閉批注', exact: true })
    .press('Escape');
  assert(
    await page
      .getByRole('button', { name: '批注', exact: true })
      .evaluate((el) => el === document.activeElement)
  );
  await page.getByRole('button', { name: '批注', exact: true }).click();
  // AI no longer shares these tabs; 目錄 replaces 批注.
  assert.equal(
    await page
      .getByRole('navigation', { name: '文件輔助工具' })
      .getByRole('button', { name: 'AI 寫作', exact: true })
      .count(),
    0
  );
  await page
    .getByRole('navigation', { name: '文件輔助工具' })
    .getByRole('button', { name: '目錄', exact: true })
    .click();
  assert.equal(await page.locator('.cms-annotation-rail').count(), 0);
  await page
    .getByRole('navigation', { name: '文件目錄', exact: true })
    .waitFor();
  await page
    .getByRole('navigation', { name: '文件輔助工具' })
    .getByRole('button', { name: '批注', exact: true })
    .click();
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .getByRole('button', { name: '完成批注', exact: true })
    .click();
  await page.getByRole('button', { name: '已完成', exact: true }).click();
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .getByRole('button', { name: '重新開啟批注', exact: true })
    .click();
  await page.getByRole('button', { name: '未完成', exact: true }).click();
  await until((p) => p.frontmatter.annotations[0].status === 'open');
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .getByText('已儲存', { exact: true })
    .waitFor();
  await page.getByRole('button', { name: '關閉批注', exact: true }).click();
  // Keyboard and custom context menu retain the same selected quote.
  for (const entry of ['keyboard', 'context']) {
    await selectLeaf(leaf);
    await page
      .getByRole('button', { name: '＋ 批注選取內容', exact: true })
      .waitFor();
    if (entry === 'keyboard') await page.keyboard.press('Control+Shift+M');
    else {
      await leaf.click({ button: 'right' });
      await page.getByRole('menuitem', { name: '個人批注' }).click();
    }
    await page.getByLabel('批注想法', { exact: true }).fill(`取消 ${entry}`);
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await page.getByRole('button', { name: '關閉批注', exact: true }).click();
  }
  const current = (await api('page?path=context.mdx')).post;
  assert.equal(current.frontmatter.annotations.length, 1);
  await leaf.click();
  await page.evaluate(() => {
    const first = [...document.querySelectorAll('[data-slate-string]')].find(
      (el) => el.textContent === '中文重點'
    );
    const last = [...document.querySelectorAll('[data-slate-string]')].find(
      (el) => el.textContent.includes('另一段不需要被改寫')
    );
    const range = document.createRange();
    range.setStart(first.firstChild, 0);
    range.setEnd(last.firstChild, last.firstChild.textContent.length);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.keyboard.press('Control+Shift+M');
  await page
    .getByText('請先在同一段落或標題內選取文字；整篇想法可新增整頁備忘', {
      exact: true,
    })
    .waitFor();
  assert.equal(await page.getByLabel('批注想法', { exact: true }).count(), 0);
  await page.getByRole('button', { name: '關閉批注', exact: true }).click();
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  const sourceEditor = page.getByLabel('MDX 原始碼', { exact: true });
  await sourceEditor.focus();
  await sourceEditor.press('Control+Home');
  await sourceEditor.press('ArrowRight');
  await sourceEditor.press('ArrowRight');
  await sourceEditor.press('ArrowRight');
  await sourceEditor.press('Shift+End');
  await page
    .getByRole('button', { name: '＋ 批注選取內容', exact: true })
    .click();
  assert.equal(
    await page.locator('.cms-annotation-composer blockquote').innerText(),
    '原文'
  );
  await page.getByLabel('批注想法', { exact: true }).fill('來源碼引用取消');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '關閉批注', exact: true }).click();
  await page.getByRole('button', { name: '視覺編輯', exact: true }).click();
  await api('page', {
    path: current.path,
    revision: current.revision,
    frontmatter: {},
    markdown: source.replace('中文重點', '改寫過的重點'),
  });
  await page
    .locator('[data-slate-string]')
    .filter({ hasText: '改寫過的重點' })
    .waitFor();
  await page.getByRole('button', { name: '批注', exact: true }).click();
  await page.getByRole('button', { name: '待定位', exact: true }).click();
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .waitFor();
  await page.getByRole('button', { name: '重新連結原文', exact: true }).click();
  const replacement = page
    .locator('[data-slate-string]')
    .filter({ hasText: '改寫過的重點' })
    .first();
  await selectLeaf(replacement);
  await page
    .getByRole('button', { name: '連結到這段原文', exact: true })
    .click();
  assert.equal(
    await page.getByLabel('批注想法', { exact: true }).inputValue(),
    '這裡需要補上[來源](https://example.com/source)。'
  );
  await page.getByRole('button', { name: '儲存批注', exact: true }).click();
  await until(
    (p) => p.frontmatter.annotations[0].target.quote.exact === '改寫過的重點'
  );
  await page
    .getByRole('article', { name: '關於：改寫過的重點', exact: true })
    .getByText('已儲存', { exact: true })
    .waitFor();
  const beforeMemo = await api('page?path=context.mdx');
  await page
    .getByRole('button', { name: '＋ 新增整頁備忘', exact: true })
    .click();
  await page.getByLabel('批注想法', { exact: true }).fill('取消不寫入檔案。');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  assert.equal(
    (await api('page?path=context.mdx')).post.revision,
    beforeMemo.post.revision
  );
  await page
    .getByRole('button', { name: '＋ 新增整頁備忘', exact: true })
    .click();
  await page.getByLabel('批注想法', { exact: true }).fill('重載後的私人草稿。');
  await page.reload();
  await page.getByRole('button', { name: '批注', exact: true }).click();
  await page.getByLabel('批注想法', { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel('批注想法', { exact: true }).inputValue(),
    '重載後的私人草稿。'
  );
  await page.getByRole('button', { name: '取消', exact: true }).click();
  const beforeFailure = (await api('page?path=context.mdx')).post;
  // A failed metadata write must retain the composer and allow a truthful retry.
  await page
    .getByRole('button', { name: '＋ 新增整頁備忘', exact: true })
    .click();
  await page
    .getByLabel('批注想法', { exact: true })
    .fill('儲存失敗後仍在的想法');
  const rejectSave = async (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Fixture unavailable' }),
        })
      : route.continue();
  await page.route('**/api/workspace/{page,save}', rejectSave);
  await page.getByRole('button', { name: '儲存批注', exact: true }).click();
  await page
    .getByText('批注尚未存到檔案，草稿已保留。請修復儲存問題後重試。', {
      exact: true,
    })
    .waitFor();
  assert.equal(
    (await api('page?path=context.mdx')).post.frontmatter.annotations.length,
    1
  );
  assert.equal(
    await page.getByLabel('批注想法', { exact: true }).inputValue(),
    '儲存失敗後仍在的想法'
  );
  await page.unroute('**/api/workspace/{page,save}', rejectSave);
  await page.getByRole('button', { name: '儲存批注', exact: true }).click();
  await until((p) => p.frontmatter.annotations.length === 2);
  const memo = page.getByRole('article', { name: '整頁備忘', exact: true });
  await memo.getByText('已儲存', { exact: true }).waitFor();
  const retried = (await api('page?path=context.mdx')).post;
  await memo.getByLabel('批注操作', { exact: true }).click();
  await memo.getByRole('button', { name: '刪除', exact: true }).click();
  await until((p) => p.frontmatter.annotations.length === 1);
  await page.getByRole('button', { name: '復原刪除批注', exact: true }).click();
  await until((p) => p.frontmatter.annotations.length === 2);
  // The tab must acknowledge the undo before the fixture rewrites the file;
  // otherwise the reload below rightly restores it as an unconfirmed draft.
  await memo.getByText('已儲存', { exact: true }).waitFor();
  assert.deepEqual(
    (await api('page?path=context.mdx')).post.frontmatter.annotations[1],
    retried.frontmatter.annotations[1]
  );
  // Remove only the fixture memo; subsequent 20-card checks keep their original count.
  const afterUndo = (await api('page?path=context.mdx')).post;
  await api('page', {
    path: afterUndo.path,
    revision: afterUndo.revision,
    markdown: afterUndo.markdown,
    frontmatter: { annotations: beforeFailure.frontmatter.annotations },
  });
  await page.reload();
  await page.getByRole('button', { name: '批注', exact: true }).click();
  const firstCard = page.getByRole('article', {
    name: '關於：改寫過的重點',
    exact: true,
  });
  await firstCard.getByLabel('批注操作', { exact: true }).click();
  await firstCard.getByRole('button', { name: '編輯', exact: true }).click();
  await page.getByLabel('批注想法', { exact: true }).fill('尚未送出的編輯想法');
  const beforeExternal = (await api('page?path=context.mdx')).post;
  await api('page', {
    path: beforeExternal.path,
    revision: beforeExternal.revision,
    markdown: beforeExternal.markdown,
    frontmatter: {
      annotations: beforeExternal.frontmatter.annotations.map((entry) => ({
        ...entry,
        text: '另一分頁已更新的想法',
      })),
    },
  });
  await firstCard.getByText('另一分頁已更新的想法', { exact: true }).waitFor();
  await page.getByRole('button', { name: '儲存批注', exact: true }).click();
  await page
    .getByText('這則批注已有其他修改，請先檢查；草稿已保留。', { exact: true })
    .waitFor();
  assert.equal(
    (await api('page?path=context.mdx')).post.frontmatter.annotations[0].text,
    '另一分頁已更新的想法'
  );
  await page.getByRole('button', { name: '取消', exact: true }).click();
  const withNotes = (await api('page?path=context.mdx')).post;
  await api('page', {
    path: withNotes.path,
    revision: withNotes.revision,
    frontmatter: {
      annotations: [
        ...withNotes.frontmatter.annotations,
        ...Array.from({ length: 19 }, (_, i) => ({
          id: `memo-${i}`,
          text: `整頁備忘 ${i + 1}`,
          export: false,
          custom: 'keep',
        })),
      ],
    },
    markdown:
      withNotes.markdown +
      Array.from(
        { length: 80 },
        (_, i) =>
          `\n\n## 延伸章節 ${i + 1}\n\n這是長文閱讀與批注定位的驗證段落 ${i + 1}。`
      ).join(''),
  });
  await page.getByRole('button', { name: '未完成', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelectorAll('.cms-annotation-card').length === 20
  );
  assert.equal(await page.locator('.cms-annotation-list textarea').count(), 0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole('button', { name: '改寫過的重點', exact: true }).click();
  await page.waitForFunction(() => {
    const leaf = [...document.querySelectorAll('[data-slate-string]')].find(
      (el) => el.textContent === '改寫過的重點'
    );
    const rect = leaf?.getBoundingClientRect();
    return rect && rect.top > 0 && rect.bottom < innerHeight;
  });
  await page.screenshot({
    path: `agent-screenshots/context-desktop-${browserName}.png`,
  });
  const desktopRail = await page.locator('.cms-annotation-rail').boundingBox();
  assert.equal(
    desktopRail.y,
    0,
    'Annotation rail stays fixed to the viewport after long-document navigation'
  );
  assert.equal(desktopRail.height, 1000);
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.screenshot({
    path: `agent-screenshots/context-${browserName}.png`,
  });
  const touchContext = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  await withoutServiceWorker(touchContext);
  const touchPage = await touchContext.newPage();
  await touchPage.goto(`${origin}/app?workspace=personal&path=context.mdx`);
  // Phones open comments from the "…" menu.
  await touchPage.getByLabel('筆記工具', { exact: true }).tap();
  await touchPage.getByRole('button', { name: '批注', exact: true }).tap();
  const collapsed = await touchPage
    .locator('.cms-annotation-rail')
    .boundingBox();
  await touchPage.getByRole('button', { name: '展開', exact: true }).tap();
  const expanded = await touchPage
    .locator('.cms-annotation-rail')
    .boundingBox();
  assert(expanded.height > collapsed.height);
  const close = touchPage.getByRole('button', {
    name: '關閉批注',
    exact: true,
  });
  const closeBox = await close.boundingBox();
  assert(
    closeBox.width >= 44 &&
      closeBox.height >= 44 &&
      closeBox.y >= 0 &&
      closeBox.y + closeBox.height <= 844,
    `Close target must be visible and at least 44px: ${JSON.stringify(closeBox)}`
  );
  await close.tap();
  assert.equal(await touchPage.locator('.cms-annotation-rail').count(), 0);
  await touchContext.close();
  assert.deepEqual(errors, []);
  const repaired = (await api('page?path=context.mdx')).post;
  const publicPage = (
    await api('page', {
      path: 'public-context.mdx',
      markdown: repaired.markdown,
      frontmatter: {
        title: 'Static annotation fixture',
        workspaceId: 'blog',
        annotations: [
          {
            ...repaired.frontmatter.annotations[0],
            text: '資料見 [來源](https://example.com/reference)。',
            export: true,
          },
          { id: 'never', text: 'PRIVATE_CONTEXT_SECRET', export: false },
        ],
      },
    })
  ).post;
  const publication = (
    await api('publish', {
      path: publicPage.path,
      revision: publicPage.revision,
    })
  ).publication;
  const publicUrl = `${origin}/preview/publication?page=${publicPage.id}&snapshot=${publication.snapshot}`;
  const html = await (await fetch(publicUrl)).text();
  assert(
    !/PRIVATE_CONTEXT_SECRET|quoteHash|sourceHash|&quot;prefix&quot;/.test(html)
  );
  const readerContext = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const reader = await readerContext.newPage();
  await reader.goto(publicUrl);
  assert.equal(
    await reader
      .getByRole('link', { name: '來源', exact: true })
      .getAttribute('href'),
    'https://example.com/reference'
  );
  await reader.locator('.annotation-reference a').click();
  assert.equal(
    await reader.locator('.exported-annotations li:target').count(),
    1
  );
  await reader.getByRole('link', { name: '返回批注原文', exact: true }).click();
  assert.equal(await reader.locator('.annotation-reference:target').count(), 1);
  assert(
    await reader.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await reader.screenshot({
    path: `agent-screenshots/context-static-${browserName}.png`,
  });
  const changedPublic = (
    await api('page', {
      path: publicPage.path,
      revision: publicPage.revision,
      frontmatter: {},
      markdown: '原文已移除。',
    })
  ).post;
  const refused = await fetch(`${origin}/api/workspace/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: changedPublic.path,
      revision: changedPublic.revision,
      publicationRevision: publication.snapshot,
    }),
  });
  assert(!refused.ok);
  assert((await refused.text()).includes('待定位'));
  assert(
    (await (await fetch(publicUrl)).text()).includes('annotation-reference')
  );
  await readerContext.close();
  console.log(
    `${browserName}: contextual selection, reload without IndexedDB, retry/conflict/undo, shared tools, 20-card mobile and no-JS public references passed`
  );
} catch (cause) {
  const failed = browser?.contexts()[0]?.pages()[0];
  if (failed) {
    await failed.screenshot({
      path: `agent-screenshots/context-${browserName}-failure.png`,
    });
    console.error((await failed.locator('body').innerText()).slice(-8000));
  }
  throw cause;
} finally {
  await browser?.close();
  await harness?.close();
  provider.closeAllConnections();
  await new Promise((r) => provider.close(r));
  await rm(root, { recursive: true, force: true });
}
