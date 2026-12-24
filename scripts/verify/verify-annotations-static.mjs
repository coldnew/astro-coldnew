import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import {
  createTextTarget,
  projectAnnotationText,
} from '../../src/lib/annotation-projection.mjs';
import { createContentStore } from '../content/content-store.mjs';
import { exportBlog } from '../export-blog.mjs';
import { createPublicationStore } from '../publish/publication-store.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'annotations-static-'))
);
let browser, server;
try {
  const pages = path.join(root, 'workspace/pages');
  const publications = path.join(root, 'publications');
  const generated = path.join(root, 'generated');
  const output = path.join(root, 'dist');
  await mkdir(pages, { recursive: true });
  // The blog builds article pages only when the workspace's meta.json marks
  // it published, as in the real workspace and the CI fixtures.
  await copyFile('fixtures/blog/meta.json', path.join(pages, 'meta.json'));
  const markdown =
    '## Stable heading\n\n中文 **公開引句😀**，參考 [來源](https://example.com)。\n';
  const projection = projectAnnotationText(markdown);
  const exact = '公開引句😀';
  const start = Array.from(
    projection.text.slice(0, projection.text.indexOf(exact))
  ).length;
  const target = createTextTarget(
    projection,
    start,
    start + Array.from(exact).length
  );
  const notes = createContentStore(pages);
  const page = await notes.save({
    path: 'static-annotation.mdx',
    markdown,
    frontmatter: {
      title: 'Static annotation fixture',
      workspaceId: 'blog',
      date: '2026-11-08',
      annotations: [
        {
          id: 'heading-note',
          text: '章節補充',
          target: createTextTarget(projection, 0, 14),
          export: true,
        },
        {
          id: 'public-quote',
          text: '讀者可見的補充',
          target,
          export: true,
          privateExtra: 'PRIVATE_EXTRA_SENTINEL',
        },
        { id: 'private', text: 'PRIVATE_NOTE_SENTINEL', export: false },
      ],
    },
  });
  await createPublicationStore(publications, { notesRoot: pages }).publish(
    page,
    { slug: 'static-annotation' }
  );
  await exportBlog({ root: publications, notesRoot: pages, output: generated });
  const config = path.join(root, 'astro.config.mjs');
  await writeFile(
    config,
    `import base from ${JSON.stringify(pathToFileURL(path.resolve('astro.config.mjs')).href)};\nexport default {...base, cacheDir: ${JSON.stringify(path.join(root, 'cache'))}, outDir: ${JSON.stringify(output)}};\n`
  );
  const build = spawn(
    'rtk',
    [
      'proxy',
      process.execPath,
      '--import',
      'tsx',
      'node_modules/astro/bin/astro.mjs',
      'build',
      '--config',
      path.relative(process.cwd(), config),
    ],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: path.join(root, 'workspace'),
        PUBLICATION_DIR: publications,
        GENERATED_CONTENT_DIR: generated,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let logs = '';
  build.stdout.on('data', (chunk) => {
    logs += chunk;
  });
  build.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  const code = await new Promise((resolve, reject) => {
    build.on('error', reject);
    build.on('exit', resolve);
  });
  assert.equal(code, 0, logs.slice(-6000));
  const html = await readFile(
    path.join(output, 'blog/static-annotation/index.html'),
    'utf8'
  );
  assert(html.includes('讀者可見的補充'));
  assert(html.includes('annotation-reference'));
  assert(html.includes('id="stable-heading"'));
  async function audit(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await audit(file);
      else if (/\.(?:html|json|xml|js)$/.test(entry.name)) {
        const content = await readFile(file, 'utf8');
        assert(
          !/PRIVATE_NOTE_SENTINEL|PRIVATE_EXTRA_SENTINEL/.test(content),
          `Private annotation leaked into ${file}`
        );
      }
    }
  }
  await audit(output);
  server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(
        new URL(req.url, 'http://localhost').pathname
      );
      const file = path.resolve(
        output,
        `.${pathname.endsWith('/') ? `${pathname}index.html` : pathname}`
      );
      if (!file.startsWith(`${output}${path.sep}`))
        throw Error('outside output');
      const types = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css',
        '.js': 'application/javascript',
      };
      res.setHeader(
        'Content-Type',
        types[path.extname(file)] ?? 'application/octet-stream'
      );
      res.end(await readFile(file));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch();
  const reader = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  await reader.goto(
    `http://127.0.0.1:${server.address().port}/blog/static-annotation/`
  );
  assert.equal(await reader.locator('.annotation-reference').count(), 2);
  await reader.locator('.annotation-reference a').first().click();
  assert.equal(
    await reader.locator('.exported-annotations li:target').count(),
    1
  );
  await reader
    .getByRole('link', { name: '返回批注原文', exact: true })
    .first()
    .click();
  assert.equal(await reader.locator('.annotation-reference:target').count(), 1);
  assert(
    await reader.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
  console.log(
    'Full Astro build: contextual references, stable heading URL, private annotation exclusion and no-JS mobile backlinks passed'
  );
} finally {
  await browser?.close();
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await rm(root, { recursive: true, force: true });
}
