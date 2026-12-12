import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * Templates as a gallery: 從範本新增 beside + in the sidebar and in the
 * command palette create the page at once; 另存為範本 copies the open
 * page into a new template.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-template-gallery-'))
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
  const until = async (check, label) => {
    for (let i = 0; ; i++) {
      if (await check()) return;
      if (i > 50) throw new Error(`timed out: ${label}`);
      await delay(100);
    }
  };
  const listPages = async () =>
    (await api('pages?markdown=0')).posts.filter((p) => !p.deletedAt);
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Gallery ${name}` }))
      .workspace.id;
    const source = (
      await api('page', {
        frontmatter: {
          title: `Weekly ${name}`,
          workspaceId: home,
          tags: ['review'],
        },
        markdown: '## 本週重點\n\n- [ ] 待辦\n',
      })
    ).post;
    await api('page', {
      frontmatter: {
        title: `會議 ${name}`,
        workspaceId: home,
        template: true,
        templateTitle: '會議 {date}',
        icon: '📝',
      },
      markdown: '日期 <TemplateValue name="date" />\n\n## 討論\n',
    });
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(source.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });

    // 1. Sidebar: 從範本新增 creates and opens the page.
    await page.locator('.cms-side-pages-head').hover();
    await page.locator('summary[aria-label="從範本新增"]').click();
    await page
      .getByRole('menu', { name: '範本' })
      .getByRole('menuitem', { name: new RegExp(`會議 ${name}`) })
      .click();
    await until(
      async () => (await title.inputValue()) === `會議 ${today}`,
      'title from the template pattern'
    );
    await page.getByText(`已從範本「會議 ${name}」建立`).waitFor();
    const fromMenu = (await listPages()).find(
      (p) => p.workspaceId === home && p.title === `會議 ${today}`
    );
    assert(fromMenu, 'the page is written at once');
    assert.equal(fromMenu.icon, '📝');
    assert.equal(fromMenu.template, false);

    // 2. Command palette: 從範本新增：…
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: '快速搜尋' });
    await palette
      .getByRole('combobox', { name: '搜尋筆記' })
      .fill(`>從範本新增 會議 ${name}`);
    await palette
      .getByRole('option', { name: new RegExp(`從範本新增：會議 ${name}`) })
      .click();
    await until(
      async () =>
        (await listPages()).filter(
          (p) => p.workspaceId === home && p.title === `會議 ${today}`
        ).length === 2,
      'second page from the palette'
    );

    // 3. 另存為範本 copies the open page; the page itself stays as it was.
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(source.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await page.getByRole('button', { name: '另存為範本', exact: true }).click();
    await until(
      async () => (await title.inputValue()) === `Weekly ${name}（範本）`,
      'the new template opens'
    );
    await page.getByText('這是範本。').waitFor();
    const pages = await listPages();
    const copy = pages.find((p) => p.title === `Weekly ${name}（範本）`);
    assert.equal(copy.template, true);
    assert.equal(copy.workspaceId, home);
    assert.deepEqual(copy.tags, ['review']);
    assert.equal(
      (await api(`page?id=${copy.id}`)).post.markdown,
      '## 本週重點\n\n- [ ] 待辦\n'
    );
    assert.equal(pages.find((p) => p.id === source.id).template, false);
    // The menu now offers it too.
    await page.locator('.cms-side-pages-head').hover();
    await page.locator('summary[aria-label="從範本新增"]').click();
    await page
      .getByRole('menu', { name: '範本' })
      .getByRole('menuitem', { name: new RegExp(`Weekly ${name}（範本）`) })
      .waitFor();
    await page.keyboard.press('Escape');

    assert.deepEqual(errors, []);
    await mkdir('agent-screenshots', { recursive: true });
    await browser.close();
    browser = null;
    console.log(
      `${name}: 從範本新增 from the sidebar and the palette, and 另存為範本 passed.`
    );
  }
} finally {
  await browser?.close();
  server?.kill();
  await rm(root, { recursive: true, force: true });
}
