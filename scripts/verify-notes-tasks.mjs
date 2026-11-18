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
  await mkdtemp(path.join(os.tmpdir(), 'notes-tasks-'))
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
  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Tasks ${name}` })).workspace
      .id;
    const bodyA = `- [ ] 逾期事項 ${name} <Date value="${dayOf(-2)}" />\n- [ ] 今天事項 ${name} <Date value="${dayOf(0)}" />\n- [ ] 無日期 ${name}\n`;
    const a = (
      await api('page', {
        frontmatter: { title: `Page A ${name}`, workspaceId: home },
        markdown: bodyA,
      })
    ).post;
    const b = (
      await api('page', {
        frontmatter: { title: `Page B ${name}`, workspaceId: home },
        markdown: `- [ ] 明天事項 ${name} <Date value="${dayOf(1)}" />\n- [x] 已完成 ${name}\n`,
      })
    ).post;
    const fileA = path.join(pages, a.path);
    const fileB = path.join(pages, b.path);
    const body = async (file) =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/app?workspace=${home}`);
    await page.getByRole('button', { name: '待辦', exact: true }).click();
    const view = page.getByRole('region', { name: '待辦' });
    await view.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('view'), 'tasks');
    await view
      .getByRole('combobox', { name: '範圍' })
      .selectOption('workspace');
    const group = (label) =>
      view.getByRole('region', { name: label, exact: true });
    await group('逾期').getByText(`逾期事項 ${name}`).waitFor();
    await group('今天').getByText(`今天事項 ${name}`).waitFor();
    await group('接下來').getByText(`明天事項 ${name}`).waitFor();
    await group(`Page A ${name}`).getByText(`無日期 ${name}`).waitFor();
    assert.equal(await view.getByText(`已完成 ${name}`).count(), 0);

    // Checking a task edits only its line in the MDX.
    await view
      .getByRole('checkbox', { name: `完成：今天事項 ${name}` })
      .check();
    for (
      let i = 0;
      !(await body(fileA)).includes(`- [x] 今天事項 ${name}`);
      i++
    ) {
      if (i > 80) throw Error(await body(fileA));
      await delay(100);
    }
    assert.equal(
      await body(fileA),
      bodyA.replace(`- [ ] 今天事項`, `- [x] 今天事項`)
    );
    await group('今天').waitFor({ state: 'detached' });

    // Completed tasks on request.
    await view.getByRole('checkbox', { name: '顯示已完成' }).check();
    await group('已完成').getByText(`已完成 ${name}`).waitFor();
    await group('已完成').getByText(`今天事項 ${name}`).waitFor();

    // A task added on disk appears without reloading.
    const rawB = await readFile(fileB, 'utf8');
    await writeFile(fileB, `${rawB.trimEnd()}\n- [ ] 外部新增 ${name}\n`);
    await group(`Page B ${name}`).getByText(`外部新增 ${name}`).waitFor();

    // Reload keeps the view; a task's page opens at the task.
    await page.reload();
    await view.waitFor();
    await view
      .getByRole('combobox', { name: '範圍' })
      .selectOption('workspace');
    await group('逾期')
      .getByRole('button', { name: `Page A ${name}` })
      .click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `Page A ${name}`
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: tasks grouped by due date and page, checking edits one line, completed toggle, live disk updates, reload and opening the page passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/tasks-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
