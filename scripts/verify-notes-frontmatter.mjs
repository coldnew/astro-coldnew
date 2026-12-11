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
  await mkdtemp(path.join(os.tmpdir(), 'notes-frontmatter-'))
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
    const workspace = (await api('workspaces', { name: `FM ${name}` }))
      .workspace.id;
    const note = (
      await api('page', {
        frontmatter: { title: 'Legacy post', workspaceId: workspace },
        markdown: 'Original body.\n',
      })
    ).post;
    // Rewrite the file by hand the way imported posts look.
    const file = path.join(pages, note.path);
    const original = (await readFile(file, 'utf8')).replace(
      'title: Legacy post\n',
      "title: Legacy post\ndate: '2017-05-11T15:43:00.000Z'\nupdated: '2017-05-11T16:29:00.000Z'\ncategory:\n  - Android Things\nauthor: coldnew\nattr_html: ':width 40%'\n"
    );
    await writeFile(file, original);
    const header = (text) => text.slice(0, text.indexOf('\n---\n', 4) + 5);
    // Saving appends the editor timestamps (createdAt from the legacy date);
    // every existing line stays byte-for-byte.
    const stamped = (text) => {
      const head = header(text);
      const match = head.match(
        /createdAt: '([^']+)'\nupdatedAt: '([^']+)'\n---\n$/
      );
      assert(match, `editor timestamps appended:\n${head}`);
      assert.equal(match[1], '2017-05-11T15:43:00.000Z');
      assert(!Number.isNaN(Date.parse(match[2])));
      return head.replace(
        /createdAt: '[^']+'\nupdatedAt: '[^']+'\n(?=---\n$)/,
        ''
      );
    };
    const until = async (predicate, label) => {
      for (let i = 0; ; i++) {
        const text = await readFile(
          path.join(
            pages,
            (await api('pages')).posts.find((p) => p.id === note.id).path
          ),
          'utf8'
        );
        if (predicate(text)) return text;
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
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(note.path)}`
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Legacy post'
    );
    // Editing only the body leaves every frontmatter byte alone.
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .first();
    // Click at the end of the text: a caret moved by a key right after a click
    // reaches the editor late, and typing would land at the clicked offset.
    const box = await leaf.boundingBox();
    await leaf.click({ position: { x: box.width - 1, y: box.height / 2 } });
    await page.waitForFunction(() => {
      const selection = window.getSelection();
      return (
        selection?.isCollapsed &&
        selection.focusNode?.nodeType === Node.TEXT_NODE &&
        selection.focusOffset === selection.focusNode.textContent.length
      );
    });
    await page.keyboard.type(' Edited.');
    const edited = await until(
      (text) => text.includes('Original body. Edited.'),
      'body edit'
    );
    assert.equal(stamped(edited), header(original));
    // Editing the title changes only the title line.
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    await title.fill('Legacy post renamed');
    const renamed = await until(
      (text) => text.includes('title: Legacy post renamed'),
      'title edit'
    );
    assert.equal(
      stamped(renamed),
      header(original).replace(
        'title: Legacy post\n',
        'title: Legacy post renamed\n'
      )
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: body and title edits keep untouched frontmatter byte-for-byte.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/frontmatter-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
