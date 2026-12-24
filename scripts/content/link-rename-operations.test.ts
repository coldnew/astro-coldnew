import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, expect, test } from 'vitest';
import { atomicJson } from './atomic-json.mjs';
import { createContentStore } from './content-store.mjs';
import { createLinkRenameOperations } from './link-rename-operations.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'link-rename-operations-'));
  roots.push(root);
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const store = createContentStore(pages, { workspaceLayout: false });
  const main = await store.save({
    path: 'main.mdx',
    frontmatter: {
      title: 'Old',
      workspaceId: 'personal',
      custom: { keep: true },
    },
    markdown: 'Main body.\n',
  });
  const markdown = `[Old](page:${main.id}) and [custom](page:${main.id})\n\n<Unknown value={items.map(x => x)} />\n`;
  const first = await store.save({
    path: 'a.mdx',
    frontmatter: { title: 'First', custom: { future: null } },
    markdown,
  });
  const second = await store.save({
    path: 'b.mdx',
    frontmatter: { title: 'Second' },
    markdown,
  });
  const directory = path.join(root, 'operations', 'link-renames');
  const create = (options = {}) =>
    createLinkRenameOperations({
      directory,
      store,
      checkpoint: async () => {},
      ...options,
    });
  const payload = {
    path: main.path,
    revision: main.revision,
    frontmatter: { title: 'New' },
  };
  return {
    root,
    pages,
    store,
    main,
    first,
    second,
    directory,
    create,
    payload,
  };
}

test('secondary failure keeps primary acknowledgement and original scope across restart; review changes no sources', async () => {
  const f = await setup();
  const checkpoints: string[] = [];
  const tracker = f.create({
    checkpoint: async (page: { id: string }) => {
      checkpoints.push(page.id);
      if (page.id === f.second.id) throw new Error('disk unavailable');
    },
  });
  const result = await tracker.save(f.payload, f.main);
  expect(result).toMatchObject({ linkRenamePending: true, retitledLinks: 1 });
  expect(result.post.frontmatter.title).toBe('New');
  expect((await f.store.read(f.first.path)).markdown).toContain(
    `[New](page:${f.main.id})`
  );
  expect((await f.store.read(f.second.path)).revision).toBe(f.second.revision);
  const restarted = f.create();
  const before = await f.store.list();
  const [report] = await restarted.list('personal');
  expect(report).toMatchObject({
    ownerId: f.main.id,
    confirmed: 2,
    prepared: 2,
  });
  expect(report.targets).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: f.main.id, status: 'written' }),
      expect.objectContaining({ id: f.first.id, status: 'written' }),
      expect.objectContaining({ id: f.second.id, status: 'unchanged' }),
    ])
  );
  expect(await f.store.list()).toEqual(before);
  await restarted.review(f.main.id, report.id);
  expect(await restarted.list('personal')).toEqual([]);
  expect(await f.store.list()).toEqual(before);
  expect(checkpoints).toEqual([f.first.id, f.second.id]);
  const audit = JSON.parse(
    await readFile(path.join(f.directory, `${report.id}.json`), 'utf8')
  );
  expect(audit.state).toBe('reviewed');
  expect(JSON.stringify(audit)).not.toContain('Unknown value');
});

test('receipt failure prevents primary write, and success preserves custom labels and unknown MDX', async () => {
  const f = await setup();
  await expect(
    f
      .create({
        writeJson: async () => {
          throw new Error('ENOSPC');
        },
      })
      .save(f.payload, f.main)
  ).rejects.toThrow('ENOSPC');
  expect((await f.store.read(f.main.path)).revision).toBe(f.main.revision);
  expect((await f.store.read(f.first.path)).revision).toBe(f.first.revision);
  const tracker = f.create();
  expect(await tracker.save(f.payload, f.main)).toMatchObject({
    retitledLinks: 2,
  });
  expect(await tracker.list('personal')).toEqual([]);
  const first = await f.store.read(f.first.path);
  expect(first.markdown).toBe(f.first.markdown.replace('[Old]', '[New]'));
  expect(first.frontmatter.custom).toEqual({ future: null });
  expect((await f.store.read(f.main.path)).frontmatter.custom).toEqual({
    keep: true,
  });
});

test('external target changes stop remaining writes and remain visible rather than overwritten', async () => {
  const f = await setup();
  const tracker = f.create({
    checkpoint: async (page: { id: string }) => {
      if (page.id === f.first.id)
        await f.store.save({
          path: f.first.path,
          revision: f.first.revision,
          markdown: 'External edit\n',
        });
    },
  });
  expect(await tracker.save(f.payload, f.main)).toMatchObject({
    linkRenamePending: true,
    retitledLinks: 0,
  });
  expect((await f.store.read(f.first.path)).markdown).toBe('External edit\n');
  expect((await f.store.read(f.second.path)).revision).toBe(f.second.revision);
  const [report] = await f.create().list('personal');
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.first.id, status: 'changed' })
  );
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.second.id, status: 'unchanged' })
  );
});

test('lost primary receipt acknowledgement is discoverable without replaying a source save', async () => {
  const f = await setup();
  const tracker = f.create({
    writeJson: async (file: string, value: unknown) => {
      if (path.basename(file) === 'confirmed.json')
        throw new Error('receipt unavailable');
      await atomicJson(file, value);
    },
  });
  await expect(tracker.save(f.payload, f.main)).rejects.toThrow(
    'receipt unavailable'
  );
  const current = await f.store.read(f.main.path);
  expect(current.frontmatter.title).toBe('New');
  const before = await f.store.list();
  const [report] = await f.create().list('personal');
  expect(report).toMatchObject({ confirmed: 0, prepared: 1 });
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.main.id, status: 'written' })
  );
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.first.id, status: 'unchanged' })
  );
  expect(await f.store.list()).toEqual(before);
});

test('later primary edit stops old rename text, and completed sources are never replayed by listing', async () => {
  const f = await setup();
  const wrapped = {
    ...f.store,
    save: async (payload: Record<string, unknown>) => {
      const result = await f.store.save(payload);
      if (result.id === f.first.id) {
        const main = await f.store.read(f.main.path);
        await f.store.save({
          path: main.path,
          revision: main.revision,
          frontmatter: { title: 'Newest' },
        });
      }
      return result;
    },
  };
  expect(
    await f.create({ store: wrapped }).save(f.payload, f.main)
  ).toMatchObject({ linkRenamePending: true, retitledLinks: 1 });
  const before = await f.store.list();
  const [report] = await f.create().list('personal');
  expect(report.targets).toContainEqual(
    expect.objectContaining({ id: f.main.id, status: 'changed' })
  );
  expect((await f.store.read(f.second.path)).revision).toBe(f.second.revision);
  expect(await f.store.list()).toEqual(before);
});

test('SIGKILL after primary commit retains original unprepared link scope and releases coordinator lock', async () => {
  const f = await setup();
  const marker = path.join(f.root, 'ready');
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import {writeFile} from 'node:fs/promises';
    import {createContentStore} from './scripts/content/content-store.mjs';
    import {createLinkRenameOperations} from './scripts/content/link-rename-operations.mjs';
    const store=createContentStore(${JSON.stringify(f.pages)},{workspaceLayout:false});
    const tracker=createLinkRenameOperations({directory:${JSON.stringify(f.directory)},store,checkpoint:async()=>{
      await writeFile(${JSON.stringify(marker)},'ready');
      await new Promise(()=>{});
    }});
    const keepAlive=setInterval(()=>{},1000);
    await tracker.save(${JSON.stringify(f.payload)},await store.read('main.mdx'));
    clearInterval(keepAlive);
  `,
    ],
    { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let errors = '';
  child.stderr.on('data', (data) => {
    errors += data;
  });
  try {
    for (let i = 0; ; i++) {
      try {
        await readFile(marker);
        break;
      } catch {}
      if (i > 100 || child.exitCode !== null)
        throw new Error(errors || 'Child did not reach primary commit');
      await delay(50);
    }
    const exit = new Promise<void>((resolve) =>
      child.once('exit', () => resolve())
    );
    child.kill('SIGKILL');
    await exit;
    const before = await f.store.list();
    const tracker = f.create();
    const [report] = await tracker.list('personal');
    expect(report).toMatchObject({ confirmed: 1, prepared: 1 });
    expect(report.targets).toHaveLength(3);
    expect(report.targets).toContainEqual(
      expect.objectContaining({ id: f.main.id, status: 'written' })
    );
    expect(report.targets).toContainEqual(
      expect.objectContaining({ id: f.first.id, status: 'unchanged' })
    );
    expect(report.targets).toContainEqual(
      expect.objectContaining({ id: f.second.id, status: 'unchanged' })
    );
    await tracker.review(f.main.id, report.id);
    expect(await f.store.list()).toEqual(before);
    expect(
      (await readdir(f.directory)).some((name) => name.endsWith('.json'))
    ).toBe(true);
  } finally {
    if (child.exitCode === null && child.signalCode === null)
      child.kill('SIGKILL');
  }
});
