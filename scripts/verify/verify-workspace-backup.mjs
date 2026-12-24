import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { inventoryWorkspace } from '../workspace/workspace-backup.mjs';

/** Who is viewing a page: in memory only, never a write to notes. */
const isPresence = (request) =>
  new URL(request.url()).pathname === '/api/workspace/presence';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'workspace-backup-drill-'))
);
const workspace = path.join(root, 'source'),
  publications = path.join(root, 'public');
let server, browser;
const stop = async () => {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = new Promise((resolve) => server.once('exit', resolve));
  process.kill(-server.pid, 'SIGTERM');
  await exited;
};
try {
  await mkdir(path.join(workspace, 'pages/personal'), { recursive: true });
  await mkdir(path.join(workspace, 'pages/blog'), { recursive: true });
  await writeFile(
    path.join(workspace, 'pages/.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="9"><rect width="12" height="9" fill="red"/></svg>';
  await writeFile(path.join(workspace, 'pages/personal/picture.svg'), svg);
  await writeFile(path.join(workspace, 'pages/blog/picture.svg'), svg);
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const start = async (working, published) => {
    server = spawn(
      'rtk',
      ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
      {
        env: {
          ...process.env,
          WORKSPACE_DIR: working,
          PUBLICATION_DIR: published,
          NOTES_HOST: '127.0.0.1',
          NOTES_PORT: String(port),
          NOTES_FINANCE_AUTOSYNC: '0',
        },
        detached: true,
        stdio: 'pipe',
      }
    );
    let logs = '',
      startup = '';
    server.stderr.on('data', (chunk) => {
      logs += chunk;
    });
    server.stdout.on('data', (chunk) => {
      startup = (startup + chunk).slice(-10000);
    });
    for (let attempt = 0; ; attempt++) {
      try {
        if (
          startup.includes(
            `Notes server: ${origin} (workspace: ${path.join(working, 'pages')}`
          ) &&
          server.exitCode === null &&
          server.signalCode === null &&
          (await fetch(`${origin}/api/workspace/pages`)).ok
        )
          break;
      } catch {}
      if (attempt > 160 || server.exitCode !== null)
        throw new Error(logs || 'Notes server did not start');
      await delay(100);
    }
  };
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
  const cli = async (args) => {
    const child = spawn(
      'rtk',
      [
        'proxy',
        process.execPath,
        'scripts/workspace/workspace-backup.mjs',
        ...args,
      ],
      {
        env: {
          ...process.env,
          WORKSPACE_DIR: workspace,
          PUBLICATION_DIR: publications,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    let output = '',
      errors = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', (chunk) => {
      errors += chunk;
    });
    assert.equal(
      await new Promise((resolve) => child.once('exit', resolve)),
      0,
      errors
    );
    return JSON.parse(output);
  };
  await start(workspace, publications);
  await api('workspaces', { name: '研究工作區' });
  const registry = await api('workspaces');
  const initial = (
    await api('page', {
      frontmatter: {
        title: 'Original',
        workspaceId: 'personal',
        custom: { keep: null },
      },
      markdown: '## Heading\n\nHistorical text 中文🙂\n',
    })
  ).post;
  const parent = (
    await api('page', {
      path: initial.path,
      revision: initial.revision,
      frontmatter: { title: 'Restored Note' },
      markdown:
        '## Heading\n\nCURRENT PRIVATE 中文🙂\n\n![picture](picture.svg)\n',
    })
  ).post;
  const child = (
    await api('page', {
      frontmatter: {
        title: 'Linked Child',
        workspaceId: 'personal',
        parentId: parent.id,
      },
      markdown: `[Parent](page:${parent.id}#heading)`,
    })
  ).post;
  const article = (
    await api('page', {
      frontmatter: { title: 'Article', workspaceId: 'blog' },
      markdown: 'PUBLIC SNAPSHOT A\n\n![picture](picture.svg)\n',
    })
  ).post;
  const selected = (
    await api('publish', {
      path: article.path,
      revision: article.revision,
      publicationRevision: null,
      settings: { slug: 'restored-public' },
    })
  ).publication;
  await api('page', {
    path: article.path,
    revision: article.revision,
    markdown: 'PRIVATE ARTICLE B\n',
  });
  const withdrawnPage = (
    await api('page', {
      frontmatter: { title: 'Withdrawn', workspaceId: 'blog' },
      markdown: 'WITHDRAWN BODY\n',
    })
  ).post;
  const withdrawn = (
    await api('publish', {
      path: withdrawnPage.path,
      revision: withdrawnPage.revision,
      publicationRevision: null,
    })
  ).publication;
  await api('unpublish', {
    path: withdrawnPage.path,
    publicationRevision: withdrawn.snapshot,
  });
  const trash = (
    await api('page', {
      frontmatter: { title: 'Trash', workspaceId: 'personal' },
      markdown: 'TRASH BODY\n',
    })
  ).post;
  await api('trash', trash);
  const chat = (await api('chats', { title: 'Restored Chat' })).chat;
  const chatFile = path.join(workspace, 'chats', `${chat.id}.mdx`);
  await writeFile(
    chatFile,
    (await readFile(chatFile, 'utf8')) +
      `\n<Message role="user" at="2026-11-10T00:00:00.000Z" sources="${parent.id}">\n\nPrivate saved chat 中文🙂\n\n</Message>\n`
  );
  const deletedChat = (await api('chats', { title: 'Deleted Chat' })).chat;
  await api('chat/delete', { id: deletedChat.id });
  const account = randomUUID();
  await api('finance/accounts', {
    path: parent.path,
    id: account,
    name: '銀行',
    currency: 'TWD',
    opening: '1000',
  });
  const transaction = (
    await api('finance/transactions', {
      path: parent.path,
      id: randomUUID(),
      accountId: account,
      amount: '80',
      kind: 'expense',
      date: '2026-11-10',
      category: '飲食',
      memo: 'Restored ledger',
    })
  ).entry;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=',
    'base64'
  );
  const upload = await fetch(
    `${origin}/api/workspace/finance/receipts/upload?${new URLSearchParams({ workspace: 'personal', transactionId: transaction.id, name: '收據.png' })}`,
    { method: 'POST', body: png }
  );
  assert.equal(upload.status, 200);
  const receipt = (await upload.json()).entry.receipts[0];
  const financial = await api(
    `finance?path=${encodeURIComponent(parent.path)}&month=2026-11`
  );
  const history = await api(`history?path=${encodeURIComponent(parent.path)}`);
  assert(history.versions.length > 0);
  const chatBefore = await api(`chat?id=${chat.id}`);
  await writeFile(
    path.join(workspace, 'server-settings.json'),
    '{"apiKey":"EXCLUDED_BACKUP_SECRET"}'
  );
  await writeFile(
    path.join(workspace, 'market-settings.json'),
    '{"schemaVersion":1,"tiingoApiKey":"EXCLUDED_MARKET_SECRET","autoSync":true}'
  );
  await stop();
  const before = await inventoryWorkspace({ workspace, publications });
  const backup = path.join(root, 'backup');
  const created = await cli(['create', '--to', backup, '--offline']);
  assert.equal(created.files, before.files.length);
  assert.equal((await cli(['verify', '--from', backup])).verified, true);
  const restored = await cli([
    'restore',
    '--from',
    backup,
    '--to',
    path.join(root, 'restored'),
    '--offline',
  ]);
  assert.equal(
    (
      await cli([
        'verify-restored',
        '--from',
        backup,
        '--to',
        restored.directory,
      ])
    ).verified,
    true
  );
  await assert.rejects(stat(path.join(restored.workspace, 'data')), {
    code: 'ENOENT',
  });
  await assert.rejects(
    stat(path.join(restored.workspace, 'server-settings.json')),
    { code: 'ENOENT' }
  );
  await assert.rejects(
    stat(path.join(restored.workspace, 'market-settings.json')),
    { code: 'ENOENT' }
  );
  assert.deepEqual(await inventoryWorkspace(restored), before);
  await start(restored.workspace, restored.publications);
  assert.deepEqual(await api('workspaces'), registry);
  const recovered = (await api(`page?path=${encodeURIComponent(initial.path)}`))
    .post;
  assert.equal(recovered.id, parent.id);
  assert.equal(recovered.path, parent.path);
  assert.deepEqual(recovered.frontmatter.custom, { keep: null });
  assert.deepEqual(
    await api(`history?path=${encodeURIComponent(parent.path)}`),
    history
  );
  assert.deepEqual(await api(`chat?id=${chat.id}`), chatBefore);
  assert.equal(
    (await api(`page?id=${trash.id}`)).post.frontmatter.deletedAt.length > 0,
    true
  );
  assert.deepEqual(
    await readFile(
      path.join(restored.workspace, 'chats/.deleted', `${deletedChat.id}.mdx`)
    ),
    await readFile(
      path.join(workspace, 'chats/.deleted', `${deletedChat.id}.mdx`)
    )
  );
  const restoredFinancial = await api(
    `finance?path=${encodeURIComponent(parent.path)}&month=2026-11`
  );
  assert.deepEqual(restoredFinancial, financial);
  assert(
    (await stat(path.join(restored.workspace, 'data/finance.sqlite'))).isFile()
  );
  const served = await fetch(
    `${origin}/api/workspace/finance/receipt?workspace=personal&file=${receipt.file}`
  );
  assert.equal(served.status, 200);
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png);
  assert.equal(
    (await api(`publication?path=${encodeURIComponent(article.path)}`))
      .publication.snapshot,
    selected.snapshot
  );
  assert.equal(
    (await api(`publication?path=${encodeURIComponent(withdrawnPage.path)}`))
      .previousPublication.snapshot,
    withdrawn.snapshot
  );
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (cause) => errors.push(cause.message));
    let writes = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && !isPresence(request)) writes++;
    });
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(initial.path)}`
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Restored Note'
    );
    await page
      .locator('.yoopta-editor')
      .getByText('CURRENT PRIVATE 中文🙂', { exact: true })
      .waitFor();
    await page.waitForFunction(
      () => document.querySelector('.cms-image-open img')?.naturalWidth === 12
    );
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(child.path)}`
    );
    await page
      .locator('.yoopta-editor a[data-element-type="link"]')
      .filter({ hasText: 'Parent' })
      .click({
        modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'],
      });
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Restored Note'
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/workspace-backup-${engine.name()}-390.png`,
    });
    await page.goto(
      `${origin}/preview/publication?page=${article.id}&snapshot=${selected.snapshot}`
    );
    await page.getByText('PUBLIC SNAPSHOT A', { exact: true }).waitFor();
    assert.equal(
      (await page.locator('body').innerText()).includes('PRIVATE ARTICLE B'),
      false
    );
    assert.equal(
      writes,
      0,
      'reading a restored workspace must not rewrite or republish'
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${engine.name()}: restored old path, stable page link, attachment, public snapshot and 390px reading without writes passed.`
    );
  }
  await stop();
  assert.deepEqual(await inventoryWorkspace(restored), before);
  console.log(
    'Offline CLI create/verify/restore, exact source inventory, histories, trash, chats, receipts, public/withdrawn states and deleted SQLite reconstruction passed.'
  );
} catch (cause) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/workspace-backup-failure.png',
      fullPage: true,
    });
  }
  throw cause;
} finally {
  await browser?.close();
  await stop();
  await rm(root, { recursive: true, force: true });
}
