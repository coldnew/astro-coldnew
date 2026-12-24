import { spawn } from 'node:child_process';
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceContentStore } from '../workspace/workspace-content-store.mjs';
import { createContentStore } from './content-store.mjs';
import { atomicNoteJson } from './note-paths.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const workspace = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'move-recovery-'))
  );
  roots.push(workspace);
  const root = path.join(workspace, 'pages');
  await mkdir(root);
  await writeFile(
    path.join(root, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const store = createContentStore(root);
  const note = await store.save({
    frontmatter: {
      title: 'Original',
      workspaceId: 'personal',
      custom: { keep: null },
    },
    markdown: 'Body 中文🙂\n\n<Unknown value={items.map(x => x)} />',
  });
  const flat = createContentStore(root, { workspaceLayout: false });
  return {
    workspace,
    root,
    store,
    flat,
    note,
    journal: path.join(root, '.move.json'),
    index: path.join(root, '.paths.json'),
  };
}
async function interrupted(
  f: Awaited<ReturnType<typeof setup>>,
  target = 'personal/renamed.mdx',
  override: Record<string, unknown> = {}
) {
  if (target !== f.note.path)
    await copyFile(path.join(f.root, f.note.path), path.join(f.root, target));
  const move = {
    version: 1,
    id: f.note.id,
    from: f.note.path,
    to: target,
    revision: f.note.revision,
    ...override,
  };
  await writeFile(f.journal, JSON.stringify(move));
  return move;
}

test('a same-path move journal never deletes the only source, with or without an apparent redirect commit', async () => {
  for (const committed of [false, true]) {
    const f = await setup();
    const raw = await readFile(path.join(f.root, f.note.path));
    await interrupted(f, f.note.path);
    if (committed)
      await writeFile(
        f.index,
        JSON.stringify({
          version: 1,
          redirects: { [f.note.path]: { id: f.note.id, target: f.note.path } },
        })
      );
    const journal = await readFile(f.journal);
    await expect(f.store.list()).rejects.toMatchObject({ status: 409 });
    expect(await readFile(path.join(f.root, f.note.path))).toEqual(raw);
    expect(await readFile(f.journal)).toEqual(journal);
  }
});

test('a redirect with the wrong ID cannot authorize removing the source', async () => {
  const f = await setup();
  const move = await interrupted(f);
  await writeFile(
    f.index,
    JSON.stringify({
      version: 1,
      redirects: { [move.from]: { id: 'different-id', target: move.to } },
    })
  );
  const before = await Promise.all(
    [move.from, move.to, '.move.json', '.paths.json'].map((file) =>
      readFile(path.join(f.root, file))
    )
  );
  await expect(f.store.list()).rejects.toMatchObject({ status: 409 });
  expect(
    await Promise.all(
      [move.from, move.to, '.move.json', '.paths.json'].map((file) =>
        readFile(path.join(f.root, file))
      )
    )
  ).toEqual(before);
});

test('a journal referring to another source ID cannot delete that unrelated note', async () => {
  const f = await setup();
  const other = await f.store.save({
    frontmatter: { title: 'Other', workspaceId: 'personal' },
    markdown: 'Unrelated source',
  });
  await interrupted(f, 'personal/renamed.mdx', {
    from: other.path,
    revision: other.revision,
  });
  await writeFile(
    f.index,
    JSON.stringify({
      version: 1,
      redirects: {
        [other.path]: { id: f.note.id, target: 'personal/renamed.mdx' },
      },
    })
  );
  const raw = await readFile(path.join(f.root, other.path));
  await expect(f.store.list()).rejects.toMatchObject({ status: 409 });
  expect(await readFile(path.join(f.root, other.path))).toEqual(raw);
});

test('missing both move files preserves the recovery journal rather than silently clearing intent', async () => {
  const f = await setup();
  const move = await interrupted(f);
  await rm(path.join(f.root, move.from));
  await rm(path.join(f.root, move.to));
  const raw = await readFile(f.journal);
  await expect(f.store.list()).rejects.toMatchObject({ status: 409 });
  expect(await readFile(f.journal)).toEqual(raw);
});

test('rename preserves unknown redirect metadata and rejects an external index update during the target save', async () => {
  const f = await setup();
  const initial = {
    version: 1,
    redirects: {
      'old.mdx': { id: f.note.id, target: f.note.path, custom: { keep: null } },
    },
    future: { opaque: 'keep 中文🙂' },
  };
  await writeFile(f.index, JSON.stringify(initial));
  await f.store.save({
    ...f.note,
    frontmatter: { title: 'Renamed' },
    markdown: f.note.markdown,
  });
  const index = JSON.parse(await readFile(f.index, 'utf8'));
  expect(index.future).toEqual(initial.future);
  expect(index.redirects['old.mdx'].custom).toEqual({ keep: null });
  const fresh = await setup();
  let external = '';
  const racing = createWorkspaceContentStore(fresh.root, {
    ...fresh.flat,
    save: async (payload: Record<string, unknown>) => {
      const result = await fresh.flat.save(payload);
      external = JSON.stringify({
        version: 1,
        redirects: {
          'external.mdx': {
            id: 'external-id',
            target: 'personal/external.mdx',
          },
        },
        future: { external: true },
      });
      await writeFile(fresh.index, external);
      return result;
    },
  });
  await expect(
    racing.save({
      ...fresh.note,
      frontmatter: { title: 'Renamed' },
      markdown: fresh.note.markdown,
    })
  ).rejects.toMatchObject({ status: 409 });
  expect(await readFile(fresh.index, 'utf8')).toBe(external);
  expect((await fresh.flat.read(fresh.note.path)).revision).toBe(
    fresh.note.revision
  );
});

test('an uncommitted move cannot discard a source edited after the journal was prepared', async () => {
  const f = await setup();
  const move = await interrupted(f);
  await f.flat.save({ ...f.note, markdown: 'External body 中文🙂' });
  const before = await Promise.all(
    [move.from, move.to, '.move.json'].map((file) =>
      readFile(path.join(f.root, file))
    )
  );
  await expect(f.store.list()).rejects.toMatchObject({ status: 409 });
  expect(
    await Promise.all(
      [move.from, move.to, '.move.json'].map((file) =>
        readFile(path.join(f.root, file))
      )
    )
  ).toEqual(before);
});

for (const afterCommit of [false, true]) {
  test(`an index ${afterCommit ? 'confirmation' : 'preparation'} failure has an identifiable result and preserves the new draft`, async () => {
    const f = await setup();
    const saving = createWorkspaceContentStore(f.root, f.flat, {
      writeJson: (file, value, options = {}) =>
        atomicNoteJson(
          file,
          value,
          file === f.index
            ? {
                ...options,
                [afterCommit ? 'afterCommit' : 'beforeCommit']: async () => {
                  if (!afterCommit) await options.beforeCommit?.();
                  throw new Error('Injected index boundary failure');
                },
              }
            : options
        ),
    });
    const markdown = `${f.note.markdown}\nNew local edit 中文🙂`;
    await expect(
      saving.save({ ...f.note, frontmatter: { title: 'Renamed' }, markdown })
    ).rejects.toMatchObject({ code: 'NOTE_MOVE_INCOMPLETE', status: 503 });
    const restarted = createContentStore(f.root);
    const page = await restarted.read(f.note.path);
    expect(page.id).toBe(f.note.id);
    expect(page.frontmatter.custom).toEqual({ keep: null });
    if (afterCommit) {
      expect(page.path).toBe('personal/renamed.mdx');
      expect(page.markdown).toBe(markdown);
    } else {
      expect(page.revision).toBe(f.note.revision);
      const [folder] = await readdir(path.join(f.workspace, 'backups'));
      expect(
        await readFile(
          path.join(f.workspace, 'backups', folder, 'renamed.mdx'),
          'utf8'
        )
      ).toContain(markdown);
    }
    await expect(readFile(f.journal)).rejects.toMatchObject({ code: 'ENOENT' });
  });
}

test('an actual unwritable recovery directory keeps both files and intent until storage is available', async () => {
  const f = await setup();
  const backups = path.join(f.workspace, 'backups');
  await mkdir(backups);
  await chmod(backups, 0o500);
  const saving = createWorkspaceContentStore(f.root, f.flat, {
    writeJson: async (file, value, options) => {
      if (file === f.index) throw new Error('Stop before redirect commit');
      return atomicNoteJson(file, value, options);
    },
  });
  try {
    await expect(
      saving.save({
        ...f.note,
        frontmatter: { title: 'Renamed' },
        markdown: `${f.note.markdown}\nNew draft`,
      })
    ).rejects.toMatchObject({ code: 'NOTE_MOVE_INCOMPLETE' });
    expect((await f.flat.read(f.note.path)).revision).toBe(f.note.revision);
    expect((await f.flat.read('personal/renamed.mdx')).markdown).toContain(
      'New draft'
    );
    expect(JSON.parse(await readFile(f.journal, 'utf8')).id).toBe(f.note.id);
  } finally {
    await chmod(backups, 0o700);
  }
  const restarted = createContentStore(f.root);
  expect((await restarted.list()).map((page) => page.path)).toEqual([
    f.note.path,
  ]);
  const [folder] = await readdir(backups);
  expect(
    await readFile(path.join(backups, folder, 'renamed.mdx'), 'utf8')
  ).toContain('New draft');
});

for (const action of ['rename', 'transfer']) {
  for (const phase of ['beforeCommit', 'afterCommit']) {
    test(`actual SIGKILL ${action} ${phase} recovers only the side selected by the index and retains every draft`, async () => {
      const f = await setup();
      const marker = path.join(f.workspace, 'ready');
      const script = `
        import { createContentStore } from ${JSON.stringify(new URL('./content-store.mjs', import.meta.url).href)};
        import { createWorkspaceContentStore } from ${JSON.stringify(new URL('../workspace/workspace-content-store.mjs', import.meta.url).href)};
        import { atomicNoteJson } from ${JSON.stringify(new URL('./note-paths.mjs', import.meta.url).href)};
        import { writeFile } from 'node:fs/promises';
        import path from 'node:path';
        const [root, marker, action, phase, notePath] = process.argv.slice(1);
        const flat = createContentStore(root, { workspaceLayout: false });
        const note = await flat.read(notePath);
        const store = createWorkspaceContentStore(root, flat, { writeJson: (file, value, options = {}) => atomicNoteJson(file, value, file === path.join(root, '.paths.json') ? {
          ...options,
          [phase]: async () => {
            await options[phase]?.();
            await atomicNoteJson(marker, { pid: process.pid });
            await new Promise(() => setInterval(() => {}, 1000));
          }
        } : options) });
        if (action === 'rename') await store.save({ ...note, frontmatter: { title: 'Renamed' }, markdown: note.markdown + '\\nNew local edit' });
        else await store.transfer({ path: note.path, revision: note.revision, workspaceId: 'blog' });`;
      const child = spawn(
        'rtk',
        [
          'proxy',
          process.execPath,
          '--import',
          'tsx',
          '--input-type=module',
          '-e',
          script,
          f.root,
          marker,
          action,
          phase,
          f.note.path,
        ],
        { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
      );
      if (!child.pid) throw new Error('Could not start move writer');
      const writerPid = child.pid;
      const exited = new Promise((resolve) => child.once('exit', resolve));
      let errors = '';
      child.stderr.on('data', (chunk) => {
        errors += chunk;
      });
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            await readFile(marker);
            break;
          } catch {}
          if (attempt > 100 || child.exitCode !== null)
            throw new Error(
              errors || 'Move writer did not reach redirect boundary'
            );
          await delay(50);
        }
        const liveJournal = await readFile(f.journal);
        const liveSource = await readFile(path.join(f.root, f.note.path));
        await expect(createContentStore(f.root).list()).rejects.toMatchObject({
          code: 'WORKSPACE_BUSY',
          status: 503,
        });
        expect(await readFile(f.journal)).toEqual(liveJournal);
        expect(await readFile(path.join(f.root, f.note.path))).toEqual(
          liveSource
        );
        const actualWriter = JSON.parse(await readFile(marker, 'utf8')).pid;
        expect(Number.isSafeInteger(actualWriter) && actualWriter > 1).toBe(
          true
        );
        process.kill(-writerPid, 'SIGKILL');
        await exited;
        // The rtk wrapper can exit before its Node child finishes dying.
        // Observe the actual writer's termination before claiming crash recovery.
        for (let attempt = 0; ; attempt++) {
          try {
            process.kill(actualWriter, 0);
          } catch (cause) {
            if (
              cause &&
              typeof cause === 'object' &&
              'code' in cause &&
              cause.code === 'ESRCH'
            )
              break;
            throw cause;
          }
          if (attempt > 200)
            throw new Error('Killed note writer is still alive');
          await delay(10);
        }
        const restarted = createContentStore(f.root);
        const page = await restarted.read(f.note.path);
        const committed = phase === 'afterCommit';
        expect(page.id).toBe(f.note.id);
        expect(page.frontmatter.custom).toEqual({ keep: null });
        expect(page.markdown).toBe(
          committed && action === 'rename'
            ? `${f.note.markdown}\nNew local edit`
            : f.note.markdown
        );
        expect(page.path).toBe(
          committed
            ? action === 'rename'
              ? 'personal/renamed.mdx'
              : 'blog/original.mdx'
            : f.note.path
        );
        expect(page.workspaceId).toBe(
          committed && action === 'transfer' ? 'blog' : 'personal'
        );
        expect((await restarted.list()).map((note) => note.id)).toEqual([
          f.note.id,
        ]);
        await expect(readFile(f.journal)).rejects.toMatchObject({
          code: 'ENOENT',
        });
        if (!committed) {
          const [folder] = await readdir(path.join(f.workspace, 'backups'));
          const saved = await readFile(
            path.join(
              f.workspace,
              'backups',
              folder,
              action === 'rename' ? 'renamed.mdx' : 'original.mdx'
            ),
            'utf8'
          );
          expect(saved).toContain(
            action === 'rename' ? 'New local edit' : 'workspaceId: blog'
          );
          expect(saved).toContain('<Unknown value={items.map(x => x)} />');
        }
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          process.kill(-writerPid, 'SIGKILL');
          await exited;
        }
      }
    }, 15000);
  }
}

test('a real unwritable journal directory reports that no destination was created and leaves the source unchanged', async () => {
  const f = await setup();
  const before = await readFile(path.join(f.root, f.note.path));
  await chmod(f.root, 0o500);
  try {
    await expect(
      f.store.save({
        ...f.note,
        frontmatter: { title: 'Renamed' },
        markdown: f.note.markdown,
      })
    ).rejects.toMatchObject({
      code: 'NOTE_MOVE_INCOMPLETE',
      message: expect.stringContaining('原筆記未變更'),
    });
    expect(await readFile(path.join(f.root, f.note.path))).toEqual(before);
    await expect(
      readFile(path.join(f.root, 'personal/renamed.mdx'))
    ).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await chmod(f.root, 0o700);
  }
});

test('a lost initial journal confirmation preserves intent and reload safely keeps the original page', async () => {
  const f = await setup();
  const saving = createWorkspaceContentStore(f.root, f.flat, {
    writeJson: (file, value, options) =>
      atomicNoteJson(
        file,
        value,
        file === f.journal
          ? {
              ...options,
              afterCommit: async () => {
                throw new Error('Lost journal confirmation');
              },
            }
          : options
      ),
  });
  await expect(
    saving.save({
      ...f.note,
      frontmatter: { title: 'Renamed' },
      markdown: f.note.markdown,
    })
  ).rejects.toMatchObject({ code: 'NOTE_MOVE_INCOMPLETE' });
  expect(JSON.parse(await readFile(f.journal, 'utf8')).id).toBe(f.note.id);
  const restarted = createContentStore(f.root);
  expect((await restarted.read(f.note.path)).revision).toBe(f.note.revision);
  await expect(readFile(f.journal)).rejects.toMatchObject({ code: 'ENOENT' });
});
