import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { exportBlog } from '../export-blog.mjs';
import { writePublishedBlogMeta } from '../lib/verify-blog-meta.mjs';
import {
  createPublicationStore,
  publishedAssetPath,
} from '../publish/publication-store.mjs';
import { startStaticPreview } from '../publish/static-preview.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-publication-'))
);
const notesRoot = path.join(root, 'pages');
const publicationRoot = path.join(root, 'publications');
const generated = path.join(root, 'generated/content');
const blogOutput = path.join(root, 'site');
const token = randomUUID();
const publicA = `PUBLICVERSIONA${token.slice(0, 8)}`,
  privateB = `PRIVATEWORKINGB${token.slice(0, 8)}`,
  publicB = `PUBLICVERSIONB${token.slice(0, 8)}`;
const imageA =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>';
const imageB = imageA.replace('red', 'blue');
let server, browser, preview;
let logs = '';
async function command(args, env) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => {
    output = (output + chunk).slice(-15000);
  });
  child.stderr.on('data', (chunk) => {
    output = (output + chunk).slice(-15000);
  });
  const code = await new Promise((resolve) => child.on('exit', resolve));
  assert.equal(code, 0, output);
}
try {
  await mkdir(notesRoot);
  await writePublishedBlogMeta(notesRoot);
  const aiSecret = `AI_SECRET_${token}`;
  await writeFile(
    path.join(root, 'server-settings.json'),
    JSON.stringify({
      apiKey: aiSecret,
      systemPrompt: `PRIVATE_AI_PROMPT_${token}`,
    })
  );
  await writeFile(path.join(notesRoot, 'picture.svg'), imageA);
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const env = {
    WORKSPACE_DIR: root,
    PUBLICATION_DIR: publicationRoot,
    NOTES_PORT: String(port),
    GENERATED_CONTENT_DIR: generated,
    BLOG_OUT_DIR: blogOutput,
  };
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const log = (chunk) => {
    logs = (logs + chunk).slice(-10000);
  };
  server.stdout.on('data', log);
  server.stderr.on('data', log);
  const origin = `http://127.0.0.1:${port}`;
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {
      /* start */
    }
    if (attempt > 120) throw new Error(`Server failed to start: ${logs}`);
    await delay(250);
  }
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const openSettings = async () => {
    if (!(await page.locator('#note-page-settings').isVisible()))
      await page.getByRole('button', { name: '頁面設定', exact: true }).click();
  };
  const publicationAction = async (name) => {
    await openSettings();
    const panel = page.locator('.cms-publication-panel');
    if (
      !(await panel.getAttribute('open')) &&
      !(await panel.evaluate((element) => element.open))
    )
      await panel.locator(':scope > summary').click();
    await page.getByRole('button', { name, exact: true }).click();
  };
  const openPublicationSettings = async () => {
    await openSettings();
    const panel = page.locator('.cms-publication-panel');
    if ((await panel.getAttribute('open')) === null)
      await panel.locator(':scope > summary').click();
    const settings = panel.locator('.cms-publication-settings');
    if ((await settings.getAttribute('open')) === null)
      await settings.locator(':scope > summary').click();
  };
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const list = async () =>
    (await (await page.request.get(`${origin}/api/workspace/pages`)).json())
      .posts;
  const saved = async (predicate) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const notes = await list();
      if (predicate(notes)) {
        await page.getByText('筆記已儲存', { exact: true }).waitFor();
        return notes;
      }
      await delay(100);
    }
    throw new Error(
      `Note save not observed: ${await page.locator('.cms-error').allTextContents()}`
    );
  };
  await page.goto(`${origin}/notes`);
  await page
    .locator('.cms-workspace-home h1')
    .filter({ hasText: '個人筆記' })
    .waitFor();
  assert.equal(await page.locator('script[src*="@vite"]').count(), 0);
  await page.getByRole('button', { name: '建立筆記', exact: true }).click();
  await page.getByLabel('筆記標題', { exact: true }).fill('Private note title');
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  const source = page.getByLabel('MDX 原始碼', { exact: true });
  await source.fill(`## Content\n\n${publicA}\n\n![image](picture.svg)\n`);
  let [note] = await saved(
    (notes) => notes.length === 1 && notes[0].markdown.includes(publicA)
  );
  await page.getByRole('button', { name: '視覺編輯', exact: true }).click();
  await page.locator('.cms-image-open img').waitFor();
  await page.waitForFunction(
    () => document.querySelector('.cms-image-open img')?.naturalWidth === 10
  );
  assert.equal(
    await page.locator('[data-knowledge="image"] textarea').count(),
    0,
    'Native image has no source textarea'
  );
  assert.equal(
    (await list())[0].revision,
    note.revision,
    'Image preview does not rewrite MDX'
  );
  assert.equal(
    await page.locator('#note-page-settings').isVisible(),
    false,
    'Document starts without management panels'
  );
  await page.getByRole('button', { name: '頁面設定', exact: true }).click();
  await page.locator('#note-page-settings').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(
    await page.locator('#note-page-settings').isVisible(),
    false,
    'Escape closes page settings'
  );
  const nativeImage = page.locator('[data-knowledge="image"]').first();
  await nativeImage.hover();
  await nativeImage
    .getByRole('button', { name: '圖片說明', exact: true })
    .click();
  await nativeImage
    .getByLabel('圖片說明文字', { exact: true })
    .fill('Published image caption');
  const resizeHandle = nativeImage.getByRole('slider', {
    name: '右側調整圖片寬度',
    exact: true,
  });
  await resizeHandle.focus();
  await resizeHandle.press('End');
  for (let step = 0; step < 10; step++) await resizeHandle.press('ArrowLeft');
  [note] = await saved(
    (notes) =>
      notes[0].markdown.includes('width="50"') &&
      notes[0].markdown.includes('Published image caption')
  );
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  const publications = createPublicationStore(publicationRoot, { notesRoot });
  assert.equal(
    (await publications.active()).length,
    0,
    'Saving a note must never publish'
  );
  assert.equal(
    await page.locator('.cms-publication-panel').count(),
    0,
    'Personal workspace has no Blog form'
  );
  assert.equal(note.workspaceId, 'personal');
  const stableId = note.id;
  await page.locator('.cms-workspace-menu > summary').click();
  await page
    .getByRole('menuitem', { name: '建立工作區…', exact: true })
    .click();
  const create = page.getByRole('dialog', { name: '建立新工作區' });
  await create.getByRole('button', { name: /空白工作區/ }).click();
  await create.getByLabel('2. 設定工作區名稱').fill('研究專案');
  await create.getByRole('button', { name: '確認建立工作區' }).click();
  await page
    .locator('.cms-workspace-home h1')
    .filter({ hasText: '研究專案' })
    .waitFor();
  assert.equal(
    await page.locator('.cms-tree-page').count(),
    0,
    'Project tree is independent'
  );
  await page.getByLabel('Search posts', { exact: true }).fill(publicA);
  assert.equal(
    await page.locator('.cms-tree-page').count(),
    0,
    'Search stays in workspace'
  );
  await page.locator('#notes-workspace').selectOption('personal');
  await page.locator('.cms-note-row, .cms-home-card').first().click();
  await page.waitForFunction(
    () =>
      document.querySelector('.cms-note-title')?.value === 'Private note title'
  );
  await openSettings();
  await page
    .locator('.cms-metadata > summary')
    .filter({ hasText: '筆記屬性' })
    .click();
  // One step from the ⋯ page settings: 移到 Blog, or the list for others.
  const transfer = async (workspaceId) => {
    await openSettings();
    const move = page.getByRole('region', { name: '移動頁面' });
    if (workspaceId === 'blog')
      await move
        .getByRole('button', { name: '移到 Blog', exact: true })
        .click();
    else
      await move
        .getByLabel('移動到工作區', { exact: true })
        .selectOption(workspaceId);
    await page.waitForFunction(
      (id) => document.querySelector('#notes-workspace')?.value === id,
      workspaceId
    );
    await page.getByText(/^已移到「/).waitFor();
    // Moving closes the page settings; the checks below read them.
    await openSettings();
  };
  await transfer('blog');
  assert.equal((await list())[0].id, stableId);
  assert.equal(
    (await publications.active()).length,
    0,
    'Moving into Blog does not publish'
  );
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  await openSettings();
  await openPublicationSettings();
  await page
    .getByLabel('Blog slug', { exact: true })
    .fill('publication-fixture');
  await page.getByLabel('Blog title', { exact: true }).fill('Public title A');
  await publicationAction('發布到網站');
  const waitPublication = async (predicate) => {
    for (let attempt = 0; attempt < 80; attempt++) {
      const active = await publications.active();
      if (predicate(active)) return active;
      await delay(100);
    }
    throw new Error(
      `Publication action failed: ${await page.locator('.cms-publication-panel').innerText()}`
    );
  };
  const [first] = await waitPublication((active) => active.length === 1);
  await transfer('personal');
  assert.equal(
    await page.getByRole('button', { name: '發布更新', exact: true }).count(),
    0
  );
  assert(
    await page
      .getByRole('button', { name: '從網站撤下', exact: true })
      .isVisible()
  );
  assert.equal(
    (await publications.active())[0].snapshot,
    first.snapshot,
    'Workspace transfer preserves snapshot'
  );
  await transfer('blog');
  const panelStatus = async (expected) => {
    await openSettings();
    const panel = page.locator('.cms-publication-panel');
    // Reopen to refresh: attachments can change without a note revision.
    if (await panel.evaluate((element) => element.open))
      await panel.locator(':scope > summary').click();
    await panel.locator(':scope > summary').click();
    await page.waitForFunction(
      (text) =>
        document
          .querySelector('.cms-publication-panel > summary span')
          ?.textContent?.trim() === text,
      expected
    );
  };
  // Favorite and workspace moves are private and must not ask for a new version.
  await page.keyboard.press('Escape');
  await page.getByLabel('筆記工具', { exact: true }).click();
  await page.getByLabel('收藏', { exact: true }).click();
  for (let attempt = 0; !(await list())[0].favorite; attempt++) {
    if (attempt > 50) throw new Error('Favorite was not saved');
    await delay(100);
  }
  await panelStatus('已發布');

  await source.fill(`## Content\n\n${privateB}\n\n![image](picture.svg)\n`);
  await page
    .getByLabel('筆記標題', { exact: true })
    .fill('Private note title B');
  [note] = await saved((notes) => notes[0].markdown.includes(privateB));
  await writeFile(path.join(notesRoot, 'picture.svg'), imageB);
  await panelStatus('已發布 · 筆記有未發布修改（正文、附件）');
  // The panel shows what a republish would change before it happens.
  const review = page.locator('.cms-publication-review');
  await review.locator('summary').click();
  await review
    .locator('.cms-history-diff .added')
    .filter({ hasText: privateB })
    .waitFor();
  assert.equal(
    (await review.getByLabel('附件差異').textContent()).trim(),
    '更新附件 picture.svg'
  );
  const child = await page.request.post(`${origin}/api/workspace/page`, {
    data: {
      path: 'private-child.mdx',
      frontmatter: {
        title: `PRIVATE_CHILD_${token}`,
        parentId: note.id,
        published: true,
      },
      markdown: `PRIVATE_CHILD_BODY_${token}`,
    },
  });
  assert(child.ok());
  const childData = (await child.json()).post;
  await exportBlog({ root: publicationRoot, notesRoot, output: generated });
  const exported = await readFile(
    path.join(generated, 'blog/publication-fixture.mdx'),
    'utf8'
  );
  assert(exported.includes(publicA) && !exported.includes(privateB));
  assert.equal(
    await readFile(
      path.join(generated, 'blog', publishedAssetPath(first.data.assets[0])),
      'utf8'
    ),
    imageA
  );
  assert.equal(
    (await publications.active()).length,
    1,
    'Children and legacy published:true must not inherit publication'
  );

  // Build a real, isolated Blog while the working note contains private B.
  await command(['scripts/export-blog.mjs'], env);
  await command(['scripts/publish/publication-check.mjs'], env);
  await command(['node_modules/astro/bin/astro.mjs', 'build'], env);
  async function checkPrivateSettings(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await checkPrivateSettings(file);
      else {
        const content = await readFile(file);
        assert(
          !content.includes(Buffer.from(aiSecret)),
          'AI credential leaked into static output'
        );
        assert(
          !content.includes(Buffer.from(`PRIVATE_AI_PROMPT_${token}`)),
          'AI instructions leaked into static output'
        );
      }
    }
  }
  await checkPrivateSettings(blogOutput);
  const html = await readFile(
    path.join(blogOutput, 'blog/publication-fixture/index.html'),
    'utf8'
  );
  assert(
    html.includes(publicA) &&
      !html.includes(privateB) &&
      !html.includes(`PRIVATE_CHILD_${token}`)
  );
  assert(
    (await readFile(path.join(blogOutput, 'rss.xml'), 'utf8')).includes(publicA)
  );
  assert(
    html.includes('Published image caption') && html.includes('width:50%'),
    'Published NoteImage preserves caption and width'
  );
  preview = await startStaticPreview({ root: blogOutput });
  // The writing policy stays readable and linked without client hydration.
  const noScript = await browser.newContext({ javaScriptEnabled: false });
  const policy = await noScript.newPage();
  for (const width of [1280, 390]) {
    await policy.setViewportSize({ width, height: 844 });
    await policy.goto(`${preview.origin}/writing-principles/`);
    await policy
      .getByRole('heading', { name: '寫作原則', exact: true })
      .waitFor();
    assert.equal(await policy.locator('main img').count(), 0);
    assert.equal(
      await policy
        .getByRole('link', { name: 'Not By AI 90% Rule：完整創作規則' })
        .getAttribute('href'),
      'https://notbyai.fyi/not-by-ai-90-rule'
    );
    assert(
      await policy.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
  }
  await policy.goto(`${preview.origin}/blog/publication-fixture/`);
  assert.equal(
    await policy.locator('footer a[href="/writing-principles/"]').count(),
    1
  );
  assert.equal(await policy.locator('img[src*="not-by-ai"]').count(), 0);
  await noScript.close();
  const publicPage = await browser.newPage();
  await publicPage.goto(preview.origin);
  const search = await publicPage.evaluate(
    async ({ a, b }) => {
      const index = await import('/pagefind/pagefind.js');
      return {
        public: (await index.search(a)).results.length,
        private: (await index.search(b)).results.length,
      };
    },
    { a: publicA, b: privateB }
  );
  assert.equal(search.private, 0);
  assert.equal(search.public, 1);
  assert.equal(
    (
      await publicPage.request.get(`${preview.origin}/api/workspace/pages`)
    ).status(),
    404
  );
  assert.equal(
    (await publicPage.request.get(`${preview.origin}/app`)).status(),
    404
  );
  const publicAsset = await publicPage.request.get(
    `${preview.origin}/blog/${publishedAssetPath(first.data.assets[0])}`
  );
  assert.equal(publicAsset.status(), 200);
  const renderedImage = await publicAsset.text();
  assert(
    /red|#f00|#ff0000/i.test(renderedImage) &&
      !/blue|#00f/i.test(renderedImage),
    'Production assets must use the published image, allowing SVG optimization'
  );

  await source.fill(`## Content\n\n${publicB}\n\n![image](picture.svg)\n`);
  await saved((notes) => notes[0].markdown.includes(publicB));
  await openPublicationSettings();
  await page.getByLabel('Blog title', { exact: true }).fill('Public title B');
  await publicationAction('發布更新');
  const [second] = await waitPublication(
    (active) => active[0]?.snapshot !== first.snapshot
  );
  await exportBlog({ root: publicationRoot, notesRoot, output: generated });
  assert(
    (
      await readFile(
        path.join(generated, 'blog/publication-fixture.mdx'),
        'utf8'
      )
    ).includes(publicB)
  );
  assert.equal(
    await readFile(
      path.join(generated, 'blog', publishedAssetPath(second.data.assets[0])),
      'utf8'
    ),
    imageB
  );

  await source.fill(
    `## Content\n\n${publicB}\n\n[private child](page:${childData.id})\n`
  );
  await saved((notes) => notes[0].markdown.includes(`page:${childData.id}`));
  await publicationAction('發布更新');
  await page.locator('.cms-publication-panel [role="alert"]').waitFor();
  assert.equal(
    (await publications.active())[0].snapshot,
    second.snapshot,
    'Private dependencies must not replace the published version'
  );
  await source.fill(`## Content\n\n${publicB}\n\n![image](picture.svg)\n`);
  await saved(
    (notes) =>
      notes[0].markdown.includes('picture.svg') &&
      !notes[0].markdown.includes(`page:${childData.id}`)
  );
  await publicationAction('從網站撤下');
  await waitPublication((active) => active.length === 0);
  await exportBlog({ root: publicationRoot, notesRoot, output: generated });
  await assert.rejects(
    readFile(path.join(generated, 'blog/publication-fixture.mdx')),
    { code: 'ENOENT' }
  );
  await assert.rejects(
    readFile(
      path.join(generated, 'blog', publishedAssetPath(second.data.assets[0]))
    ),
    { code: 'ENOENT' }
  );
  assert(
    (await readFile(path.join(notesRoot, note.path), 'utf8')).includes(publicB)
  );
  // Restoring puts back the withdrawn snapshot itself, not the edited note.
  await page.getByRole('region', { name: '先前的公開版本' }).waitFor();
  await publicationAction('恢復先前的公開版本');
  const [restored] = await waitPublication((active) => active.length === 1);
  assert.equal(
    restored.snapshot,
    second.snapshot,
    'Restore keeps the snapshot'
  );
  await publicationAction('從網站撤下');
  await waitPublication((active) => active.length === 0);
  await publicationAction('發布到網站');
  const [republished] = await waitPublication((active) => active.length === 1);
  assert.equal(
    republished.url,
    first.url,
    'Withdrawal/re-publication must preserve the URL'
  );
  assert.deepEqual(errors, []);
  console.log(
    'Standalone notes: creation, private drafts, immutable attachments, isolated Astro/RSS/Pagefind build, explicit update, private dependencies, withdrawal and stable re-publication, workspace creation/scoped search and page transfers OK'
  );
} finally {
  await preview?.close();
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    server.kill('SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
