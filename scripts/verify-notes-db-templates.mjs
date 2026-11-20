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

/**
 * End-to-end verification for Database Multi-Templates:
 * 1. Split Button in DatabaseView toolbar and table footer ([ + 新增 ▾ ]).
 * 2. Template dropdown menu listing templates, default badge, blank row, and manage templates entry.
 * 3. Adding rows via specific template (merging default values, dynamic title, skeleton markdown).
 * 4. Adding rows via primary button applying default template.
 * 5. Adding blank row.
 * 6. Managing templates in DatabaseTemplateDialog: adding new template, setting as default, persisting schema.
 * 7. Verification in both Chromium and Firefox.
 * 8. Mobile 390px responsive check.
 */

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-db-templates-'))
);

let server, browser;

try {
  const pages = path.join(root, 'pages');
  await mkdir(pages, { recursive: true });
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
        NOTES_FINANCE_AUTOSYNC: '0',
      },
      stdio: 'pipe',
      detached: true,
    }
  );

  let logs = '';
  server.stderr.on('data', (c) => (logs += c));

  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160 || server.exitCode !== null) throw Error(logs);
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
    const ws = (await api('workspaces', { name: `DBTemplates ${name}` }))
      .workspace.id;

    // Create database with two initial multi-templates
    const dbPage = (
      await api('page', {
        frontmatter: {
          title: `Tasks ${name}`,
          workspaceId: ws,
          database: {
            properties: [
              { name: '名稱', type: 'text' },
              { name: '優先級', type: 'select', options: ['高', '中', '低'] },
              { name: '已完成', type: 'checkbox' },
            ],
            views: [{ name: '全部', type: 'table' }],
            templates: [
              {
                id: 'tpl_bug',
                name: 'Bug 回報',
                icon: '🐛',
                templateTitle: '[Bug] {date} - ',
                isDefault: false,
                properties: { 優先級: '高' },
                markdown: '## 錯誤行為\n請在此描述錯誤。',
              },
              {
                id: 'tpl_feature',
                name: '功能提案',
                icon: '✨',
                templateTitle: '[Feature] {date} - ',
                isDefault: true,
                properties: { 優先級: '中', 已完成: true },
                markdown: '## 需求背景\n請在此描述背景。',
              },
            ],
          },
        },
        markdown: '',
      })
    ).post;

    const pagesOf = async () =>
      (await api('pages')).posts.filter((p) => p.workspaceId === ws);

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);

    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => void d.accept());

    await page.goto(
      `${origin}/app?workspace=${ws}&path=${encodeURIComponent(dbPage.path)}`
    );

    const dbSection = page.getByRole('region', {
      name: `資料庫：Tasks ${name}`,
    });
    await dbSection.waitFor();

    // 1. Verify Split Button presence and accessible attributes
    const splitBtn = dbSection.locator('.cms-db-split-add').first();
    await splitBtn.waitFor();

    const addPrimary = splitBtn.locator('.cms-db-add-primary');
    const addToggle = splitBtn.locator('.cms-db-add-toggle');

    const primaryTitle = await addPrimary.getAttribute('title');
    assert(
      primaryTitle?.includes('功能提案'),
      `Primary button tooltip should mention default template "功能提案", got: ${primaryTitle}`
    );

    // 2. Open template dropdown menu
    await addToggle.click();
    const templateMenu = splitBtn.locator('.cms-db-template-menu');
    await templateMenu.waitFor();

    // Verify template items in dropdown
    const bugItem = templateMenu.getByRole('menuitem', { name: /Bug 回報/ });
    const featureItem = templateMenu.getByRole('menuitem', {
      name: /功能提案/,
    });
    const blankItem = templateMenu.getByRole('menuitem', {
      name: /空白資料列/,
    });
    const manageItem = templateMenu.getByRole('menuitem', { name: /管理範本/ });

    await bugItem.waitFor();
    await featureItem.waitFor();
    await blankItem.waitFor();
    await manageItem.waitFor();

    // Check that feature template has the default badge
    const featureBadge = featureItem.locator('.cms-db-template-badge');
    assert.equal(await featureBadge.innerText(), '預設');

    // 3. Add row using non-default template ("Bug 回報")
    await bugItem.click();
    await templateMenu.waitFor({ state: 'hidden' });

    // Verify row was created with Bug template dynamic title and properties
    let bugRow;
    for (let i = 0; !bugRow; i++) {
      const allRows = await pagesOf();
      bugRow = allRows.find((p) => p.title?.startsWith('[Bug] '));
      if (i > 80) throw Error('Bug row was not created with dynamic title');
      if (!bugRow) await delay(100);
    }
    assert.equal(bugRow.frontmatter?.properties?.優先級, '高');
    const bugRowFile = path.join(pages, bugRow.path);
    const bugRowContent = await readFile(bugRowFile, 'utf8');
    assert(
      bugRowContent.includes('## 錯誤行為'),
      'Bug row should contain template markdown skeleton'
    );

    // 4. Add row via primary "+ 新增" button (which applies default "功能提案" template)
    await addPrimary.click();

    let featureRow;
    for (let i = 0; !featureRow; i++) {
      const allRows = await pagesOf();
      featureRow = allRows.find((p) => p.title?.startsWith('[Feature] '));
      if (i > 80) throw Error('Feature row was not created with dynamic title');
      if (!featureRow) await delay(100);
    }
    assert.equal(featureRow.frontmatter?.properties?.優先級, '中');
    assert.equal(featureRow.frontmatter?.properties?.已完成, true);
    const featureRowFile = path.join(pages, featureRow.path);
    const featureRowContent = await readFile(featureRowFile, 'utf8');
    assert(
      featureRowContent.includes('## 需求背景'),
      'Feature row should contain template markdown skeleton'
    );

    // 5. Add a blank row
    await addToggle.click();
    await templateMenu.waitFor();
    await blankItem.click();
    await templateMenu.waitFor({ state: 'hidden' });

    let blankRow;
    for (let i = 0; !blankRow; i++) {
      const allRows = await pagesOf();
      blankRow = allRows.find(
        (p) =>
          p.parentId === dbPage.id &&
          !p.title?.startsWith('[Bug] ') &&
          !p.title?.startsWith('[Feature] ')
      );
      if (i > 80) throw Error('Blank row was not created');
      if (!blankRow) await delay(100);
    }
    assert.equal(blankRow.title, '未命名');
    assert.equal(
      (await readFile(path.join(pages, blankRow.path), 'utf8')).includes('##'),
      false,
      'A blank row must not get a template body'
    );

    // 5b. Keyboard: the menu button pattern (arrows, End, Escape, Enter).
    await addToggle.focus();
    await page.keyboard.press('ArrowDown');
    await templateMenu.waitFor();
    const focusedText = () =>
      page.evaluate(() => document.activeElement?.textContent ?? '');
    assert.match(
      await focusedText(),
      /Bug 回報/,
      'ArrowDown opens on the first item'
    );
    await page.keyboard.press('ArrowDown');
    assert.match(await focusedText(), /功能提案/);
    await page.keyboard.press('End');
    assert.match(await focusedText(), /管理範本/);
    await page.keyboard.press('ArrowDown');
    assert.match(await focusedText(), /Bug 回報/, 'ArrowDown wraps to the top');
    await page.keyboard.press('Escape');
    await templateMenu.waitFor({ state: 'hidden' });
    assert.equal(
      await addToggle.evaluate((element) => element === document.activeElement),
      true,
      'Escape returns focus to the menu button'
    );
    await page.keyboard.press('ArrowDown');
    await templateMenu.waitFor();
    await page.keyboard.press('Enter');
    await templateMenu.waitFor({ state: 'hidden' });
    for (let i = 0; ; i++) {
      const bugRows = (await pagesOf()).filter((p) =>
        p.title?.startsWith('[Bug] ')
      );
      if (bugRows.length === 2) break;
      if (i > 80) throw Error('Enter on a menu item did not add a row');
      await delay(100);
    }

    // 6. Test DatabaseTemplateDialog: Add new template and set as default
    await addToggle.click();
    await templateMenu.waitFor();
    await manageItem.click();

    const dialog = page.locator('.cms-db-template-dialog');
    await dialog.waitFor();

    const dialogTitle = dialog.locator('.cms-db-template-header h2');
    assert(
      (await dialogTitle.innerText()).includes(`Tasks ${name}`),
      'Dialog title should mention database title'
    );

    // Esc while editing one template goes back to the list, not out.
    await dialog.getByRole('button', { name: '新增範本' }).click();
    await dialog.locator('form.cms-db-template-form').waitFor();
    await page.keyboard.press('Escape');
    await dialog.locator('.cms-db-template-list').waitFor();
    assert.equal(
      await dialog.isVisible(),
      true,
      'Esc in the form keeps the dialog'
    );

    // Click "新增範本"
    await dialog.getByRole('button', { name: '新增範本' }).click();

    // Fill form
    await dialog.locator('input.cms-db-template-icon-input').fill('📋');
    await dialog
      .locator('input.cms-db-template-text-input')
      .first()
      .fill('會議週報');
    await dialog
      .locator('input[placeholder*="例如：[問題]"]')
      .fill('[週報] {date} - ');
    await dialog.locator('.cms-db-template-checkbox-label input').check();
    // A select property is preset from its options.
    const priority = dialog.getByRole('combobox', { name: /^優先級/ });
    assert.equal(
      await priority.evaluate((element) => element.tagName),
      'SELECT'
    );
    await priority.selectOption('低');
    await dialog
      .locator('textarea.cms-db-template-textarea')
      .fill('## 本週重點\n- 進度\n- 阻礙');

    // Confirm template in memory
    await dialog.getByRole('button', { name: '確認範本內容' }).click();

    // Verify '會議週報' is listed with '預設' badge
    const newTplCard = dialog.locator('.cms-db-template-card', {
      hasText: '會議週報',
    });
    await newTplCard.waitFor();
    const newBadge = newTplCard.locator('.cms-db-template-badge');
    assert.equal(await newBadge.innerText(), '預設');

    // Save all changes to database schema
    await dialog.getByRole('button', { name: '儲存變更' }).click();
    await dialog.waitFor({ state: 'hidden' });

    // 7. Verify new default template is applied when clicking "+ 新增"
    await addPrimary.click();

    let meetingRow;
    for (let i = 0; !meetingRow; i++) {
      const allRows = await pagesOf();
      meetingRow = allRows.find((p) => p.title?.startsWith('[週報] '));
      if (i > 80)
        throw Error('Meeting row was not created with new default template');
      if (!meetingRow) await delay(100);
    }
    const meetingRowFile = path.join(pages, meetingRow.path);
    const meetingRowContent = await readFile(meetingRowFile, 'utf8');
    assert(
      meetingRowContent.includes('## 本週重點'),
      'Meeting row should contain template markdown'
    );
    assert.equal(meetingRow.frontmatter?.properties?.優先級, '低');

    // 8. Mobile 390px responsive test
    await page.setViewportSize({ width: 390, height: 844 });
    await delay(300);

    const splitBox = await splitBtn.boundingBox();
    assert(splitBox, 'Split button should be visible in 390px');
    assert(
      splitBox.x + splitBox.width <= 390,
      `Split button (right=${splitBox.x + splitBox.width}) must not overflow 390px screen`
    );

    // Ensure no unhandled browser console page errors occurred
    assert.equal(
      errors.length,
      0,
      `Page errors encountered in ${name}: ${errors.join(', ')}`
    );

    await browser.close();
    browser = null;
    console.log(`✓ Dual-browser multi-templates verified on ${name}`);
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) {
    try {
      process.kill(-server.pid);
    } catch {
      server.kill();
    }
  }
  await rm(root, { recursive: true, force: true }).catch(() => {});
}
