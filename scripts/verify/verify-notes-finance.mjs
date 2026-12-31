import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { chromium, firefox } from 'playwright';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-browser-'))
);
let server, browser;
try {
  await mkdir(path.join(root, 'pages'));
  const finder = createServer();
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;
  const bootstrap = path.join(root, 'bootstrap.mjs');
  await writeFile(
    bootstrap,
    `const native=globalThis.fetch;globalThis.fetch=(input,options)=>String(input)==='https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL'?Promise.resolve(Response.json([{Code:'2330',Name:'台積電',Date:'1151105',ClosingPrice:'1000.50'}])):String(input)==='https://api.tiingo.com/tiingo/daily/vt/prices'||String(input)==='https://api.tiingo.com/tiingo/daily/spy/prices'?Promise.resolve(Response.json([{date:'2026-11-05T00:00:00.000Z',close:120.5}])):String(input)==='https://api.tiingo.com/tiingo/daily/vt'?Promise.resolve(Response.json({name:'Vanguard Total World Stock ETF'})):native(input,options);await import(${JSON.stringify(pathToFileURL(path.resolve('scripts/notes-server.ts')).href)});`
  );
  server = spawn(process.execPath, ['--import', 'tsx', bootstrap], {
    env: {
      ...process.env,
      WORKSPACE_DIR: root,
      PUBLICATION_DIR: path.join(root, 'publications'),
      NOTES_HOST: '127.0.0.1',
      NOTES_PORT: String(port),
      // The key comes from 設定 → 行情 below, not the environment.
      TIINGO_API_KEY: '',
    },
    stdio: 'pipe',
  });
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
    const res = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await res.json();
    assert(res.ok, JSON.stringify(data));
    return data;
  };
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const workspace = (
      await api('workspaces', { name: `Finance ${engine.name()}` })
    ).workspace.id;
    await api('workspaces/settings', { id: workspace, features: ['finance'] });
    const file = `finance-${engine.name()}.mdx`;
    const source =
      '## Monthly notes\n\nBefore **bold**.\n\n<FinanceView month="2026-11" currency="TWD" />\n\nAfter.\n';
    const note = (
      await api('page', {
        path: file,
        frontmatter: { title: 'Monthly finance notes', workspaceId: workspace },
        markdown: source,
      })
    ).post;
    const read = async () => (await api(`page?path=${file}`)).post;
    const finance = async () => api(`finance?path=${file}&month=2026-11`);
    const saved = async (predicate) => {
      for (let i = 0; ; i++) {
        const data = await finance();
        if (predicate(data)) return data;
        if (i > 120) throw Error('Finance save timeout');
        await delay(100);
      }
    };
    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      acceptDownloads: true,
    });
    // Playwright's Firefox driver loses frame tracking when the notes service
    // worker serves a later /app navigation (crash in frames.js or a page that
    // stops answering), so Firefox runs as a browser without that API. The
    // worker is covered by verify-notes-pwa/offline-*.
    if (engine.name() === 'firefox')
      await page.addInitScript(() => {
        delete Navigator.prototype.serviceWorker;
      });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/app?workspace=${workspace}&path=${file}`);
    const panel = page.getByRole('region', {
      name: '筆記財務資料',
      exact: true,
    });
    await panel
      .getByText('這個月份尚無紀錄。可先建立帳戶，再記下第一筆收支。', {
        exact: true,
      })
      .waitFor();
    assert.equal((await read()).revision, note.revision);
    for (const name of ['現金', '銀行']) {
      if (!(await panel.getByLabel('帳戶名稱', { exact: true }).isVisible()))
        await panel
          .locator('summary')
          .filter({ hasText: '帳戶與期初餘額' })
          .click();
      await panel.getByLabel('帳戶名稱', { exact: true }).fill(name);
      await panel.getByLabel('期初餘額', { exact: true }).fill('1000');
      await panel
        .getByRole('button', { name: '建立帳戶', exact: true })
        .click();
      await saved((data) => data.accounts.some((a) => a.name === name));
      await panel
        .locator('.finance-account-list li')
        .filter({ hasText: name })
        .waitFor({ state: 'attached' });
      await panel.getByText('帳戶已建立', { exact: true }).waitFor();
    }
    await panel
      .locator('summary')
      .filter({ hasText: '＋ 記一筆收支／轉帳' })
      .click();
    await panel.getByLabel('日期', { exact: true }).fill('2026-11-06');
    await panel.getByLabel('金額', { exact: true }).fill('12.34');
    await panel.getByLabel('分類', { exact: true }).fill('飲食');
    await panel.getByLabel('對象', { exact: true }).fill('Coffee shop');
    await panel
      .getByLabel('說明', { exact: true })
      .fill('Discussion linked to this note.');
    await panel.getByRole('button', { name: '儲存紀錄', exact: true }).click();
    const expenseData = await saved((data) =>
      data.entries.some((e) => e.payee === 'Coffee shop')
    );
    assert.equal(expenseData.totals[0].amount, -1234);
    assert.equal(expenseData.entries[0].pageId, note.id);
    assert.equal(
      (await read()).revision,
      note.revision,
      'Ledger writes must not modify MDX'
    );
    const row = panel.getByRole('row').filter({ hasText: 'Coffee shop' });
    await row.waitFor();
    assert(
      await panel
        .getByRole('region', { name: '支出分類圖' })
        .getByText('飲食', { exact: true })
        .isVisible()
    );
    await row.getByRole('button', { name: '刪除', exact: true }).click();
    await saved(
      (data) => data.entries[0].deleted === 1 && data.totals.length === 0
    );
    await panel.getByLabel('包含已刪除', { exact: true }).check();
    await row.getByRole('button', { name: '還原', exact: true }).click();
    await saved((data) => data.entries[0].deleted === 0);
    if (!(await panel.getByLabel('類型', { exact: true }).isVisible()))
      await panel
        .locator('summary')
        .filter({ hasText: '＋ 記一筆收支／轉帳' })
        .click();
    await panel.getByLabel('類型', { exact: true }).selectOption('transfer');
    const from = expenseData.accounts[0],
      to = expenseData.accounts[1];
    await panel.getByLabel('轉出帳戶', { exact: true }).selectOption(from.id);
    await panel.getByLabel('轉入帳戶', { exact: true }).selectOption(to.id);
    await panel.getByLabel('金額', { exact: true }).fill('200');
    await panel.getByRole('button', { name: '儲存紀錄', exact: true }).click();
    const transferred = await saved((data) =>
      data.entries.some((e) => e.kind === 'transfer')
    );
    assert.equal(
      transferred.totals.length,
      1,
      'Transfer does not inflate income or expense'
    );
    assert.equal(
      transferred.entries
        .find((e) => e.kind === 'transfer')
        .postings.reduce((n, p) => n + p.amount, 0),
      0
    );
    // 設定 → 行情: the Tiingo key is saved on the server, never shown.
    // Each browser starts without a key (the server is shared).
    await fetch(`${origin}/api/workspace/market/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clearTiingoKey: true }),
    });
    await page
      .getByRole('button', { name: '設定', exact: true })
      .first()
      .click();
    const settings = page.getByRole('dialog');
    await settings.getByRole('button', { name: '行情', exact: true }).click();
    await settings.getByRole('heading', { name: '行情' }).waitFor();
    await settings.getByText('尚未設定：美股不會更新').waitFor();
    await settings.getByLabel('Tiingo API 金鑰').fill('test-key-123456');
    await settings.getByRole('button', { name: '儲存金鑰' }).click();
    await settings.getByText('已設定（存在這台伺服器）').waitFor();
    assert.equal(
      await settings.getByLabel('更換 Tiingo API 金鑰').inputValue(),
      ''
    );
    await settings.getByRole('button', { name: '測試連線' }).click();
    await settings
      .getByRole('status')
      .filter({ hasText: '連線成功：已取得 SPY 2026-11-05 收盤價' })
      .waitFor();
    assert.equal(
      await settings.getByLabel('每日自動同步收盤價').isChecked(),
      true
    );
    const stored = JSON.parse(
      await readFile(path.join(root, 'market-settings.json'), 'utf8')
    );
    assert.equal(stored.tiingoApiKey, 'test-key-123456');
    assert.equal(
      (await stat(path.join(root, 'market-settings.json'))).mode & 0o777,
      0o600
    );
    await settings
      .getByRole('button', { name: '關閉設定', exact: true })
      .click();
    await panel.locator('summary').filter({ hasText: '股票觀察清單' }).click();
    await panel.getByLabel('台股或美股代號', { exact: true }).fill('2330');
    await panel
      .getByRole('button', { name: '加入觀察清單', exact: true })
      .click();
    await saved((data) => data.watchlist.length === 1);
    // A US ticker joins the same list and syncs from Tiingo in USD.
    await panel.getByLabel('台股或美股代號', { exact: true }).fill('vt');
    await panel
      .getByRole('button', { name: '加入觀察清單', exact: true })
      .click();
    await saved((data) => data.watchlist.length === 2);
    await panel
      .getByRole('button', { name: '同步盤後行情', exact: true })
      .click();
    await saved(
      (data) =>
        data.watchlist.find((s) => s.symbol === '2330')?.priceMinor ===
          100050 &&
        data.watchlist.find((s) => s.symbol === 'VT')?.priceMinor === 12050
    );
    await panel
      .getByText(/交易日：2026-11-05/)
      .first()
      .waitFor();
    const us = panel.locator('.finance-quotes li').filter({ hasText: 'VT' });
    await us.getByText('Vanguard Total World Stock ETF').waitFor();
    await us.getByText(/US\$120\.50|USD\s120\.50/).waitFor();
    await us.getByText(/來源 Tiingo/).waitFor();
    await panel.getByRole('button', { name: '移除 VT', exact: true }).click();
    await saved((data) => data.watchlist.length === 1);
    await panel.getByRole('button', { name: '移除 2330', exact: true }).click();
    await saved((data) => data.watchlist.length === 0);
    await panel.getByLabel('台股或美股代號', { exact: true }).fill('2330');
    await panel
      .getByRole('button', { name: '加入觀察清單', exact: true })
      .click();
    await saved(
      (data) =>
        data.watchlist.length === 1 && data.watchlist[0].priceMinor === 100050
    );
    const sourcePath = path.join(root, 'finance/ledger.json');
    const sourceBefore = await readFile(sourcePath, 'utf8');
    await rm(sourcePath);
    // The panel's own post-save reload may already notice the missing source;
    // otherwise an explicit action must.
    const trigger = panel.getByRole('button', {
      name: engine.name() === 'firefox' ? '匯出此工作區財務 JSON' : '重新載入',
      exact: true,
    });
    const missing = panel
      .getByRole('alert')
      .filter({ hasText: 'ledger.json 遺失' });
    // A click while the post-save reload still runs can be ignored (CI, once):
    // try again until the alert shows.
    for (let tries = 0; !(await missing.isVisible()) && tries < 15; tries++) {
      if (await trigger.isVisible()) await trigger.click().catch(() => {});
      await missing.waitFor({ timeout: 2000 }).catch(() => {});
    }
    await missing.waitFor();
    assert.equal(
      await panel.getByRole('row').count(),
      0,
      'Missing source cannot display previous ledger as current data'
    );
    assert.equal(
      await panel
        .getByRole('button', { name: '儲存紀錄', exact: true })
        .count(),
      0
    );
    await writeFile(sourcePath, sourceBefore);
    await panel.getByRole('button', { name: '重新載入', exact: true }).click();
    await panel.getByRole('row').filter({ hasText: 'Coffee shop' }).waitFor();
    assert.equal(
      (await read()).markdown,
      source,
      'Source recovery does not rewrite MDX'
    );
    const downloadPromise = page.waitForEvent('download');
    await panel
      .getByRole('button', { name: '匯出此工作區財務 JSON', exact: true })
      .click();
    const download = await downloadPromise;
    const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(exported.transactions.length, 2);
    assert.equal(exported.workspace, workspace);
    await panel.getByLabel('財務月份', { exact: true }).fill('2026-10');
    for (let i = 0; ; i++) {
      if ((await read()).markdown.includes('2026-10')) break;
      if (i > 100) throw Error('View save timeout');
      await delay(100);
    }
    assert.equal((await read()).markdown, source.replace('2026-11', '2026-10'));
    await page.locator('[data-element-type="paragraph"]').first().click();
    await page.keyboard.press('ControlOrMeta+z');
    for (let i = 0; ; i++) {
      if ((await read()).markdown === source) break;
      if (i > 100) throw Error('View undo timeout');
      await delay(100);
    }
    assert.equal(
      (await finance()).entries.length,
      2,
      'Editor undo must not undo ledger transactions'
    );
    await page.reload();
    await panel
      .getByRole('row')
      .filter({ hasText: 'Discussion linked' })
      .first()
      .waitFor();
    for (const width of [1440, 1200, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await panel.scrollIntoViewIfNeeded();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        ),
        `${engine.name()} ${width} overflow`
      );
      if (
        width === 390 &&
        !(await panel.getByLabel('金額', { exact: true }).isVisible())
      )
        await panel
          .locator('summary')
          .filter({ hasText: '＋ 記一筆收支／轉帳' })
          .click();
      const controls = await panel
        .locator(
          'input:visible,select:visible,textarea:visible,button:visible:not(.finance-table-scroll button)'
        )
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, right: r.right };
          })
        );
      assert(
        controls.every((r) => r.left >= 0 && r.right <= width),
        `${width}: controls overflow`
      );
      await mkdir('agent-screenshots', { recursive: true });
      await page.screenshot({
        path: `agent-screenshots/finance-${engine.name()}-${width}.png`,
      });
    }
    const preview = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    await preview
      .getByRole('region', { name: '支出分類圖' })
      .getByText('飲食', { exact: true })
      .waitFor();
    assert(
      await preview.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    assert.equal(
      await preview
        .getByRole('button', { name: '儲存紀錄', exact: true })
        .count(),
      0
    );
    await preview.screenshot({
      path: `agent-screenshots/finance-${engine.name()}-preview.png`,
    });
    const slashPath = `finance-slash-${engine.name()}.mdx`;
    await api('page', {
      path: slashPath,
      frontmatter: { title: 'Finance slash insertion', workspaceId: workspace },
      markdown: '\n',
    });
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(`${origin}/app?workspace=${workspace}&path=${slashPath}`);
    await page.locator('[data-element-type="paragraph"]').last().waitFor();
    await delay(200);
    await page.locator('[data-element-type="paragraph"]').last().click();
    await page.keyboard.type('/finance', { delay: 60 });
    await page.locator('.cms-slash-menu').waitFor();
    await page
      .locator('.cms-slash-list button')
      .filter({ hasText: '財務資料' })
      .click();
    await page.locator('[data-knowledge="finance"]').waitFor();
    for (let i = 0; ; i++) {
      const next = (await api(`page?path=${slashPath}`)).post;
      if (next.markdown.includes('<FinanceView')) break;
      if (i > 100) throw Error('/finance insertion not saved');
      await delay(100);
    }
    assert.equal(
      (await finance()).entries.length,
      2,
      'Adding another view must reuse workspace data'
    );
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: account/expense/transfer, linked note, delete/restore, export, MDX-only undo, Tiingo key in 設定 → 行情, mocked Taiwan and US daily quotes, reload, read-only preview and four RWD widths passed.`
    );
    await browser.close();
    browser = null;
  }
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page) {
      await mkdir('agent-screenshots', { recursive: true });
      await page.screenshot({
        path: 'agent-screenshots/finance-failure.png',
        fullPage: true,
      });
      await writeFile(
        'agent-screenshots/finance-failure.html',
        await page.content()
      );
    }
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
