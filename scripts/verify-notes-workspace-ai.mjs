import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * A workspace's own AI model and instructions: set in its 一般 settings,
 * used by the chat in that workspace only, and cleared back to the
 * server's settings.
 */
const requests = [];
const gateway = createHttpServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    // The model list and other bodiless requests.
    if (!body) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: [] }));
      return;
    }
    const parsed = JSON.parse(body);
    const system = String(parsed.messages?.[0]?.content ?? '');
    const last = String(parsed.messages?.at(-1)?.content ?? '');
    requests.push({ model: parsed.model, system, last });
    const text = `收到 ${parsed.model}`;
    if (!parsed.stream) {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [{ message: { content: text }, finish_reason: 'stop' }],
        })
      );
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.write(
      `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: 'stop' }] })}\n\n`
    );
    res.end('data: [DONE]\n\n');
  });
});
await new Promise((r) => gateway.listen(0, '127.0.0.1', r));
const gatewayUrl = `http://127.0.0.1:${gateway.address().port}/v1/chat/completions`;
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-workspace-ai-'))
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
  const settings = await api('settings');
  await api('settings', {
    ...settings,
    enabled: true,
    endpoint: gatewayUrl,
    model: 'main-model',
    apiKey: 'test-key',
  });
  const workspaceRecord = async (id) =>
    (await api('workspaces')).workspaces.find((item) => item.id === id);
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const money = (await api('workspaces', { name: `Money ${name}` })).workspace
      .id;
    const page1 = (
      await api('page', {
        frontmatter: { title: `Budget ${name}`, workspaceId: money },
        markdown: 'Budget notes.\n',
      })
    ).post;
    const page2 = (
      await api('page', {
        frontmatter: { title: `Diary ${name}`, workspaceId: 'personal' },
        markdown: 'Diary.\n',
      })
    ).post;
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    const open = async (workspace, post) => {
      await page.goto(
        `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(post.path)}`
      );
      await page.locator('[data-yoopta-block-id]').first().waitFor();
    };
    const ask = async (question) => {
      const panel = page.locator('.cms-ai-drawer');
      // The panel stays open across pages.
      if (!(await panel.isVisible()))
        await page.getByRole('button', { name: '✦ AI', exact: true }).click();
      await panel.waitFor();
      const composer = panel.getByRole('textbox', { name: '詢問 AI' });
      await composer.fill(question);
      const before = requests.length;
      // Enter sends, even while a reopened chat is still loading.
      await composer.press('Enter');
      await until(() => requests.length > before, 'gateway request');
      return { panel, request: requests.at(-1) };
    };

    // 1. The workspace's 一般 page sets its model and instructions.
    await open(money, page1);
    await page.getByRole('button', { name: '設定', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const nav = dialog.getByRole('navigation', { name: '設定分類' });
    await nav.getByRole('button', { name: '一般', exact: true }).click();
    const model = dialog.getByLabel('此工作區的 AI 模型', { exact: true });
    await until(
      async () =>
        (await model.getAttribute('placeholder')) ===
        '跟隨伺服器（main-model）',
      'server model as placeholder'
    );
    await model.fill('money-model');
    await dialog
      .getByLabel('此工作區的 AI 指示', { exact: true })
      .fill('金額用新台幣');
    await dialog.getByRole('button', { name: '儲存 AI 設定' }).click();
    await dialog
      .getByRole('status')
      .filter({ hasText: '設定已儲存' })
      .waitFor();
    assert.deepEqual((await workspaceRecord(money)).ai, {
      model: 'money-model',
      instructions: '金額用新台幣',
    });
    await dialog.getByRole('button', { name: '關閉設定', exact: true }).click();

    // 2. The chat here uses them, after the server's own instructions.
    const asked = await ask('這個月花多少？');
    await asked.panel.getByText('收到 money-model').waitFor();
    assert.equal(asked.request.model, 'money-model');
    assert.match(asked.request.system, /此工作區的指示：\n金額用新台幣/);

    // 3. Another workspace keeps the server's model and instructions.
    await open('personal', page2);
    const plain = await ask('今天做了什麼？');
    await plain.panel.getByText('收到 main-model').waitFor();
    assert.equal(plain.request.model, 'main-model');
    assert.doesNotMatch(plain.request.system, /此工作區的指示/);

    // 4. 跟隨伺服器設定 clears them.
    await open(money, page1);
    await page.getByRole('button', { name: '設定', exact: true }).click();
    await nav.getByRole('button', { name: '一般', exact: true }).click();
    await dialog.getByRole('button', { name: '跟隨伺服器設定' }).click();
    await until(
      async () => !(await workspaceRecord(money)).ai,
      'AI settings cleared'
    );
    assert.equal(await model.inputValue(), '');

    // 4. A chat that loads slowly: Enter right away is kept, shown as
    // waiting, and sent once the chat is there (it used to do nothing).
    await page.route('**/api/workspace/chat?id=*', async (route) => {
      await delay(1500);
      await route.continue();
    });
    await open('personal', page2);
    const panel = page.locator('.cms-ai-drawer');
    if (!(await panel.isVisible()))
      await page.getByRole('button', { name: '✦ AI', exact: true }).click();
    const composer = panel.getByRole('textbox', { name: '詢問 AI' });
    await composer.fill('載入中送出');
    const before = requests.length;
    await composer.press('Enter');
    await panel
      .getByText('對話載入中，載入後會送出', { exact: true })
      .waitFor();
    await until(() => requests.length > before, 'queued message sent');
    assert.match(requests.at(-1).last, /載入中送出/);
    await panel
      .getByText('對話載入中，載入後會送出')
      .waitFor({ state: 'detached' });
    assert.equal(await composer.inputValue(), '');
    await page.unroute('**/api/workspace/chat?id=*');

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: workspace AI model and instructions saved, used by its chat only, and cleared passed.`
    );
  }
} finally {
  await browser?.close();
  server?.kill();
  gateway.close();
  await rm(root, { recursive: true, force: true });
}
