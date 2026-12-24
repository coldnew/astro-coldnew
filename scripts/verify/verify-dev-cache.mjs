import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'astro-cache-regression-'))
);
const processes = new Set();
const cli = path.resolve('node_modules/astro/bin/astro.mjs');
let browser;
function start(command, extra = []) {
  const child = spawn(
    'rtk',
    ['proxy', process.execPath, cli, command, '--root', root, ...extra],
    {
      detached: true,
      stdio: 'pipe',
      env: {
        ...process.env,
        WORKSPACE_DIR: path.join(root, 'workspace'),
        PUBLICATION_DIR: path.join(root, 'publications'),
      },
    }
  );
  processes.add(child);
  let logs = '';
  child.stdout.on('data', (chunk) => {
    logs = (logs + chunk).slice(-100000);
  });
  child.stderr.on('data', (chunk) => {
    logs = (logs + chunk).slice(-100000);
  });
  const finished = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => {
      processes.delete(child);
      if (code === 0) resolve();
      else reject(new Error(logs || `${command} stopped: ${code}`));
    });
  });
  finished.catch(() => {});
  return { child, finished, logs: () => logs };
}
try {
  await mkdir(path.join(root, 'src/pages'), { recursive: true });
  await mkdir(path.join(root, 'workspace/pages'), { recursive: true });
  await writeFile(
    path.join(root, 'workspace/pages/.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  await mkdir(path.join(root, 'node_modules/fixture-lib'), { recursive: true });
  await symlink(
    path.resolve('node_modules/astro'),
    path.join(root, 'node_modules/astro')
  );
  await writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'cache-fixture', type: 'module' })
  );
  await writeFile(
    path.join(root, 'node_modules/fixture-lib/package.json'),
    JSON.stringify({ name: 'fixture-lib', version: '1.0.0', main: 'index.cjs' })
  );
  await writeFile(
    path.join(root, 'node_modules/fixture-lib/index.cjs'),
    'module.exports = "READY";\n'
  );
  await writeFile(
    path.join(root, 'src/pages/index.astro'),
    '<html><body><h1>Cache fixture</h1><script>import value from "fixture-lib"; document.documentElement.dataset.fixture = value;</script></body></html>'
  );
  await writeFile(
    path.join(root, 'astro.config.mjs'),
    `import {workspaceViteCache} from ${JSON.stringify(pathToFileURL(path.resolve('scripts/workspace/workspace-vite-cache.mjs')).href)};\nimport {cmsDevServer} from ${JSON.stringify(pathToFileURL(path.resolve('scripts/cms-dev-server.mjs')).href)};\nexport default {devToolbar:{enabled:false},integrations:[workspaceViteCache()],vite:{plugins:[cmsDevServer()],optimizeDeps:{include:['fixture-lib']}}};\n`
  );
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  // --ignore-lock keeps astro dev in the foreground (Astro backgrounds it when
  // an AI agent runs it) and away from a real dev server's lock file.
  const dev = start('dev', [
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--ignore-lock',
  ]);
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    if (i > 200 || dev.child.exitCode !== null) throw new Error(dev.logs());
    await delay(100);
  }
  browser = withoutServiceWorker(await firefox.launch());
  const page = await browser.newPage();
  const errors = [],
    modules = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.url().includes('/deps/fixture-lib.js'))
      modules.push(request.url());
  });
  await page.goto(origin);
  await page.waitForFunction(
    () => document.documentElement.dataset.fixture === 'READY'
  );
  assert(modules.length > 0);
  const moduleUrl = modules[0];
  const save = async (payload) => {
    const response = await fetch(`${origin}/api/workspace/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, requestId: randomUUID() }),
    });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    return data.post;
  };
  const note = await save({
    frontmatter: {
      title: 'Runtime fixture',
      workspaceId: 'personal',
      custom: 'keep',
    },
    markdown: 'Before build',
  });
  assert(moduleUrl.includes('/astro-dev/'));
  const before = await readFile(
    path.join(root, 'node_modules/.vite/astro-dev/deps/_metadata.json')
  );
  await start('build').finished;
  const saved = await save({
    path: note.path,
    revision: note.revision,
    frontmatter: {},
    markdown: 'SAVED AFTER BUILD',
  });
  assert.equal(saved.id, note.id);
  assert.equal(saved.frontmatter.custom, 'keep');
  const catalog = await fetch(`${origin}/api/workspace/pages`);
  assert.equal(catalog.status, 200, await catalog.text());
  const preview = await fetch(
    `${origin}/preview?page=${encodeURIComponent(saved.id)}`
  );
  assert.equal(preview.status, 200);
  assert((await preview.text()).includes('SAVED AFTER BUILD'));
  assert.deepEqual(
    await readFile(
      path.join(root, 'node_modules/.vite/astro-dev/deps/_metadata.json')
    ),
    before,
    'build cannot replace live dev dependency metadata'
  );
  const response = await fetch(moduleUrl);
  assert.equal(
    response.status,
    200,
    'already-open clients keep their optimized module URL'
  );
  assert.match(response.headers.get('content-type'), /javascript/);
  await page.reload();
  await page.waitForFunction(
    () => document.documentElement.dataset.fixture === 'READY'
  );
  assert.deepEqual(errors, []);
  const configFile = path.join(root, 'astro.config.mjs');
  const offset = dev.logs().length;
  await writeFile(
    configFile,
    `${await readFile(configFile, 'utf8')}\n// Exercise a real Astro config restart.\n`
  );
  for (let i = 0; ; i++) {
    if (dev.logs().slice(offset).includes('server restarted')) break;
    if (i > 200 || dev.child.exitCode !== null) throw new Error(dev.logs());
    await delay(100);
  }
  const restarted = await save({
    path: saved.path,
    revision: saved.revision,
    frontmatter: {},
    markdown: 'SAVED AFTER CONFIG RESTART',
  });
  assert.equal(restarted.id, saved.id);
  const afterRestart = await fetch(
    `${origin}/preview?page=${encodeURIComponent(saved.id)}`
  );
  assert.equal(afterRestart.status, 200);
  assert((await afterRestart.text()).includes('SAVED AFTER CONFIG RESTART'));
  await page.reload();
  await page.waitForFunction(
    () => document.documentElement.dataset.fixture === 'READY'
  );
  console.log(
    'Firefox: real Astro dev survives same-project build; optimized JS and metadata remain valid; native workspace API creates/saves/reloads/previews synthetic notes before and after config restart without a closed runner.'
  );
} finally {
  await browser?.close();
  for (const child of processes) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const stopped = new Promise((resolve) => child.once('close', resolve));
    process.kill(-child.pid, 'SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
