import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-paste-'))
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
    const workspace = (await api('workspaces', { name: `Paste ${name}` }))
      .workspace.id;
    const note = (
      await api('page', {
        frontmatter: { title: 'Paste note', workspaceId: workspace },
        markdown: 'Start.\n',
      })
    ).post;
    const read = async () =>
      (await api('pages')).posts.find((post) => post.id === note.id).markdown;
    const until = async (predicate) => {
      for (let i = 0; ; i++) {
        const markdown = await read();
        if (predicate(markdown)) return markdown;
        if (i > 80) throw Error(`Save not observed:\n${markdown}`);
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
        'Paste note'
    );
    const caretAtEnd = async (text) => {
      const leaf = page
        .locator('[data-yoopta-block-id]')
        .filter({ hasText: text })
        .first()
        .locator('[data-slate-string]')
        .last();
      const box = await leaf.boundingBox();
      await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
      await delay(300);
    };
    // Real clipboard round trip: synthetic clipboard data is unreadable in Firefox.
    const paste = async (text, rich, refocus) => {
      await page.evaluate(
        ([plain, asRich]) => {
          const field = document.createElement(asRich ? 'div' : 'textarea');
          field.id = 'clipboard-source';
          if (asRich === 'html') {
            field.contentEditable = 'true';
            field.innerHTML = plain;
          } else if (asRich) {
            field.contentEditable = 'true';
            const pre = document.createElement('pre');
            pre.textContent = plain;
            field.append(pre);
          } else field.value = plain;
          field.style.cssText = 'position:fixed;top:0;left:0;opacity:0.01';
          document.body.append(field);
        },
        [text, rich === 'html' ? 'html' : Boolean(rich)]
      );
      await page.focus('#clipboard-source');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('ControlOrMeta+c');
      await page.evaluate(() =>
        document.getElementById('clipboard-source')?.remove()
      );
      await refocus();
      await page.keyboard.press('ControlOrMeta+v');
    };
    const blocks = () => page.locator('[data-yoopta-block-id]').count();

    // Inline Markdown pasted mid-sentence becomes formatting at the caret.
    await paste(' and **strong** `code` [ref](https://a.example)', false, () =>
      caretAtEnd('Start.')
    );
    await until((md) =>
      md.startsWith('Start. and **strong** `code` [ref](https://a.example)')
    );

    // Block Markdown pasted on an empty line becomes blocks, replacing it.
    // A click just right of the first line's end (it ends with a link; in
    // Chromium the caret lands inside the link), then Enter: a new line.
    const first = page.locator('[data-yoopta-block-id]').first();
    const end = await first.locator('[data-slate-string]').last().boundingBox();
    await page.mouse.click(end.x + end.width + 3, end.y + end.height / 2);
    await delay(300);
    // The link's hover card may be open; it never takes the keys.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await page.waitForFunction(
      () => document.querySelectorAll('[data-yoopta-block-id]').length === 2
    );
    await delay(300);
    const before = await blocks();
    const emptyLine = page.locator('[data-yoopta-block-id]').nth(1);
    // Copied from a rendered <pre>, so the clipboard also carries HTML.
    await paste(
      '## Pasted heading\n\n- item one\n- item two\n\nSome **bold** text, see https://b.example/x for more.\n\n```js\nconst x = 1;\n```\n',
      true,
      async () => {
        await emptyLine.click();
        await delay(200);
      }
    );
    const pasted = await until((md) => md.includes('const x = 1;'));
    assert.match(
      pasted,
      /## Pasted heading\n\n[-*] item one\n[-*] item two\n\n/
    );
    // Bare URLs are kept as links (written in explicit form).
    assert(
      pasted.includes(
        'Some **bold** text, see [https://b.example/x](https://b.example/x) for more.'
      ),
      JSON.stringify(pasted)
    );
    assert(pasted.includes('```js\nconst x = 1;\n```'));
    assert(!/\n\n\n/.test(pasted), JSON.stringify(pasted));
    // The empty paragraph was replaced: heading + 2 items + paragraph + code.
    assert.equal(await blocks(), before - 1 + 5);
    await page.locator('.cms-code-block').first().waitFor();

    // Plain prose with several paragraphs (no rich HTML) becomes paragraphs.
    await paste('First plain line.\n\nSecond plain line.', false, () =>
      caretAtEnd('for more.')
    );
    await until((md) =>
      md.includes('for more.\n\nFirst plain line.\n\nSecond plain line.')
    );

    // One undo removes the whole pasted group.
    await page.keyboard.press('ControlOrMeta+z');
    await until((md) => !md.includes('First plain line.'));

    // Lines copied from a code editor, terminal or chat app (HTML <div> or
    // <br> lines) keep their line breaks, saved as Markdown hard breaks.
    await paste(
      '<div>Copied line one</div><div>Copied line two</div><div>Copied line three<br>after a br</div>',
      'html',
      () => caretAtEnd('for more.')
    );
    await until((md) =>
      md.includes(
        'Copied line one\\\nCopied line two\\\nCopied line three\\\nafter a br'
      )
    );
    await page.reload();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Paste note'
    );
    const reloaded = await page
      .locator('[data-yoopta-block-id]')
      .filter({ hasText: 'Copied line one' })
      .first()
      .innerText();
    assert.equal(
      reloaded.trim(),
      'Copied line one\nCopied line two\nCopied line three\nafter a br'
    );

    // Saving with bare URLs works (previously a 500).
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('.cms-error').count(), 0);
    await browser.close();
    browser = null;
    console.log(
      `${name}: inline Markdown at the caret, block Markdown replacing an empty line, plain paragraphs, line breaks from copied HTML lines, bare URLs saving and single undo passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/paste-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
