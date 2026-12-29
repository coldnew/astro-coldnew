import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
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
import { detectArchify } from '../ai/archify-runner.mjs';
import { exportBlog } from '../export-blog.mjs';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { blogSlug } from '../publish/publication-store.mjs';
import { startStaticPreview } from '../publish/static-preview.mjs';

/**
 * AI13: `/ai 用 archify 畫 <repo> 的架構` with a scripted gateway whose
 * first candidate fails archify's evidence check once. Checks the progress
 * steps, the sandboxed preview, 插入下方, the block after reload, 重新產生,
 * allowed/refused repositories, remote URL rules, and that only a published
 * note's diagram reaches the static blog, as the same sandboxed iframe.
 */
const archify = await detectArchify();
assert(archify.found, 'archify is not installed (~/.claude/skills/archify)');

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-archify-'))
);
const pages = path.join(root, 'pages');
const publicationRoot = path.join(root, 'publications');
const generated = path.join(root, 'generated/content');
const blogOutput = path.join(root, 'site');
// Repositories live outside the notes workspace: AI tools refuse to read
// a repository inside it.
const code = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-archify-code-'))
);
const repos = path.join(code, 'code');
const repo = path.join(repos, 'demo');
const outside = path.join(code, 'outside', 'secret');

const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))
      ),
      GIT_AUTHOR_NAME: 'Verify',
      GIT_AUTHOR_EMAIL: 'verify@example.com',
      GIT_COMMITTER_NAME: 'Verify',
      GIT_COMMITTER_EMAIL: 'verify@example.com',
    },
  })
    .toString()
    .trim();
async function makeRepo(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), text);
  }
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'init');
}

const candidate = (serverEnd) => ({
  schema_version: 1,
  diagram_type: 'architecture',
  meta: { title: 'Demo 架構' },
  layout: { mode: 'grid', cols: 3 },
  components: [
    {
      id: 'client',
      type: 'frontend',
      label: '瀏覽器',
      sublabel: 'fetch /api',
      row: 0,
      col: 0,
    },
    {
      id: 'server',
      type: 'backend',
      label: 'API Server',
      sublabel: 'serve()',
      row: 0,
      col: 1,
      sources: [{ path: 'src/server.js', line: 1, end_line: serverEnd }],
    },
    {
      id: 'db',
      type: 'database',
      label: 'DB',
      sublabel: 'query()',
      row: 0,
      col: 2,
      sources: [{ path: 'src/db.js', line: 1, end_line: 3 }],
    },
  ],
  connections: [
    { id: 'call', from: 'client', to: 'server', label: 'HTTP' },
    { id: 'query', from: 'server', to: 'db', label: 'query' },
  ],
});

/** The gateway: answers by the last turn, like a model using the tools. */
const requests = [];
const toolCall = (name, args) => ({
  content: '',
  tool_calls: [
    {
      id: `${name}-${requests.length}`,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
function reply(body) {
  const messages = body.messages;
  const firstUser = String(
    messages.find((message) => message.role === 'user')?.content ?? ''
  );
  const regenerate = firstUser.includes('重新產生');
  const target =
    /repo「([^」]+)」/.exec(firstUser)?.[1] ??
    /畫 (\S+) 的架構/.exec(firstUser)?.[1] ??
    repo;
  const last = messages.at(-1);
  if (last.role !== 'tool') return toolCall('inspect_repo', { repo: target });
  const result = JSON.parse(last.content);
  const previous = messages.at(-2)?.tool_calls?.[0]?.function?.name;
  if (result.error) return { content: `無法讀取 repository：${result.error}` };
  if (previous === 'inspect_repo')
    return toolCall('read_repo_file', { repo: target, path: 'src/server.js' });
  if (previous === 'read_repo_file')
    return toolCall('diagram_guide', { type: 'architecture' });
  if (previous === 'diagram_guide')
    return toolCall('render_diagram', {
      type: 'architecture',
      repo: target,
      // The first draft cites a line past the end of the file.
      candidate: candidate(regenerate ? 4 : 99),
    });
  if (previous === 'render_diagram' && result.ok === false)
    return toolCall('render_diagram', {
      type: 'architecture',
      repo: target,
      candidate: candidate(4),
    });
  return { content: '已用 archify 畫出 demo 的架構。' };
}
const gateway = createHttpServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', async () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET') {
      res.end(JSON.stringify({ data: [{ id: 'fake-archify' }] }));
      return;
    }
    const parsed = JSON.parse(body);
    requests.push(parsed);
    // Long enough for each progress step to be seen.
    await delay(350);
    res.end(JSON.stringify({ choices: [{ message: reply(parsed) }] }));
  });
});
await new Promise((resolve) => gateway.listen(0, '127.0.0.1', resolve));

let server;
let browser;
let preview;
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
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  // The blog builds article pages only when the workspace's meta.json marks
  // it published, as in the real workspace and the CI fixtures.
  await copyFile('fixtures/blog/meta.json', path.join(pages, 'meta.json'));
  await makeRepo(repo, {
    'README.md': '# Demo\n小型示範服務。\n',
    'package.json': '{ "name": "demo" }\n',
    'src/server.js':
      'import { db } from "./db.js";\nexport function serve() {\n  return db.query();\n}\n',
    'src/db.js': 'export const db = {\n  query() { return 1; },\n};\n',
  });
  git(repo, 'remote', 'add', 'origin', 'https://example.com/demo.git');
  await makeRepo(outside, { 'key.txt': 'secret\n' });
  // A repository inside the notes workspace stays private even when its
  // folder is allowed.
  const insideWorkspace = path.join(root, 'inside');
  await makeRepo(insideWorkspace, { 'notes.txt': 'private\n' });

  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const env = {
    WORKSPACE_DIR: root,
    PUBLICATION_DIR: publicationRoot,
    GENERATED_CONTENT_DIR: generated,
    BLOG_OUT_DIR: blogOutput,
    NOTES_HOST: '127.0.0.1',
    NOTES_PORT: String(port),
    NOTES_CARD_CACHE_SWEEP: '0',
  };
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    { env: { ...process.env, ...env }, stdio: 'pipe' }
  );
  server.stdout.on('data', (chunk) => (logs = (logs + chunk).slice(-8000)));
  server.stderr.on('data', (chunk) => (logs = (logs + chunk).slice(-8000)));
  const origin = `http://127.0.0.1:${port}`;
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
    assert(response.ok, `${route}: ${JSON.stringify(data)}`);
    return data;
  };
  const inline = async (instruction) => {
    const response = await fetch(`${origin}/api/workspace/ai/inline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instruction, kind: 'empty' }),
    });
    return (await response.text())
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => JSON.parse(line.slice(5)))
      .at(-1);
  };
  await api('settings', {
    ...(await api('settings')),
    enabled: true,
    endpoint: `http://127.0.0.1:${gateway.address().port}/v1/chat/completions`,
    model: 'fake-archify',
    // archify itself is found automatically.
    repoFolders: [repos, root],
  });
  assert.deepEqual(
    { found: true, path: archify.path },
    {
      found: (await api('ai/archify')).found,
      path: (await api('ai/archify')).path,
    },
    'archify is detected automatically'
  );

  // Repositories outside the allowed folders and unsafe URLs are refused.
  for (const [target, message] of [
    [outside, '不在 AI 設定允許的資料夾內'],
    [insideWorkspace, '筆記工作區不能當作 repository 讀取'],
    [`${repos}/../outside/secret`, '不在 AI 設定允許的資料夾內'],
    ['http://github.com/a/b', 'https://'],
    ['https://127.0.0.1/a/b.git', '內網'],
    ['ssh://github.com/a/b.git', 'https://'],
  ]) {
    const done = await inline(`用 archify 畫 ${target} 的架構`);
    assert.equal(done.type, 'done', JSON.stringify(done));
    assert(done.text.includes(message), `${target}: ${done.text}`);
    assert(!done.diagram, `${target} drew nothing`);
  }
  await api('settings', { ...(await api('settings')), repoRemote: false });
  const off = await inline('用 archify 畫 https://github.com/a/b 的架構');
  assert(off.text.includes('已在 AI 設定中停用'), off.text);
  await api('settings', { ...(await api('settings')), repoRemote: true });
  assert.equal((await api('ai/repo-cache')).count, 0, 'nothing was cloned');

  await mkdir('agent-screenshots', { recursive: true });
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  const VIEWPORTS = [
    { width: 1440, height: 900, label: '1440' },
    { width: 390, height: 844, label: '390' },
  ];
  const notes = [];
  for (const engine of [chromium, firefox].filter((item) =>
    BROWSERS.includes(item.name())
  )) {
    const name = engine.name();
    browser = withoutServiceWorker(await engine.launch());
    for (const viewport of VIEWPORTS) {
      const run = `${name}-${viewport.label}`;
      const note = (
        await api('page', {
          frontmatter: { title: `Archify ${run}`, workspaceId: 'blog' },
          markdown: '第一段。\n',
        })
      ).post;
      notes.push(note);
      const file = path.join(pages, note.path);
      const raw = () => readFile(file, 'utf8');
      const until = async (check, label) => {
        for (let i = 0; ; i++) {
          const text = await raw();
          if (check(text)) return text;
          if (i > 150) throw Error(`${label}:\n${text}`);
          await delay(100);
        }
      };
      const page = await browser.newPage({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.width < 600,
      });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(
        `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
      );
      const paragraph = page
        .locator('[data-yoopta-block-id] [data-slate-string]')
        .filter({ hasText: '第一段。' });
      await paragraph.waitFor();
      const box = await paragraph.boundingBox();
      await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
      await delay(150);
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await delay(200);
      await page.keyboard.type('/ai', { delay: 60 });
      await page.locator('.cms-slash-menu').filter({ hasText: 'AI' }).waitFor();
      await page.keyboard.press('Enter');
      const prompt = page.getByRole('combobox', { name: '詢問 AI' });
      await prompt.waitFor();
      // Every label the step list shows, however briefly.
      await page.evaluate(() => {
        window.__steps = new Set();
        new MutationObserver(() => {
          for (const item of document.querySelectorAll(
            '.cms-diagram-steps li[data-state="active"]'
          ))
            window.__steps.add(item.textContent);
        }).observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      });
      await prompt.fill(`用 archify 畫 ${repo} 的架構`);
      await prompt.press('Enter');
      const region = page.getByRole('region', { name: 'AI 預覽' });
      const frame = region.locator('iframe[title="互動圖：Demo 架構"]');
      await frame.waitFor({ timeout: 30000 });
      assert.equal(await frame.getAttribute('sandbox'), 'allow-scripts');
      const steps = await page.evaluate(() => [...window.__steps]);
      for (const label of [
        '讀取 repo（進行中）',
        '撰寫圖表（進行中）',
        '驗證（進行中）',
        '修正圖表（第 1 次）（進行中）',
        '驗證（第 1 次修正）（進行中）',
      ])
        assert(steps.includes(label), `${run}: step ${label} in ${steps}`);
      assert.equal(
        await region
          .locator('.cms-diagram-steps li[data-state="done"]')
          .count(),
        4,
        '完成'
      );
      await page
        .frameLocator('.cms-inline-ai iframe')
        .locator('svg')
        .first()
        .waitFor();
      for (const label of ['插入下方', '再試一次', '捨棄'])
        assert(
          await page
            .getByRole('option', { name: label, exact: true })
            .isVisible(),
          `${run}: ${label}`
        );
      assert.doesNotMatch(await raw(), /ArchifyDiagram/, 'preview only');
      await delay(600);
      await page.screenshot({
        path: `agent-screenshots/archify-inline-${run}.png`,
      });
      await page.getByRole('option', { name: '插入下方', exact: true }).click();
      await page
        .getByRole('dialog', { name: '✦ AI', exact: true })
        .waitFor({ state: 'detached' });
      const inserted = await until(
        (md) => /<ArchifyDiagram src="/.test(md) && !md.includes('/ai'),
        'diagram block saved'
      );
      const src = /<ArchifyDiagram src="([^"]+)"/.exec(inserted)[1];
      assert.match(src, /\/diagrams\/demo-架構-[0-9a-f]{8}\.archify\.html$/);
      assert.match(inserted, /candidate="[^"]+\.archify\.json"/);
      assert.match(inserted, /commit="[0-9a-f]{40}"/);
      const folder = path.dirname(file);
      assert.match(
        await readFile(path.join(folder, src), 'utf8'),
        /<svg/,
        'attachment saved next to the page'
      );

      // The block: sandboxed frame, source line, buttons; kept after reload.
      const block = page.locator('.cms-archify-block');
      const check = async (label) => {
        await block.waitFor();
        const iframe = block.locator('iframe');
        assert.equal(await iframe.getAttribute('sandbox'), 'allow-scripts');
        await page
          .frameLocator('.cms-archify-block iframe')
          .locator('svg')
          .first()
          .waitFor();
        assert(
          await block.getByText('demo', { exact: true }).isVisible(),
          label
        );
        assert(await block.locator('code').first().isVisible(), 'commit');
        assert(
          await block.getByRole('link', { name: '開新分頁' }).isVisible(),
          '開新分頁'
        );
      };
      await check(`${run}: block`);
      await block.scrollIntoViewIfNeeded();
      await delay(600);
      await page.screenshot({
        path: `agent-screenshots/archify-block-${run}.png`,
      });
      await page.reload();
      await check(`${run}: after reload`);

      // 重新產生: preview first, then 取代目前圖表.
      await block.getByRole('button', { name: '重新產生' }).click();
      const again = page.getByRole('region', { name: '重新產生的圖表' });
      await again.locator('iframe').waitFor({ timeout: 30000 });
      assert.equal(
        await again.locator('iframe').getAttribute('sandbox'),
        'allow-scripts'
      );
      assert.equal(await raw(), inserted, 'regenerated preview only');
      await again.getByRole('button', { name: '取代目前圖表' }).click();
      const replaced = await until(
        (md) =>
          /<ArchifyDiagram src="/.test(md) &&
          /<ArchifyDiagram src="([^"]+)"/.exec(md)[1] !== src,
        'regenerated diagram replaces the block'
      );
      assert.equal(replaced.match(/<ArchifyDiagram /g).length, 1);
      await again.waitFor({ state: 'detached' });
      assert.deepEqual(errors, [], `${run}: page errors`);
      await page.close();
      console.log(
        `${run}: /ai steps with one repair, sandboxed preview, 插入下方, block after reload and 重新產生 passed.`
      );
    }
    await browser.close();
    browser = null;
  }

  // Publication: nothing is public before publishing; then only the HTML.
  await exportBlog({
    root: publicationRoot,
    notesRoot: pages,
    output: generated,
  });
  const listAssets = async () => {
    try {
      return await readdir(path.join(generated, 'blog/_assets'));
    } catch {
      return [];
    }
  };
  assert.deepEqual(await listAssets(), [], 'no diagram before publishing');
  const chosen = (await api('pages')).posts.find(
    (post) => post.id === notes[0].id
  );
  await api('publish', { path: chosen.path, revision: chosen.revision });
  await command(['scripts/export-blog.mjs'], env);
  const assets = await listAssets();
  assert.equal(assets.length, 1, `one published diagram: ${assets}`);
  assert.match(assets[0], /^[0-9a-f]{64}\.html$/);
  const exported = (await readdir(path.join(generated, 'blog'))).filter(
    (name) => name.endsWith('.mdx')
  );
  assert.equal(exported.length, 1, 'only the published note');
  const mdx = await readFile(path.join(generated, 'blog', exported[0]), 'utf8');
  assert(mdx.includes(`<ArchifyDiagram src="/blog/_assets/${assets[0]}"`));
  await command(['scripts/publish/publication-check.mjs'], env);
  await command(['node_modules/astro/bin/astro.mjs', 'build'], env);
  const route = `/blog/${blogSlug(exported[0])}/`;
  const html = await readFile(
    path.join(blogOutput, route, 'index.html'),
    'utf8'
  );
  const figure = /<figure class="archify-diagram"[\s\S]*?<\/figure>/.exec(
    html
  )?.[0];
  assert(figure, `public page has the diagram: ${mdx}`);
  const iframeTag = /<iframe [^>]*>/.exec(figure)?.[0] ?? '';
  assert(iframeTag.includes(`src="/blog/_assets/${assets[0]}"`), figure);
  assert(iframeTag.includes('sandbox="allow-scripts"'), figure);
  assert(!html.includes('allow-same-origin'));
  assert(!html.includes(repos), 'no private repository path');
  for (const note of notes.slice(1))
    assert(!html.includes(note.title), 'other notes stay private');
  preview = await startStaticPreview({ root: blogOutput });
  for (const engine of [chromium, firefox].filter((item) =>
    BROWSERS.includes(item.name())
  )) {
    browser = withoutServiceWorker(await engine.launch());
    for (const viewport of VIEWPORTS) {
      const page = await browser.newPage({
        viewport: { width: viewport.width, height: viewport.height },
      });
      await page.goto(preview.origin + route);
      const iframe = page.locator('.archify-diagram iframe');
      await iframe.scrollIntoViewIfNeeded();
      await page
        .frameLocator('.archify-diagram iframe')
        .locator('svg')
        .first()
        .waitFor();
      // The sandbox keeps the diagram from the blog's own origin.
      const origins = await page
        .frameLocator('.archify-diagram iframe')
        .locator('body')
        .evaluate(() => window.origin);
      assert.equal(origins, 'null', 'opaque origin');
      await delay(500);
      await page.screenshot({
        path: `agent-screenshots/archify-public-${engine.name()}-${viewport.label}.png`,
      });
      await page.close();
    }
    await browser.close();
    browser = null;
  }
  console.log(
    'Refused repositories and URLs, published diagram as a sandboxed iframe with only its HTML copied, private notes absent: passed.'
  );
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/archify-failure.png',
      fullPage: true,
    });
  }
  console.error(logs);
  throw error;
} finally {
  await browser?.close();
  await preview?.close();
  server?.kill('SIGTERM');
  gateway.close();
  await rm(root, { recursive: true, force: true });
  await rm(code, { recursive: true, force: true });
}
