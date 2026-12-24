import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, expect, test, vi } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import { exportBlog } from '../export-blog.mjs';
import { atomicJson, createPublicationStore } from './publication-store.mjs';

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'publication-recovery-'))
  );
  roots.push(root);
  const notesRoot = path.join(root, 'notes');
  const publicationsRoot = path.join(root, 'publications');
  await mkdir(notesRoot);
  await mkdir(publicationsRoot);
  const notes = createContentStore(notesRoot);
  const publications = createPublicationStore(publicationsRoot, { notesRoot });
  const note = await notes.save({
    path: 'note.mdx',
    frontmatter: { title: 'Note', custom: { keep: null } },
    markdown: 'Complete **body** 中文🙂\n',
  });
  return {
    root,
    notesRoot,
    publicationsRoot,
    notes,
    publications,
    note,
    manifest: path.join(publicationsRoot, 'manifest.json'),
  };
}

test('a corrupt existing asset cannot be selected into a publication and is never overwritten', async () => {
  const { publicationsRoot, notesRoot, notes, publications, note, manifest } =
    await setup();
  const bytes = Buffer.from('complete image');
  await writeFile(path.join(notesRoot, 'image.png'), bytes);
  const hash = createHash('sha256').update(bytes).digest('hex');
  await mkdir(path.join(publicationsRoot, 'assets'));
  const asset = path.join(publicationsRoot, 'assets', `${hash}.png`);
  await writeFile(asset, 'incomplete');
  const withImage = await notes.save({
    ...note,
    markdown: '![image](image.png)',
  });
  await expect(publications.publish(withImage)).rejects.toMatchObject({
    code: 'PUBLICATION_PREPARATION_FAILED',
  });
  expect(await readFile(asset, 'utf8')).toBe('incomplete');
  await expect(readFile(manifest)).rejects.toMatchObject({ code: 'ENOENT' });
  expect((await notes.read(note.path)).revision).toBe(withImage.revision);
});

test('a symlink asset target is rejected without changing the file it points to', async () => {
  const { root, publicationsRoot, notesRoot, notes, publications, note } =
    await setup();
  const bytes = Buffer.from('complete image');
  await writeFile(path.join(notesRoot, 'image.png'), bytes);
  const hash = createHash('sha256').update(bytes).digest('hex');
  await mkdir(path.join(publicationsRoot, 'assets'));
  const outside = path.join(root, 'outside');
  await writeFile(outside, bytes);
  await symlink(outside, path.join(publicationsRoot, 'assets', `${hash}.png`));
  const withImage = await notes.save({
    ...note,
    markdown: '![image](image.png)',
  });
  await expect(publications.publish(withImage)).rejects.toMatchObject({
    code: 'PUBLICATION_PREPARATION_FAILED',
  });
  expect(await readFile(outside)).toEqual(bytes);
  expect((await publications.active()).length).toBe(0);
});

test('a corrupt orphan snapshot at its content address is not accepted on a new publish', async () => {
  const { publicationsRoot, publications, note, manifest } = await setup();
  vi.spyOn(Date.prototype, 'toISOString').mockReturnValue(
    '2026-11-09T00:00:00.000Z'
  );
  const first = await publications.publish(note);
  const file = path.join(
    publicationsRoot,
    'snapshots',
    `${first.publication.snapshot}.json`
  );
  await rm(manifest);
  await writeFile(file, '{"incomplete":');
  await expect(publications.publish(note)).rejects.toMatchObject({
    code: 'PUBLICATION_PREPARATION_FAILED',
  });
  await expect(readFile(manifest)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await readFile(file, 'utf8')).toBe('{"incomplete":');
});

test('atomic JSON cleans an aborted preparation and leaves the previous complete file', async () => {
  const { manifest } = await setup();
  await atomicJson(manifest, { before: true });
  await expect(
    atomicJson(
      manifest,
      { after: true },
      {
        beforeCommit: async () => {
          throw new Error('Stop before rename');
        },
      }
    )
  ).rejects.toThrow('Stop before rename');
  expect(JSON.parse(await readFile(manifest, 'utf8'))).toEqual({
    before: true,
  });
  expect(await readdir(path.dirname(manifest))).toEqual(['manifest.json']);
});

test('atomic JSON reports a committed but unconfirmed result and keeps the complete new file', async () => {
  const { manifest } = await setup();
  await atomicJson(manifest, { before: true });
  await expect(
    atomicJson(
      manifest,
      { after: true },
      {
        afterCommit: async () => {
          throw new Error('Lost directory confirmation');
        },
      }
    )
  ).rejects.toMatchObject({ code: 'ATOMIC_JSON_UNCONFIRMED', status: 503 });
  expect(JSON.parse(await readFile(manifest, 'utf8'))).toEqual({ after: true });
  expect(await readdir(path.dirname(manifest))).toEqual(['manifest.json']);
});

test('malformed or unsupported manifests fail with an actionable error and preserve bytes', async () => {
  const { publications, manifest, note } = await setup();
  for (const raw of [
    '{"entries":',
    '{"version":900,"entries":{}}',
    '{"version":1,"entries":[]}',
    '{"version":1,"entries":{"broken":null}}',
    '{"version":1,"entries":{"broken":{"pageId":"broken"}}}',
  ]) {
    await writeFile(manifest, raw);
    await expect(publications.publish(note)).rejects.toMatchObject({
      code: 'PUBLICATION_MANIFEST_INVALID',
      status: 409,
    });
    expect(await readFile(manifest, 'utf8')).toBe(raw);
  }
});

test('independent store instances preserve concurrent publications in one process', async () => {
  const { notesRoot, publicationsRoot, notes, note } = await setup();
  const second = await notes.save({
    path: 'second.mdx',
    frontmatter: { title: 'Second' },
    markdown: 'Second complete body',
  });
  const a = createPublicationStore(publicationsRoot, { notesRoot });
  const b = createPublicationStore(publicationsRoot, { notesRoot });
  await Promise.all([a.publish(note), b.publish(second)]);
  expect((await a.active()).map((entry) => entry.pageId).sort()).toEqual(
    [note.id, second.id].sort()
  );
});

test('an external manifest edit during preparation is preserved and rejects the stale switch', async () => {
  const { notesRoot, publicationsRoot, notes, note, manifest } = await setup();
  let external = '';
  const racing = createPublicationStore(publicationsRoot, {
    notesRoot,
    writeManifest: async (file, value, options) => {
      external = JSON.stringify({
        version: 1,
        entries: {},
        future: { keep: 'external 中文🙂' },
      });
      await writeFile(manifest, external);
      return atomicJson(file, value, options);
    },
  });
  await expect(racing.publish(note)).rejects.toMatchObject({
    code: 'PUBLICATION_MANIFEST_CHANGED',
    status: 409,
  });
  expect(await readFile(manifest, 'utf8')).toBe(external);
  expect((await notes.read(note.path)).revision).toBe(note.revision);
  const restarted = createPublicationStore(publicationsRoot, { notesRoot });
  await restarted.publish(note);
  expect(JSON.parse(await readFile(manifest, 'utf8')).future).toEqual({
    keep: 'external 中文🙂',
  });
});

test('real disk failure preserves the previous selection, and an explicit fresh retry reuses complete assets', async () => {
  const { notesRoot, publicationsRoot, publications, notes, note, manifest } =
    await setup();
  const first = await publications.publish(note);
  const original = await readFile(manifest, 'utf8');
  await writeFile(path.join(notesRoot, 'image.png'), 'new complete image');
  const changed = await notes.save({
    ...note,
    markdown: 'New body ![image](image.png)\n',
  });
  for (const directory of [
    path.join(publicationsRoot, 'snapshots'),
    publicationsRoot,
  ]) {
    await chmod(directory, 0o500);
    try {
      await expect(
        publications.publish(changed, {}, first.publication.snapshot)
      ).rejects.toMatchObject({
        code:
          directory === publicationsRoot
            ? 'PUBLICATION_WRITE_UNCONFIRMED'
            : 'PUBLICATION_PREPARATION_FAILED',
      });
      expect(await readFile(manifest, 'utf8')).toBe(original);
    } finally {
      await chmod(directory, 0o700);
    }
  }
  const restarted = createPublicationStore(publicationsRoot, { notesRoot });
  expect((await restarted.status(changed)).publication.snapshot).toBe(
    first.publication.snapshot
  );
  const next = await restarted.publish(changed, {}, first.publication.snapshot);
  expect(next.publication.snapshot).not.toBe(first.publication.snapshot);
  expect(await readdir(path.join(publicationsRoot, 'assets'))).toHaveLength(1);
  expect((await notes.read(note.path)).revision).toBe(changed.revision);
});

for (const action of ['publish', 'withdraw']) {
  test(`${action} reports a lost manifest confirmation and reload finds the complete committed state`, async () => {
    const { notesRoot, publicationsRoot, publications, note } = await setup();
    const first = await publications.publish(note);
    const uncertain = createPublicationStore(publicationsRoot, {
      notesRoot,
      writeManifest: (file, value, options) =>
        atomicJson(file, value, {
          ...options,
          afterCommit: async () => {
            throw new Error('Lost confirmation');
          },
        }),
    });
    await expect(
      action === 'withdraw'
        ? uncertain.withdraw(note.id, first.publication.snapshot)
        : uncertain.publish(
            note,
            { description: 'New public description' },
            first.publication.snapshot
          )
    ).rejects.toMatchObject({
      code: 'PUBLICATION_WRITE_UNCONFIRMED',
      status: 503,
    });
    const restarted = createPublicationStore(publicationsRoot, { notesRoot });
    const state = await restarted.status(note);
    if (action === 'withdraw') {
      expect(state.publication).toBeNull();
      expect(state.previousPublication.snapshot).toBe(
        first.publication.snapshot
      );
    } else {
      expect(state.publication.metadata.description).toBe(
        'New public description'
      );
      expect(state.publication.snapshot).not.toBe(first.publication.snapshot);
    }
    expect((await restarted.snapshot(first.publication)).markdown).toBe(
      note.markdown
    );
  });
}

for (const phase of ['beforeCommit', 'afterCommit']) {
  test(`actual SIGKILL ${phase} leaves a complete selection and restart does not select orphan snapshots`, async () => {
    const { root, notesRoot, publicationsRoot, notes, publications, note } =
      await setup();
    const first = await publications.publish(note);
    await writeFile(
      path.join(notesRoot, 'image.png'),
      'complete immutable image'
    );
    const changed = await notes.save({
      ...note,
      markdown: 'New selected body 中文🙂 ![image](image.png)\n',
    });
    const marker = path.join(root, 'ready');
    const moduleUrl = new URL('./publication-store.mjs', import.meta.url).href;
    const contentUrl = new URL('../content/content-store.mjs', import.meta.url)
      .href;
    const script = `
      import { atomicJson, createPublicationStore } from ${JSON.stringify(moduleUrl)};
      import { createContentStore } from ${JSON.stringify(contentUrl)};
      import { writeFile } from 'node:fs/promises';
      const [notesRoot, root, phase, marker, expected, notePath] = process.argv.slice(1);
      const note = await createContentStore(notesRoot).read(notePath);
      const store = createPublicationStore(root, { notesRoot, writeManifest: (file, value, options) => atomicJson(file, value, {
        ...options,
        [phase]: async () => {
          await options[phase]?.();
          await writeFile(marker, 'ready');
          await new Promise(() => setInterval(() => {}, 1000));
        }
      }) });
      await store.publish(note, {}, expected);`;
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
        notesRoot,
        publicationsRoot,
        phase,
        marker,
        first.publication.snapshot,
        changed.path,
      ],
      { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    if (!child.pid) throw new Error('Could not start publication writer');
    const writerPid = child.pid;
    // The direct child is `rtk proxy`; the writer holding the SQLite lock is
    // its node child. Wait until the whole process group is gone.
    const childExited = new Promise((resolve) => child.once('exit', resolve));
    const exited = childExited.then(async () => {
      for (let attempt = 0; attempt < 200; attempt++) {
        try {
          process.kill(-writerPid, 0);
        } catch {
          return;
        }
        await delay(25);
      }
      throw new Error('Publication writer process group did not exit');
    });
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
          throw new Error(errors || 'Writer did not reach manifest boundary');
        await delay(50);
      }
      await expect(
        publications.publish(changed, {}, first.publication.snapshot)
      ).rejects.toMatchObject({ code: 'PUBLICATION_BUSY', status: 409 });
      process.kill(-writerPid, 'SIGKILL');
      await exited;
      const restarted = createPublicationStore(publicationsRoot, { notesRoot });
      const selected = await restarted.active();
      expect(selected).toHaveLength(1);
      expect(selected[0].data.markdown).toBe(
        phase === 'beforeCommit' ? note.markdown : changed.markdown
      );
      expect(selected[0].snapshot === first.publication.snapshot).toBe(
        phase === 'beforeCommit'
      );
      for (const asset of selected[0].data.assets) {
        expect(
          createHash('sha256')
            .update(await readFile(path.join(publicationsRoot, asset.blob)))
            .digest('hex')
        ).toBe(asset.digest);
      }
      const output = path.join(root, 'export');
      await exportBlog({ notesRoot, root: publicationsRoot, output });
      const exported = await readFile(
        path.join(output, 'blog', selected[0].exportPath),
        'utf8'
      );
      expect(exported).toContain(
        phase === 'beforeCommit'
          ? 'Complete **body** 中文🙂'
          : 'New selected body 中文🙂'
      );
      expect((await notes.read(note.path)).revision).toBe(changed.revision);
      // Only an explicit publish changes the pre-commit result. No orphan scan
      // or automatic replay is involved in reopening this store.
      await restarted.publish(changed, {}, selected[0].snapshot);
      expect((await restarted.active())[0].data.markdown).toBe(
        changed.markdown
      );
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        process.kill(-writerPid, 'SIGKILL');
        await exited;
      }
    }
  }, 15000);
}
