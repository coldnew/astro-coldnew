import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-unlinked-'))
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
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Unlinked ${name}` }))
      .workspace.id;
    const title = `牛肉湯筆記 ${name}`;
    const target = (
      await api('page', {
        frontmatter: { title, workspaceId: home },
        markdown: 'Target.\n',
      })
    ).post;
    const plain = (
      await api('page', {
        frontmatter: { title: `Plain ${name}`, workspaceId: home },
        markdown: `我昨天看了${title}，很好。\n`,
      })
    ).post;
    await api('page', {
      frontmatter: { title: `Linked ${name}`, workspaceId: home },
      markdown: `已連結 [${title}](page:${target.id})，也提到 ${title}。\n`,
    });
    await api('page', {
      frontmatter: { title: `Code ${name}`, workspaceId: home },
      markdown: `\`${title}\` 只在程式碼裡。\n`,
    });

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(target.path)}`
    );
    const panel = page.getByRole('region', { name: '反向連結' });
    const unlinked = panel.locator('details.cms-unlinked');
    await unlinked.getByText('1 個未連結的提及').click();
    await unlinked.getByText(`Plain ${name}`).waitFor();
    await unlinked
      .getByRole('button', { name: `在 Plain ${name} 中連結到此頁` })
      .click();
    const file = path.join(pages, plain.path);
    for (let i = 0; ; i++) {
      const raw = await readFile(file, 'utf8');
      if (raw.includes(`我昨天看了[${title}](page:${target.id})，很好。`))
        break;
      if (i > 80) throw Error(raw);
      await delay(100);
    }
    await unlinked.waitFor({ state: 'detached' });
    await panel.getByText('2 個反向連結').waitFor();

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: unlinked mentions skip linked pages and code, and one click links the exact text passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/unlinked-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
