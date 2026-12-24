import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import { currentProcessGroup, processGroupActive } from '../process-group.mjs';
import { createWorkspaceApi } from './workspace-api.mjs';
import {
  recoverWorkspaceTransition,
  withWorkspaceSource,
} from './workspace-transition.mjs';
import { createWorkspaceWatcher } from './workspace-watcher.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function fixture() {
  const directory = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'workspace-transition-'))
  );
  roots.push(directory);
  const root = path.join(directory, 'pages');
  await mkdir(root);
  await writeFile(
    path.join(root, '.layout.json'),
    '{"version":1,"layout":"workspace-title"}'
  );
  const store = createContentStore(root);
  const note = await store.save({
    frontmatter: {
      title: 'Original',
      workspaceId: 'personal',
      unknown: { keep: ['值'] },
    },
    markdown: 'Original body\n\n<Unknown value={local.map(x => x)} />\n',
  });
  const raw = await readFile(path.join(root, note.path), 'utf8');
  return {
    directory,
    root,
    store,
    note,
    raw,
    changed: raw.replace('Original body', 'Transition body'),
    marker: path.join(root, '.workspace-transition.json'),
  };
}
async function worker(f: Awaited<ReturnType<typeof fixture>>, mode: string) {
  const id = randomUUID(),
    token = createHash('sha256').update(id).digest('hex');
  const ready = path.join(f.directory, `${id}.ready`);
  const calls = path.join(f.directory, `${id}.calls`);
  const script = path.join(f.directory, `${id}.mjs`);
  await writeFile(
    script,
    `
import { runWorkspaceTransition } from ${JSON.stringify(new URL('./workspace-transition.mjs', import.meta.url).href)};
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
let input = ''; for await (const chunk of process.stdin) input += chunk;
const args = JSON.parse(input);
try {
const result = await runWorkspaceTransition(args.root, args.descriptor, async () => {
 await appendFile(args.calls, 'x');
 await writeFile(args.file, args.changed);
 if (args.mode === 'throw') throw new Error('Fixture stopped after changing source');
 if (args.mode === 'hang' || args.mode === 'orphan') {
   if (args.mode === 'orphan') spawn('rtk', ['proxy', process.execPath, '-e', 'setInterval(() => {}, 1000)'], {stdio:'ignore'});
   await writeFile(args.ready, JSON.stringify({pid:process.pid}));
   await new Promise(() => setInterval(() => {}, 1000));
 }
 return 'complete';
}, async () => args.mode === 'success' && await readFile(args.file, 'utf8') === args.changed);
process.stdout.write(JSON.stringify({ok:true,result}));
} catch(error) { process.stdout.write(JSON.stringify({ok:false,code:error.code,message:error.message})); }
`
  );
  const child = spawn('rtk', ['proxy', process.execPath, script], {
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let output = '',
    errors = '';
  child.stdout.on('data', (chunk) => {
    output += chunk;
  });
  child.stderr.on('data', (chunk) => {
    errors += chunk;
  });
  if (!child.pid) throw new Error('Missing transition worker');
  const closed = new Promise<void>((resolve) =>
    child.once('close', () => resolve())
  );
  const descriptor = { id, token, workerGroup: child.pid };
  child.stdin.end(
    JSON.stringify({
      root: f.root,
      descriptor,
      file: path.join(f.root, f.note.path),
      changed: f.changed,
      mode,
      ready,
      calls,
    })
  );
  return {
    child,
    descriptor,
    closed,
    ready,
    calls,
    async result() {
      await closed;
      if (!output) throw new Error(errors || 'Missing worker result');
      return JSON.parse(output);
    },
    async waitReady() {
      for (let i = 0; ; i++) {
        const value = await readFile(ready, 'utf8').catch(() => '');
        if (value) return JSON.parse(value) as { pid: number };
        if (child.exitCode !== null || child.signalCode !== null || i > 160)
          throw new Error(errors || output || 'Missing transition checkpoint');
        await delay(50);
      }
    },
    async stop() {
      if (await processGroupActive(descriptor.workerGroup))
        process.kill(-descriptor.workerGroup, 'SIGKILL');
      await closed;
      for (let i = 0; await processGroupActive(descriptor.workerGroup); i++) {
        if (i > 100) throw new Error('Owned transition group still active');
        await delay(50);
      }
    },
  };
}
const recovery = async (descriptor: { id: string; token: string }) => ({
  ...descriptor,
  workerGroup: await currentProcessGroup(),
});

test('a verified transition releases the source gate without reserializing unknown MDX or metadata', async () => {
  const f = await fixture();
  const task = await worker(f, 'success');
  expect(await task.result()).toEqual({ ok: true, result: 'complete' });
  await expect(readFile(f.marker)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(path.join(f.root, f.note.path), 'utf8')).toBe(
    f.changed
  );
  expect((await f.store.read(f.note.path)).id).toBe(f.note.id);
  expect((await f.store.read(f.note.path)).frontmatter.unknown).toEqual({
    keep: ['值'],
  });
});

test('ordinary source notifications and saves queue locally instead of producing spurious busy failures', async () => {
  const f = await fixture();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered = false,
    settled = false;
  const reading = withWorkspaceSource(f.root, async () => {
    entered = true;
    await held;
  });
  await expect.poll(() => entered).toBe(true);
  const saving = f.store
    .save({ ...f.note, markdown: 'Normal save after reader\n' })
    .finally(() => {
      settled = true;
    });
  try {
    await delay(30);
    expect(settled).toBe(false);
  } finally {
    release();
  }
  await reading;
  expect((await saving).markdown).toContain('Normal save after reader');
});

test('a failed verifier blocks new readers and writers before any automatic rename recovery', async () => {
  const f = await fixture();
  const task = await worker(f, 'verify-false');
  expect(await task.result()).toMatchObject({
    ok: false,
    code: 'WORKSPACE_TRANSITION_PENDING',
  });
  const marker = await readFile(f.marker);
  const journal = path.join(f.root, '.move.json');
  await writeFile(
    journal,
    'unsupported journal MUST NOT be parsed or recovered'
  );
  const fresh = createContentStore(f.root);
  for (const operation of [
    () => fresh.read(f.note.path),
    () => fresh.list(),
    () =>
      fresh.save({
        ...f.note,
        frontmatter: { title: 'Must not write' },
        markdown: 'NO',
      }),
    () =>
      fresh.createMany([
        {
          frontmatter: { title: 'NO', workspaceId: 'personal' },
          markdown: 'NO',
        },
      ]),
    () =>
      fresh.transfer({
        path: f.note.path,
        revision: f.note.revision,
        workspaceId: 'blog',
      }),
    () => fresh.trash({ path: f.note.path, revision: f.note.revision }),
  ])
    await expect(operation()).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
  expect(await readFile(f.marker)).toEqual(marker);
  expect(await readFile(journal, 'utf8')).toBe(
    'unsupported journal MUST NOT be parsed or recovered'
  );
  expect(await readFile(path.join(f.root, f.note.path), 'utf8')).toBe(
    f.changed
  );
  expect(await readFile(task.calls, 'utf8')).toBe('x');
});

test('a killed owner leaves a durable blocker; explicit verified recovery does not rerun apply', async () => {
  const f = await fixture();
  const task = await worker(f, 'hang');
  try {
    await task.waitReady();
    await expect(f.store.read(f.note.path)).rejects.toMatchObject({
      code: 'WORKSPACE_BUSY',
    });
    await expect(
      recoverWorkspaceTransition(
        f.root,
        await recovery(task.descriptor),
        async () => true
      )
    ).rejects.toMatchObject({ code: 'WORKSPACE_BUSY' });
    await task.stop();
    await expect(createContentStore(f.root).list()).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    const retry = await worker(f, 'success');
    expect(await retry.result()).toMatchObject({
      ok: false,
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    await expect(readFile(retry.calls)).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await expect(
      recoverWorkspaceTransition(
        f.root,
        { ...(await recovery(task.descriptor)), token: 'b'.repeat(64) },
        async () => true
      )
    ).rejects.toMatchObject({ code: 'WORKSPACE_TRANSITION_PENDING' });
    await expect(
      recoverWorkspaceTransition(
        f.root,
        await recovery(task.descriptor),
        async () => false
      )
    ).rejects.toMatchObject({ code: 'WORKSPACE_TRANSITION_PENDING' });
    await expect(readFile(f.marker)).resolves.toBeTruthy();
    expect(
      await recoverWorkspaceTransition(
        f.root,
        await recovery(task.descriptor),
        async () =>
          (await readFile(path.join(f.root, f.note.path), 'utf8')) === f.changed
      )
    ).toMatchObject({ id: task.descriptor.id, recovered: true });
    expect((await f.store.read(f.note.path)).markdown).toContain(
      'Transition body'
    );
    expect(await readFile(task.calls, 'utf8')).toBe('x');
  } finally {
    await task.stop();
  }
}, 20000);

test('an orphaned child keeps recovery blocked after the SQLite owner exits', async () => {
  const f = await fixture();
  const task = await worker(f, 'orphan');
  try {
    const { pid } = await task.waitReady();
    process.kill(pid, 'SIGKILL');
    await task.closed;
    expect(await processGroupActive(task.descriptor.workerGroup)).toBe(true);
    let checked = false;
    await expect(
      recoverWorkspaceTransition(
        f.root,
        await recovery(task.descriptor),
        async () => {
          checked = true;
          return true;
        }
      )
    ).rejects.toMatchObject({ code: 'WORKSPACE_TRANSITION_BUSY' });
    expect(checked).toBe(false);
    await expect(f.store.list()).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    await task.stop();
    await recoverWorkspaceTransition(
      f.root,
      await recovery(task.descriptor),
      async () =>
        (await readFile(path.join(f.root, f.note.path), 'utf8')) === f.changed
    );
    expect((await f.store.read(f.note.path)).id).toBe(f.note.id);
  } finally {
    await task.stop();
  }
}, 20000);

test('unsupported, corrupt, linked and oversized markers are preserved and never authorize source access', async () => {
  const f = await fixture();
  const task = await worker(f, 'throw');
  expect((await task.result()).ok).toBe(false);
  const valid = await readFile(f.marker, 'utf8');
  for (const body of [
    'not json',
    JSON.stringify({ ...JSON.parse(valid), version: 2 }),
    JSON.stringify({ ...JSON.parse(valid), future: 'keep' }),
    'x'.repeat(16385),
  ]) {
    await writeFile(f.marker, body);
    await expect(f.store.read(f.note.path)).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_INVALID',
    });
    expect(await readFile(f.marker, 'utf8')).toBe(body);
  }
  await rm(f.marker);
  const outside = path.join(f.directory, 'outside.json');
  await writeFile(outside, valid);
  await symlink(outside, f.marker);
  await expect(f.store.list()).rejects.toMatchObject({
    code: 'WORKSPACE_TRANSITION_INVALID',
  });
  await rm(f.marker);
  await link(outside, f.marker);
  await expect(f.store.list()).rejects.toMatchObject({
    code: 'WORKSPACE_TRANSITION_INVALID',
  });
  expect(await readFile(outside, 'utf8')).toBe(valid);
  expect(await readFile(path.join(f.root, f.note.path), 'utf8')).toBe(
    f.changed
  );
});

test('file notifications retain their batch through a live switch and its durable recovery barrier', async () => {
  const f = await fixture();
  const task = await worker(f, 'hang');
  let notify: (event: string, name: string) => void = () => {};
  let attempts = 0;
  const batches: { path?: string; revision?: string }[][] = [];
  const watcher = createWorkspaceWatcher(f.directory, {
    delay: 10,
    readBatch: async (operation) => {
      attempts++;
      return withWorkspaceSource(f.root, operation);
    },
    watchImpl: ((_root: string, _options: object, callback: never) => {
      notify = callback;
      return { close() {} };
    }) as never,
  });
  watcher.subscribe((batch) => batches.push(batch));
  try {
    await task.waitReady();
    notify('change', `pages/${f.note.path}`);
    await expect.poll(() => attempts).toBeGreaterThan(0);
    expect(batches).toEqual([]);
    await task.stop();
    const before = attempts;
    await expect.poll(() => attempts).toBeGreaterThan(before);
    expect(batches).toEqual([]);
    await recoverWorkspaceTransition(
      f.root,
      await recovery(task.descriptor),
      async () =>
        (await readFile(path.join(f.root, f.note.path), 'utf8')) === f.changed
    );
    await expect.poll(() => batches.length).toBe(1);
    expect(batches[0]).toEqual([
      {
        type: 'page',
        path: f.note.path,
        revision: createHash('sha256').update(f.changed).digest('hex'),
      },
    ]);
  } finally {
    watcher.close();
    await task.stop();
  }
});

test('HTTP note reads stay protected across a killed switch while Git control routes remain available', async () => {
  const f = await fixture();
  await promisify(execFile)('rtk', ['proxy', 'git', 'init', '-q'], {
    cwd: f.directory,
  });
  const api = createWorkspaceApi({
    root: f.root,
    publicationsRoot: path.join(f.directory, 'publications'),
  });
  const server = createServer((req, res) => {
    void api.handle(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const get = async (route: string) => {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/workspace/${route}`
    );
    return { status: response.status, data: await response.json() };
  };
  const upload = async () => {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/workspace/upload`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postPath: f.note.path,
          fileName: 'transition.png',
          mimeType: 'image/png',
          data: 'aW1hZ2U=',
        }),
      }
    );
    return { status: response.status, data: await response.json() };
  };
  const task = await worker(f, 'hang');
  try {
    await task.waitReady();
    const live = await get(`page?path=${encodeURIComponent(f.note.path)}`);
    expect(live.status).toBe(503);
    expect(live.data.code).toBe('WORKSPACE_BUSY');
    expect(await upload()).toMatchObject({
      status: 503,
      data: { code: 'WORKSPACE_BUSY' },
    });
    expect((await get('git/status')).status).toBe(200);
    await task.stop();
    const pending = await get('pages');
    expect(pending.status).toBe(409);
    expect(pending.data.code).toBe('WORKSPACE_TRANSITION_PENDING');
    expect(await upload()).toMatchObject({
      status: 409,
      data: { code: 'WORKSPACE_TRANSITION_PENDING' },
    });
    expect(await get('finance?workspace=personal')).toMatchObject({
      status: 409,
      data: { code: 'WORKSPACE_TRANSITION_PENDING' },
    });
    await expect(api.finance.autoSync()).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    const chat = await fetch(
      `http://127.0.0.1:${address.port}/api/workspace/chats`,
      { method: 'POST', body: JSON.stringify({ title: 'Blocked' }) }
    );
    expect(chat.status).toBe(409);
    expect(await chat.json()).toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    const flat = createContentStore(f.root, { workspaceLayout: false });
    await expect(flat.read(f.note.path)).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    await expect(flat.save({ markdown: 'Blocked' })).rejects.toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    const commit = await fetch(
      `http://127.0.0.1:${address.port}/api/workspace/git/apply`,
      { method: 'POST', body: JSON.stringify({ message: 'Blocked' }) }
    );
    expect(commit.status).toBe(409);
    expect(await commit.json()).toMatchObject({
      code: 'WORKSPACE_TRANSITION_PENDING',
    });
    expect((await get('git/remote/plans')).status).toBe(200);
    await recoverWorkspaceTransition(
      f.root,
      await recovery(task.descriptor),
      async () =>
        (await readFile(path.join(f.root, f.note.path), 'utf8')) === f.changed
    );
    const post = await get(`page?path=${encodeURIComponent(f.note.path)}`);
    expect(post.status).toBe(200);
    expect(post.data.post.id).toBe(f.note.id);
    expect(post.data.post.markdown).toContain('Transition body');
    const attached = await upload();
    expect(attached.status).toBe(200);
    expect(
      await readFile(path.join(f.root, attached.data.image.path), 'utf8')
    ).toBe('image');
  } finally {
    await task.stop();
    await api.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
