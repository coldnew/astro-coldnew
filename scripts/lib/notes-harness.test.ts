import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  access,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, assert, expect, test } from 'vitest';
import { snapshotNotesAssets, withNotesAssetGate } from './notes-assets.mjs';
import {
  createNotesHarness,
  until,
  withNotesHarness,
} from './notes-harness.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function assets() {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'notes-harness-test-assets-')
  );
  roots.push(root);
  await mkdir(path.join(root, '.vite'));
  await mkdir(path.join(root, 'notes'));
  await mkdir(path.join(root, 'assets'));
  await writeFile(
    path.join(root, '.vite/manifest.json'),
    JSON.stringify({ 'notes/preview.ts': { file: 'assets/preview.js' } })
  );
  await writeFile(
    path.join(root, 'notes/index.html'),
    '<html><body>isolated fixture</body></html>'
  );
  await writeFile(
    path.join(root, 'assets/preview.js'),
    '/* original snapshot */'
  );
  return root;
}
const alive = (pid: number) => {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
};
test('owns a port-zero isolated server, immutable assets, browsers and idempotent cleanup', async () => {
  const source = await assets();
  const h = await createNotesHarness({ assetsSource: source });
  const root = h.root;
  const pid = h.serverPid;
  try {
    const { post } = await h.api('page', {
      frontmatter: { title: 'Fixture', workspaceId: 'personal' },
      markdown: 'Private fixture.',
    });
    expect(
      (
        await h.saved(
          post.id,
          (current) => current.markdown === 'Private fixture.'
        )
      ).id
    ).toBe(post.id);
    await writeFile(
      path.join(source, 'assets/preview.js'),
      '/* rebuilt source */'
    );
    expect(await (await fetch(`${h.origin}/assets/preview.js`)).text()).toBe(
      '/* original snapshot */'
    );
    const proxy = await h.networkProxy();
    expect((await fetch(`${proxy.origin}/api/workspace/pages`)).ok).toBe(true);
    const stream = await fetch(`${proxy.origin}/api/workspace/events`);
    const reader = stream.body?.getReader();
    assert(reader);
    await reader.read();
    proxy.setOnline(false);
    await expect(reader.read()).rejects.toThrow();
    await expect(
      fetch(`${proxy.origin}/api/workspace/pages`)
    ).rejects.toThrow();
    proxy.setOnline(true);
    expect((await fetch(`${proxy.origin}/api/workspace/pages`)).ok).toBe(true);
    await proxy.close();
    const origin = h.origin;
    await h.restart();
    expect(h.origin).toBe(origin);
    expect(h.serverPid).not.toBe(pid);
    expect((await h.api(`page?id=${post.id}`)).post.markdown).toBe(
      'Private fixture.'
    );
    let closed = 0;
    h.ownBrowser({
      close: async () => {
        closed++;
      },
    });
    await h.close();
    await h.close();
    expect(closed).toBe(1);
    expect(alive(pid)).toBe(false);
    await expect(access(root)).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await h.close();
  }
}, 20000);
test('exception and startup timeout remove their own roots and server groups', async () => {
  const source = await assets();
  let root: string | undefined;
  let pid = 0;
  await expect(
    withNotesHarness({ assetsSource: source }, async (h) => {
      root = h.root;
      pid = h.serverPid;
      throw new Error('deliberate fixture failure');
    })
  ).rejects.toThrow('deliberate fixture failure');
  expect(alive(pid)).toBe(false);
  assert(root);
  await expect(access(root)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(
    withNotesHarness({ assetsSource: source }, async (h) => {
      root = h.root;
      pid = h.serverPid;
      h.ownBrowser({
        close: async () => {
          throw new Error('browser cleanup fixture');
        },
      });
    })
  ).rejects.toThrow('browser cleanup fixture');
  expect(alive(pid)).toBe(false);
  assert(root);
  await expect(access(root)).rejects.toMatchObject({ code: 'ENOENT' });
  const prefix = `notes-startup-timeout-${randomUUID()}-`;
  await expect(
    createNotesHarness({ assetsSource: source, prefix, startupTimeoutMs: 1 })
  ).rejects.toThrow();
  expect(
    (await readdir(os.tmpdir())).filter((name) => name.startsWith(prefix))
  ).toEqual([]);
}, 20000);
test('SIGINT runs cleanup in the owning process before it exits', async () => {
  const source = await assets();
  const moduleUrl = pathToFileURL(
    path.resolve('scripts/lib/notes-harness.mjs')
  ).href;
  const program = `import {createNotesHarness} from ${JSON.stringify(moduleUrl)}; const h=await createNotesHarness({assetsSource:${JSON.stringify(source)}}); console.log('FIXTURE '+JSON.stringify({root:h.root,pid:h.serverPid})); setInterval(()=>{},1000);`;
  const child = spawn(
    'rtk',
    [
      'proxy',
      process.execPath,
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      program,
    ],
    { detached: true, stdio: 'pipe' }
  );
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk;
  });
  let record: { root: string; pid: number } | undefined;
  try {
    await until(
      () => output,
      (value) => value.includes('FIXTURE '),
      { timeoutMs: 15000 }
    );
    record = JSON.parse(
      output
        .split('\n')
        .find((line) => line.startsWith('FIXTURE '))
        .slice(8)
    );
    assert(child.pid);
    assert(record);
    process.kill(-child.pid, 'SIGINT');
    await until(
      () => child.exitCode !== null || child.signalCode !== null,
      Boolean,
      { timeoutMs: 10000 }
    );
    expect(alive(record.pid)).toBe(false);
    await until(
      async () =>
        access(record.root).then(
          () => false,
          (error) => {
            if (error.code === 'ENOENT') return true;
            throw error;
          }
        ),
      Boolean,
      { timeoutMs: 10000, label: 'Signal cleanup of fixture directory' }
    );
  } finally {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {}
    if (record?.pid && alive(record.pid)) process.kill(-record.pid, 'SIGKILL');
    if (record?.root) await rm(record.root, { recursive: true, force: true });
  }
}, 30000);
test('a snapshot waits for the build gate and remains independent afterwards', async () => {
  const source = await assets();
  const destination = await mkdtemp(
    path.join(os.tmpdir(), 'notes-snapshot-test-')
  );
  roots.push(destination);
  let unlock: () => void = () => {};
  let entered: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    unlock = resolve;
  });
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const holder = withNotesAssetGate(
    async () => {
      entered();
      await gate;
    },
    { projectRoot: source }
  );
  await ready;
  let copied = false;
  const copy = snapshotNotesAssets(destination, {
    source,
    projectRoot: source,
  }).then(() => {
    copied = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(copied).toBe(false);
  unlock();
  await holder;
  await copy;
  expect(copied).toBe(true);
  await writeFile(path.join(source, 'assets/preview.js'), '/* changed */');
  expect(
    await readFile(path.join(destination, 'assets/preview.js'), 'utf8')
  ).toContain('original');
});
test('adopts a seeded root, keeps its files and removes it on close', async () => {
  const seeded = await mkdtemp(path.join(os.tmpdir(), 'notes-harness-seeded-'));
  roots.push(seeded);
  await mkdir(path.join(seeded, 'pages'));
  await writeFile(
    path.join(seeded, 'pages/.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  await withNotesHarness(
    { root: seeded, assetsSource: await assets() },
    async (h) => {
      expect(h.pages).toBe(path.join(h.root, 'pages'));
      expect(
        JSON.parse(await readFile(path.join(h.pages, '.layout.json'), 'utf8'))
          .layout
      ).toBe('workspace-title');
      expect(await h.api('pages')).toBeTypeOf('object');
    }
  );
  await expect(access(seeded)).rejects.toThrow();
});
