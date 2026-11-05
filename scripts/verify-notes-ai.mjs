import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-browser-'));
let server, browser;
const requests = [];
let slow = false;
let canceled = false;
const provider = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  requests.push({ body: JSON.parse(raw), key: req.headers.authorization });
  if (slow) {
    res.on('close', () => {
      canceled = true;
    });
    await delay(1000);
  }
  if (!res.destroyed) {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [
          {
            message: { content: 'AI 建議草稿\n\n<Component run={danger()} />' },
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
  const source =
    'Original private note.\n\n<Callout type="note">Keep original component</Callout>\n';
  const initial = (
    await api('page', {
      path: 'ai.mdx',
      frontmatter: { title: 'AI fixture', workspaceId: 'personal' },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=ai.mdx')).post;
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  console.log('AI fixture ready');
  await page.goto(`${origin}/app?workspace=personal&path=ai.mdx`);
  await page.getByRole('button', { name: 'AI 助手', exact: true }).waitFor();
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  await page
    .getByRole('button', { name: '開啟伺服器設定', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'AI 助手' });
  await dialog.waitFor();
  await page.getByLabel('啟用 AI 助手', { exact: true }).check();
  await page
    .getByLabel('Chat Completions API 網址', { exact: true })
    .fill(`http://127.0.0.1:${provider.address().port}/v1/chat/completions`);
  await page.getByLabel('模型名稱', { exact: true }).fill('fake-model');
  await page.getByLabel('API 金鑰', { exact: true }).fill('private-test-key');
  await page.getByRole('button', { name: '儲存設定', exact: true }).click();
  await page.getByText('設定已儲存', { exact: true }).waitFor();
  console.log('AI settings saved');
  assert.equal((await api('settings')).apiKey, undefined);
  assert.equal(
    await page.getByLabel('API 金鑰', { exact: true }).inputValue(),
    ''
  );
  await page
    .getByRole('button', { name: '測試已儲存的連線', exact: true })
    .click();
  await page.getByText('連線成功，模型已回覆', { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await dialog.evaluate(
      (el) =>
        el.getBoundingClientRect().right <= innerWidth &&
        el.scrollWidth <= el.clientWidth
    )
  );
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({ path: 'agent-screenshots/ai-settings-mobile.png' });
  await page
    .getByRole('button', { name: '關閉伺服器設定', exact: true })
    .click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  await page.getByLabel('建議草稿', { exact: true }).waitFor();
  assert.equal(
    (await read()).revision,
    initial.revision,
    'generation must not save'
  );
  assert.equal(requests.at(-1).key, 'Bearer private-test-key');
  assert(requests.at(-1).body.messages[1].content.includes(source.trim()));
  await page.screenshot({ path: 'agent-screenshots/ai-draft-desktop.png' });
  await page.getByRole('button', { name: '加入筆記末尾', exact: true }).click();
  for (let i = 0; ; i++) {
    const note = await read();
    if (note.markdown.includes('AI 建議草稿')) {
      assert(note.markdown.startsWith(source));
      assert(note.markdown.includes('\\<Component'));
      break;
    }
    if (i > 100) throw new Error('AI draft not saved');
    await delay(100);
  }
  // Accepted drafts participate in native Yoopta undo/redo.
  await page.locator('[contenteditable="true"]').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  for (let i = 0; ; i++) {
    if ((await read()).markdown === source) break;
    if (i > 100) throw new Error('AI undo did not restore original source');
    await delay(100);
  }
  await page.keyboard.press('ControlOrMeta+Shift+z');
  for (let i = 0; ; i++) {
    if ((await read()).markdown.includes('AI 建議草稿')) break;
    if (i > 100) throw new Error('AI redo failed');
    await delay(100);
  }
  // A new edit invalidates a generated draft even after the request completed.
  await page.getByRole('button', { name: 'AI 助手', exact: true }).click();
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  await page.getByLabel('建議草稿', { exact: true }).waitFor();
  const editable = page.locator('[contenteditable="true"]').first();
  await editable.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' changed');
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('button')).some(
      (button) => button.textContent === '加入筆記末尾' && button.disabled
    )
  );
  slow = true;
  const beforeCancel = requests.length;
  await page.getByRole('button', { name: '產生草稿', exact: true }).click();
  for (let i = 0; requests.length === beforeCancel; i++) {
    if (i > 100) throw new Error('Request did not reach provider');
    await delay(10);
  }
  await page.getByRole('button', { name: '取消產生', exact: true }).click();
  await delay(1200);
  assert.equal(await page.getByLabel('建議草稿', { exact: true }).count(), 0);
  assert(canceled, 'cancel must disconnect upstream');
  // Cross-origin writes cannot change settings.
  const forbidden = await fetch(`${origin}/api/workspace/settings`, {
    method: 'POST',
    headers: {
      Origin: 'https://untrusted.example',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(forbidden.status, 403);
  assert.equal((await api('publication?path=ai.mdx')).publication, null);
  assert.deepEqual(errors, []);
  console.log(
    'AI browser: settings, redaction, model request, explicit apply, undo/redo, stale guard, cancel and mobile passed.'
  );
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page) {
      console.log((await page.locator('body').innerText()).slice(-6000));
      await page.screenshot({ path: 'agent-screenshots/ai-failure.png' });
    }
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  provider.closeAllConnections();
  await new Promise((resolve) => provider.close(resolve));
  await rm(root, { recursive: true, force: true });
}
