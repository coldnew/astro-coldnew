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
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-budget-'))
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
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = `${last.getFullYear()}-${pad(last.getMonth() + 1)}`;
  const fin = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/finance${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    return { status: response.status, data };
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
      opening: '50000',
    });
    const spend = (date, amount, category, extra = {}) =>
      fin('/transactions', {
        workspace: ws,
        id: randomUUID(),
        kind: 'expense',
        accountId: wallet,
        date,
        amount,
        category,
        ...extra,
      });
    await spend(`${lastMonth}-10`, '3000', '飲食');
    await spend(`${thisMonth}-01`, '600', '飲食/早餐');
    await spend(`${thisMonth}-01`, '1000', '', {
      splits: [
        { category: '飲食', amount: '400' },
        { category: '交通', amount: '600' },
      ],
    });

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on(
      'dialog',
      (dialog) =>
        void dialog.accept(
          dialog.message().includes('這個月的預算')
            ? '4000'
            : dialog.defaultValue()
        )
    );
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=budgets`);
    const app = page.getByRole('region', { name: '理財' });
    // Set a rolling budget starting last month.
    await app.getByRole('button', { name: '上個月' }).click();
    assert.equal(await app.getByLabel('預算月份').inputValue(), lastMonth);
    const form = app.getByRole('form', { name: '設定預算' });
    await form.getByLabel('預算分類').fill('飲食');
    await form.getByLabel('預算金額').fill('5000');
    await form.getByLabel('結轉剩餘').check();
    await form.getByRole('button', { name: '設定預算' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已設定「飲食」的預算' })
      .waitFor();
    const food = app
      .locator('li', { has: page.getByText('飲食', { exact: true }) })
      .first();
    await food.getByText('剩 TWD 2,000').waitFor();
    // This month: 5000 + 2000 carried, 1000 spent (600 + split 400).
    await app.getByRole('button', { name: '下個月' }).click();
    await food
      .getByText('已用 TWD 1,000.00 ／ 可用 TWD 7,000.00', { exact: false })
      .waitFor();
    await food.getByText('結轉 TWD 2,000.00', { exact: false }).waitFor();
    assert.equal(
      await food.getByRole('progressbar').getAttribute('aria-valuenow'),
      String(Math.round((1000 / 7000) * 100))
    );
    // An override for this month only.
    await food.getByRole('button', { name: '只調整本月' }).click();
    await food.getByText('（本月調整）').waitFor();
    await food.getByText('可用 TWD 6,000.00', { exact: false }).waitFor();
    // Spending without a budget, and a whole-spending budget.
    await app.getByRole('button', { name: '為「交通」設定預算' }).waitFor();
    await form.getByLabel('預算分類').fill('全部支出');
    await form.getByLabel('預算金額').fill('1500');
    await form.getByRole('button', { name: '設定預算' }).click();
    const all = app
      .locator('li', { has: page.getByText('全部支出', { exact: true }) })
      .first();
    await all.getByText('超支 TWD 100.00').waitFor();
    assert.equal(await all.locator('.fin-budget-bar.over').count(), 1);
    // The overview warns about it.
    await app.getByRole('tab', { name: '總覽' }).click();
    const alerts = app.getByRole('region', { name: '預算提醒' });
    await alerts
      .getByRole('listitem')
      .filter({ hasText: '全部支出' })
      .getByText('超支 TWD 100.00')
      .waitFor();
    await alerts.getByRole('button', { name: '看預算' }).click();
    await app.getByRole('tab', { name: '預算', selected: true }).waitFor();

    // The note block shows the same budgets, privately.
    const note = (
      await api('page', {
        frontmatter: { title: `Budget note ${name}`, workspaceId: ws },
        markdown: 'Monthly review.\n\n<FinanceBudget />\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=${ws}&path=${encodeURIComponent(note.path)}`
    );
    const block = page.locator('[data-knowledge="knowledge-finance-budget"]');
    await block.getByText(`預算 · ${thisMonth} · TWD（私人）`).waitFor();
    await block.getByRole('progressbar', { name: '飲食 已用' }).waitFor();
    // Publishing (Blog workspace) refuses any Finance* block.
    const post = (
      await api('page', {
        frontmatter: { title: `Budget post ${name}`, workspaceId: 'blog' },
        markdown: 'Review.\n\n<FinanceBudget />\n',
      })
    ).post;
    const refused = await fetch(`${origin}/api/workspace/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: post.path,
        revision: post.revision,
        settings: { slug: `budget-${name}` },
      }),
    });
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /FinanceBudget 是私人財務檢視/);

    // Deleting the default removes its history.
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=budgets`);
    await app.getByRole('button', { name: '刪除預算 飲食' }).click();
    await app.getByRole('status').filter({ hasText: '已刪除預算' }).waitFor();
    await app.getByRole('button', { name: '刪除預算 飲食' }).click();
    await app.getByRole('status').filter({ hasText: '已刪除預算' }).waitFor();
    await app
      .locator('li', { has: page.getByText('飲食', { exact: true }) })
      .waitFor({ state: 'detached' });

    // Savings goals: one recorded by hand, one following an account.
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=goals`);
    const goalForm = app.getByRole('form', { name: '新增目標' });
    const inSixMonths = new Date();
    inSixMonths.setMonth(inSixMonths.getMonth() + 6);
    const pad = (n) => String(n).padStart(2, '0');
    await goalForm.getByLabel('新目標名稱').fill('日本旅行');
    await goalForm.getByLabel('新目標金額').fill('60000');
    await goalForm
      .getByLabel('新目標日期')
      .fill(
        `${inSixMonths.getFullYear()}-${pad(inSixMonths.getMonth() + 1)}-${pad(inSixMonths.getDate())}`
      );
    await goalForm.getByLabel('新目標已存金額').fill('12000');
    await goalForm.getByRole('button', { name: '新增目標' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已建立目標「日本旅行」' })
      .waitFor();
    const goals = app.getByRole('list', { name: '儲蓄目標' });
    await goals
      .getByText(
        /^20% · 還差 TWD\s48,000\.00 · 每月需存 TWD\s[\d,]+\.\d\d（剩 [56] 個月）$/
      )
      .waitFor();
    assert.equal(
      await goals
        .getByRole('progressbar', { name: '日本旅行 進度' })
        .getAttribute('aria-valuenow'),
      '20'
    );
    // The overview lists open goals and links to the Goals tab.
    await app.getByRole('tab', { name: '總覽' }).click();
    const summary = app.getByRole('region', { name: '儲蓄目標' });
    await summary.getByText('日本旅行').waitFor();
    assert.equal(
      await summary
        .getByRole('progressbar', { name: '日本旅行 進度' })
        .getAttribute('aria-valuenow'),
      '20'
    );
    await summary.getByRole('button', { name: '看全部目標' }).click();
    await goalForm.waitFor();

    // The note block lists open goals privately; publishing refuses it.
    const goalNote = (
      await api('page', {
        frontmatter: { title: `Goals note ${name}`, workspaceId: ws },
        markdown: 'Savings.\n\n<FinanceGoals />\n',
      })
    ).post;
    await page.goto(
      `${origin}/app?workspace=${ws}&path=${encodeURIComponent(goalNote.path)}`
    );
    const goalBlock = page.locator(
      '[data-knowledge="knowledge-finance-goals"]'
    );
    await goalBlock.getByText('儲蓄目標（私人）').waitFor();
    assert.equal(
      await goalBlock
        .getByRole('progressbar', { name: '日本旅行 進度' })
        .getAttribute('aria-valuenow'),
      '20'
    );
    const goalPost = (
      await api('page', {
        frontmatter: { title: `Goals post ${name}`, workspaceId: 'blog' },
        markdown: 'Savings.\n\n<FinanceGoals />\n',
      })
    ).post;
    const goalRefused = await fetch(`${origin}/api/workspace/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: goalPost.path,
        revision: goalPost.revision,
        settings: { slug: `goals-${name}` },
      }),
    });
    assert.equal(goalRefused.status, 400);
    assert.match(
      (await goalRefused.json()).error,
      /FinanceGoals 是私人財務檢視/
    );
    await page.goto(`${origin}/app?workspace=${ws}&view=finance&tab=goals`);
    await goalForm.waitFor();
    await goalForm.getByLabel('新目標名稱').fill('換電腦');
    await goalForm.getByLabel('新目標金額').fill('1000000');
    await goalForm
      .getByLabel('新目標連結帳戶')
      .selectOption({ label: '錢包（TWD）' });
    await goalForm.getByRole('button', { name: '新增目標' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已建立目標「換電腦」' })
      .waitFor();
    await goals.getByText('存在「錢包」').waitFor();
    // Reaching the target by hand.
    await goals.getByRole('button', { name: '編輯目標 日本旅行' }).click();
    await goals.getByLabel('已存金額').fill('60000');
    await goals.getByRole('button', { name: '儲存' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已更新目標「日本旅行」' })
      .waitFor();
    await goals.getByText('已達成').waitFor();
    await goals.getByRole('button', { name: '刪除目標 換電腦' }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已刪除目標「換電腦」' })
      .waitFor();
    const savedGoals = JSON.parse(
      await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
    ).goals.filter((goal) => goal.workspace === ws);
    assert.deepEqual(
      savedGoals.map((goal) => [
        goal.name,
        goal.target,
        goal.saved,
        goal.accountId,
      ]),
      [['日本旅行', 6000000, 6000000, null]]
    );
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
      `${name}: rolling budget from last month, carried amount and progress, this-month override, unbudgeted spending, overspent whole budget with an overview alert, private note block, publish refusal, delete, savings goals (by hand and linked, on the overview, note block and publish refusal, reached, deleted) and 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-budget-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
