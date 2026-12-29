import assert from 'node:assert/strict';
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
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-app-'))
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
  const ledger = async () =>
    JSON.parse(
      await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
    );
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    // Finance lives only in private workspaces: Firefox gets a new one.
    const ws =
      name === 'chromium'
        ? 'personal'
        : (await api('workspaces', { name: '理財 Firefox' })).workspace.id;
    // 理財 is a workspace feature pack; this workspace turns it on.
    await api('workspaces/settings', { id: ws, features: ['finance'] });
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Prompts: the category rename gets a new name; confirms are accepted.
    await installFinanceAsk(page, (message, value) =>
      message.startsWith('分類名稱') ? '餐飲' : (value ?? true)
    );
    // First run in an empty workspace: the setup card makes cash, a named
    // bank, each credit card on its own, and the suggested categories.
    const fresh = (await api('workspaces', { name: `${name} 新帳本` }))
      .workspace.id;
    await api('workspaces/settings', { id: fresh, features: ['finance'] });
    await page.goto(`${origin}/finance?workspace=${fresh}`);
    const setup = page.getByRole('form', { name: '開始記帳' });
    await setup.getByLabel('銀行帳戶名稱').fill('玉山銀行');
    await setup.getByLabel('信用卡名稱').fill('國泰卡');
    await setup.getByLabel('信用卡名稱').press('Enter');
    await setup.getByLabel('信用卡名稱').fill('台新卡');
    await setup.getByRole('button', { name: '開始記帳' }).click();
    await page
      .getByRole('status')
      .filter({ hasText: '已建立 4 個帳戶與' })
      .waitFor();
    const made = await ledger();
    assert.deepEqual(
      made.accounts
        .filter((a) => a.workspace === fresh)
        .map((a) => [a.name, a.type])
        .sort(),
      [
        ['台新卡', 'credit'],
        ['國泰卡', 'credit'],
        ['玉山銀行', 'bank'],
        ['現金', 'cash'],
      ].sort()
    );
    assert(
      made.categories.some(
        (c) => c.workspace === fresh && c.name === '飲食' && !c.parentId
      )
    );

    await page.goto(`${origin}/app?workspace=${ws}`);
    await page.getByRole('button', { name: '理財', exact: true }).click();
    const app = page.getByRole('region', { name: '理財' });
    await app.getByRole('button', { name: '自己到「帳戶」設定' }).click();
    const tab = (label) =>
      app.getByRole('tab', { name: label, exact: true }).click();

    // Accounts of different types.
    const addAccount = async (title, type, opening) => {
      const form = app.getByRole('form', { name: '新增帳戶' });
      await form.getByLabel('新帳戶名稱').fill(title);
      await form.getByLabel('新帳戶類型').selectOption({ label: type });
      await form.getByLabel('新帳戶期初餘額').fill(opening);
      await form.getByRole('button', { name: '新增帳戶' }).click();
      await app
        .getByRole('status')
        .filter({ hasText: `已建立帳戶「${title}」` })
        .waitFor();
    };
    await addAccount('錢包', '現金', '1000');
    await addAccount('信用卡', '信用卡', '-500');
    await addAccount('銀行', '銀行', '0');
    assert.deepEqual(
      (await ledger()).accounts
        .filter((a) => a.workspace === ws)
        .map((a) => [a.name, a.type, a.opening])
        .sort(),
      [
        ['信用卡', 'credit', -50000],
        ['錢包', 'cash', 100000],
        ['銀行', 'bank', 0],
      ].sort()
    );

    // A credit limit shows available credit and usage on the card.
    await app.getByRole('button', { name: '編輯帳戶 信用卡' }).click();
    await app.getByLabel('信用額度', { exact: true }).fill('30000');
    await app.getByRole('button', { name: '儲存', exact: true }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已更新「信用卡」' })
      .waitFor();
    await app
      .getByText('可用 TWD 29,500.00 / 額度 TWD 30,000.00 · 已用 2%')
      .waitFor();
    assert.equal(
      (await ledger()).accounts.find(
        (a) => a.workspace === ws && a.name === '信用卡'
      ).creditLimit,
      3000000
    );

    // Quick entry; a known payee brings back its category and account.
    await tab('總覽');
    await app.getByRole('meter', { name: '信用卡 信用額度使用率' }).waitFor();
    const quick = app.getByRole('form', { name: '記一筆' });
    assert.equal(await quick.getByLabel('日期').isVisible(), false);
    await quick.locator('.fin-entry-options summary').click();
    await quick.getByLabel('備註').fill('午餐');
    const record = async (fields) => {
      if (fields.kind)
        await quick.getByRole('radio', { name: fields.kind }).click();
      await quick.getByLabel('金額').fill(fields.amount);
      if (fields.payee !== undefined)
        await quick.getByLabel('對象').fill(fields.payee);
      if (fields.category !== undefined)
        await quick.getByLabel('分類').fill(fields.category);
      if (fields.account)
        await quick
          .getByLabel(fields.kind === '轉帳' ? '轉出帳戶' : '帳戶')
          .selectOption({ label: fields.account });
      if (fields.to)
        await quick.getByLabel('轉入帳戶').selectOption({ label: fields.to });
      if (fields.date) await quick.getByLabel('日期').fill(fields.date);
      await quick.getByRole('button', { name: '記一筆' }).click();
      await app.getByRole('status').filter({ hasText: '已記一筆' }).waitFor();
      await app.getByRole('button', { name: '關閉訊息' }).click();
    };
    await record({
      amount: '120',
      payee: '麵店',
      category: '飲食/午餐',
      account: '錢包',
    });
    await quick.locator('.fin-entry-saved').waitFor();
    await quick.getByRole('radio', { name: '收入' }).click();
    await quick.getByLabel('對象').fill('麵店');
    assert.equal(await quick.getByLabel('分類').inputValue(), '飲食/午餐');
    assert.equal(
      await quick
        .getByLabel('帳戶')
        .evaluate((el) => el.selectedOptions[0].text),
      '錢包'
    );
    assert.equal(
      await quick
        .getByRole('radio', { name: '支出' })
        .getAttribute('aria-checked'),
      'true'
    );
    await record({ amount: '80' });
    await record({
      kind: '收入',
      amount: '50000',
      payee: '公司',
      category: '薪資',
      account: '銀行',
    });
    await record({
      kind: '轉帳',
      amount: '1000',
      payee: '',
      account: '銀行',
      to: '錢包',
    });
    const overview = await (
      await fetch(`${origin}/api/workspace/finance/overview?workspace=${ws}`)
    ).json();
    assert.deepEqual(
      Object.fromEntries(overview.accounts.map((a) => [a.name, a.balance])),
      { 錢包: 180000, 信用卡: -50000, 銀行: 4900000 }
    );
    await app
      .getByRole('group', { name: '總覽' })
      .getByText('淨資產（TWD）')
      .waitFor();
    // ⌘K「記一筆」focuses the amount.
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+k' : 'Control+k'
    );
    await page.keyboard.type('記一筆', { delay: 30 });
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '金額'
    );

    // Transactions: filter, running balance, edit with splits.
    await tab('交易');
    await app.getByRole('button', { name: '篩選', exact: true }).click();
    const table = app.locator('table.fin-table');
    await table.waitFor();
    assert.equal(await table.locator('tbody tr:not(.fin-group)').count(), 4);
    await app.getByLabel('分類篩選').selectOption('飲食');
    await app.getByRole('button', { name: '篩選（1）' }).click();
    assert.equal(await app.getByLabel('分類篩選').isVisible(), false);
    await app.getByRole('button', { name: '篩選（1）' }).click();
    await app.getByText('2 筆', { exact: false }).first().waitFor();
    assert.equal(await table.locator('tbody tr:not(.fin-group)').count(), 2);
    await app.getByLabel('分類篩選').selectOption('');
    await app.getByLabel('帳戶篩選').selectOption({ label: '錢包' });
    await table.getByRole('columnheader', { name: '餘額' }).waitFor();
    await app.getByLabel('分組').selectOption('none');
    await page.waitForFunction(() => {
      const rows = document.querySelectorAll(
        'table.fin-table tbody tr:not(.fin-group)'
      );
      return (
        rows.length === 3 &&
        rows[0]
          ?.querySelector('td:nth-child(7)')
          ?.textContent?.includes('1,800')
      );
    });
    const balancesShown = await table
      .locator('tbody tr td:nth-child(7)')
      .allInnerTexts();
    // Newest first: after the transfer, after 80, after 120 (opening 1000).
    assert.deepEqual(
      balancesShown.map((t) => t.replace(/[^\d.,-]/g, '')),
      ['1,800.00', '800.00', '880.00']
    );
    await app.getByLabel('帳戶篩選').selectOption('');
    await table.getByRole('button', { name: '編輯 麵店' }).first().click();
    const dialog = page.getByRole('dialog', { name: '編輯交易' });
    await dialog.getByLabel(/金額/).first().fill('150');
    await dialog.getByRole('button', { name: '分割' }).click();
    await dialog.getByLabel('分割 1 金額').fill('100');
    await dialog.getByLabel('分割 2 分類').fill('日用品');
    await dialog.getByLabel('分割 2 金額').fill('50');
    await dialog.getByRole('button', { name: '儲存' }).click();
    await app.getByRole('status').filter({ hasText: '已儲存交易' }).waitFor();
    const data = await ledger();
    const edited = data.transactions.find(
      (t) => t.workspace === ws && t.payee === '麵店' && t.category === ''
    );
    assert(edited, 'edited transaction is split');
    assert.deepEqual(
      data.splits
        .filter((s) => s.transactionId === edited.id)
        .map((s) => [s.category, s.amount]),
      [
        ['飲食/午餐', 10000],
        ['日用品', 5000],
      ]
    );
    // Status chip and delete/restore.
    await table.getByRole('button', { name: '狀態：未結清' }).first().click();
    await app.getByRole('status').filter({ hasText: '已標為已結清' }).waitFor();
    await table.getByRole('button', { name: /^編輯 公司/ }).click();
    await dialog.getByRole('button', { name: '刪除' }).click();
    await app.getByRole('status').filter({ hasText: '已刪除交易' }).waitFor();
    // The table reloads right after the status appears.
    await table.getByText('公司').waitFor({ state: 'detached' });
    await app.getByLabel('包含已刪除').check();
    await table.getByRole('button', { name: '還原 公司' }).click();
    await app.getByRole('status').filter({ hasText: '已還原' }).waitFor();

    // Categories: the ones used exist; renaming rewrites transactions.
    await tab('分類');
    const tree = app.locator('.fin-category-tree');
    await tree.getByText('午餐').waitFor();
    await tree.getByText('日用品').waitFor();
    await app.getByRole('button', { name: '改名 飲食', exact: true }).click();
    await app
      .getByRole('status')
      .filter({ hasText: '已改名為「餐飲」' })
      .waitFor();
    assert((await ledger()).splits.some((s) => s.category === '餐飲/午餐'));
    await page.goto(
      `${origin}/app?workspace=${ws}&view=finance&tab=categories`
    );
    await app.locator('.fin-category-tree').getByText('餐飲').waitFor();
    assert.equal(
      await page
        .getByRole('navigation', { name: '帳本分頁' })
        .getByRole('button', { name: '分類', exact: true })
        .getAttribute('aria-current'),
      'page'
    );

    // Phones: no sideways scrolling on the overview.
    await page.setViewportSize({ width: 390, height: 800 });
    await tab('總覽');
    await app.getByRole('form', { name: '記一筆' }).waitFor();
    const tabs = app.getByRole('tablist', { name: '理財分頁' });
    assert(
      await tabs.evaluate(
        (element) => element.scrollWidth > element.clientWidth
      )
    );
    assert((await tabs.boundingBox()).height < 60);
    await tab('分類');
    assert(
      await tabs.evaluate((element) => {
        const active = element
          .querySelector('[aria-selected="true"]')
          .getBoundingClientRect();
        const bounds = element.getBoundingClientRect();
        return active.left >= bounds.left && active.right <= bounds.right + 1;
      })
    );
    // Phone list: no checkboxes until 選取, and a tap on the row edits it.
    await tab('交易');
    const rows = app.locator('table.fin-tx-table');
    await rows.getByText('麵店').first().waitFor();
    assert.equal(
      await rows
        .getByRole('checkbox', { name: /^選取 / })
        .first()
        .isVisible(),
      false
    );
    const row = rows
      .locator('tbody tr:not(.fin-group)')
      .filter({ hasText: '麵店' })
      .first();
    await row.scrollIntoViewIfNeeded();
    const box = await row.boundingBox();
    await page.mouse.click(box.x + 30, box.y + box.height / 2);
    const rowEditor = page.getByRole('dialog', { name: '編輯交易' });
    await rowEditor.waitFor();
    // The receipt field's file input used to widen the editor past the screen.
    assert(
      await page
        .locator('.fin-dialog')
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
      'editor fits the phone width'
    );
    await rowEditor.getByRole('button', { name: '取消' }).click();
    // The 已標為… note floats instead of pushing the rows under the finger.
    const chip = row.getByRole('button', { name: /^狀態：/ });
    const before = (await row.boundingBox()).y;
    const label = await chip.getAttribute('aria-label');
    await chip.click();
    await page.locator('.fin-status').waitFor();
    assert.equal((await row.boundingBox()).y, before, 'rows stay in place');
    await row.getByRole('button', { name: /^狀態：/ }).click();
    await page.locator(`[aria-label="${label}"]`).first().waitFor();
    await app.getByRole('button', { name: '選取', exact: true }).click();
    assert(
      await rows
        .getByRole('checkbox', { name: /^選取 / })
        .first()
        .isVisible()
    );
    await app.getByRole('button', { name: '完成', exact: true }).click();
    await tab('總覽');
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      ),
      false
    );
    // ⌘K in 筆記 also finds 帳本's transactions and opens 交易 searched.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${origin}/notes?workspace=${ws}`);
    await page
      .getByRole('button', { name: '新增頁面', exact: true })
      .first()
      .waitFor();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+k' : 'Control+k'
    );
    await page.getByRole('combobox', { name: '搜尋筆記' }).fill('麵店');
    await page
      .getByRole('group', { name: '收支' })
      .getByRole('option', { name: /麵店/ })
      .first()
      .click();
    await page.waitForURL(/\/finance\?.*tab=transactions.*q=/);
    const search = page.getByLabel('搜尋交易');
    await search.waitFor();
    assert.equal(await search.inputValue(), '麵店');
    validate(await ledger());

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: finance app with accounts by type, credit limit, quick entry remembering payees, ⌘K 記一筆, transfers, filters, running balances, split editing, status, delete/restore, category rename, URL tab, 390px and ⌘K finding transactions from 筆記 passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/finance-app-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
