import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-blocks-'))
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

  const workspace = (await api('workspaces', { name: 'Talk fixture' }))
    .workspace.id;
  const note = (
    await api('page', {
      frontmatter: { title: 'Talk buttons', workspaceId: workspace },
      markdown:
        '<LinkButtons leftLabel="Slides" leftHref="https://example.com/slides" rightLabel="Source" rightHref="https://github.com/coldnew/COSCUP2013_org-mode" />\n\n```eix\n[I] x11-apps/xlsclients\n    Installed versions: 1.1.4\n```\n',
    })
  ).post;
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(
    origin +
      '/app?workspace=' +
      workspace +
      '&path=' +
      encodeURIComponent(note.path)
  );
  await page.locator('.note-link-buttons').waitFor();
  assert.equal(await page.locator('.note-link-buttons a').count(), 2);
  await page.getByText('編輯按鈕連結', { exact: true }).click();
  await page.getByLabel('左側文字', { exact: true }).fill('Edited slides');
  await page.getByLabel('左側網址', { exact: true }).click();
  await page.waitForFunction(() =>
    document
      .querySelector('.note-link-buttons')
      ?.textContent.includes('Edited slides')
  );
  for (let i = 0; ; i++) {
    const saved = (await api('pages')).posts.find((p) => p.id === note.id);
    if (saved.markdown.includes('Edited slides')) break;
    if (i > 80) throw Error('No saved MDX');
    await delay(100);
  }
  assert((await page.locator('[data-code-kind="eix-package"]').count()) > 0);
  await page.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
  await page.locator('.note-link-buttons').waitFor();
  assert.equal(await page.locator('.note-link-buttons a').count(), 2);
  const token = page.locator('[data-code-kind="eix-package"]').first();
  const light = await token.evaluate((n) => getComputedStyle(n).color);
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  const dark = await token.evaluate((n) => getComputedStyle(n).color);
  assert.notEqual(light, dark);
  await page.evaluate(() => localStorage.setItem('notes-theme', 'dark'));
  await page.reload();
  assert(
    await page.locator('html').evaluate((n) => n.classList.contains('dark'))
  );
  assert.equal(
    await page
      .locator('body')
      .evaluate((n) => getComputedStyle(n).backgroundColor),
    'rgb(23, 27, 32)'
  );
  console.log(
    'Isolated Yoopta buttons edit/save and private-preview eix token themes OK'
  );
} finally {
  await browser?.close();
  server?.kill();
  await rm(root, { recursive: true, force: true });
}
