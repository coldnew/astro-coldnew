import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

const browserName = process.env.TEST_BROWSER || 'chromium';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-browser-'));
let server, browser;
const requests = [];
let failure = false;
let slow = false;
let reply = 'AI 建議草稿\n\n<Component run={danger()} />';

const provider = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  requests.push({ body: JSON.parse(raw), key: req.headers.authorization });
  if (slow) await delay(2000);
  if (failure) {
    res.writeHead(429);
    res.end('fixture provider failure');
    return;
  }
  if (!res.destroyed) {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [
          {
            message: { content: reply },
            finish_reason: 'stop',
          },
        ],
      })
    );
  }
});
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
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
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const res = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(res.ok, await res.clone().text());
    return res.json();
  };
  const source = 'Original body.\n\n![Fixture](image.png)\n';
  const originalImage = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF9sAAAAASUVORK5CYII=',
    'base64'
  );
  await writeFile(path.join(root, 'pages', 'image.png'), originalImage);
  const note = (
    await api('page', {
      path: 'annotations.mdx',
      frontmatter: {
        title: 'Annotations fixture',
        workspaceId: 'blog',
        description: 'Manual description',
        custom: 'preserve',
        annotations: [
          {
            id: 'legacy-note',
            text: 'PRIVATE_SECRET',
            export: false,
            custom: 'keep annotation field',
          },
        ],
      },
      markdown: source,
    })
  ).post;
  const settings = await api('settings');
  await api('settings', {
    ...settings,
    enabled: true,
    endpoint: `http://127.0.0.1:${provider.address().port}/v1/chat/completions`,
    model: 'fake-model',
    apiKey: 'fixture-key',
  });
  browser = await { chromium, firefox }[browserName].launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.addInitScript(() =>
    Object.defineProperty(Crypto.prototype, 'randomUUID', {
      value: undefined,
      configurable: true,
    })
  );
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const read = async () => (await api('page?path=annotations.mdx')).post;
  const until = async (predicate, label = 'Save') => {
    for (let i = 0; i < 120; i++) {
      const current = await read();
      if (predicate(current)) return current;
      await delay(100);
    }
    throw Error(`${label} timed out`);
  };
  const open = async (tab) => {
    if (
      !(await page
        .getByRole('dialog', { name: '批注與對外摘要', exact: true })
        .isVisible())
    )
      await page
        .getByRole('button', { name: '批注與對外摘要', exact: true })
        .click();
    await page.getByRole('tab', { name: tab, exact: true }).click();
  };
  const publishPanel = async () => {
    if (
      await page
        .getByRole('dialog', { name: '批注與對外摘要', exact: true })
        .isVisible()
    )
      await page
        .getByRole('button', { name: '關閉批注與摘要', exact: true })
        .click();
    if (
      !(await page
        .getByRole('dialog', { name: '頁面設定', exact: true })
        .isVisible())
    )
      await page.getByRole('button', { name: '發布', exact: true }).click();
    const summary = page.locator('.cms-publication-panel summary');
    if (
      !(await page
        .getByRole('textbox', { name: 'Blog description', exact: true })
        .isVisible())
    )
      await summary.click();
  };
  await page.goto(`${origin}/app?workspace=blog&path=annotations.mdx`);
  await page.getByLabel('筆記標題', { exact: true }).waitFor();
  await open('個人批注');
  for (let i = 2; i <= 3; i++) {
    await page.getByRole('button', { name: '新增批注', exact: true }).click();
    await page
      .getByLabel(`批注 ${i}`, { exact: true })
      .fill(i === 2 ? 'Public annotation' : 'Third private annotation');
  }
  await until(
    (p) =>
      p.frontmatter.annotations?.length === 3 &&
      p.frontmatter.annotations[2].text === 'Third private annotation'
  );
  assert(
    (await read()).frontmatter.annotations.every((a) => a.export === false)
  );
  assert.equal(
    await page
      .getByRole('group', { name: '批注：PRIVATE_SECRET', exact: true })
      .getByRole('checkbox', { name: '導出批注 1 到靜態文章', exact: true })
      .count(),
    1
  );

  await page.getByRole('button', { name: '刪除批注 1', exact: true }).click();
  await until((p) => p.frontmatter.annotations.length === 2);
  await page.getByRole('button', { name: '復原刪除批注', exact: true }).click();
  await until((p) => p.frontmatter.annotations.length === 3);
  assert.equal(
    (await read()).frontmatter.annotations[0].custom,
    'keep annotation field'
  );
  await page.getByLabel('導出批注 2 到靜態文章', { exact: true }).check();
  await until((p) => p.frontmatter.annotations[1].export === true);
  await open('對外摘要');
  reply = '這是 AI 摘要。';
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  await page.getByLabel('摘要提案', { exact: true }).fill('人工編修的提案');
  failure = true;
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  await page
    .locator('.cms-page-notes [role=alert]')
    .filter({ hasText: '429' })
    .waitFor();
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    '人工編修的提案'
  );
  assert.equal(
    await page
      .locator('.cms-page-notes')
      .getByRole('button', { name: 'AI 設定', exact: true })
      .count(),
    0
  );
  failure = false;
  const disabledSettings = await api('settings');
  await api('settings', { ...disabledSettings, enabled: false });
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  await page
    .locator('.cms-page-notes')
    .getByRole('button', { name: 'AI 設定', exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    '人工編修的提案'
  );
  await api('settings', { ...(await api('settings')), enabled: true });
  slow = true;
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  await page.getByRole('button', { name: '停止', exact: true }).click();
  await page
    .getByText('已停止，原提案與已接受摘要未變。', { exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    '人工編修的提案'
  );
  slow = false;
  await page.reload();
  await open('對外摘要');
  await page
    .getByText('已還原此裝置的摘要提案，尚未寫入文章。', { exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    '人工編修的提案'
  );
  assert.equal((await read()).frontmatter.aiSummary, undefined);
  reply = '最終 AI 摘要。';
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  await page
    .getByRole('button', { name: '以新結果取代提案', exact: true })
    .waitFor();
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    '人工編修的提案'
  );
  await page
    .getByRole('button', { name: '以新結果取代提案', exact: true })
    .click();
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    reply
  );
  await page.getByRole('button', { name: '接受摘要', exact: true }).click();
  await until((p) => p.frontmatter.aiSummary === reply);
  await page.getByRole('button', { name: '復原接受摘要', exact: true }).click();
  await until((p) => !p.frontmatter.aiSummary);
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  await page.getByRole('button', { name: '接受摘要', exact: true }).click();
  await until((p) => p.frontmatter.aiSummary === reply);
  assert.equal((await read()).frontmatter.aiSummarySource.kind, 'ai');
  assert.equal((await read()).markdown, source);
  assert(!JSON.stringify(requests).includes('PRIVATE_SECRET'));
  await publishPanel();
  await page
    .getByRole('region', { name: '實際對外摘要', exact: true })
    .getByText(reply, { exact: true })
    .waitFor();
  assert(
    (
      await page
        .getByRole('region', { name: '實際對外摘要', exact: true })
        .innerText()
    ).includes('來源：AI 摘要')
  );
  await page
    .getByRole('textbox', { name: 'Blog slug', exact: true })
    .fill('annotation-preview');
  await page
    .getByRole('button', { name: '建立 Blog 發布版本', exact: true })
    .click();
  await page
    .getByRole('button', { name: '更新 Blog 發布版本', exact: true })
    .waitFor();
  const first = (await api('publication?path=annotations.mdx')).publication;
  const snapshotUrl = `${origin}/preview/publication?page=${note.id}&snapshot=${first.snapshot}`;
  assert(!JSON.stringify(first.metadata).includes('PRIVATE_SECRET'));
  assert(!('aiSummarySource' in first.metadata));
  const html = await (await fetch(snapshotUrl)).text();
  assert(html.includes('Public annotation'));
  assert(!html.includes('PRIVATE_SECRET'));
  assert(!html.includes(reply));
  const assetSrc = html
    .match(/src="([^"]*publication-asset[^"]*)"/)[1]
    .replaceAll('&amp;', '&');
  const captured = Buffer.from(
    await (await fetch(new URL(assetSrc, origin))).arrayBuffer()
  );
  assert.deepEqual(captured, originalImage);
  const partial = await fetch(new URL(assetSrc, origin), {
    headers: { Range: 'bytes=0-7' },
  });
  assert.equal(partial.status, 206);
  assert.deepEqual(
    Buffer.from(await partial.arrayBuffer()),
    originalImage.subarray(0, 8)
  );
  const missingAsset = new URL(assetSrc, origin);
  missingAsset.searchParams.set('asset', '../server-settings.json');
  assert.equal((await fetch(missingAsset)).status, 404);

  await writeFile(path.join(root, 'pages', 'image.png'), 'changed attachment');
  assert.deepEqual(
    Buffer.from(await (await fetch(new URL(assetSrc, origin))).arrayBuffer()),
    originalImage
  );
  await page.keyboard.press('Escape');
  await open('個人批注');
  await page.getByText('公開快照已含', { exact: true }).waitFor();
  await page.getByLabel('導出批注 2 到靜態文章', { exact: true }).uncheck();
  await until((p) => p.frontmatter.annotations[1].export === false);
  await page.getByText('待從快照移除', { exact: true }).waitFor();
  const privatePreview = await (
    await fetch(`${origin}/preview?page=${note.id}`)
  ).text();
  assert(!privatePreview.includes('Public annotation'));
  assert(
    (await (await fetch(snapshotUrl)).text()).includes('Public annotation')
  );
  await page
    .getByRole('button', { name: '關閉批注與摘要', exact: true })
    .click();
  const leaf = page
    .locator('[data-yoopta-block-id] [data-slate-string]')
    .first();
  await leaf.click();
  await page.keyboard.press(
    process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
  );
  await page.keyboard.type(' Changed body.');
  await until((p) => p.markdown.includes('Changed body.'));
  await open('對外摘要');
  await page
    .getByText('正文已變更，摘要可能過期，發布前請檢查。', { exact: true })
    .waitFor();
  await publishPanel();
  assert(
    await page
      .getByRole('button', { name: '更新 Blog 發布版本', exact: true })
      .isDisabled()
  );
  const stale = await read();
  const staleResponse = await fetch(`${origin}/api/workspace/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: stale.path,
      revision: stale.revision,
      publicationRevision: first.snapshot,
    }),
  });
  assert.equal(staleResponse.status, 409);
  await page
    .getByRole('button', { name: '已檢查，沿用這份摘要', exact: true })
    .click();
  await until((p) => p.frontmatter.aiSummarySource.kind === 'reviewed');
  await page
    .getByRole('button', { name: '更新 Blog 發布版本', exact: true })
    .click();
  await open('對外摘要');
  await page.getByLabel('AI 摘要', { exact: true }).fill('');
  await until((p) => !p.frontmatter.aiSummary);
  await publishPanel();
  await page
    .getByRole('region', { name: '實際對外摘要', exact: true })
    .getByText('Manual description', { exact: true })
    .waitFor();
  await page
    .getByRole('button', { name: '更新 Blog 發布版本', exact: true })
    .click();
  await page.waitForFunction(async () => {
    const data = await (
      await fetch('/api/workspace/publication?path=annotations.mdx')
    ).json();
    return (
      !data.publication.metadata.aiSummary &&
      !data.publication.metadata.publicAnnotations
    );
  });
  assert(
    (await (await fetch(snapshotUrl)).text()).includes('Public annotation')
  );
  assert(!(await (await fetch(snapshotUrl)).text()).includes('Changed body.'));
  await open('對外摘要');
  reply = '新的來源摘要';
  await page.getByRole('button', { name: '產生 AI 摘要', exact: true }).click();
  await page.getByLabel('摘要提案', { exact: true }).fill('主分頁草稿');
  const savedProposal = async (target, text) =>
    target.waitForFunction(async (text) => {
      return new Promise((resolve) => {
        const request = indexedDB.open('notes-drafts', 1);
        request.onsuccess = () => {
          const db = request.result;
          const read = db.transaction('drafts').objectStore('drafts').getAll();
          read.onsuccess = () => {
            db.close();
            resolve(read.result.some((row) => row.form.text === text));
          };
        };
      });
    }, text);
  await savedProposal(page, '主分頁草稿');
  const other = await page.context().newPage();
  await other.goto(`${origin}/app?workspace=blog&path=annotations.mdx`);
  await other
    .getByRole('button', { name: '批注與對外摘要', exact: true })
    .click();
  await other.getByRole('tab', { name: '對外摘要', exact: true }).click();
  await other.getByRole('button', { name: '還原提案', exact: true }).click();
  await other.getByLabel('摘要提案', { exact: true }).fill('另一分頁草稿');
  await savedProposal(other, '另一分頁草稿');
  await page.reload();
  await open('對外摘要');
  await page.getByLabel('摘要提案', { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    '主分頁草稿'
  );
  await other.close();
  await page
    .getByRole('button', { name: '關閉批注與摘要', exact: true })
    .click();
  const currentLeaf = page
    .locator('[data-yoopta-block-id] [data-slate-string]')
    .first();
  await currentLeaf.click();
  await page.keyboard.press(
    process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
  );
  await page.keyboard.type(' Changed again.');
  await until((p) => p.markdown.includes('Changed again.'));
  await open('對外摘要');
  await page
    .getByText('這份提案的正文來源已變更，只供檢視；請重新產生摘要。', {
      exact: true,
    })
    .waitFor();
  assert(
    await page
      .getByRole('button', { name: '接受摘要', exact: true })
      .isDisabled()
  );
  assert.equal(
    await page.getByLabel('摘要提案', { exact: true }).inputValue(),
    '主分頁草稿'
  );
  await open('個人批注');
  for (let i = 4; i <= 20; i++) {
    await page.getByRole('button', { name: '新增批注', exact: true }).click();
    await page.getByLabel(`批注 ${i}`, { exact: true }).fill(`備忘 ${i}`);
  }
  await until(
    (p) =>
      p.frontmatter.annotations.length === 20 &&
      p.frontmatter.annotations[19].text === '備忘 20'
  );
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ['頁面設定', '發布', '批注與對外摘要']) {
    const box = await page
      .getByRole('button', { name, exact: true })
      .boundingBox();
    assert(
      box.x >= 0 && box.x + box.width <= 390,
      `${name}: ${JSON.stringify(box)}`
    );
  }
  const mobileAi = await page
    .getByRole('button', { name: 'AI 助手', exact: true })
    .boundingBox();
  const mobilePublish = await page
    .getByRole('button', { name: '發布', exact: true })
    .boundingBox();
  assert(
    Math.abs(mobileAi.y - mobilePublish.y) < 2,
    'Mobile actions should share one row'
  );
  await page.getByLabel('批注 20', { exact: true }).scrollIntoViewIfNeeded();
  const close = await page
    .getByRole('button', { name: '關閉批注與摘要', exact: true })
    .boundingBox();
  assert(close.y >= 0 && close.y + close.height <= 844, JSON.stringify(close));
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  const label = await page
    .locator('.cms-annotation label:has(input[type=checkbox])')
    .last()
    .boundingBox();
  assert(label.height >= 44);
  await page
    .getByRole('button', { name: '關閉批注與摘要', exact: true })
    .click();
  await page
    .getByRole('button', { name: '批注與對外摘要', exact: true })
    .click();
  await page.getByRole('tab', { name: '個人批注', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  assert(
    (await page
      .getByRole('tab', { name: '對外摘要', exact: true })
      .getAttribute('aria-selected')) === 'true'
  );
  if (process.env.SCREENSHOT_DIR) {
    await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(
        process.env.SCREENSHOT_DIR,
        `annotations-fixed-${browserName}.png`
      ),
    });
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await open('個人批注');
  await page.getByLabel('批注 20', { exact: true }).scrollIntoViewIfNeeded();
  const landscapeClose = await page
    .getByRole('button', { name: '關閉批注與摘要', exact: true })
    .boundingBox();
  assert(
    landscapeClose.y >= 0 && landscapeClose.y + landscapeClose.height <= 390
  );
  assert.deepEqual(errors, []);
  console.log(
    `${browserName}: retry/cancel/reload, provenance, undo, public summaries, immutable snapshots/assets and 20-note mobile panel passed`
  );
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  provider.closeAllConnections();
  await new Promise((resolve) => provider.close(resolve));
  await rm(root, { recursive: true, force: true });
}
