import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import zlib from 'node:zlib';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * Creates a valid ZIP archive buffer in memory.
 */
function createZipArchive(files) {
  const localChunks = [];
  const cdChunks = [];
  let offset = 0;

  for (const file of files) {
    const isDir = file.path.endsWith('/');
    const rawData = Buffer.isBuffer(file.content)
      ? file.content
      : Buffer.from(file.content || '', 'utf8');

    const method = isDir ? 0 : 8;
    const compressedData =
      method === 8 ? zlib.deflateRawSync(rawData) : rawData;

    const pathBuf = Buffer.from(file.path, 'utf8');
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(compressedData.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(pathBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const localOffset = offset;
    localChunks.push(localHeader, pathBuf, compressedData);
    offset += localHeader.length + pathBuf.length + compressedData.length;

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0, 8);
    cdHeader.writeUInt16LE(method, 10);
    cdHeader.writeUInt16LE(0, 12);
    cdHeader.writeUInt16LE(0, 14);
    cdHeader.writeUInt32LE(0, 16);
    cdHeader.writeUInt32LE(compressedData.length, 20);
    cdHeader.writeUInt32LE(rawData.length, 24);
    cdHeader.writeUInt16LE(pathBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE(0, 38);
    cdHeader.writeUInt32LE(localOffset, 42);

    cdChunks.push(cdHeader, pathBuf);
  }

  const cdOffset = offset;
  const cdData = Buffer.concat(cdChunks);
  const cdSize = cdData.length;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, cdData, eocd]);
}

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-notion-verify-'))
);

let server;
let browser;

try {
  const pages = path.join(root, 'pages');
  await mkdir(pages, { recursive: true });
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
  server.stdout.on('data', (c) => (logs += c));

  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw Error(`Server failed to start:\n${logs}`);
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

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium').split(',');

  // Construct mock Notion export zip
  const mockNotionZip = createZipArchive([
    {
      path: 'Project Overview 3a2c58f0b7df4b9e9b048d08cb504780.md',
      content:
        '# Project Overview\n\nWelcome! See [Tasks](Tasks%204f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b.csv) and ![Arch](diagram.png).',
    },
    {
      path: 'diagram.png',
      content: Buffer.from('mock-png-binary-data'),
    },
    {
      path: 'Tasks 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b.csv',
      content:
        'Name,Status,Priority\nDesign Architecture,Done,High\nBuild Engine,In Progress,P0\nWrite Verifications,Not Started,P1',
    },
    {
      path: 'Tasks 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b/Build Engine 11223344556677889900aabbccddeeff.md',
      content:
        '# Build Engine\nStatus: In Progress\n---\nEngine implementation details and notes.',
    },
  ]);

  for (const name of BROWSERS) {
    const engine = name === 'firefox' ? firefox : chromium;
    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.text().includes('error')) {
        console.log('BROWSER:', msg.text());
      }
    });

    // Open CMS
    await page.goto(`${origin}/app?workspace=blog`);

    // 1. Open Workspace menu and click Notion import
    const menuBtn = page.locator('summary[aria-label="工作區選項"]');
    await menuBtn.waitFor();
    await menuBtn.click();

    const importMenuItem = page.getByRole('menuitem', {
      name: /匯入 Notion 匯出 Zip/,
    });
    await importMenuItem.waitFor();
    await importMenuItem.click();

    // 2. Wait for NotionImportDialog to show up
    const dialog = page.getByRole('dialog', { name: /匯入 Notion 匯出檔/ });
    await dialog.waitFor();

    // 3. Upload Notion zip file
    const fileInput = dialog.getByLabel('選擇 Notion 匯出之 .zip 檔案');
    await fileInput.setInputFiles({
      name: 'notion-export.zip',
      mimeType: 'application/zip',
      buffer: mockNotionZip,
    });

    // 4. Verify Plan preview shows accurate stats
    await dialog.getByText('1 篇獨立頁面').waitFor();
    await dialog.getByText('1 個資料庫（共 3 列）').waitFor();
    await dialog.getByText('1 個附件檔案').waitFor();
    await dialog.getByText('Tasks — 3 列').waitFor();

    // 5. Click Apply
    const applyBtn = dialog.getByRole('button', { name: '確認匯入工作區' });
    await applyBtn.click();

    // 6. Verify Success state or log error alert
    try {
      await dialog
        .getByText('Notion 內容匯入成功！')
        .waitFor({ timeout: 5000 });
    } catch (err) {
      const alert = dialog.getByRole('alert');
      if (await alert.isVisible()) {
        const alertText = await alert.textContent();
        throw new Error(`Import failed with alert: ${alertText}`);
      }
      throw err;
    }
    assert.equal(errors.length, 0, `Page errors: ${errors.join(', ')}`);

    // Click Finish
    const finishBtn = dialog.getByRole('button', { name: '完成' });
    await finishBtn.click();

    // 7. Backend verification of imported pages
    const pagesList = (await api('pages')).posts;

    // Check all pages have published: false (privacy enforced!)
    for (const p of pagesList) {
      assert.equal(
        p.published,
        false,
        `Page ${p.title} must be private (published: false)`
      );
    }

    // Verify Overview page
    const overview = pagesList.find((p) => p.title === 'Project Overview');
    assert.ok(overview, 'Project Overview page must exist');
    assert.ok(
      overview.markdown.includes('(page:'),
      'Internal links must be remapped to (page:uuid)'
    );
    assert.ok(
      overview.markdown.includes('![Arch](/blog/_notion/diagram.png)'),
      'Image links must be remapped to CMS attachment path'
    );

    // Verify Tasks database page
    const tasksDb = pagesList.find((p) => p.title === 'Tasks');
    assert.ok(tasksDb, 'Tasks database must exist');
    assert.ok(
      tasksDb.frontmatter?.database || tasksDb.database,
      'Tasks must have database definition'
    );

    // Verify Row pages
    const rows = pagesList.filter(
      (p) => (p.parentId ?? p.frontmatter?.parentId) === tasksDb.id
    );
    assert.equal(rows.length, 3, 'Must have 3 row pages for Tasks database');

    const buildEngineRow = rows.find((p) => p.title === 'Build Engine');
    assert.ok(buildEngineRow, 'Build Engine row must exist');
    const statusVal =
      buildEngineRow.properties?.Status ??
      buildEngineRow.frontmatter?.properties?.Status;
    const priorityVal =
      buildEngineRow.properties?.Priority ??
      buildEngineRow.frontmatter?.properties?.Priority;
    assert.equal(statusVal, 'In Progress');
    assert.equal(priorityVal, 'P0');
    assert.equal(
      buildEngineRow.markdown.trim(),
      'Engine implementation details and notes.'
    );

    await browser.close();
    console.log(`✓ ${name}: Notion export zip import verified successfully.`);
  }

  console.log('All Notion importer verifications passed!');
} finally {
  if (browser) await browser.close();
  if (server) {
    server.kill();
    await delay(100);
  }
  await rm(root, { recursive: true, force: true });
}
