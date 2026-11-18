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
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-tags-'))
);
let server, browser;
let slow = false;
let failure = false;
const requests = [];
const provider = createHttpServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  requests.push(JSON.parse(body));
  if (slow) await delay(1000);
  if (res.destroyed) return;
  if (failure) {
    res.writeHead(429).end('private detail');
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      choices: [
        {
          message: { content: '{"tags":["Astro","react","React","新標籤"]}' },
          finish_reason: 'stop',
        },
      ],
    })
  );
});
try {
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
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
    const home = (await api('workspaces', { name: `Layout ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: {
          title: `Layout ${name}`,
          workspaceId: home,
          custom: 'keep',
          tags: ['Astro'],
        },
        markdown: 'Some text to read.\n',
      })
    ).post;
    await api('page', {
      frontmatter: {
        title: 'Workspace vocabulary',
        workspaceId: home,
        tags: ['React'],
      },
      markdown: 'DO_NOT_SEND_OTHER_BODY',
    });
    await api('settings', {
      ...(await api('settings')),
      enabled: false,
      endpoint: `http://127.0.0.1:${provider.address().port}/v1/chat/completions`,
      model: 'fake-tags',
    });
    const file = path.join(pages, note.path);
    const raw = () => readFile(file, 'utf8');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        let text;
        try {
          text = await raw();
        } catch (error) {
          // Renaming the title moves its MDX file; wait for the original name on restoration.
          if (error.code !== 'ENOENT' || i > 80) throw error;
          await delay(100);
          continue;
        }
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
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const text = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Some text to read.' });
    await text.waitFor();

    assert.equal(await page.locator('.cms-note-tags input:visible').count(), 0);
    const picker = page.getByRole('dialog', { name: '頁面標籤', exact: true });
    for (const confirm of ['Tab', 'Enter']) {
      const box = await text.boundingBox();
      await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
      await delay(200);
      await page.keyboard.press('Enter');
      await delay(300);
      await page.keyboard.type('/tag', { delay: 60 });
      await page
        .locator('.cms-slash-menu')
        .filter({ hasText: '標籤' })
        .waitFor();
      await page.keyboard.press(confirm);
      await picker.waitFor();
      await page.waitForFunction(
        () =>
          document.activeElement?.getAttribute('aria-label') ===
          '搜尋或新增標籤'
      );
      assert.equal(
        await page
          .locator('.yoopta-editor')
          .innerText()
          .then((value) => value.includes('/tag')),
        false
      );
      if (confirm === 'Tab') {
        await page.keyboard.press('Escape');
        await picker.waitFor({ state: 'hidden' });
      }
    }
    const tags = picker.getByRole('textbox', { name: '搜尋或新增標籤' });
    await tags.fill('React');
    await tags.press('Enter');
    await until(
      (md) => /- React/.test(md) && !md.includes('/tag'),
      'slash tag saved and command removed'
    );
    await tags.fill('TypeScript');
    await tags.press('Enter');
    await until((md) => /- TypeScript/.test(md), 'second tag saved');
    await tags.fill('React');
    await tags.press('Enter');
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/tags-picker-${name}.png`,
    });
    assert.equal((await raw()).match(/- React/g)?.length, 1);
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    await page.screenshot({
      path: `agent-screenshots/tags-header-${name}.png`,
    });
    await page
      .getByRole('button', { name: '移除標籤 React', exact: true })
      .click();
    await until((md) => !/- React/.test(md), 'tag removed');
    await page.reload();
    await text.waitFor();
    await page
      .getByRole('button', { name: '編輯標籤 TypeScript', exact: true })
      .waitFor();
    // Real notes API and AI service, with a local fake provider.
    await page
      .getByRole('button', { name: '編輯標籤 Astro', exact: true })
      .click();
    const generate = picker.getByRole('button', {
      name: 'AI 建議標籤',
      exact: true,
    });
    await generate.click();
    await picker
      .getByText('請先在伺服器設定啟用 AI', { exact: true })
      .waitFor();
    await api('settings', {
      ...(await api('settings')),
      enabled: true,
      endpoint: `http://127.0.0.1:${provider.address().port}/v1/chat/completions`,
      model: 'fake-tags',
    });
    await generate.click();
    await picker
      .getByRole('button', { name: '採用標籤 React', exact: true })
      .waitFor();
    assert(
      !(await raw()).includes('- React'),
      'suggestions do not save automatically'
    );
    assert.equal(
      await picker
        .getByRole('button', { name: '採用標籤 Astro', exact: true })
        .count(),
      0
    );
    assert.equal(
      await picker
        .getByRole('button', { name: '採用標籤 React', exact: true })
        .count(),
      1
    );
    assert(!JSON.stringify(requests.at(-1)).includes('DO_NOT_SEND_OTHER_BODY'));
    assert(JSON.stringify(requests.at(-1)).includes('Some text to read'));
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({ path: `agent-screenshots/tags-ai-${name}.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => {
      const box = document
        .querySelector('.cms-tag-picker')
        ?.getBoundingClientRect();
      return box && box.left >= 0 && box.right <= innerWidth;
    });
    await page.screenshot({
      path: `agent-screenshots/tags-ai-mobile-${name}.png`,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await picker
      .getByRole('button', { name: '略過標籤 新標籤', exact: true })
      .click();
    assert(!(await raw()).includes('新標籤'));
    await picker
      .getByRole('button', { name: '採用標籤 React', exact: true })
      .click();
    await until((md) => /- React/.test(md), 'accepted AI tag saved');

    slow = true;
    await generate.click();
    await picker.getByRole('button', { name: '取消建議' }).click();
    await picker.getByText('已取消', { exact: true }).waitFor();
    await delay(1100);
    assert.equal(
      await picker
        .getByRole('button', { name: '採用標籤 新標籤', exact: true })
        .count(),
      0
    );
    slow = false;
    failure = true;
    await generate.click();
    await picker.getByText(/HTTP 429/).waitFor();
    failure = false;
    slow = true;
    await generate.click();
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    const originalTitle = await title.inputValue();
    await title.fill(`${originalTitle} changed`);
    await delay(1100);
    assert.equal(
      await picker
        .getByRole('button', { name: '採用標籤 新標籤', exact: true })
        .count(),
      0,
      'source edits invalidate pending suggestions'
    );
    await title.fill(originalTitle);
    await until((md) => !md.includes(' changed'), 'title restored');
    slow = false;
    if (!(await picker.isVisible()))
      await page
        .getByRole('button', { name: '編輯標籤 Astro', exact: true })
        .click();
    await generate.click();
    await picker
      .getByRole('button', { name: '採用標籤 新標籤', exact: true })
      .waitFor();
    await page.keyboard.press('Escape');
    // Closing discards results, so reopening cannot apply an old proposal.
    await page
      .getByRole('button', { name: '編輯標籤 Astro', exact: true })
      .click();
    assert.equal(
      await picker
        .getByRole('button', { name: '採用標籤 新標籤', exact: true })
        .count(),
      0
    );
    await page.keyboard.press('Escape');
    await page.reload();
    await text.waitFor();
    await page
      .getByRole('button', { name: '移除標籤 React', exact: true })
      .click();
    await until((md) => !/- React/.test(md), 'AI tag can be removed');
    const settings = page.getByRole('dialog', { name: '頁面設定' });
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await settings.getByRole('checkbox', { name: '鎖定頁面' }).check();
    await until((md) => /locked: true/.test(md), 'locked');
    await page.keyboard.press('Escape');
    assert.equal(
      await page
        .getByRole('button', { name: '移除標籤 Astro', exact: true })
        .isDisabled(),
      true
    );
    await page.getByRole('button', { name: '解除鎖定' }).click();
    await page
      .getByRole('button', { name: '移除標籤 Astro', exact: true })
      .click();
    await page
      .getByRole('button', { name: '移除標籤 TypeScript', exact: true })
      .click();
    const cleaned = await until(
      (md) => !/\ntags:/.test(md),
      'all tags removed'
    );
    assert.match(cleaned, /\ncustom: keep\n/);
    assert.match(cleaned, /Some text to read/);
    assert.equal(await page.locator('.cms-note-tag-row').count(), 0);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /tag and AI suggestions: explicit adoption, reuse, deduplication, dismissal, cancellation, errors, source invalidation, reload and locking passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/tags-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  provider.closeAllConnections();
  await new Promise((resolve) => provider.close(resolve));
  await rm(root, { recursive: true, force: true });
}
