// Phone entry sheet (FIN-UX01): ＋ opens a keypad sheet; recent categories first; save closes it.
// Chromium only: phone emulation (isMobile, touch) is not available in Firefox.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-finance-entry-'))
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
  await page.goto(`${origin}/app?workspace=${ws}&view=finance`);
  const fab = page.getByRole('button', { name: '記一筆' });
  await fab.waitFor();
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

  // Reduced motion: no slide-in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fab.tap();
  await sheet.waitFor({ state: 'visible' });
  assert.equal(
    await sheet.evaluate((el) => getComputedStyle(el).animationName),
    'none'
  );
  assert.deepEqual(errors, []);
  console.log(
    'chromium phone: ＋ sheet, keypad, recent categories, keyboard, save, Escape focus, reduced motion passed'
  );
} finally {
  await browser?.close();
  server?.kill();
  await rm(root, { recursive: true, force: true });
}
