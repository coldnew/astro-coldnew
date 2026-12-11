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
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-stock-'))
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
  const attempt = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: response.ok, data: await response.json() };
  };
  const history = (asOf, closes) => ({
    symbol: '2330',
    name: '台積電',
    source: 'TWSE',
    asOf,
    prices: closes,
  });

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        frontmatter: { title: `Stock ${name}`, workspaceId: 'blog' },
        markdown: 'Reading.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const body = async () =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await body();
        if (check(text)) return text;
        if (i > 100) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // TWSE is the notes server's business; the browser asks the server,
    // which this check answers instead.
    const asked = [];
    let reply = {
      status: 404,
      json: { error: '找不到 9999 的 TWSE 行情，請確認為上市股票' },
    };
    await page.route('**/api/cms/market/history?**', (route) => {
      asked.push(new URL(route.request().url()).search);
      return route.fulfill({
        status: reply.status,
        contentType: 'application/json',
        body: JSON.stringify(reply.json),
      });
    });
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Reading.' });
    await leaf.waitFor();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
      const node = window.getSelection()?.anchorNode;
      const element = node?.nodeType === 1 ? node : node?.parentElement;
      const block = element?.closest('[data-yoopta-block-id]');
      return Boolean(block) && !block.textContent.replace(/[​﻿]/g, '').trim();
    });
    await delay(200);
    await page.keyboard.type('/股價', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '資料存入頁面' })
      .waitFor();
    await page.keyboard.press('Enter');
    const form = page.getByRole('form', { name: '股價走勢設定' });
    await form.getByText('不會讀取你的帳本或持股').waitFor();

    // An unknown symbol keeps the form and says why. Typing straight after
    // insertion could race the new block's first save (seen in Firefox),
    // so wait for it and check the field kept what was typed.
    await until((md) => md.includes('<StockChart'), 'inserted block saved');
    const code = form.getByLabel('上市或上櫃代號');
    await code.fill('9999');
    assert.equal(await code.inputValue(), '9999');
    await form.getByRole('button', { name: '取得股價' }).click();
    await form.getByRole('alert').filter({ hasText: '找不到 9999' }).waitFor();

    reply = {
      status: 200,
      json: history('2026-12-10', [
        ['2026-10-01', '2000'],
        ['2026-11-02', '2200'],
        ['2026-12-10', '2100'],
      ]),
    };
    await form.getByLabel('上市或上櫃代號').fill('2330');
    await form.getByLabel('期間').selectOption({ label: '1 年' });
    await form.getByLabel('說明（選填）').fill('文章撰寫時的走勢');
    await form.getByRole('button', { name: '取得股價' }).click();
    const chart = page.getByRole('figure', { name: '2330 台積電 股價走勢' });
    await chart.getByText('+100（+5.00%）').waitFor();
    await chart
      .getByRole('img', { name: /期間最高 2,200，最低 2,000$/ })
      .waitFor();
    await chart.getByText('臺灣證券交易所，截至 2026-12-10').waitFor();
    const text = await until(
      (md) => md.includes('prices="2026-10-01'),
      'stock chart saved'
    );
    assert.match(text, /symbol="2330"/);
    assert.match(text, /name="台積電"/);
    assert.match(text, /asOf="2026-12-10"/);
    assert.match(text, /months="12"/);
    assert.match(text, /caption="文章撰寫時的走勢"/);
    assert.match(
      text,
      /prices="2026-10-01:2000 2026-11-02:2200 2026-12-10:2100"/
    );
    assert.deepEqual(asked, [
      '?symbol=9999&months=6',
      '?symbol=2330&months=12',
    ]);

    // Refreshing fetches the same stock and period again.
    reply = {
      status: 200,
      json: history('2026-12-11', [
        ['2026-10-01', '2000'],
        ['2026-12-11', '1900'],
      ]),
    };
    await page.getByRole('button', { name: '更新到最新收盤' }).click();
    await chart.getByText('-100（-5.00%）').waitFor();
    await until((md) => md.includes('asOf="2026-12-11"'), 'refreshed');
    assert.equal(asked.at(-1), '?symbol=2330&months=12&market=TWSE');
    await page.reload();
    await chart.getByText('文章撰寫時的走勢').waitFor();

    // The preview renders the stored data; nothing is fetched.
    const preview = await browser.newPage();
    const fetched = [];
    preview.on('request', (r) => {
      if (r.url().includes('/market/')) fetched.push(r.url());
    });
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    await preview
      .getByRole('figure', { name: '2330 台積電 股價走勢' })
      .getByText('-100（-5.00%）')
      .waitFor();
    assert.deepEqual(fetched, []);
    await preview.close();

    // A stock chart publishes; a private finance block is refused.
    const fresh = (await api(`page?path=${encodeURIComponent(note.path)}`))
      .post;
    const published = await attempt('publish', {
      path: fresh.path,
      revision: fresh.revision,
      settings: { slug: `stock-${name}` },
    });
    assert(published.ok, JSON.stringify(published.data));
    const ledger = (
      await api('page', {
        frontmatter: { title: `Ledger ${name}`, workspaceId: 'blog' },
        markdown: '<FinanceGoals />\n',
      })
    ).post;
    const refused = await attempt('publish', {
      path: ledger.path,
      revision: ledger.revision,
      settings: { slug: `ledger-${name}` },
    });
    assert.equal(refused.ok, false);
    assert.match(refused.data.error, /FinanceGoals 是私人財務檢視，不會公開/);

    // An OTC stock: the server finds it on TPEx; refreshing asks TPEx.
    reply = {
      status: 200,
      json: {
        symbol: '6488',
        name: '環球晶',
        source: 'TPEx',
        asOf: '2026-12-11',
        prices: [
          ['2026-12-01', '618'],
          ['2026-12-11', '505'],
        ],
      },
    };
    await page
      .locator('.cms-stock-chart')
      .getByRole('button', { name: '編輯', exact: true })
      .click();
    await form.getByLabel('上市或上櫃代號').fill('6488');
    await form.getByLabel('期間').selectOption({ label: '3 個月' });
    await form.getByRole('button', { name: '取得股價' }).click();
    const otc = page.getByRole('figure', { name: '6488 環球晶 股價走勢' });
    await otc.getByText('證券櫃檯買賣中心，截至 2026-12-11').waitFor();
    await until((md) => md.includes('provider="TPEx"'), 'TPEx saved');
    assert.equal(asked.at(-1), '?symbol=6488&months=3');
    await page.getByRole('button', { name: '更新到最新收盤' }).click();
    await otc.getByText('證券櫃檯買賣中心，截至 2026-12-11').waitFor();
    for (let i = 0; asked.length < 5 && i < 50; i++) await delay(100);
    assert.equal(asked.at(-1), '?symbol=6488&months=3&market=TPEx');

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /股價 inserts a stock chart, an error keeps the form, fetched closes stored in the MDX, refresh, preview without fetching, publish allowed, Finance blocks refused, TPEx stock and its refresh passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/stock-chart-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
