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
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-bills-'))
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
  const ledger = async () =>
    JSON.parse(
      await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
    );
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const ws = name === 'chromium' ? 'personal' : 'blog';
    const wallet = randomUUID();
    const bank = randomUUID();
    await fin('/accounts', {
      workspace: ws,
      id: wallet,
      name: '錢包',
      currency: 'TWD',
      opening: '10000',
    });
    await fin('/accounts', {
      workspace: ws,
      id: bank,
      name: '銀行',
      currency: 'TWD',
      opening: '0',
    });
    // Salary every 3 days, ended yesterday: posts itself twice.
    await fin('/schedules', {
      workspace: ws,
      id: randomUUID(),
      kind: 'income',
      payee: '公司',
      category: '薪資',
      accountId: bank,
      amount: '1000',
      frequency: 'day',
      interval: 3,
      startDate: day(-6),
      endDate: day(-1),
      autoPost: true,
    });
    // A gym fee already paid by hand last week.
    const manual = randomUUID();
    await fin('/transactions', {
      workspace: ws,
      id: manual,
      kind: 'expense',
      accountId: wallet,
      amount: '200',
      date: day(-7),
      payee: '健身房（手動）',
      category: '運動',
    });

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=bills`);
    const app = page.getByRole('region', { name: '理財' });
    await app
      .getByRole('status')
      .filter({ hasText: '已自動記錄 2 筆到期的排程' })
      .waitFor();
    assert.deepEqual(
      (
        await fin(`/transactions?workspace=${ws}&accountId=${bank}`)
      ).entries.map((e) => e.date),
      [day(-3), day(-6)]
    );

    // A weekly bill that started two weeks ago, made in the editor.
    await app.getByRole('button', { name: '新增帳單／排程' }).click();
    const editor = page.getByRole('dialog', { name: '新增排程' });
    await editor.getByLabel('對象').fill('健身房');
    await editor.getByLabel(/金額/).fill('200');
    await editor.getByLabel('分類').fill('運動');
    await editor.getByLabel('週期').selectOption({ label: '週' });
    await editor.getByLabel('第一期').fill(day(-14));
    await editor.getByRole('button', { name: '儲存' }).click();
    await app.getByRole('status').filter({ hasText: '已新增排程' }).waitFor();
    const overdue = app.getByRole('region', { name: '已逾期' });
    await overdue
      .getByRole('listitem', { name: `${day(-14)} 健身房` })
      .waitFor();
    await overdue
      .getByRole('listitem', { name: `${day(-7)} 健身房` })
      .waitFor();
    await app
      .getByRole('region', { name: '今天到期' })
      .getByRole('listitem', { name: `${day(0)} 健身房` })
      .waitFor();
    assert.equal(
      await app
        .getByRole('region', { name: '未來 30 天' })
        .getByRole('listitem')
        .count(),
      4
    );

    // Record the oldest; link last week to the payment made by hand; skip today.
    await overdue
      .getByRole('listitem', { name: `${day(-14)} 健身房` })
      .getByRole('button', { name: '記錄' })
      .click();
    await app
      .getByRole('status')
      .filter({ hasText: `已記錄「健身房」${day(-14)}` })
      .waitFor();
    await overdue
      .getByRole('listitem', { name: `${day(-7)} 健身房` })
      .getByRole('button', { name: '已付款…' })
      .click();
    const pick = page.getByRole('dialog', { name: '選擇已付款的交易' });
    await pick.getByText('健身房（手動）').waitFor();
    await pick.getByRole('button', { name: '選這筆' }).first().click();
    await app
      .getByRole('status')
      .filter({ hasText: `已對應到 ${day(-7)} 的交易` })
      .waitFor();
    await app
      .getByRole('region', { name: '今天到期' })
      .getByRole('button', { name: '略過' })
      .click();
    await app
      .getByRole('status')
      .filter({ hasText: `已略過 ${day(0)}` })
      .waitFor();
    assert.equal(await app.getByRole('region', { name: '已逾期' }).count(), 0);
    const data = await ledger();
    const gym = data.schedules.find(
      (row) => row.workspace === ws && row.payee === '健身房'
    );
    const posts = data.schedulePosts.filter((row) => row.scheduleId === gym.id);
    assert.equal(posts.length, 3);
    assert.equal(
      posts.find((row) => row.date === day(-7)).transactionId,
      manual
    );
    assert.equal(posts.find((row) => row.date === day(0)).transactionId, '');
    // Only one gym transaction was created (the one recorded); no duplicate.
    assert.equal(
      data.transactions.filter(
        (t) => t.workspace === ws && t.payee === '健身房'
      ).length,
      1
    );

    // Overview lists what is coming up; pausing hides it.
    await app.getByRole('tab', { name: '總覽' }).click();
    await app
      .getByRole('region', { name: '即將到期' })
      .getByText('健身房')
      .first()
      .waitFor();
    await app.getByRole('tab', { name: '帳單' }).click();
    await app.getByRole('button', { name: '暫停' }).first().click();
    await app.getByRole('status').filter({ hasText: '已暫停排程' }).waitFor();
    await app.getByText('未來 30 天沒有到期的帳單。').waitFor();
    validate(data);

    // Forecast: a rent bill larger than the bank balance shows as a shortfall.
    await fin('/schedules', {
      workspace: ws,
      id: randomUUID(),
      kind: 'expense',
      payee: '房租',
      category: '居住',
      accountId: bank,
      amount: '50000',
      frequency: 'month',
      interval: 1,
      startDate: day(5),
    });
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=overview`);
    const forecast = app.getByRole('region', { name: '現金流預測' });
    await forecast.getByRole('img', { name: /^預測現金：/ }).waitFor();
    await forecast
      .getByRole('list', { name: '預計不足的帳戶' })
      .getByRole('button')
      .filter({ hasText: `銀行 預計在 ${day(5)} 降到` })
      .waitFor();
    await forecast.getByRole('radio', { name: '90 天' }).click();
    await forecast.getByText(/^90 天後/).waitFor();
    assert.equal(
      await forecast
        .getByRole('radio', { name: '90 天' })
        .getAttribute('aria-checked'),
      'true'
    );
    await forecast
      .getByRole('list', { name: '預計不足的帳戶' })
      .getByRole('button')
      .click();
    await app.getByRole('tab', { name: '交易', selected: true }).waitFor();

    // Bill calendar: the auto-posted salary is paid, the rent still to come.
    await app.getByRole('tab', { name: '帳單' }).click();
    const calendar = app.getByRole('region', { name: '帳單月曆' });
    const openDay = async (value) => {
      const months = (text) =>
        Number(text.slice(0, 4)) * 12 + Number(text.slice(5, 7));
      const title = await calendar
        .locator('.fin-calendar-nav strong')
        .textContent();
      const [, y, m] = /(\d+) 年 (\d+) 月/.exec(title);
      const shown = Number(y) * 12 + Number(m);
      for (let i = shown; i < months(value); i++)
        await calendar.getByRole('button', { name: '下一個月' }).click();
      for (let i = shown; i > months(value); i--)
        await calendar.getByRole('button', { name: '上一個月' }).click();
      await calendar
        .getByRole('button', {
          name: new RegExp(`^${Number(value.slice(8))} 日，`),
        })
        .click();
      return calendar.getByRole('list', { name: `${value} 的帳單` });
    };
    const salaryDay = await openDay(day(-3));
    await salaryDay.getByText('公司').waitFor();
    await salaryDay.getByText(/^已付/).waitFor();
    const rentDay = await openDay(day(5));
    await rentDay.getByText('房租').waitFor();
    await rentDay.getByText(/^(未到期|今天到期)/).waitFor();
    await calendar
      .getByRole('list', { name: /合計$/ })
      .getByText(/^應付/)
      .first()
      .waitFor();

    // Recurring payments without a schedule are suggested.
    for (const [payee, amount] of [
      ['Netflix', '390'],
      ['Spotify', '149'],
    ])
      for (const offset of [-61, -31, -1])
        await fin('/transactions', {
          workspace: ws,
          id: randomUUID(),
          kind: 'expense',
          accountId: wallet,
          amount,
          date: day(offset),
          payee,
          category: '訂閱',
        });
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=bills`);
    const suggested = app.getByRole('list', { name: '固定收支建議' });
    await suggested.getByText('Netflix').waitFor();
    await suggested.getByRole('button', { name: '忽略 Spotify' }).click();
    await suggested.getByText('Spotify').waitFor({ state: 'detached' });
    await page.reload();
    await suggested.getByText('Netflix').waitFor();
    assert.equal(await suggested.getByText('Spotify').count(), 0);
    await suggested
      .getByRole('button', { name: '把 Netflix 加入排程' })
      .click();
    await app
      .getByRole('status')
      .filter({ hasText: '已將「Netflix」加入排程' })
      .waitFor();
    await suggested.waitFor({ state: 'detached' });
    const netflix = (await fin(`/schedules?workspace=${ws}`)).schedules.find(
      (row) => row.payee === 'Netflix'
    );
    assert.equal(netflix.frequency, 'month');
    assert.equal(netflix.amount, 39000);
    assert.equal(netflix.accountId, wallet);
    assert(netflix.startDate > day(-1), netflix.startDate);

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
      `${name}: auto-posted salary, weekly bill from the editor, overdue/today/upcoming, record, link to a manual payment without duplicates, skip, overview, pause, cash-flow forecast with a shortfall, bill calendar, recurring suggestions (ignore, add) and 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-bills-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
