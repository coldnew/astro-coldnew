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
import { validateFinanceSource as validate } from './finance-source.mjs';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-currency-'))
);
let server, browser, rates;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  // A stand-in for the public rate source.
  const requested = [];
  rates = createHttpServer((req, res) => {
    requested.push(req.url);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        result: 'success',
        base_code: 'TWD',
        rates: { TWD: 1, USD: 1 / 32 },
      })
    );
  });
  await new Promise((r) => rates.listen(0, '127.0.0.1', r));
  process.env.FINANCE_RATE_SOURCE = `http://127.0.0.1:${rates.address().port}/latest/`;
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
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const ws = name === 'chromium' ? 'personal' : 'blog';
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=accounts`);
    const app = page.getByRole('region', { name: '理財' });
    const form = app.getByRole('form', { name: '新增帳戶' });
    const add = async (title, currency, opening) => {
      await form.getByLabel('新帳戶名稱').fill(title);
      await form.getByLabel('幣別').selectOption(currency);
      await form.getByLabel('新帳戶期初餘額').fill(opening);
      await form.getByRole('button', { name: '新增帳戶' }).click();
      await app
        .getByRole('status')
        .filter({ hasText: `已建立帳戶「${title}」` })
        .waitFor();
    };
    await add('台幣', 'TWD', '30000');
    await add('美金', 'USD', '100');
    await add('歐元', 'EUR', '10');
    const rates = app.getByRole('region', { name: '主幣別與匯率' });
    await rates.getByText('尚未設定匯率').first().waitFor();
    // Manual rate for EUR, fetched rate for USD.
    await rates.getByLabel('EUR 匯率').fill('35');
    await rates
      .getByRole('listitem')
      .filter({ hasText: 'EUR' })
      .getByRole('button', { name: '設定' })
      .click();
    await app
      .getByRole('status')
      .filter({ hasText: '已設定 EUR 匯率' })
      .waitFor();
    await rates.getByRole('button', { name: '取得今日匯率' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已取得 1 個幣別的今日匯率' })
      .waitFor();
    await rates.getByText('1 USD = 32 TWD').waitFor();
    assert.deepEqual(requested.slice(-1), ['/latest/TWD']);
    // Overview: total in TWD = 30000 + 100 × 32 + 10 × 35 (EUR kept its manual rate).
    await app.getByRole('tab', { name: '總覽' }).click();
    const total = app.getByRole('group', { name: '合計淨資產' });
    await total.getByText('TWD 33,550.00').waitFor();
    // A cross-currency transfer: TWD 3,200 out, USD 100 in.
    const quick = app.getByRole('form', { name: '記一筆' });
    await quick.getByRole('radio', { name: '轉帳' }).click();
    await quick.getByLabel('金額').fill('3200');
    await quick.getByLabel('轉出帳戶').selectOption({ label: '台幣' });
    await quick.getByLabel('轉入帳戶').selectOption({ label: '美金（USD）' });
    await quick.getByRole('button', { name: '記一筆' }).click();
    await app
      .getByRole('alert')
      .filter({ hasText: '請輸入轉入的 USD 金額' })
      .waitFor();
    await quick.getByLabel('轉入金額').fill('100');
    await quick.getByRole('button', { name: '記一筆' }).click();
    await app.getByRole('status').filter({ hasText: '已記一筆' }).waitFor();
    const overview = await (
      await fetch(`${origin}/api/workspace/finance/overview?workspace=${ws}`)
    ).json();
    assert.deepEqual(
      Object.fromEntries(
        overview.accounts.map((a) => [a.name, [a.currency, a.balance]])
      ),
      { 台幣: ['TWD', 2680000], 美金: ['USD', 20000], 歐元: ['EUR', 1000] }
    );
    // The USD account's ledger shows the USD side.
    await app.getByRole('tab', { name: '交易' }).click();
    await app.getByRole('button', { name: '篩選', exact: true }).click();
    await app.getByLabel('帳戶篩選').selectOption({ label: '美金' });
    const table = app.locator('table.fin-table');
    await table.getByText('USD 100.00').first().waitFor();
    await table.getByText('USD 200.00').waitFor();
    await app.getByLabel('帳戶篩選').selectOption('');
    await table.getByText('→ USD 100.00').waitFor();
    // Switching the base currency: TWD now has no rate into USD.
    await app.getByRole('tab', { name: '帳戶' }).click();
    await rates.getByLabel('主幣別').selectOption('USD');
    await app
      .getByRole('status')
      .filter({ hasText: '主幣別改為 USD' })
      .waitFor();
    await app.getByRole('tab', { name: '總覽' }).click();
    await total.getByText('未計入', { exact: false }).waitFor();
    assert.match(await total.innerText(), /TWD/);
    validate(
      JSON.parse(
        await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
      )
    );

    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      ),
      false
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: TWD/USD/EUR accounts, manual and fetched rates (local stand-in), total net worth in the base currency, cross-currency transfer with both sides, per-account currency in the ledger, base switch and 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-currency-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  rates?.close();
  await rm(root, { recursive: true, force: true });
}
