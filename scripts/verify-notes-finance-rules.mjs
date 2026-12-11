import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-rules-'))
);
let server, browser;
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
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  const fin = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/finance${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    assert(response.ok, JSON.stringify(data));
    return data;
  };
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const ws = name === 'chromium' ? 'personal' : 'blog';
    const wallet = randomUUID();
    await fin('/accounts', {
      workspace: ws,
      id: wallet,
      name: '錢包',
      currency: 'TWD',
      opening: '1000',
    });
    const old = randomUUID();
    await fin('/transactions', {
      workspace: ws,
      id: old,
      kind: 'expense',
      accountId: wallet,
      amount: '300',
      date: '2026-11-01',
      payee: '全聯 信義店',
      category: '',
    });
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${ws}&view=finance&tab=categories`
    );
    const app = page.getByRole('region', { name: '理財' });
    const rules = app.getByRole('region', { name: '分類規則' });
    const form = rules.getByRole('form', { name: '新增分類規則' });
    await form.getByLabel('關鍵字').fill('全聯');
    await form.getByLabel('規則分類').fill('飲食/超市');
    await form.getByRole('button', { name: '新增規則' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已新增規則「全聯」→ 飲食/超市' })
      .waitFor();
    await rules.getByRole('button', { name: '套用到未分類的交易' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已依規則分類 1 筆未分類交易' })
      .waitFor();
    const entry = await fin(`/transactions?workspace=${ws}&text=信義店`);
    assert.equal(entry.entries[0].category, '飲食/超市');
    // A new payee in quick entry gets the rule's category.
    await app.getByRole('tab', { name: '總覽' }).click();
    const quick = app.getByRole('form', { name: '記一筆' });
    await quick.getByLabel('對象').fill('全聯 中山店');
    assert.equal(await quick.getByLabel('分類').inputValue(), '飲食/超市');
    await rules.waitFor({ state: 'detached' });

    // Payees: merge one into another, then rename.
    await fin('/transactions', {
      workspace: ws,
      id: randomUUID(),
      kind: 'expense',
      accountId: wallet,
      amount: '50',
      date: '2026-11-02',
      payee: '全聯福利中心',
      category: '飲食/超市',
    });
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${ws}&view=finance&tab=categories`
    );
    const payees = app.getByRole('region', { name: '付款對象' });
    await payees.getByLabel('搜尋付款對象').fill('全聯');
    await payees.getByRole('button', { name: '重新命名 全聯 信義店' }).click();
    await payees.getByLabel('「全聯 信義店」的新名稱').fill('全聯福利中心');
    await payees.getByRole('button', { name: '合併' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已將「全聯 信義店」合併到「全聯福利中心」（1 筆）' })
      .waitFor();
    const merged = payees
      .getByRole('list', { name: '付款對象列表' })
      .getByRole('listitem')
      .filter({ hasText: '全聯福利中心' });
    await merged.getByText(/^2 筆/).waitFor();
    await merged.getByText('支出 TWD 350.00').waitFor();
    assert.equal(
      (await fin(`/transactions?workspace=${ws}&text=信義店`)).entries.length,
      0
    );
    await payees.getByRole('button', { name: '重新命名 全聯福利中心' }).click();
    await payees.getByLabel('「全聯福利中心」的新名稱').fill('全聯');
    await payees.getByRole('button', { name: '儲存' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已將「全聯福利中心」改名為「全聯」（2 筆）' })
      .waitFor();
    assert.deepEqual(
      (await fin(`/payees?workspace=${ws}`)).payees
        .filter((item) => item.payee.includes('全聯'))
        .map((item) => [item.payee, item.uses]),
      [['全聯', 2]]
    );

    // Tags: merge, rename and remove.
    for (const [tags, date] of [
      ['旅行,日本', '2026-11-03'],
      ['旅遊', '2026-11-04'],
    ])
      await fin('/transactions', {
        workspace: ws,
        id: randomUUID(),
        kind: 'expense',
        accountId: wallet,
        amount: '10',
        date,
        payee: '車票',
        category: '交通',
        tags,
      });
    await page.reload();
    const tagList = app
      .getByRole('region', { name: '標籤' })
      .getByRole('list', { name: '標籤列表' });
    const tags = app.getByRole('region', { name: '標籤' });
    await tagList.getByText('#旅遊').waitFor();
    await tags.getByRole('button', { name: '重新命名標籤 旅遊' }).click();
    await tags.getByLabel('「旅遊」的新名稱').fill('旅行');
    await tags.getByRole('button', { name: '合併' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已將「旅遊」合併到「旅行」（1 筆）' })
      .waitFor();
    await tagList.getByText('2 筆 · 最近 2026-11-04').waitFor();
    await tags.getByRole('button', { name: '移除標籤 日本' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已移除標籤「日本」（1 筆）' })
      .waitFor();
    await tags.getByRole('button', { name: '重新命名標籤 旅行' }).click();
    await tags.getByLabel('「旅行」的新名稱').fill('出遊');
    await tags.getByRole('button', { name: '儲存' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已將「旅行」改名為「出遊」（2 筆）' })
      .waitFor();
    assert.deepEqual(
      (await fin(`/tags?workspace=${ws}`)).tags.map((t) => [t.tag, t.uses]),
      [['出遊', 2]]
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: keyword rule, applying it to uncategorized transactions and suggesting the category for a new payee, merging and renaming payees, merging, removing and renaming tags passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-rules-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
