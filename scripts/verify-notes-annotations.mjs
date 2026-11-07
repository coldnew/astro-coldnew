import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

const browserName = process.env.TEST_BROWSER || 'chromium';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-browser-'));
let server, browser;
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
  browser = await { chromium, firefox }[browserName].launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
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
  await leaf.click();
  await leaf.evaluate((el) => {
    const node = el.firstChild;
    const r = document.createRange();
    r.setStart(node, 0);
    r.setEnd(node, node.textContent.length);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page
    .getByRole('button', { name: '＋ 批注選取內容', exact: true })
    .click();
  await page.getByLabel('批注想法', { exact: true }).fill('這裡需要補上來源。');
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
  assert.equal(saved.frontmatter.annotations[0].target.quote.exact, '中文重點');
  assert.equal(saved.frontmatter.annotations[0].export, false);
  assert.equal(saved.markdown, source);
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .getByText('已儲存', { exact: true })
    .waitFor();
  assert.equal(await page.locator('.cms-annotation-list textarea').count(), 0);
  await page.reload();
  await page.getByRole('button', { name: '批注', exact: true }).click();
  await page
    .getByRole('article', { name: '關於：中文重點', exact: true })
    .waitFor();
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
    await leaf.click();
    await leaf.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });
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
  await replacement.click();
  await replacement.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page
    .getByRole('button', { name: '連結到這段原文', exact: true })
    .click();
  assert.equal(
    await page.getByLabel('批注想法', { exact: true }).inputValue(),
    '這裡需要補上來源。'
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
    markdown: withNotes.markdown,
  });
  await page.getByRole('button', { name: '未完成', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelectorAll('.cms-annotation-card').length === 20
  );
  assert.equal(await page.locator('.cms-annotation-list textarea').count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  await page.screenshot({
    path: `agent-screenshots/context-${browserName}.png`,
  });
  assert.deepEqual(errors, []);
  console.log(
    `${browserName}: contextual selection, MDX preservation, reload, resolve/reopen, unanchored repair, private composer drafts and 20-card mobile passed`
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
  server?.kill('SIGTERM');
  provider.closeAllConnections();
  await new Promise((r) => provider.close(r));
  await rm(root, { recursive: true, force: true });
}
