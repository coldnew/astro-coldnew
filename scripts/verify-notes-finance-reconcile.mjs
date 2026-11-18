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
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-reconcile-'))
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
    const spend = (date, amount, payee) =>
      fin('/transactions', {
        workspace: ws,
        id: randomUUID(),
        kind: 'expense',
        accountId: bank,
        date,
        amount,
        payee,
        category: '雜支',
      });
    await spend('2026-10-02', '100', '早餐店');
    await spend('2026-10-05', '50', '書店');
    await spend('2026-10-20', '30', '咖啡');

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=accounts`);
    const app = page.getByRole('region', { name: '理財' });
    await app
      .locator('li', { hasText: '銀行' })
      .getByRole('button', { name: '對帳' })
      .click();
    const dialog = page.getByRole('dialog', { name: '對帳 銀行' });
    await dialog.getByLabel('對帳單日期').fill('2026-10-31');
    await dialog.getByLabel(/對帳單餘額/).fill('850');
    const numbers = dialog.getByRole('status');
    await numbers.getByText('TWD 1,000.00').first().waitFor();
    assert.equal(
      await dialog.getByRole('button', { name: '完成對帳' }).isDisabled(),
      true
    );
    // Checked once the server confirms the new status.
    await dialog.getByLabel('已結清 2026-10-02 早餐店').click();
    await page.waitForFunction(
      (name) => document.querySelector(`[aria-label="${name}"]`)?.checked,
      '已結清 2026-10-02 早餐店'
    );
    // Checked once the server confirms the new status.
    await dialog.getByLabel('已結清 2026-10-05 書店').click();
    await page.waitForFunction(
      (name) => document.querySelector(`[aria-label="${name}"]`)?.checked,
      '已結清 2026-10-05 書店'
    );
    await numbers.getByText('TWD 850.00').first().waitFor();
    await numbers.getByText('TWD 0.00').waitFor();
    await dialog.getByRole('button', { name: '完成對帳' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '對帳完成：2 筆標為已核對' })
      .waitFor();
    // Reconciled rows are locked in the ledger.
    await app.getByRole('tab', { name: '交易' }).click();
    await app.getByLabel('期間').selectOption('all');
    const table = app.locator('table.fin-table');
    const locked = table.getByRole('button', { name: '狀態：已核對' });
    await locked.first().waitFor();
    assert.equal(await locked.count(), 2);
    assert.equal(await locked.first().isDisabled(), true);
    await table.getByRole('button', { name: '編輯 早餐店' }).click();
    const edit = page.getByRole('dialog', { name: '編輯交易' });
    await edit.getByLabel(/金額/).first().fill('101');
    await edit.getByRole('button', { name: '儲存' }).click();
    await app
      .getByRole('alert')
      .filter({ hasText: '已核對的交易不能改金額' })
      .waitFor();
    await edit.getByRole('button', { name: '取消' }).click();
    const ledger = JSON.parse(
      await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
    );
    validate(ledger);
    assert.deepEqual(
      ledger.reconciliations
        .filter((r) => r.accountId === bank)
        .map((r) => [r.date, r.balance]),
      [['2026-10-31', 85000]]
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: statement reconciliation (cleared balance, difference, finish), locked reconciled rows and the record in the ledger passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-reconcile-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
