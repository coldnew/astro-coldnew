import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

const browserName = process.env.TEST_BROWSER || 'chromium';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-browser-'));
let server, browser;
const requests = [];
let reply = 'AI 建議草稿\n\n<Component run={danger()} />';

const provider = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  requests.push({ body: JSON.parse(raw), key: req.headers.authorization });
  if (!res.destroyed) {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [
          {
            message: { content: reply },
            finish_reason: 'stop',
          },
        ],
      })
    );
  }
});
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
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
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const res = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(res.ok, await res.clone().text());
    return res.json();
  };
  const source = 'Original body.\n';
  const note = (
    await api('page', {
      path: 'annotations.mdx',
      frontmatter: {
        title: 'Annotations fixture',
        workspaceId: 'personal',
        custom: 'preserve',
      },
      markdown: source,
    })
  ).post;
  console.log('Fixture ready');
  const settings = await api('settings');
  await api('settings', {
    ...settings,
    enabled: true,
    endpoint: `http://127.0.0.1:${provider.address().port}/v1/chat/completions`,
    model: 'fake-model',
    apiKey: 'fixture-key',
  });
  browser = await { chromium, firefox }[browserName].launch();
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  await page.addInitScript(() =>
    Object.defineProperty(Crypto.prototype, 'randomUUID', {
      value: undefined,
      configurable: true,
    })
  );
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', async (r) => {
    if (r.url().endsWith('/ai/summary'))
      console.log('Summary response', r.status(), await r.text());
  });
  await page.goto(
    `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
  );
  await page.getByLabel('筆記標題', { exact: true }).waitFor();
  await page.getByRole('button', { name: '頁面設定', exact: true }).click();
  await page.getByText('個人批注與 AI 摘要', { exact: true }).click();
  await page.getByRole('button', { name: '新增批注', exact: true }).click();
  await page.getByLabel('批注 1', { exact: true }).fill('PRIVATE_SECRET');
  console.log('Annotation entered');
  const read = async () => (await api('page?path=annotations.mdx')).post;
  const until = async (predicate) => {
    for (let i = 0; i < 100; i++) {
      const current = await read();
      if (predicate(current)) return current;
      await delay(100);
    }
    throw Error('Save timed out');
  };
  await until((p) => p.frontmatter.annotations?.[0]?.text === 'PRIVATE_SECRET');
  assert.equal((await read()).frontmatter.annotations[0].export, false);
  reply = '這是 AI 摘要。';
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  try {
    await page.getByLabel('摘要提案', { exact: true }).waitFor();
  } catch (e) {
    console.log(await page.locator('.cms-page-notes').innerText());
    throw e;
  }
  console.log('Summary proposal ready');
  assert.equal((await read()).frontmatter.aiSummary, undefined);
  assert(!JSON.stringify(requests).includes('PRIVATE_SECRET'));
  assert(JSON.stringify(requests).includes('Original body.'));
  await page.getByRole('button', { name: '接受摘要', exact: true }).click();
  await until((p) => p.frontmatter.aiSummary === reply);
  assert.equal((await read()).markdown, source);
  await page.getByLabel('導出到靜態文章', { exact: true }).check();
  await until((p) => p.frontmatter.annotations?.[0]?.export === true);
  const preview = await fetch(`${origin}/preview?page=${note.id}`);
  const html = await preview.text();
  assert(preview.ok, html);
  assert(html.includes('PRIVATE_SECRET'));
  assert(!html.includes(reply));
  await page.getByLabel('導出到靜態文章', { exact: true }).uncheck();
  await until((p) => p.frontmatter.annotations?.[0]?.export === false);
  const privatePreview = await (
    await fetch(`${origin}/preview?page=${note.id}`)
  ).text();
  assert(!privatePreview.includes('PRIVATE_SECRET'));
  await page.reload();
  await page.getByRole('button', { name: '頁面設定', exact: true }).click();
  await page.getByText('個人批注與 AI 摘要', { exact: true }).click();
  assert.equal(
    await page.getByLabel('AI 摘要', { exact: true }).inputValue(),
    reply
  );
  assert.equal(
    await page.getByLabel('批注 1', { exact: true }).inputValue(),
    'PRIVATE_SECRET'
  );
  assert.equal((await read()).frontmatter.custom, 'preserve');
  if (process.env.SCREENSHOT_DIR) {
    await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(
        process.env.SCREENSHOT_DIR,
        `annotations-${browserName}.png`
      ),
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  assert.deepEqual(errors, []);
  console.log(
    `${browserName}: annotations privacy, saved summary acceptance, preview and mobile passed`
  );
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  provider.closeAllConnections();
  await new Promise((r) => provider.close(r));
  await rm(root, { recursive: true, force: true });
}
