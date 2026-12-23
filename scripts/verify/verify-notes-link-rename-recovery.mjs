import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

/** Who is viewing a page: in memory only, never a write to notes. */
const isPresence = (request) =>
  new URL(request.url()).pathname === '/api/workspace/presence';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-link-rename-'))
);
const pages = path.join(root, 'pages');
const locked = new Set();
let server, browser;
const stop = async () => {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = new Promise((resolve) => server.once('exit', resolve));
  process.kill(-server.pid, 'SIGTERM');
  await exited;
};
try {
  await mkdir(pages);
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const start = async () => {
    server = spawn(
      'rtk',
      ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
      {
        env: {
          ...process.env,
          WORKSPACE_DIR: root,
          PUBLICATION_DIR: path.join(root, 'publications'),
          NOTES_HOST: '127.0.0.1',
          NOTES_PORT: String(port),
          NOTES_FINANCE_AUTOSYNC: '0',
        },
        stdio: 'pipe',
        detached: true,
      }
    );
    let logs = '',
      stdout = '';
    server.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    server.stderr.on('data', (chunk) => {
      logs += chunk;
    });
    for (let i = 0; ; i++) {
      try {
        if (
          stdout.includes(`Notes server: ${origin} (workspace: ${pages}`) &&
          (await fetch(`${origin}/api/workspace/pages`)).ok
        )
          return;
      } catch {}
      if (i > 160 || server.exitCode !== null)
        throw new Error(logs || 'Server did not start');
      await delay(100);
    }
  };
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const payload = await response.json();
    assert(response.ok, JSON.stringify(payload));
    return payload;
  };
  await start();
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name();
    const create = async (title, markdown) =>
      (
        await api('page', {
          frontmatter: {
            title,
            workspaceId: 'personal',
            custom: { future: null },
          },
          markdown,
        })
      ).post;
    const main = await create(`Old ${name}`, 'Main unchanged body.\n');
    const original = `[Old ${name}](page:${main.id}) and [custom](page:${main.id})\n\n<Unknown value="中文🙂" />\n`;
    const first = await create(`First ${name}`, original);
    const second = await create(`Second ${name}`, original);
    const fault = path.join(pages, `z-locked-${name}`);
    await mkdir(fault);
    const firstPath = `a-first-${name}.mdx`,
      secondPath = `z-locked-${name}/second.mdx`;
    await rename(path.join(pages, first.path), path.join(pages, firstPath));
    await rename(path.join(pages, second.path), path.join(pages, secondPath));
    const secondBefore = await readFile(path.join(pages, secondPath), 'utf8');
    await chmod(fault, 0o500);
    locked.add(fault);
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [],
      writes = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (request.method() === 'POST' && !isPresence(request))
        writes.push(request.url());
    });
    page.on('dialog', (dialog) => void dialog.accept());
    const url = `${origin}/app?workspace=personal&path=${encodeURIComponent(main.path)}`;
    await page.goto(url);
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    await title.waitFor();
    await page.waitForFunction(
      (value) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === value,
      `Old ${name}`
    );
    const response = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/workspace/save') &&
        response.request().method() === 'POST'
    );
    await title.fill(`New ${name}`);
    assert.equal(
      (await response).status(),
      200,
      'primary acknowledgement survives secondary failure'
    );
    const panel = page.getByRole('complementary', {
      name: '待核對的連結文字更新',
    });
    await panel.waitFor();
    await panel.locator('summary').click();
    await panel.getByText('次寫入）', { exact: false }).waitFor();
    assert.match(await panel.textContent(), /已確認 2／已準備 3/);
    assert.match(await panel.textContent(), /目前符合寫入前版本/);
    const mainSaved = (await api(`page?id=${main.id}`)).post;
    const firstSaved = (await api(`page?id=${first.id}`)).post;
    assert.equal(mainSaved.frontmatter.title, `New ${name}`);
    assert.equal(
      firstSaved.markdown,
      original.replace(`[Old ${name}]`, `[New ${name}]`)
    );
    assert.equal(
      await readFile(path.join(pages, secondPath), 'utf8'),
      secondBefore
    );
    const before = await Promise.all(
      [mainSaved.path, firstSaved.path, secondPath].map((file) =>
        readFile(path.join(pages, file), 'utf8')
      )
    );
    await stop();
    await start();
    writes.length = 0;
    await page.reload();
    await panel.waitFor();
    await panel.locator('summary').click();
    assert.match(await panel.textContent(), /已確認 2／已準備 3/);
    await page.setViewportSize({ width: 390, height: 844 });
    const control = panel.getByRole('button', {
      name: '已核對，停止追蹤連結更新',
    });
    await control.scrollIntoViewIfNeeded();
    assert((await control.boundingBox()).height >= 44);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/link-rename-recovery-${name}-390.png`,
    });
    assert.equal(
      writes.length,
      0,
      'restart/read must not replay source writes'
    );
    await chmod(fault, 0o700);
    locked.delete(fault);
    await control.focus();
    await page.keyboard.press('Enter');
    await panel.waitFor({ state: 'hidden' });
    assert.deepEqual(
      writes.map((url) => new URL(url).pathname),
      ['/api/workspace/link-renames/review']
    );
    assert.deepEqual(
      await Promise.all(
        [mainSaved.path, firstSaved.path, secondPath].map((file) =>
          readFile(path.join(pages, file), 'utf8')
        )
      ),
      before
    );
    assert.deepEqual((await api('link-renames?workspace=personal')).items, []);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: real secondary EACCES, primary acknowledgement, original scope, restart without replay, 390px and explicit review without source changes passed.`
    );
  }
} finally {
  await browser?.close();
  await stop();
  for (const directory of locked) await chmod(directory, 0o700);
  await rm(root, { recursive: true, force: true });
}
