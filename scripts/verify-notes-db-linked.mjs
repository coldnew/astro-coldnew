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
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-linked-'))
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
    const db = (
      await api('database', { workspaceId: 'blog', title: `Books ${name}` })
    ).post;
    await api('database/schema', {
      id: db.id,
      action: {
        type: 'views',
        views: [
          { name: '全部', type: 'table' },
          {
            name: '讀完',
            type: 'table',
            filter: [{ property: '狀態', op: 'is', value: '完成' }],
          },
        ],
      },
    });
    await api('database/row', {
      id: db.id,
      title: `Read ${name}`,
      values: { 狀態: '完成' },
    });
    await api('database/row', {
      id: db.id,
      title: `Unread ${name}`,
      values: { 狀態: '未開始' },
    });
    const note = (
      await api('page', {
        frontmatter: { title: `Reading log ${name}`, workspaceId: 'blog' },
        markdown: 'My books.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const body = async () =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await body();
        if (check(text)) return text;
        if (i > 80) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'My books.' });
    await leaf.waitFor();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('Enter');
    await delay(200);

    // Insert a linked view and pick the database.
    await page.keyboard.type('/資料庫檢視', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '在此頁顯示一個資料庫' })
      .waitFor();
    await page.keyboard.press('Enter');
    await page
      .getByLabel('選擇要顯示的資料庫')
      .selectOption({ label: `Books ${name}` });
    await until(
      (md) => md.includes(`<DatabaseView database="${db.id}" />`),
      'database chosen'
    );
    const linked = page.getByRole('region', { name: `資料庫：Books ${name}` });
    await linked.getByLabel(`Unread ${name}：名稱`).waitFor();

    // The chosen view is saved in the MDX and used after reload.
    await linked.getByRole('tab', { name: '讀完' }).click();
    await until(
      (md) => md.includes(`<DatabaseView database="${db.id}" view="讀完" />`),
      'view saved'
    );
    await page.reload();
    // Labels match case-insensitively by substring, so "Read" also finds
    // "Unread"; the saved view can apply a moment after the rows render.
    await linked.getByLabel(`Read ${name}：名稱`, { exact: true }).waitFor();
    await linked
      .getByLabel(`Unread ${name}：名稱`, { exact: true })
      .waitFor({ state: 'detached' });

    // Typing in a cell stays in the cell (no / menu, no editor changes).
    const title = linked.getByLabel(`Read ${name}：名稱`, { exact: true });
    await title.fill(`Read/${name}`);
    await title.press('Enter');
    await delay(300);
    assert.equal(await page.locator('.cms-slash-menu').count(), 0);
    await linked.getByLabel(`Read/${name}：名稱`).waitFor();
    assert.equal(
      await body(),
      `My books.\n\n<DatabaseView database="${db.id}" view="讀完" />\n`
    );

    // The private preview shows the rows as a static table.
    const preview = await browser.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    await preview
      .locator('figure.note-database', { hasText: `Read/${name}` })
      .waitFor();
    assert.equal(await preview.getByText(`Unread ${name}`).count(), 0);
    await preview.close();

    // Publishing keeps private rows out of the Blog snapshot.
    const fresh = (await api(`page?path=${encodeURIComponent(note.path)}`))
      .post;
    await api('publish', {
      path: fresh.path,
      revision: fresh.revision,
      settings: { slug: `reading-${name}` },
    });
    const manifest = JSON.parse(
      await readFile(path.join(root, 'publications', 'manifest.json'), 'utf8')
    );
    const snapshot = JSON.parse(
      await readFile(
        path.join(
          root,
          'publications',
          'snapshots',
          `${manifest.entries[note.id].snapshot}.json`
        ),
        'utf8'
      )
    );
    assert.match(snapshot.markdown, /data="\{&quot;title&quot;:&quot;Books /);
    assert.match(snapshot.markdown, /&quot;rows&quot;:\[\]/);
    assert.doesNotMatch(snapshot.markdown, /Read\/|Unread/);

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: linked database view via /, picker, saved view and reload, cell typing isolated, private preview rows and a published snapshot without private rows passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/db-linked-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
