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
import sharp from 'sharp';
import { validateFinanceSource as validate } from './finance-source.mjs';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-notes-'))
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
  const day = (offset) => {
    const at = new Date();
    at.setDate(at.getDate() + offset);
    return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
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
  const png = await sharp({
    create: { width: 40, height: 40, channels: 3, background: '#ffcc00' },
  })
    .png()
    .toBuffer();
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
      opening: '5000',
    });
    await fin('/accounts', {
      workspace: ws,
      id: randomUUID(),
      name: '信用卡',
      currency: 'TWD',
      type: 'credit',
      opening: '-2000',
      creditLimit: '10000',
    });
    await fin('/transactions', {
      workspace: ws,
      id: randomUUID(),
      kind: 'expense',
      accountId: wallet,
      amount: '1200',
      date: day(-1),
      payee: '飯店',
      category: '旅遊',
    });
    await fin('/schedules', {
      workspace: ws,
      id: randomUUID(),
      kind: 'expense',
      payee: '電信費',
      category: '帳單',
      accountId: wallet,
      amount: '499',
      frequency: 'month',
      interval: 1,
      startDate: day(3),
    });
    const note = (
      await api('page', {
        frontmatter: { title: `Trip ${name}`, workspaceId: ws },
        markdown:
          'Trip notes.\n\n<FinanceAccounts />\n\n<FinanceUpcoming days="30" />\n',
      })
    ).post;

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${ws}&view=finance&tab=transactions`
    );
    const app = page.getByRole('region', { name: '理財' });
    await app.getByLabel('期間').selectOption('all');
    await app.getByRole('button', { name: '編輯 飯店' }).click();
    const dialog = page.getByRole('dialog', { name: '編輯交易' });
    await dialog
      .getByLabel('上傳收據')
      .setInputFiles({ name: '收據.png', mimeType: 'image/png', buffer: png });
    const link = dialog.getByRole('link', { name: '收據.png' });
    await link.waitFor();
    const served = await fetch(
      new URL(await link.getAttribute('href'), origin)
    );
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
    await dialog.getByLabel('關聯筆記').fill(`Trip ${name}`);
    await dialog.getByRole('button', { name: '儲存' }).click();
    await app.getByRole('status').filter({ hasText: '已儲存交易' }).waitFor();
    await app.locator('table.fin-table').getByText('📎 1 張收據').waitFor();

    // The note lists its transaction and shows the private blocks.
    await page.goto(
      `${origin}/app?workspace=${ws}&path=${encodeURIComponent(note.path)}`
    );
    const related = page.getByRole('region', { name: '相關收支' });
    await related.getByText('飯店').waitFor();
    await related.getByText('1 筆相關收支').waitFor();
    assert.equal(await related.getByLabel('有收據').count(), 1);
    const accounts = page.getByRole('list', { name: '帳戶餘額' });
    await accounts.getByText('錢包').waitFor();
    await accounts.getByText('TWD 3,800.00').first().waitFor();
    await accounts
      .getByText('可用 TWD 8,000.00 / 額度 TWD 10,000.00 · 已用 20%')
      .waitFor();
    const bills = page.getByRole('list', { name: '即將到期的帳單' });
    await bills.getByText('電信費', { exact: false }).waitFor();
    await bills.getByText('-TWD 499.00').waitFor();

    const ledger = JSON.parse(
      await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
    );
    validate(ledger);
    const linked = ledger.transactions.find(
      (t) => t.workspace === ws && t.payee === '飯店'
    );
    assert.equal(linked.pageId, note.id);
    assert.equal(
      ledger.receipts.filter((r) => r.transactionId === linked.id).length,
      1
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: receipt upload and serving, note link from the editor, receipt marker, the note's related transactions, accounts block with credit limit and upcoming bills block passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-notes-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
