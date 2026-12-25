import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createNotesHarness } from '../lib/notes-harness.mjs';

/**
 * Settings › 錯誤紀錄: a rejected upload and an error thrown in the app both
 * appear (newest first, with the request or page); details open; 清除 empties
 * the list. Temporary workspace.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-error-log-'))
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
  const rejected = await fetch(
    `${origin}/api/workspace/upload/file?postPath=x.mdx&name=a.exe`,
    { method: 'POST', body: 'x' }
  );
  assert.equal(rejected.status, 415);

  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1180, height: 820 },
  });
  await page.goto(`${origin}/app?workspace=blog`);
  await page
    .getByRole('button', { name: '設定', exact: true })
    .first()
    .waitFor();
  // An error in the app is sent to the server.
  await page.evaluate(() =>
    setTimeout(() => {
      throw new Error('驗證用的 App 錯誤');
    })
  );
  await page.waitForFunction(async () => {
    const r = await fetch('/api/workspace/error-log');
    return (await r.json()).entries.length === 2;
  });

  await page.getByRole('button', { name: '設定', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '錯誤紀錄' }).click();
  const list = dialog.getByRole('list', { name: '錯誤紀錄' });
  await list.waitFor();
  const items = list.getByRole('listitem');
  assert.equal(await items.count(), 2);
  assert.match(await items.nth(0).innerText(), /App[\s\S]*驗證用的 App 錯誤/);
  assert.match(await items.nth(1).innerText(), /伺服器[\s\S]*415[\s\S]*\.exe/);
  await items.nth(1).locator('summary').click();
  await items.nth(1).getByText('POST /api/cms/upload/file').waitFor();

  page.once('dialog', (confirm) => confirm.accept());
  await dialog.getByRole('button', { name: '清除' }).click();
  await dialog.getByText('沒有失敗紀錄。').waitFor();
  const after = await (await fetch(`${origin}/api/workspace/error-log`)).json();
  assert.deepEqual(after.entries, []);
  console.log(
    'Settings › 錯誤紀錄: a rejected upload and an app error listed newest first with details; 清除 empties it.'
  );
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
