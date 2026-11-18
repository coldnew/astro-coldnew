import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ONE_BY_ONE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

let sawMultimodalImage = false;
const gateway = createHttpServer((req, res) => {
  if (req.url === '/v1/models' && req.method === 'GET') {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        data: [
          { id: 'vision-agent-model', owned_by: 'gateway' },
          { id: 'fast-tag-model', owned_by: 'gateway' },
        ],
      })
    );
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    const parsed = JSON.parse(body);
    const messages = parsed.messages ?? [];
    const last = messages.at(-1);
    if (
      parsed.stream === false &&
      typeof last?.content === 'string' &&
      last.content.includes('只回答 OK')
    ) {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
        })
      );
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    const sendSse = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

    const hasImagePart = messages.some(
      (m) =>
        Array.isArray(m.content) &&
        m.content.some(
          (p) =>
            p.type === 'image_url' &&
            typeof p.image_url?.url === 'string' &&
            p.image_url.url.startsWith('data:image/png;base64,')
        )
    );
    if (hasImagePart) {
      sawMultimodalImage = true;
      sendSse({
        choices: [{ delta: { content: '我已讀取這篇筆記與裡面的截圖，' } }],
      });
      sendSse({
        choices: [
          {
            delta: { content: '圖片是一張 1×1 的測試 PNG。' },
            finish_reason: 'stop',
          },
        ],
      });
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    const toolMsgs = messages.filter((m) => m.role === 'tool');
    if (toolMsgs.length === 0) {
      sendSse({
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_read',
                  function: {
                    name: 'read_note',
                    arguments: JSON.stringify({ id: 'note-with-image' }),
                  },
                },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
      });
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    sendSse({
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'call_img',
                function: {
                  name: 'read_note_images',
                  arguments: JSON.stringify({ id: 'note-with-image' }),
                },
              },
            ],
          },
          finish_reason: 'tool_calls',
        },
      ],
    });
    res.write('data: [DONE]\n\n');
    res.end();
  });
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

async function waitForReady(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const temp = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-agent-'));
const root = await realpath(temp);
let server;
let browser;

try {
  await new Promise((resolve) => gateway.listen(0, '127.0.0.1', resolve));
  const gwPort = gateway.address().port;
  const gwBaseUrl = `http://127.0.0.1:${gwPort}`;

  const blogDir = path.join(root, 'pages');
  await mkdir(path.join(blogDir, 'diagram-note'), {
    recursive: true,
  });
  await writeFile(
    path.join(blogDir, 'diagram-note', 'arch.png'),
    ONE_BY_ONE_PNG
  );
  await writeFile(
    path.join(blogDir, 'diagram-note.mdx'),
    [
      '---',
      'id: note-with-image',
      'title: 架構圖筆記',
      'workspaceId: personal',
      '---',
      '',
      '這是一篇包含圖片的筆記：',
      '',
      '![架構圖](diagram-note/arch.png)',
      '',
    ].join('\n')
  );

  const port = await freePort();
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
      stdio: 'ignore',
    }
  );
  const origin = `http://127.0.0.1:${port}`;
  await waitForReady(`${origin}/api/workspace/pages`);

  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(`${origin}/app?workspace=personal&path=diagram-note.mdx`);
  await page.getByRole('button', { name: 'AI 助手', exact: true }).waitFor();

  // 1. Open Settings and configure bare Gateway Base URL + one-click Save & Test.
  await page.getByRole('button', { name: '伺服器設定', exact: true }).click();
  await page.getByLabel('Chat Completions API 網址', { exact: true }).fill(gwBaseUrl);
  await page.getByRole('button', { name: /列出模型|重新整理/ }).click();
  await page.getByRole('button', { name: /vision-agent-model/ }).waitFor();
  await page.getByRole('button', { name: /vision-agent-model/ }).click();
  await page.getByPlaceholder('留空則與 Agent 主模型相同').fill('fast-tag-model');
  await page.getByRole('button', { name: '儲存並測試連線', exact: true }).click();
  await page.getByText(/連線成功，vision-agent-model 已就緒/).waitFor();
  await page.screenshot({ path: '/tmp/ai-settings-desktop.png' });
  await page.getByRole('button', { name: '關閉伺服器設定', exact: true }).click();

  // 2. Open the Notion-like Agent Drawer from the note header.
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  const drawer = page.locator('.cms-ai-drawer');
  await drawer.waitFor();
  await drawer.getByRole('button', { name: /架構圖筆記/ }).waitFor();

  // 3. Ask about the current note & image; verify streaming + multimodal image read.
  await drawer.getByRole('button', { name: '總結這篇筆記的重點（包含圖片內容）' }).click();
  await drawer.getByText(/我已讀取這篇筆記與裡面的截圖，圖片是一張 1×1 的測試 PNG。/).waitFor();
  assert.equal(sawMultimodalImage, true);
  await page.screenshot({ path: '/tmp/ai-drawer-desktop.png' });

  // 4. Verify mobile bottom-sheet drawer layout (390x844) with zero horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  assert.equal(overflow, false);
  await page.screenshot({ path: '/tmp/ai-drawer-mobile.png' });

  assert.deepEqual(pageErrors, []);
  console.log('verify-notes-ai-agent: gateway setup, SSE streaming, multimodal image read, and desktop/mobile Notion-like drawer passed.');
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  gateway.close();
  await rm(root, { recursive: true, force: true });
}
