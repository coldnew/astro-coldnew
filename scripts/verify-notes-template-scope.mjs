import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * Templates per workspace: a feature pack's templates are added from the
 * workspace's 功能 settings, the 從範本開始 picker offers only this
 * workspace's templates (plus shared ones), and a feature template stays
 * out of workspaces where its feature is off.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-template-scope-'))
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
  const until = async (check, label) => {
    for (let i = 0; ; i++) {
      if (await check()) return;
      if (i > 50) throw new Error(`timed out: ${label}`);
      await delay(100);
    }
  };
  const listPages = async () =>
    (await api('pages?markdown=0')).posts.filter((p) => !p.deletedAt);
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const FINANCE = [
    '每月財務回顧',
    '個股研究',
    '投資決策紀錄',
    '年度財務回顧',
    '投資組合再平衡',
    '大額支出評估',
  ];
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const money = (await api('workspaces', { name: `Money ${name}` })).workspace
      .id;
    const other = (await api('workspaces', { name: `Other ${name}` })).workspace
      .id;
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(`${origin}/app?workspace=${money}`);
    await page.locator('.cms-topbar').waitFor();

    // 1. 功能: the finance templates wait for the feature, then come in once.
    await page.getByRole('button', { name: '設定', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const nav = dialog.getByRole('navigation', { name: '設定分類' });
    await nav.getByRole('button', { name: '功能', exact: true }).click();
    const add = dialog
      .getByRole('button', { name: /個範本|已全部加入/ })
      .last();
    await dialog.getByText('先開啟「理財」').waitFor();
    assert.equal(await add.isDisabled(), true);
    // A slow save (as on CI): 加入 waits for the feature to be saved
    // instead of asking the server before it is on.
    const slowSave = async (route) => {
      await delay(1500);
      await route.continue();
    };
    await page.route('**/api/workspace/workspaces/settings', slowSave);
    await dialog.getByRole('checkbox', { name: /^理財/ }).check();
    const addSix = dialog.getByRole('button', { name: '加入 6 個範本' });
    assert.equal(await addSix.isDisabled(), true, 'disabled while saving');
    await addSix.click();
    await page.unroute('**/api/workspace/workspaces/settings', slowSave);
    await dialog
      .getByRole('status')
      .filter({ hasText: `已加入範本：${FINANCE.join('、')}` })
      .waitFor();
    await dialog.getByRole('button', { name: '已全部加入' }).waitFor();
    const added = (await listPages()).filter(
      (p) =>
        p.workspaceId === money && p.frontmatter.templateFeature === 'finance'
    );
    assert.deepEqual(
      added.map((p) => p.frontmatter.title).sort(),
      [...FINANCE].sort()
    );
    await dialog.getByRole('button', { name: '關閉設定', exact: true }).click();

    // 2. A new page here can start from them; the title gets this month.
    await page.locator('.cms-tree-page', { hasText: '每月財務回顧' }).waitFor();
    await page.getByRole('button', { name: '新增筆記', exact: true }).click();
    const picker = page.getByRole('group', { name: '從範本開始' });
    for (const title of FINANCE)
      await picker.getByRole('button', { name: new RegExp(title) }).waitFor();
    await picker.getByRole('button', { name: /每月財務回顧/ }).click();
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    await until(
      async () => (await title.inputValue()) === `財務回顧 ${month}`,
      'title from templateTitle'
    );
    await page
      .locator('[data-yoopta-block-id]')
      .filter({ hasText: '本月檢討' })
      .first()
      .waitFor();
    // Block settings were filled too: the review keeps its own month.
    await page.getByText(`預算 · ${month} · TWD（私人）`).waitFor();
    await page
      .getByText(`淨資產 · 到 ${month} 的 12 個月 · TWD（私人）`)
      .waitFor();
    // The annual review fills {year}, in its title and its net worth range.
    const year = String(now.getFullYear());
    await page.locator('summary[aria-label="從範本新增"]').click();
    await page
      .getByRole('menu', { name: '範本' })
      .getByRole('menuitem', { name: /年度財務回顧/ })
      .click();
    await until(
      async () => (await title.inputValue()) === `年度財務回顧 ${year}`,
      'title from {year}'
    );
    await page
      .getByText(`淨資產 · 到 ${year}-12 的 12 個月 · TWD（私人）`)
      .waitFor();
    assert.equal(
      await page.locator('.yoopta-editor .cms-error[role="alert"]').count(),
      0
    );

    // 3. Another workspace does not see them.
    await page.goto(`${origin}/app?workspace=${other}`);
    await page.locator('.cms-topbar').waitFor();
    await page.getByRole('button', { name: '新增筆記', exact: true }).click();
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    await delay(500);
    assert.equal(await picker.count(), 0, 'no templates in Other');

    // 4. Sharing one template with Other: still hidden until Other has
    // the finance feature, then only the shared one is offered.
    const research = added.find((p) => p.frontmatter.title === '個股研究');
    await page.goto(
      `${origin}/app?workspace=${money}&path=${encodeURIComponent(research.path)}`
    );
    await page.getByText('這是範本。').waitFor();
    const settings = page.getByRole('dialog', { name: '頁面設定' });
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await settings.getByText('範本可用於：只有此工作區').click();
    const scope = settings.getByRole('group', { name: '範本可用於的工作區' });
    await scope.getByText('（未開啟理財）').first().waitFor();
    await scope
      .getByRole('checkbox', { name: new RegExp(`Other ${name}`) })
      .check();
    await settings.getByText(`範本可用於：此工作區與 Other ${name}`).waitFor();
    await until(async () => {
      const saved = (await listPages()).find((p) => p.id === research.id);
      return saved?.frontmatter.templateWorkspaces?.includes(other);
    }, 'templateWorkspaces saved');
    await page.keyboard.press('Escape');

    await page.goto(`${origin}/app?workspace=${other}`);
    await page.locator('.cms-topbar').waitFor();
    await page.getByRole('button', { name: '新增筆記', exact: true }).click();
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    await delay(500);
    assert.equal(await picker.count(), 0, 'feature off in Other');
    await api('workspaces/settings', { id: other, features: ['finance'] });
    await page.goto(`${origin}/app?workspace=${other}`);
    await page.locator('.cms-topbar').waitFor();
    await page.getByRole('button', { name: '新增筆記', exact: true }).click();
    await picker.waitFor();
    assert.deepEqual(
      (await picker.getByRole('button').allInnerTexts()).map((t) =>
        t.replace(/\s+/g, '')
      ),
      ['🔍個股研究']
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: finance templates added from 功能 once, picker scoped to the workspace, shared template hidden until the feature is on passed.`
    );
  }
} finally {
  await browser?.close();
  server?.kill();
  await rm(root, { recursive: true, force: true });
}
