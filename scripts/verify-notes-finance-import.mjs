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
import { validateFinanceSource as validate } from './finance-source.mjs';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-import-'))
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
    const bank = randomUUID();
    await fin('/accounts', {
      workspace: ws,
      id: bank,
      name: '銀行',
      currency: 'TWD',
      opening: '1000',
    });
    await fin('/transactions', {
      workspace: ws,
      id: randomUUID(),
      kind: 'expense',
      accountId: bank,
      amount: '120',
      date: '2026-11-01',
      payee: '超商, 7-11',
      category: '飲食',
    });
    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${ws}&view=finance&tab=transactions`
    );
    const app = page.getByRole('region', { name: '理財' });
    await app.getByLabel('期間').selectOption('all');
    await app.getByRole('button', { name: '匯入 CSV' }).click();
    const dialog = page.getByRole('dialog', { name: '匯入 CSV' });
    await dialog.getByLabel('CSV 檔案').setInputFiles({
      name: 'statement.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        '\uFEFF交易日期,摘要,支出,存入,備註\r\n115/11/01,"超商, 7-11",120,,\r\n115/11/03,"書店",350,,雜誌\r\n115/11/05,薪資,,"50,000",\r\n'
      ),
    });
    await dialog
      .getByRole('status')
      .filter({ hasText: '新交易 2 筆 · 已存在（略過）1 筆' })
      .waitFor();
    assert.equal(
      await dialog
        .getByLabel('欄位 日期')
        .evaluate((el) => el.selectedOptions[0].text),
      '交易日期'
    );
    assert.equal(
      await dialog
        .getByLabel('欄位 支出金額')
        .evaluate((el) => el.selectedOptions[0].text),
      '支出'
    );
    // A wrong mapping is caught before anything is written.
    await dialog.getByLabel('欄位 日期').selectOption({ label: '摘要' });
    await dialog
      .getByRole('status')
      .filter({ hasText: '無法辨識 3 筆' })
      .waitFor();
    assert.equal(
      await dialog.getByRole('button', { name: /匯入 \d+ 筆/ }).isDisabled(),
      true
    );
    await dialog.getByLabel('欄位 日期').selectOption({ label: '交易日期' });
    await dialog.getByRole('button', { name: '匯入 2 筆' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已匯入 2 筆，略過 1 筆已存在的交易' })
      .waitFor();
    const table = app.locator('table.fin-table');
    await table.getByText('書店').waitFor();
    await table.getByText('薪資').waitFor();
    // Export what is shown.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      app.getByRole('button', { name: '匯出 CSV' }).click(),
    ]);
    const csv = await readFile(await download.path(), 'utf8');
    assert.match(
      csv,
      /^\uFEFF日期,類型,對象,分類,帳戶,轉入帳戶,金額,幣別,狀態,標籤,備註/
    );
    assert.match(
      csv,
      /2026-11-05,收入,薪資,未分類,銀行,,50000.00,TWD,未結清,,/
    );
    assert.match(csv, /2026-11-01,支出,"超商, 7-11",飲食,銀行,,-120.00,TWD/);
    // Undo the import.
    await app.getByRole('button', { name: '匯入 CSV' }).click();
    await dialog.getByText('匯入紀錄（1）').click();
    await dialog.getByRole('button', { name: '撤銷' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已撤銷匯入，移除 2 筆' })
      .waitFor();
    await table.getByText('書店').waitFor({ state: 'detached' });
    validate(
      JSON.parse(
        await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
      )
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: CSV import with ROC dates and split amount columns, guessed mapping, duplicate skipped, wrong mapping blocked, import, CSV export and undo passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-import-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
