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
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-reports-'))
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
  const pad = (n) => String(n).padStart(2, '0');
  const month = (back) => {
    const at = new Date();
    at.setDate(1);
    at.setMonth(at.getMonth() - back);
    return `${at.getFullYear()}-${pad(at.getMonth() + 1)}`;
  };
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
    const card = randomUUID();
    await fin('/accounts', {
      workspace: ws,
      id: wallet,
      name: '錢包',
      currency: 'TWD',
      opening: '10000',
    });
    await fin('/accounts', {
      workspace: ws,
      id: card,
      name: '信用卡',
      currency: 'TWD',
      type: 'credit',
      opening: '0',
    });
    const add = (
      kind,
      accountId,
      date,
      amount,
      category,
      payee = '',
      extra = {}
    ) =>
      fin('/transactions', {
        workspace: ws,
        id: randomUUID(),
        kind,
        accountId,
        date,
        amount,
        category,
        payee,
        ...extra,
      });
    await add('income', wallet, `${month(2)}-25`, '40000', '薪資', '公司');
    await add('expense', wallet, `${month(2)}-05`, '1200', '飲食/午餐', '麵店');
    await add('expense', card, `${month(1)}-08`, '3000', '飲食/晚餐', '餐廳');
    await add('expense', wallet, `${month(1)}-09`, '800', '交通', '捷運');
    await add('income', wallet, `${month(1)}-25`, '40000', '薪資', '公司');
    await add('expense', wallet, `${month(0)}-01`, '1000', '', '超市', {
      splits: [
        { category: '飲食/午餐', amount: '600' },
        { category: '日用品', amount: '400' },
      ],
    });

    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=reports`);
    const app = page.getByRole('region', { name: '理財' });
    const totals = app.getByRole('group', { name: '期間合計' });
    await totals.getByText('TWD 80,000.00').waitFor();
    await totals.getByText('TWD 6,000.00').waitFor();
    await totals.getByText('儲蓄率 93%').waitFor();
    assert.equal(await app.locator('.fin-cashflow-month').count(), 12);
    // Spending by category, largest first; 飲食 opens to its sub-categories.
    const bars = app.getByRole('list', { name: '支出分類' });
    assert.deepEqual(
      await bars.locator(':scope > li .fin-bar-label').allInnerTexts(),
      ['飲食', '交通', '日用品']
    );
    await bars.getByRole('button', { name: /飲食/ }).click();
    const sub = app.getByRole('list', { name: '飲食 的子分類' });
    assert.deepEqual(await sub.locator('.fin-bar-label').allInnerTexts(), [
      '晚餐',
      '午餐',
    ]);
    await app.getByRole('tab', { name: '收入', exact: true }).click();
    await app
      .getByRole('list', { name: '收入分類' })
      .getByText('薪資')
      .waitFor();
    // Payees and net worth (the card is a liability).
    assert.equal(
      (await app.locator('.fin-payees li').first().innerText())
        .split('\n')[0]
        .trim()
        .startsWith('餐廳'),
      true
    );
    const net = app.getByRole('figure', { name: '淨資產' });
    await net.getByText('TWD 84,000.00').first().waitFor();
    await net.getByText('-TWD 3,000.00').first().waitFor();
    // CSV export.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      app.getByRole('button', { name: '匯出 CSV' }).click(),
    ]);
    const csv = await readFile(await download.path(), 'utf8');
    assert.match(csv, /^\uFEFF月份,收入,支出,結餘,淨資產/);
    assert.match(csv, new RegExp(`${month(1)},40000.00,3800.00,36200.00,`));
    assert.match(csv, /支出,飲食,午餐,1800.00/);
    // A custom period narrows everything.
    await app.getByLabel('報表期間').selectOption('custom');
    await app.getByLabel('開始月份').fill(month(1));
    await app.getByLabel('結束月份').fill(month(1));
    await app.locator('.fin-cashflow-month').first().waitFor();
    await page.waitForFunction(
      () => document.querySelectorAll('.fin-cashflow-month').length === 1
    );
    await totals.getByText('TWD 3,800.00').first().waitFor();

    // The note block draws the same net worth.
    const note = (
      await api('page', {
        frontmatter: { title: `NW ${name}`, workspaceId: ws },
        markdown: 'Year in review.\n\n<FinanceNetWorth months="3" />\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=${ws}&path=${encodeURIComponent(note.path)}`
    );
    const block = page.locator(
      '[data-knowledge="knowledge-finance-net-worth"]'
    );
    await block
      .getByText(/^淨資產 · 到 \d{4}-\d{2} 的 3 個月 · TWD（私人）$/)
      .waitFor();
    await block.getByText('TWD 84,000.00').first().waitFor();

    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=reports`);
    await app.getByRole('group', { name: '期間合計' }).waitFor();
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
      `${name}: period totals and savings rate, 12-month cash flow, category bars with drill-down, income view, payees, net worth with a liability, CSV export, custom period, note block and 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-reports-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
