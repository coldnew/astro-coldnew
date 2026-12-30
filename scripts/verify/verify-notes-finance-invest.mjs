import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, firefox } from 'playwright';
import { validateFinanceSource as validate } from '../finance/finance-source.mjs';
import { installFinanceAsk } from '../helpers/finance-ask.mjs';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-invest-'))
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
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const ws = name === 'chromium' ? 'personal' : 'blog';
    const broker = randomUUID();
    const response = await fetch(`${origin}/api/workspace/finance/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspace: ws,
        id: broker,
        name: '證券戶',
        currency: 'TWD',
        type: 'investment',
        opening: '20000',
      }),
    });
    assert(response.ok);
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await installFinanceAsk(page, (message, value) =>
      message.includes('今天的價格') ? '360' : (value ?? true)
    );
    await page.goto(
      `${origin}/app?workspace=${ws}&view=finance&tab=investments`
    );
    const app = page.getByRole('region', { name: '理財' });
    const form = app.getByRole('form', { name: '記錄投資' });
    const record = async (kind, fields, done = true) => {
      await form.getByLabel('投資類型').selectOption({ label: kind });
      await form.getByLabel('代號').fill('2330');
      await form.getByLabel('名稱').fill('台積電');
      for (const [label, value] of Object.entries(fields))
        await form.getByLabel(label).fill(value);
      await form.getByRole('button', { name: '記錄' }).click();
      if (done) {
        await app
          .getByRole('status')
          .filter({ hasText: `已記錄${kind} 2330` })
          .waitFor();
        await app.getByRole('button', { name: '關閉訊息' }).click();
      }
    };
    await record('買入', {
      投資日期: '2026-01-05',
      數量: '10',
      成交價: '600',
      手續費: '20',
    });
    await record('買入', { 投資日期: '2026-02-05', 數量: '10', 成交價: '700' });
    await record(
      '賣出',
      { 投資日期: '2026-02-06', 數量: '25', 成交價: '800' },
      false
    );
    await app
      .getByRole('alert')
      .filter({ hasText: '賣出數量超過持有數量' })
      .waitFor();
    await app.getByRole('button', { name: '關閉訊息' }).click();
    await record('賣出', {
      投資日期: '2026-03-05',
      數量: '5',
      成交價: '800',
      手續費: '10',
    });
    await record('股利', { 投資日期: '2026-04-05', 股利金額: '50' });
    await record('拆股', { 投資日期: '2026-05-01', 拆股比例: '2' });
    const row = app.getByRole('row', { name: '持股 2330' });
    await row.getByRole('button', { name: '更新價格 2330' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已更新 2330 價格' })
      .waitFor();
    // Intl puts a no-break space after the currency code.
    const cells = (await row.locator('td').allInnerTexts()).map((text) =>
      text.replace(/\s+/g, ' ').trim()
    );
    assert.equal(cells[2], '30');
    assert.equal(cells[3], '325.5');
    assert.match(cells[4], /^360/);
    assert.equal(cells[5], 'TWD 10,800.00');
    assert.match(cells[6], /TWD 1,035\.00\s*\+10\.6%/);
    assert.equal(cells[7], 'TWD 785.00');
    // Performance over time and the allocation.
    const performance = app.getByRole('region', { name: '投資表現' });
    const chart = performance.getByRole('figure', { name: '投資表現（TWD）' });
    await chart.getByText('TWD 10,800.00').waitFor();
    await chart.getByText('成本 TWD 9,765.00').waitFor();
    await chart.getByText('TWD 1,035.00').waitFor();
    await chart.getByRole('img', { name: /^市值：/ }).waitFor();
    await performance.getByRole('radio', { name: '3 年' }).click();
    assert.equal(
      await performance
        .getByRole('radio', { name: '3 年' })
        .getAttribute('aria-checked'),
      'true'
    );
    const split = app.getByRole('region', { name: '資產配置' });
    await split
      .getByRole('list', { name: 'TWD 資產配置' })
      .getByText('2330 台積電')
      .waitFor();
    await split.getByText('100.0% · TWD 10,800.00').waitFor();
    await split.getByRole('radio', { name: '依帳戶' }).click();
    await split
      .getByRole('list', { name: 'TWD 資產配置' })
      .getByText('證券戶', { exact: true })
      .waitFor();
    // The broker's cash and the holdings both count in net worth.
    await page
      .getByRole('navigation', { name: '帳本分頁' })
      .getByRole('button', { name: '總覽', exact: true })
      .click();
    await app
      .getByRole('group', { name: '總覽' })
      .getByText('TWD 21,820.00')
      .first()
      .waitFor();
    // Trade cash appears in the ledger but is changed only from 投資.
    await page
      .getByRole('navigation', { name: '帳本分頁' })
      .getByRole('button', { name: '交易', exact: true })
      .click();
    await app.getByLabel('期間').selectOption('all');
    const table = app.locator('table.fin-table');
    await table.getByText('買入 10 @ 600', { exact: false }).waitFor();
    assert.equal(
      await table.getByRole('button', { name: /編輯 2330/ }).count(),
      0
    );
    assert.equal(
      (await table.getByText('投資', { exact: true }).count()) >= 3,
      true
    );
    // Deleting the dividend removes its income too.
    await page
      .getByRole('navigation', { name: '帳本分頁' })
      .getByRole('button', { name: '投資', exact: true })
      .click();
    await app
      .getByRole('button', { name: '刪除投資紀錄 2330 2026-04-05' })
      .click();
    await app
      .getByRole('status')
      .filter({ hasText: '已刪除投資紀錄' })
      .waitFor();
    await row.locator('td').nth(7).getByText('TWD 735.00').waitFor();
    const ledger = JSON.parse(
      await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
    );
    validate(ledger);
    assert.equal(ledger.trades.filter((t) => t.workspace === ws).length, 4);

    // 自選股: holdings are listed (and open their stock page); a watched
    // symbol can be added and removed.
    const watch = app.getByRole('region', { name: '自選股' });
    await watch.getByRole('button', { name: '查看 2330 行情' }).waitFor();
    await watch.getByLabel('加入自選股代號').fill('0050');
    await watch.getByRole('button', { name: '加入' }).click();
    await watch.getByRole('listitem', { name: '自選股 0050' }).waitFor();
    // A watched symbol you don't hold opens a price-only page.
    await watch.getByRole('button', { name: '查看 0050 行情' }).click();
    await app.getByRole('heading', { name: '0050' }).waitFor();
    const sheet = app.locator('.fin-stock');
    assert.equal(await sheet.getByRole('button', { name: '買入' }).count(), 0);
    assert.equal(await sheet.getByRole('tab', { name: '交易' }).count(), 0);
    await app.getByRole('button', { name: '投資', exact: true }).click();
    await watch.getByRole('button', { name: '移除 0050' }).click();
    await watch
      .getByRole('listitem', { name: '自選股 0050' })
      .waitFor({ state: 'detached' });
    await watch.getByRole('button', { name: '查看 2330 行情' }).click();
    await app.getByRole('heading', { name: '2330' }).waitFor();
    await page
      .getByRole('navigation', { name: '帳本分頁' })
      .getByRole('button', { name: '投資', exact: true })
      .click();

    // 帳戶: a named group, the account's cash plus holdings, and a gain badge.
    await page
      .getByRole('navigation', { name: '帳本分頁' })
      .getByRole('button', { name: '帳戶', exact: true })
      .click();
    await app.getByRole('button', { name: '編輯帳戶 證券戶' }).click();
    await app.getByLabel('群組').fill('美股帳戶');
    await app
      .locator('.fin-account-edit')
      .getByRole('button', { name: '儲存' })
      .click();
    const group = app.getByRole('group', { name: '美股帳戶' });
    await group.getByText('證券戶', { exact: true }).waitFor();
    assert.match(
      await group.locator('.fin-gain').textContent(),
      /^持股(獲利|虧損) \d+\.\d{2}% [▲▼]$/
    );
    assert.equal(
      JSON.parse(
        await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
      ).accounts.find((a) => a.id === broker).groupName,
      '美股帳戶'
    );

    // The account's own page: value, chart, cards, holdings and trades.
    await group.locator('.fin-account-main').click();
    const page2 = app.locator('.fin-broker');
    await page2.getByRole('heading', { name: '證券戶' }).waitFor();
    const holdings = page2.getByRole('region', { name: '持股' });
    await holdings
      .locator('.fin-holding-name')
      .getByText('2330', { exact: true })
      .waitFor();
    assert.match(await holdings.innerText(), /股/);
    const cards = page2.getByRole('list', { name: '摘要' });
    await cards.getByText('現金').waitFor();
    await cards.getByText('最大持倉').waitFor();
    await page2.getByRole('radio', { name: '5年' }).click();
    await page2.locator('.fin-broker-chart polyline').waitFor();
    await page2.getByRole('radio', { name: '百分比' }).click();
    assert.match(await page2.locator('.fin-broker-change').innerText(), /%/);
    await page2.getByRole('tab', { name: '交易' }).click();
    await page2
      .getByRole('list', { name: '投資紀錄' })
      .getByText(/^買入 2330/)
      .first()
      .waitFor();
    await page2.getByRole('button', { name: '帳戶' }).click();
    await app.getByRole('group', { name: '美股帳戶' }).waitFor();

    // A holding's stock page: figures, K-line, and 買入 into 投資's form.
    for (const [date, open, close] of [
      ['2026-12-01', '350', '355'],
      ['2026-12-02', '356', '348'],
      ['2026-12-03', '349', '352'],
    ])
      await api('finance/prices', {
        workspace: ws,
        symbol: '2330',
        date,
        price: close,
        open,
        high: String(Math.max(+open, +close) + 2),
        low: String(Math.min(+open, +close) - 2),
        volume: '1000000',
      });
    await app
      .getByRole('group', { name: '美股帳戶' })
      .locator('.fin-account-main')
      .click();
    await holdings.getByRole('button', { name: /^2330/ }).click();
    const stock = app.locator('.fin-stock');
    await stock.getByRole('heading', { name: '2330' }).waitFor();
    await stock
      .getByRole('region', { name: '統計' })
      .getByText('持有股數')
      .waitFor();
    await stock.getByRole('radio', { name: '6個月' }).click();
    await stock.getByRole('radio', { name: 'K線' }).click();
    await stock.locator('.fin-candles rect').first().waitFor();
    // Axes: price levels on the right, dates below; a picked day's figures.
    assert(
      (await stock.locator('.fin-chart-prices span').count()) >= 1,
      'price axis'
    );
    assert.equal(await stock.locator('.fin-chart-dates span').count(), 3);
    const readout = stock.locator('.fin-chart-readout');
    assert.match(await readout.textContent(), /開 .*高 .*低 .*收 /);
    const latest = await readout.textContent();
    await stock.getByRole('slider', { name: '選擇日期' }).focus();
    await page.keyboard.press('ArrowLeft');
    assert.notEqual(await readout.textContent(), latest, 'arrow picks a day');
    await stock.screenshot({ path: 'agent-screenshots/stock-chart-axes.png' });
    await stock.getByRole('tab', { name: '交易' }).click();
    await stock
      .getByRole('list', { name: '2330 交易' })
      .getByText('買入')
      .first()
      .waitFor();
    await stock.getByRole('tab', { name: '概覽' }).click();
    await stock.getByRole('button', { name: '買入' }).click();
    assert.equal(await form.getByLabel('代號').inputValue(), '2330');
    assert.equal(await form.getByLabel('投資類型').inputValue(), 'buy');
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '數量'
    );
    // 投資's table opens the same page, on candlesticks.
    await app.getByRole('button', { name: '打開 2330 股票頁' }).click();
    await stock.getByRole('heading', { name: '2330' }).waitFor();
    assert.equal(
      await stock
        .getByRole('radio', { name: 'K線' })
        .getAttribute('aria-checked'),
      'true'
    );
    await stock.getByRole('radio', { name: '6個月' }).click();
    await stock.locator('.fin-candles rect').first().waitFor();
    await page
      .getByRole('navigation', { name: '帳本分頁' })
      .getByRole('button', { name: '帳戶', exact: true })
      .click();
    await app.getByRole('group', { name: '美股帳戶' }).waitFor();

    await page.setViewportSize({ width: 390, height: 800 });
    // Holdings are cards on a phone: nothing to scroll sideways.
    await app.getByRole('tab', { name: '投資' }).click();
    const phoneHoldings = app.getByRole('table', { name: '持股' });
    await phoneHoldings.waitFor();
    assert(
      await phoneHoldings.evaluate(
        (table) => table.scrollWidth <= table.parentElement.clientWidth + 1
      ),
      'holdings fit 390px'
    );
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
      `${name}: buys with fees, oversell refused, sell, dividend, split, manual price, average cost and gains, performance chart and allocation, net worth with holdings, trade cash locked in the ledger, delete with its income, account group with gain badge, investment account page, stock page with candles and buy draft and 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-invest-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
