// Phone entry sheet (FIN-UX01): ＋ opens a keypad sheet; recent categories first; save closes it.
// Chromium only: phone emulation (isMobile, touch) is not available in Firefox.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-entry-'))
);
let server, browser;
// A stand-in local model for 一句話記帳: two items, the second on an unknown card.
const prompts = [];
const provider = createHttpServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  prompts.push(body);
  res.setHeader('Content-Type', 'application/json');
  // AI 建議分類 (FIN-AI05): 交通 for every group it is asked about.
  if (body.includes('suggestions'))
    return res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestions: [...body.matchAll(/\\"key\\":\\"(.*?)\\"/g)].map(
                  ([, key]) => ({ key, category: '交通' })
                ),
              }),
            },
            finish_reason: 'stop',
          },
        ],
      })
    );
  // A question (FIN-AI03): the model only picks the filters.
  if (body.includes('question'))
    return res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                kind: 'expense',
                period: '這個月',
                compare: true,
                category: '飲食',
              }),
            },
            finish_reason: 'stop',
          },
        ],
      })
    );
  // A receipt photo: one total, no card on it.
  if (body.includes('image_url'))
    return res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                transactions: [
                  {
                    kind: 'expense',
                    amount: 'NT$ 438',
                    date: '115/12/20',
                    payee: '全聯',
                    category: '飲食',
                  },
                ],
              }),
            },
            finish_reason: 'stop',
          },
        ],
      })
    );
  res.end(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              transactions: [
                {
                  kind: 'expense',
                  amount: '一百八',
                  payee: '全家',
                  category: '飲食',
                },
                {
                  kind: 'expense',
                  amount: '135',
                  payee: '星巴克',
                  category: '飲食',
                  account: '中信',
                },
              ],
            }),
          },
          finish_reason: 'stop',
        },
      ],
    })
  );
});
await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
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
  const ws = 'personal';
  // 帳本 lists only finance workspaces.
  const ledger = (id) =>
    fetch(`${origin}/api/workspace/workspaces/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, features: ['finance'] }),
    }).then((response) => assert(response.ok));
  await ledger(ws);
  const wallet = randomUUID();
  await fin('/accounts', {
    workspace: ws,
    id: wallet,
    name: '錢包',
    currency: 'TWD',
    opening: '1000',
  });
  // 交通 used long ago, 飲食 most recently: 飲食 must come first.
  for (const [payee, category, date] of [
    ['捷運', '交通', '2026-10-01'],
    ['全家', '飲食', '2026-11-20'],
  ])
    await fin('/transactions', {
      workspace: ws,
      id: randomUUID(),
      kind: 'expense',
      accountId: wallet,
      amount: '50',
      date,
      payee,
      category,
    });

  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // A watched symbol, so 投資 asks for quotes the prefetch must keep.
  await fin('/watchlist', { workspace: ws, symbol: '0050' });
  await page.goto(`${origin}/notes?workspace=${ws}&view=finance`);
  const fab = page.getByRole('button', { name: '記一筆' });
  await fab.waitFor();
  // 帳本 has no note list to go back to: its workspace picker stays on phones.
  assert(
    await page
      .locator('.cms-topbar .cms-mobile-workspace-picker select')
      .isVisible(),
    'workspace picker in 帳本 on a phone'
  );
  // A finance dialog (a div, not <dialog>) hides the notes tab bar, which
  // otherwise covers the editor's 儲存.
  const tabbar = page.getByRole('navigation', { name: '快速操作' });
  assert(await tabbar.isVisible(), 'notes tab bar on a phone');
  await page.evaluate(() => {
    const scrim = document.createElement('div');
    scrim.className = 'fin-dialog-backdrop';
    document.body.append(scrim);
  });
  assert.equal(
    await tabbar.isVisible(),
    false,
    'tab bar under a finance dialog'
  );
  await page.evaluate(() =>
    document.querySelector('.fin-dialog-backdrop')?.remove()
  );
  assert.equal(
    await page.locator('.fin-entry-quick').count(),
    0,
    'phones show the ＋ button, not the inline form'
  );

  // Touch: ＋ → 1 8 0 → recent category → save.
  await fab.tap();
  const sheet = page.locator('#fin-entry-sheet');
  await sheet.waitFor({ state: 'visible' });
  const amount = sheet.getByLabel('金額', { exact: true });
  assert.equal((await amount.textContent())?.replace('TWD', ''), '0');
  for (const key of ['1', '8', '0'])
    await sheet.getByRole('button', { name: key, exact: true }).tap();
  assert.match(await amount.textContent(), /^180/);
  const picks = sheet
    .getByRole('radiogroup', { name: '分類' })
    .getByRole('radio');
  assert.deepEqual(await picks.allTextContents(), ['飲食', '交通']);

  // Hardware keyboard drives the keypad; Backspace deletes.
  await sheet.getByRole('radio', { name: '飲食' }).focus();
  await page.keyboard.press('5');
  assert.match(await amount.textContent(), /^1805/);
  await page.keyboard.press('Backspace');
  assert.match(await amount.textContent(), /^180/);
  await sheet.getByRole('radio', { name: '飲食' }).tap();
  await sheet.getByRole('button', { name: '儲存' }).tap();
  await sheet.waitFor({ state: 'hidden' });
  const { entries } = await fin(`/transactions?workspace=${ws}&limit=5`);
  const saved = entries.find(
    (item) => item.amount === 18000 || item.amount === -18000
  );
  assert(saved, `saved transaction: ${JSON.stringify(entries)}`);
  assert.equal(saved.category, '飲食');

  // Each screen keeps what it showed last (FIN-OFF02): open 交易 online…
  const tab = (name) => page.getByRole('tab', { name }).first().tap();
  const ledgerSearch = page.getByRole('search', { name: '篩選交易' });
  await tab('交易');
  await ledgerSearch.waitFor();
  await page.locator('.fin-tx-category', { hasText: '飲食' }).first().waitFor();
  await tab('總覽');

  // The background prefetch (FIN-OFF04) has kept the tabs not opened yet.
  const kept = () =>
    page.evaluate(
      () =>
        new Promise((done) => {
          const open = indexedDB.open('offline-reads');
          open.onerror = () => done([]);
          open.onsuccess = () => {
            const keys = open.result
              .transaction('reads')
              .objectStore('reads')
              .getAllKeys();
            keys.onsuccess = () => done(keys.result.map(String));
          };
        })
    );
  for (let tries = 0; ; tries += 1) {
    if ((await kept()).some((key) => key.includes('/investments/prices?')))
      break;
    assert(tries < 60, `prefetch never finished: ${await kept()}`);
    await page.waitForTimeout(500);
  }
  // Offline (FIN-OFF01): the entry waits on the device, then goes out.
  await context.setOffline(true);
  // …and it opens again offline, from the device copy, without an error.
  await tab('交易');
  await ledgerSearch.waitFor();
  await page.locator('.fin-tx-category', { hasText: '飲食' }).first().waitFor();
  assert.equal(await page.locator('.fin-error').count(), 0, 'no read error');
  // 報表 was never opened online: the background prefetch kept it (FIN-OFF04).
  await tab('報表');
  await page.getByRole('group', { name: '期間合計' }).waitFor();
  assert.equal(await page.locator('.fin-error').count(), 0, 'no report error');
  await tab('交易');
  await ledgerSearch.waitFor();
  // 投資 (with a watchlist's quotes), 帳戶 and 帳單 open offline without an error.
  for (const name of ['投資', '帳戶', '帳單', '交易']) {
    await tab(name);
    await delay(1500);
    assert.deepEqual(
      await page.locator('.fin-error').allTextContents(),
      [],
      `${name} offline`
    );
  }
  // An edit made offline waits too (FIN-OFF03).
  // On the phone the whole row opens the editor (the button stretches over it).
  await page
    .locator('tr', { has: page.getByRole('button', { name: '編輯 飲食' }) })
    .first()
    .tap();
  const editor = page.getByRole('dialog', { name: '編輯交易' });
  await editor.getByLabel('備註').fill('離線改的');
  await editor.getByRole('button', { name: '儲存' }).tap();
  await page.getByText('離線：已暫存修改，連線後送出').waitFor();
  await tab('總覽');
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  await sheet.getByRole('radio', { name: '交通' }).focus();
  for (const key of '75') await page.keyboard.press(key);
  await sheet.getByRole('radio', { name: '交通' }).tap();
  await sheet.getByRole('button', { name: '儲存' }).tap();
  await sheet.waitFor({ state: 'hidden', timeout: 30000 });
  const banner = page.getByRole('region', { name: '離線' });
  await banner.getByText('有 2 筆等連線後送出').waitFor({ timeout: 10000 });
  assert.equal(
    (await fin(`/transactions?workspace=${ws}&limit=20`)).entries.filter(
      (item) => Math.abs(item.amount) === 7500
    ).length,
    0,
    'nothing reached the server while offline'
  );
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await banner.waitFor({ state: 'hidden', timeout: 30000 });
  const synced = (
    await fin(`/transactions?workspace=${ws}&limit=20`)
  ).entries.filter((item) => Math.abs(item.amount) === 7500);
  assert.equal(synced.length, 1, 'sent once after reconnecting');
  assert.equal(synced[0].category, '交通');
  const edited = (
    await fin(`/transactions?workspace=${ws}&limit=20`)
  ).entries.find((item) => item.id === saved.id);
  assert.equal(edited.memo, '離線改的', 'the offline edit reached the server');

  // Escape closes and focus returns to ＋.
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(
    await page.evaluate(() =>
      document.activeElement?.getAttribute('aria-label')
    ),
    '記一筆'
  );

  // 一句話記帳: only a local model, and only names reach it.
  const settings = async (body) =>
    fetch(`${origin}/api/workspace/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(await (await fetch(`${origin}/api/workspace/settings`)).json()),
        ...body,
      }),
    });
  // The notes AI endpoint (here a cloud URL) is never used for finance.
  await settings({
    enabled: true,
    model: 'fake',
    endpoint: 'https://models.example.com/v1/chat/completions',
  });
  const unset = await fetch(`${origin}/api/workspace/ai/finance-parse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '午餐 180', today: '2026-12-22' }),
  });
  assert.equal(unset.status, 409, 'no finance model, no finance AI');
  assert.equal(
    (
      await settings({
        financeEndpoint: 'https://models.example.com/v1',
        financeModel: 'cloud',
      })
    ).status,
    400,
    'a cloud finance endpoint is refused'
  );
  assert.equal(prompts.length, 0);
  await settings({
    financeEndpoint: `http://127.0.0.1:${provider.address().port}/v1`,
    financeModel: 'fake-finance',
  });
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  await sheet
    .getByLabel('一句話記帳或提問')
    .fill('全家午餐一百八、星巴克 135 刷中信');
  await sheet.getByRole('button', { name: '解析' }).tap();
  // Handed over: the sheet can close; the server reads it meanwhile and
  // 總覽 shows 待確認 once it is done.
  // A fast model can finish first: its cards then replace the message.
  await sheet
    .getByRole('status')
    .filter({ hasText: '已交給 AI' })
    .or(sheet.getByRole('list', { name: '待確認的交易' }))
    .first()
    .waitFor();
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  const queue = page.getByRole('region', { name: '整理佇列' });
  await queue.getByText(/待確認 2 筆/).waitFor({ timeout: 15000 });
  assert.match(
    await queue.innerText(),
    /「全家午餐一百八、星巴克 135 刷中信」/,
    'the queue shows what was sent'
  );
  await queue.getByRole('button', { name: '確認' }).tap();
  await sheet.waitFor({ state: 'visible' });
  const cards = sheet
    .getByRole('list', { name: '待確認的交易' })
    .getByRole('listitem');
  await cards.nth(1).waitFor();
  const sent = JSON.parse(
    JSON.parse(prompts[0])
      .messages.at(-1)
      .content.match(/<note>\n([\s\S]*)\n<\/note>/)[1]
  );
  assert.equal(JSON.parse(prompts[0]).model, 'fake-finance');
  assert.equal(JSON.parse(prompts[0]).reasoning_effort, 'none');
  assert.deepEqual(Object.keys(sent), [
    'sentence',
    'today',
    'accounts',
    'categories',
  ]);
  assert.deepEqual(sent.accounts, ['錢包']);
  const confirm = sheet.getByRole('button', { name: /全部確認|有欄位要補/ });
  assert.equal(
    await confirm.isDisabled(),
    true,
    'an unknown account blocks 全部確認'
  );
  // The unsure card moves into the keypad form to be fixed there.
  await sheet.getByRole('button', { name: /^修改：星巴克/ }).tap();
  assert.match(await amount.textContent(), /^135/);
  assert.equal(await sheet.getByLabel('對象').inputValue(), '星巴克');
  assert.equal(await cards.count(), 1);
  await confirm.tap();
  await sheet.waitFor({ state: 'hidden' });
  const after = (await fin(`/transactions?workspace=${ws}&limit=10`)).entries;
  assert(
    after.some(
      (item) =>
        item.payee === '全家' &&
        Math.abs(item.amount) === 18000 &&
        item.category === '飲食'
    ),
    JSON.stringify(after)
  );
  assert(
    !after.some((item) => item.payee === '星巴克'),
    'the edited card is not saved yet'
  );

  // 拍收據: a photo becomes a card; confirming attaches the photo as its receipt.
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  await sheet.getByLabel('拍收據').setInputFiles({
    name: 'IMG_0001.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    ),
  });
  await sheet.getByRole('button', { name: /^修改：全聯/ }).waitFor();
  const photoPrompt = JSON.parse(prompts.at(-1));
  assert.match(
    photoPrompt.messages.at(-1).content[1].image_url.url,
    /^data:image\/jpeg;base64,/
  );
  assert.equal(
    await sheet.locator('.fin-draft .fin-unsure').textContent(),
    '錢包',
    'a receipt without a card flags the default account'
  );
  await sheet.getByRole('button', { name: /全部確認（1 筆）/ }).tap();
  await sheet.waitFor({ state: 'hidden' });
  const bought = (
    await fin(`/transactions?workspace=${ws}&limit=10`)
  ).entries.find((item) => item.payee === '全聯');
  assert(bought, 'receipt transaction saved');
  assert.equal(bought.date, '2026-12-20');
  assert.match(JSON.stringify(bought), /IMG_0001\.jpg/, 'receipt attached');
  // Both items are done: nothing left in 待確認, the photo gone with it.
  assert.deepEqual((await fin(`/inbox?workspace=${ws}`)).items, []);

  // A photo card fixed in the keypad keeps its receipt.
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  await sheet.getByLabel('拍收據').setInputFiles({
    name: 'IMG_0002.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    ),
  });
  await sheet.getByRole('button', { name: /^修改：全聯/ }).tap();
  // The photo is fetched first, then the form fills.
  await sheet
    .locator('input[aria-label="對象"][value="全聯"], input[aria-label="對象"]')
    .first()
    .evaluate(
      (input) =>
        new Promise((done) => {
          const check = () =>
            input.value === '全聯' ? done(true) : setTimeout(check, 50);
          check();
        })
    );
  await sheet.getByRole('button', { name: '儲存' }).tap();
  // The upload follows the save; poll the ledger for it.
  for (let tries = 0; tries < 50; tries += 1) {
    const { entries } = await fin(`/transactions?workspace=${ws}&limit=20`);
    if (/IMG_0002\.jpg/.test(JSON.stringify(entries))) break;
    await page.waitForTimeout(200);
  }
  const fixed = (
    await fin(`/transactions?workspace=${ws}&limit=20`)
  ).entries.filter((item) => item.payee === '全聯');
  assert.equal(fixed.length, 2, JSON.stringify(fixed));
  assert.match(
    JSON.stringify(fixed),
    /IMG_0002\.jpg/,
    'keypad receipt attached'
  );
  assert.deepEqual((await fin(`/inbox?workspace=${ws}`)).items, []);
  await page.keyboard.press('Escape');

  // FIN-OFF07: a card read online and confirmed offline: the transaction,
  // its receipt and the finished item wait, then go out in that order.
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  await sheet.getByLabel('拍收據').setInputFiles({
    name: 'IMG_0003.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    ),
  });
  await sheet.getByRole('button', { name: /^修改：全聯/ }).waitFor();
  await context.setOffline(true);
  await sheet.getByRole('button', { name: /全部確認（1 筆）/ }).tap();
  await sheet.waitFor({ state: 'hidden' });
  const waiting = page.getByRole('region', { name: '離線' });
  await waiting.getByText('有 3 筆等連線後送出').waitFor({ timeout: 10000 });
  assert.equal(
    (await fin(`/inbox?workspace=${ws}`)).items.length,
    1,
    'the item stays on the server while offline'
  );
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await waiting.waitFor({ state: 'hidden', timeout: 30000 });
  const late = (
    await fin(`/transactions?workspace=${ws}&limit=30`)
  ).entries.filter((item) => item.payee === '全聯');
  assert.equal(late.length, 3, JSON.stringify(late));
  assert.match(
    JSON.stringify(late),
    /IMG_0003\.jpg/,
    'offline receipt attached'
  );
  assert.deepEqual((await fin(`/inbox?workspace=${ws}`)).items, []);

  // 問帳本: the total comes from the ledger (全家 180 today + 全聯 438 on
  // 12/20, both 飲食); the model sees the question and names only.
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  await sheet
    .getByLabel('一句話記帳或提問')
    .fill('這個月吃飯花多少？跟上個月比');
  await sheet.getByRole('button', { name: '解析' }).tap();
  const answer = sheet.locator('.fin-answer');
  await answer.waitFor();
  const asked = JSON.parse(
    JSON.parse(prompts.at(-1))
      .messages.at(-1)
      .content.match(/<note>\n([\s\S]*)\n<\/note>/)[1]
  );
  assert.deepEqual(Object.keys(asked), [
    'question',
    'today',
    'accounts',
    'categories',
  ]);
  const said = await answer.innerText();
  // Expected from the ledger itself: every 飲食 expense this month.
  const month = new Date().toISOString().slice(0, 7);
  const all = (await fin(`/transactions?workspace=${ws}&limit=100`)).entries;
  const food = all.filter(
    (item) =>
      item.kind === 'expense' &&
      item.date.startsWith(month) &&
      /^飲食(\/|$)/.test(item.category)
  );
  const total = food.reduce((sum, item) => sum + Math.abs(item.amount), 0);
  assert(
    food.some((item) => item.payee === '全聯'),
    'the receipt counts'
  );
  const shown = (total / 100).toLocaleString('en-US', {
    minimumFractionDigits: 2,
  });
  assert.match(said, new RegExp(`TWD\\s${shown}`), said);
  assert.match(said, new RegExp(`支出 ${food.length} 筆`), said);
  assert.match(said, /上個月\sTWD/, said);
  assert.equal(
    (await fin(`/transactions?workspace=${ws}&limit=100`)).entries.length,
    all.length,
    'asking saves nothing'
  );
  // 看這些交易: 交易 opens with the answer's period, kind and category.
  await answer.getByRole('button', { name: '看這些交易' }).tap();
  await sheet.waitFor({ state: 'hidden' });
  const summary = page.locator('.fin-transactions .fin-summary');
  await summary
    .filter({ hasText: new RegExp(`^${food.length} 筆`) })
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  assert.equal(
    await page.locator('.fin-transactions tbody tr:not(.fin-group)').count(),
    food.length,
    await summary.innerText()
  );
  assert.equal(await page.getByLabel('分類篩選').inputValue(), '飲食');
  await page.getByRole('tab', { name: '總覽' }).first().tap();

  // Reduced motion: no slide-in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  assert.equal(
    await sheet.evaluate((el) => getComputedStyle(el).animationName),
    'none'
  );
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // 帳本 (/finance): its own name and icon, opens on 總覽, five-item tab bar.
  const app = await context.newPage();
  app.on('pageerror', (e) => errors.push(e.message));
  await app.goto(`${origin}/finance`);
  assert.equal(await app.title(), '帳本');
  const touchIcon = await app
    .locator('link[rel="apple-touch-icon"]')
    .getAttribute('href');
  assert.equal(touchIcon, '/finance-apple-touch-icon.png');
  const icon = await fetch(`${origin}${touchIcon}`);
  assert.equal(icon.headers.get('content-type'), 'image/png');
  const bar = app.getByRole('navigation', { name: '帳本' });
  await bar.waitFor();
  assert.deepEqual(await bar.getByRole('button').allTextContents(), [
    '總覽',
    '交易',
    '記一筆',
    '投資',
    '帳戶',
  ]);
  assert.equal(
    await app.getByRole('navigation', { name: '快速操作' }).count(),
    0,
    'no notes tab bar'
  );
  await app.locator('.fin-app[data-tab="overview"]').waitFor();
  // Pull-to-refresh reloads: the address must stay on /finance, not /app.
  assert.equal(new URL(app.url()).pathname, '/finance');
  await app.reload();
  await bar.waitFor();
  await app.locator('.fin-app[data-tab="overview"]').waitFor();
  assert.equal(await app.locator('.fin-fab').isVisible(), false);
  assert.equal(await app.locator('.fin-tabs').isVisible(), false);
  // 帳戶 lists the secondary tabs; 預算 keeps 帳戶 highlighted.
  await bar.getByRole('button', { name: '帳戶' }).tap();
  const strip = app.getByRole('tablist', { name: '理財分頁' });
  assert.deepEqual(
    (await strip.getByRole('tab').allInnerTexts()).filter(Boolean),
    ['預算', '目標', '帳單', '報表', '帳戶', '分類']
  );
  // AI 建議分類: a new payee goes to the model (names only, no amounts);
  // 捷運 is filled from its own history; nothing changes until 套用.
  for (const payee of ['台灣大車隊', '捷運'])
    await fin('/transactions', {
      workspace: ws,
      id: randomUUID(),
      kind: 'expense',
      accountId: wallet,
      amount: '321',
      date: '2026-12-01',
      payee,
    });
  await strip.getByRole('tab', { name: '分類' }).tap();
  const suggest = app.getByRole('region', { name: /未分類的交易/ });
  await suggest.getByRole('button', { name: /AI 建議分類/ }).tap();
  const suggestions = suggest.getByRole('list', { name: '分類建議' });
  await suggestions.waitFor();
  const suggestPrompt = prompts.at(-1);
  assert.match(suggestPrompt, /台灣大車隊/);
  assert.doesNotMatch(
    suggestPrompt,
    /捷運/,
    'a payee with history is not asked'
  );
  assert.doesNotMatch(suggestPrompt, /321/, 'no amounts reach the model');
  assert.equal(
    await suggest.getByLabel('台灣大車隊 的分類').inputValue(),
    '交通'
  );
  assert.equal(await suggest.getByLabel('捷運 的分類').inputValue(), '交通');
  assert.match(await suggestions.innerText(), /依過去紀錄/);
  assert.match(await suggestions.innerText(), /AI 建議/);
  await suggest.getByRole('button', { name: /^套用/ }).tap();
  await suggest.waitFor({ state: 'hidden' });
  const recategorized = (
    await fin(`/transactions?workspace=${ws}&limit=100`)
  ).entries
    .filter((item) => Math.abs(item.amount) === 32100)
    .map((item) => item.category);
  assert.deepEqual(recategorized, ['交通', '交通']);
  await strip.getByRole('tab', { name: '預算' }).tap();
  assert.equal(
    await bar
      .getByRole('button', { name: '帳戶' })
      .getAttribute('aria-pressed'),
    'true'
  );
  assert.match(
    app.url(),
    /\/finance\?workspace=personal&view=finance&tab=budgets$/
  );
  // 報表 moved to the 帳戶 strip; 投資 has the bar's slot.
  await strip.getByRole('tab', { name: '報表' }).tap();
  assert.match(app.url(), /tab=reports/);
  assert.equal(
    await bar
      .getByRole('button', { name: '帳戶' })
      .getAttribute('aria-pressed'),
    'true'
  );
  // 記一筆 from 投資 switches to 總覽 and opens the sheet.
  await bar.getByRole('button', { name: '投資' }).tap();
  assert.match(app.url(), /tab=investments/);
  // No investment account yet: the watchlist still shows.
  await app.getByRole('region', { name: '自選股' }).waitFor();
  await bar.getByRole('button', { name: '記一筆' }).tap();
  await app.locator('#fin-entry-sheet').waitFor({ state: 'visible' });
  assert.match(app.url(), /tab=overview/);
  // Switching workspace stays in finance; a relaunch reopens that workspace.
  await app.keyboard.press('Escape');
  const other = (
    await (
      await fetch(`${origin}/api/workspace/workspaces`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '家用帳' }),
      })
    ).json()
  ).workspace.id;
  await ledger(other);
  await app.evaluate(
    (id) => localStorage.setItem('finance-workspace', id),
    other
  );
  await app.goto(`${origin}/finance`);
  await app.locator('.fin-app[data-tab="overview"]').waitFor();
  assert.match(app.url(), new RegExp(`workspace=${other}`));
  assert.equal(await app.getByRole('navigation', { name: '帳本' }).count(), 1);
  // 帳本 lists only workspaces with 理財 on.
  const picker = async (page) =>
    page
      .getByRole('combobox', { name: '切換工作區' })
      .first()
      .locator('option')
      .allTextContents();
  assert.deepEqual(await picker(app), ['個人筆記', '家用帳']);
  // /app is the launcher; /note is an alias of /notes.
  await app.goto(`${origin}/app`);
  await app.getByRole('link', { name: '帳本' }).waitFor();
  assert.equal(
    await app.getByRole('link', { name: '筆記' }).getAttribute('href'),
    '/notes'
  );
  await app.goto(`${origin}/note`);
  await app.waitForURL((url) => url.pathname === '/notes');
  await app.getByRole('combobox', { name: '切換工作區' }).first().waitFor();
  // 筆記 lists every workspace, ledgers included.
  assert.deepEqual(await picker(app), ['個人筆記', 'Blog', '家用帳']);
  // Old 理財 links in /app move to 帳本.
  await app.goto(`${origin}/app?workspace=${other}&view=finance`);
  await app.waitForURL((url) => url.pathname === '/finance');
  // Notes keeps its own last workspace.
  assert.notEqual(
    await app.evaluate(() => localStorage.getItem('notes-workspace')),
    other
  );
  assert.deepEqual(errors, []);
  console.log(
    'chromium phone: ＋ sheet, keypad, recent categories, keyboard, save, Escape focus, 一句話記帳 and 拍收據 read in the background (待確認), 問帳本 (finance-only local model, names only, unsure card to keypad, confirm, receipt attached), reduced motion, 帳本 manifest, tab bar, separate workspace lists, /app launcher, /note alias, 帳戶 tabs and ＋ from any tab passed'
  );
} finally {
  await browser?.close();
  server?.kill();
  provider.close();
  await rm(root, { recursive: true, force: true });
}
