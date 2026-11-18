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
  await mkdtemp(path.join(os.tmpdir(), 'notes-theme-'))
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
  // Text contrast against the nearest opaque background, for visible text.
  const lowContrast = (page) =>
    page.evaluate(() => {
      const parse = (value) => {
        const m = value.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const [r, g, b, a = 1] = m[1]
          .split(/[\s,/]+/)
          .filter(Boolean)
          .map(Number);
        return { r, g, b, a };
      };
      const lum = ({ r, g, b }) => {
        const f = (v) => {
          v /= 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const background = (element) => {
        for (let node = element; node; node = node.parentElement) {
          const color = parse(getComputedStyle(node).backgroundColor);
          if (color && color.a > 0.9) return color;
        }
        return parse(getComputedStyle(document.body).backgroundColor);
      };
      const bad = [];
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT
      );
      const seen = new Set();
      while (walker.nextNode()) {
        const element = walker.currentNode.parentElement;
        if (
          !element ||
          seen.has(element) ||
          !walker.currentNode.textContent.trim()
        )
          continue;
        seen.add(element);
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        if (
          !box.width ||
          !box.height ||
          style.visibility === 'hidden' ||
          Number(style.opacity) < 0.5 ||
          (element.closest(
            '[hidden],[aria-hidden="true"],iframe,.cms-video-player,.x-post-card'
          ) &&
            // The syntax layer is aria-hidden but is what the reader sees.
            !element.closest('.cms-code-line')) ||
          // Code editors draw text on a layer under a transparent textarea.
          (element.tagName === 'TEXTAREA' && style.color === 'rgba(0, 0, 0, 0)')
        )
          continue;
        if (box.bottom < 0 || box.top > innerHeight) continue;
        const fg = parse(style.color);
        const bg = background(element);
        if (!fg || !bg) continue;
        const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        if (ratio < 3)
          bad.push(
            `${ratio.toFixed(2)} ${style.color} on ${getComputedStyle(element).backgroundColor} "${element.textContent.trim().slice(0, 30)}" <${element.tagName.toLowerCase()} class="${element.className}">`
          );
      }
      return bad;
    });
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Theme ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Theme ${name}`, workspaceId: home },
        markdown: [
          '<TableOfContents />',
          '',
          '## 標題',
          '',
          '一般文字，**粗體**、`code` 與 [連結](https://example.com)。',
          '',
          '> [!WARNING]',
          '> 注意事項。',
          '',
          '- [ ] 待辦',
          '- [x] 完成',
          '',
          '| A | B |',
          '| - | - |',
          '| 1 | 2 |',
          '',
          '```js',
          'const answer = 42; // 註解',
          '```',
          '',
          '<details>',
          '<summary>切換</summary>',
          '',
          '內容',
          '',
          '</details>',
          '',
        ].join('\n'),
      })
    ).post;

    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      colorScheme: 'dark',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    // The theme is set before the app script runs, so there is no light flash.
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        window.__darkAtLoad =
          document.documentElement.classList.contains('dark');
      });
    });
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    await page.locator('[data-knowledge="knowledge-toc"]').waitFor();
    await delay(500);
    assert.equal(await page.evaluate(() => window.__darkAtLoad), true);
    const pageBackground = () =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(await pageBackground(), 'rgb(25, 25, 25)');
    const report = [];
    const check = async (label) => {
      const bad = await lowContrast(page);
      if (bad.length) report.push(`${label}:\n  ${bad.join('\n  ')}`);
      await page.screenshot({
        path: `agent-screenshots/theme-${name}-${label}.png`,
      });
    };
    await check('note');
    await page.locator('.cms-code-editor').first().scrollIntoViewIfNeeded();
    await delay(300);
    await check('code');

    // Slash menu and block menu.
    const end = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: '內容' });
    await end.click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
    );
    await page.keyboard.press('Enter');
    await delay(200);
    await page.keyboard.type('/', { delay: 40 });
    await page.locator('.cms-slash-menu').waitFor();
    await check('slash');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: '頁面庫', exact: true }).click();
    await page.getByRole('region', { name: '頁面庫' }).waitFor();
    await check('library');

    await page.getByRole('button', { name: '新對話', exact: true }).click();
    await page.getByRole('region', { name: 'AI 對話' }).waitFor();
    await check('chat');

    // Manual choice wins over the system and survives reload.
    const picker = page.getByRole('combobox', { name: '外觀' });
    await picker.selectOption('light');
    assert.equal(
      await page.evaluate(() =>
        document.documentElement.classList.contains('dark')
      ),
      false
    );
    assert.equal(await pageBackground(), 'rgb(255, 255, 255)');
    await page.reload();
    await page.getByRole('region', { name: 'AI 對話' }).waitFor();
    assert.equal(await pageBackground(), 'rgb(255, 255, 255)');
    await picker.selectOption('system');
    assert.equal(await pageBackground(), 'rgb(25, 25, 25)');
    // Following the system reacts to a system change without reload.
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('dark')
    );

    // Phone width in dark.
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    await page.locator('[data-knowledge="knowledge-toc"]').waitFor();
    await delay(400);
    await check('note-390');

    if (report.length)
      console.log(`LOW CONTRAST (${name})\n${report.join('\n')}`);
    if (process.env.THEME_STRICT !== '0') assert.deepEqual(report, []);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: dark theme before first paint, readable note/slash/library/chat/mobile, manual light/dark/system choice that persists and follows system changes passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/theme-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
