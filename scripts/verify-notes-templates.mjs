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
  await mkdtemp(path.join(os.tmpdir(), 'notes-templates-'))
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
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Templates ${name}` }))
      .workspace.id;
    const template = (
      await api('page', {
        frontmatter: {
          title: `會議紀錄 ${name}`,
          workspaceId: home,
          template: true,
          templateTitle: '會議 {date}',
          icon: '📝',
          tags: ['meeting'],
        },
        markdown: '## 日期 <TemplateValue name="date" />\n\n- [ ] 待辦\n',
      })
    ).post;

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(template.path)}`
    );
    // A template shows its placeholders and a note; the tree marks it.
    await page
      .locator('[data-template-value="date"]')
      .getByText('{日期}')
      .waitFor();
    await page.getByText('這是範本。').waitFor();
    await page
      .locator('.cms-tree-page', { hasText: `會議紀錄 ${name}` })
      .getByText('範本')
      .waitFor();

    // Placeholders can be inserted with /.
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: '待辦' });
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.type(' /星期', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '範本欄位：星期' })
      .waitFor();
    await page.keyboard.press('Enter');
    const templateFile = path.join(pages, template.path);
    for (
      let i = 0;
      !(await readFile(templateFile, 'utf8')).includes(
        '待辦 <TemplateValue name="weekday" />'
      );
      i++
    ) {
      if (i > 80) throw Error(await readFile(templateFile, 'utf8'));
      await delay(100);
    }

    // A new, empty page offers the template; applying fills it in.
    await page.getByRole('button', { name: '新增筆記' }).click();
    const picker = page.getByRole('group', { name: '從範本開始' });
    await picker
      .getByRole('button', { name: new RegExp(`會議紀錄 ${name}`) })
      .click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `會議 ${today}`
    );
    await page.locator(`[data-date="${today}"]`).waitFor();
    let created;
    for (let i = 0; ; i++) {
      created = (await api('pages')).posts.find(
        (p) => p.title === `會議 ${today}` && p.workspaceId === home
      );
      if (created) break;
      if (i > 80) throw Error('new page not saved');
      await delay(100);
    }
    const raw = await readFile(path.join(pages, created.path), 'utf8');
    assert.match(raw, new RegExp(`## 日期 <Date value="${today}" />`));
    assert.match(raw, /- \[ \] 待辦 週[日一二三四五六]\n/);
    assert.match(raw, /icon: "?📝"?/);
    assert.match(
      raw,
      /待辦 週[日一二三四五六]\n---|待辦 週[日一二三四五六]\n$/
    );
    assert.match(raw, /- meeting/);
    assert.doesNotMatch(raw, /template|TemplateValue/);
    assert.match(raw, /published: false/);
    assert.equal(await picker.count(), 0);

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: template placeholders and badge, / placeholder insertion, new page from template with filled date/weekday, title, icon and tags (private, no template keys) passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/templates-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
