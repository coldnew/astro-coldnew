import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createNotePatch } from '../../src/lib/note-patch';
import { createContentStore } from './content-store.mjs';
import { createReliableNoteSave } from './reliable-note-save.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup(workspaceLayout = true) {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'reliable-save-'))
  );
  roots.push(root);
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  if (workspaceLayout)
    await writeFile(
      path.join(pages, '.layout.json'),
      JSON.stringify({ version: 1, layout: 'workspace-title' })
    );
  const directory = path.join(root, 'operations/saves');
  const store = createContentStore(pages);
  let writes = 0;
  const save = async (payload) => {
    writes++;
    return store.save(payload);
  };
  const restart = (write = save) =>
    createReliableNoteSave({
      directory,
      store: createContentStore(pages),
      save: write,
    });
  const request = (title = 'Same title') => ({
    requestId: randomUUID(),
    ...(workspaceLayout ? {} : { path: `${title}.mdx` }),
    frontmatter: { title, workspaceId: 'personal', custom: 'PRIVATE METADATA' },
    markdown: 'PRIVATE BODY MUST NOT ENTER RECEIPT',
  });
  return {
    root,
    pages,
    directory,
    store,
    restart,
    request,
    writes: () => writes,
  };
}

test.each([
  false,
  true,
])('untitled creation keeps one UID and immutable receipt across restart (workspace layout %s)', async (layout) => {
  const f = await setup(layout);
  const request = { ...f.request(''), path: undefined };
  const first = await f.restart().execute(request);
  expect(first.post.path).toBe(
    `${layout ? 'personal/' : ''}${first.post.id}.mdx`
  );
  expect(first.post.frontmatter.title).toBeUndefined();
  const replay = await f.restart().execute(request);
  expect(replay.post.id).toBe(first.post.id);
  expect(replay.post.revision).toBe(first.post.revision);
  expect(f.writes()).toBe(1);
  expect(await f.store.list()).toHaveLength(1);
});

test.each([
  false,
  true,
])('recreating the service replays the confirmed create without duplicating a note (workspace layout %s)', async (layout) => {
  const f = await setup(layout);
  const request = f.request();
  const first = await f.restart().execute(request);
  const replay = await f.restart().execute({
    ...request,
    frontmatter: {
      custom: request.frontmatter.custom,
      workspaceId: 'personal',
      title: 'Same title',
    },
  });
  expect(replay.replayed).toBe(true);
  expect(replay.post.id).toBe(first.post.id);
  expect(f.writes()).toBe(1);
  expect(await f.store.list()).toHaveLength(1);
  const receipt = await readFile(
    path.join(f.directory, `${request.requestId}.json`),
    'utf8'
  );
  expect(receipt).not.toContain('PRIVATE BODY');
  expect(receipt).not.toContain('PRIVATE METADATA');
  expect(
    (await stat(path.join(f.directory, `${request.requestId}.json`))).mode &
      0o777
  ).toBe(0o600);
  expect(first.post.frontmatter.custom).toBe('PRIVATE METADATA');
});

test('parallel retries share one write, while independent same-title notes remain distinct', async () => {
  const f = await setup();
  const request = f.request();
  const [one, two] = await Promise.all([
    f.restart().execute(request),
    f.restart().execute(request),
  ]);
  expect(one.post.id).toBe(two.post.id);
  expect(f.writes()).toBe(1);
  const independent = await f.restart().execute(f.request());
  expect(independent.post.id).not.toBe(one.post.id);
  expect(await f.store.list()).toHaveLength(2);
});
test('nullable recovery metadata survives replay and its preservation policy is immutable', async () => {
  const f = await setup();
  const request = {
    ...f.request(),
    frontmatter: {
      title: 'Recovery',
      workspaceId: 'personal',
      published: false,
      customNull: null,
    },
    preserveEmptyFields: ['customNull'],
  };
  const first = await f.restart().execute(request);
  expect(first.post.frontmatter.customNull).toBeNull();
  expect((await f.restart().execute(request)).post.id).toBe(first.post.id);
  await expect(
    f.restart().execute({ ...request, preserveEmptyFields: [] })
  ).rejects.toMatchObject({ status: 409 });
  expect(f.writes()).toBe(1);
});

test('reusing an identity with different input is rejected rather than changing an existing note', async () => {
  const f = await setup();
  const request = f.request();
  const first = await f.restart().execute(request);
  await expect(
    f.restart().execute({ ...request, markdown: 'Different input' })
  ).rejects.toMatchObject({ status: 409 });
  expect((await f.store.read(first.post.path)).revision).toBe(
    first.post.revision
  );
  expect(f.writes()).toBe(1);
});

test('lost update acknowledgements replay safely, but later external changes are never overwritten', async () => {
  const f = await setup();
  const first = await f.restart().execute(f.request());
  const update = {
    requestId: randomUUID(),
    path: first.post.path,
    revision: first.post.revision,
    frontmatter: {},
    markdown: 'Updated once',
  };
  const updated = await f.restart().execute(update);
  expect((await f.restart().execute(update)).post.revision).toBe(
    updated.post.revision
  );
  expect(f.writes()).toBe(2);
  const remote = await f.store.save({
    path: updated.post.path,
    revision: updated.post.revision,
    frontmatter: {},
    markdown: 'Changed elsewhere',
  });
  await expect(f.restart().execute(update)).rejects.toMatchObject({
    status: 409,
  });
  expect((await f.store.read(remote.path)).markdown).toBe('Changed elsewhere');
  expect(f.writes()).toBe(2);
});

test('a file committed before the final API response is recoverable from its recorded revision', async () => {
  const f = await setup();
  const request = f.request();
  const failed = f.restart(async (payload) =>
    f.store.save({
      ...payload,
      commitWrite: async (candidate) => {
        await payload.commitWrite(candidate);
        throw new Error('Connection lost after file commit');
      },
    })
  );
  await expect(failed.execute(request)).rejects.toThrow('Connection lost');
  const record = JSON.parse(
    await readFile(path.join(f.directory, `${request.requestId}.json`), 'utf8')
  );
  expect(record.state).toBe('committed');
  const replay = await f.restart().execute(request);
  expect(replay.replayed).toBe(true);
  expect(replay.post.revision).toBe(record.expectedRevision);
  expect(await f.store.list()).toHaveLength(1);
});

test('a known failure before writing can retry with the same allocated document identity', async () => {
  const f = await setup();
  const request = f.request();
  await expect(
    f
      .restart(async (payload) =>
        f.store.save({
          ...payload,
          prepareWrite: async (candidate) => {
            await payload.prepareWrite(candidate);
            throw new Error('Disk unavailable before write');
          },
        })
      )
      .execute(request)
  ).rejects.toThrow('Disk unavailable');
  expect(await f.store.list()).toHaveLength(0);
  const record = JSON.parse(
    await readFile(path.join(f.directory, `${request.requestId}.json`), 'utf8')
  );
  expect(record.state).toBe('not-applied');
  const retried = await f.restart().execute(request);
  expect(retried.post.id).toBe(record.documentId);
  expect(await f.store.list()).toHaveLength(1);
});

test('a permanently deleted confirmed creation is not silently recreated by an old retry', async () => {
  const f = await setup();
  const request = f.request();
  const first = await f.restart().execute(request);
  const trashed = await f.store.trash(first.post);
  await f.store.purge(trashed);
  await expect(f.restart().execute(request)).rejects.toMatchObject({
    status: 409,
  });
  expect(await f.store.list()).toHaveLength(0);
});

test('renamed title paths retain their identity and replay without recreating the old filename', async () => {
  const f = await setup();
  const first = await f.restart().execute(f.request());
  const update = {
    requestId: randomUUID(),
    path: first.post.path,
    revision: first.post.revision,
    frontmatter: { title: 'Renamed title' },
    markdown: first.post.markdown,
  };
  const changed = await f.restart().execute(update);
  expect(changed.post.id).toBe(first.post.id);
  expect(changed.post.path).not.toBe(first.post.path);
  const replay = await f.restart().execute(update);
  expect(replay.post.path).toBe(changed.post.path);
  expect(replay.replayed).toBe(true);
  expect(await f.store.list()).toHaveLength(1);
});

test('configured workspace aliases resolve while internal operation-directory symlinks stay rejected', async () => {
  const f = await setup();
  const alias = path.join(f.root, 'workspace-alias');
  await symlink(f.root, alias);
  const service = createReliableNoteSave({
    directory: path.join(alias, 'operations/saves'),
    baseDirectory: alias,
    store: f.store,
    save: (payload) => f.store.save(payload),
  });
  expect((await service.execute(f.request())).post.id).toBeTruthy();
  const other = await setup();
  const outside = path.join(other.root, 'outside');
  await mkdir(outside);
  await symlink(outside, path.join(other.root, 'operations'));
  const rejected = createReliableNoteSave({
    directory: other.directory,
    baseDirectory: other.root,
    store: other.store,
    save: (payload) => other.store.save(payload),
  });
  await expect(rejected.execute(other.request())).rejects.toMatchObject({
    status: 409,
  });
  expect(await other.store.list()).toHaveLength(0);
});

test('only known uncommitted revision conflicts authorize automatic rebasing', async () => {
  const f = await setup();
  const first = await f.restart().execute(f.request());
  const update = {
    requestId: randomUUID(),
    path: first.post.path,
    revision: first.post.revision,
    frontmatter: {},
    markdown: 'Local',
  };
  const remote = await f.store.save({ ...update, markdown: 'Remote' });
  for (let attempt = 0; attempt < 2; attempt++)
    await expect(f.restart().execute(update)).rejects.toMatchObject({
      status: 409,
      code: 'NOTE_SAVE_REVISION_CONFLICT',
    });
  expect((await f.store.read(remote.path)).markdown).toBe('Remote');
  const applied = {
    ...update,
    requestId: randomUUID(),
    revision: remote.revision,
  };
  const saved = await f.restart().execute(applied);
  await f.store.save({
    ...applied,
    revision: saved.post.revision,
    markdown: 'Later remote',
  });
  await expect(f.restart().execute(applied)).rejects.not.toHaveProperty(
    'code',
    'NOTE_SAVE_REVISION_CONFLICT'
  );
});

test('incremental requests replay after restart, reject stale/wrong identities and keep immutable receipts', async () => {
  const f = await setup();
  const created = await f
    .restart()
    .execute({ ...f.request(), markdown: 'Paragraph.\n\n'.repeat(100) });
  const source = created.post;
  const target = source.markdown.replace('Paragraph.', 'Edited paragraph.');
  const patch = createNotePatch(
    source.id,
    source.revision,
    source.markdown,
    target
  );
  expect(patch).toBeDefined();
  const input = {
    requestId: randomUUID(),
    path: source.path,
    revision: source.revision,
    frontmatter: {},
    patch,
  };
  const saved = await f.restart().execute(input);
  expect(saved.post.markdown).toBe(target);
  expect((await f.restart().execute(input)).replayed).toBe(true);
  await expect(
    f.restart().execute({ ...input, requestId: randomUUID() })
  ).rejects.toMatchObject({ status: 409, code: 'NOTE_SAVE_REVISION_CONFLICT' });
  await expect(
    f.restart().execute({ ...input, patch: { ...patch, changes: [] } })
  ).rejects.toMatchObject({ status: 409 });
  const wrong = createNotePatch(
    'other',
    saved.post.revision,
    saved.post.markdown,
    `${target}More.`
  );
  await expect(
    f.restart().execute({
      ...input,
      requestId: randomUUID(),
      revision: saved.post.revision,
      patch: wrong,
    })
  ).rejects.toMatchObject({ status: 409 });
  expect((await f.store.read(source.path)).markdown).toBe(target);
  const receipt = await readFile(
    path.join(f.directory, `${input.requestId}.json`),
    'utf8'
  );
  expect(receipt).not.toContain('Edited paragraph');
});

test('incremental writes reject changed original text and invalid MDX before committing', async () => {
  const f = await setup();
  const { post } = await f
    .restart()
    .execute({ ...f.request(), markdown: 'Paragraph.\n\n'.repeat(100) });
  const target = post.markdown.replace('Paragraph.', 'Edited.');
  const patch = createNotePatch(post.id, post.revision, post.markdown, target);
  expect(patch).toBeDefined();
  const input = {
    requestId: randomUUID(),
    path: post.path,
    revision: post.revision,
    frontmatter: {},
    patch,
  };
  await expect(
    f.restart().execute({
      ...input,
      patch: {
        ...patch,
        changes: [{ from: 0, to: 1, oldText: 'X', insert: 'Y' }],
      },
    })
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    f.restart().execute({
      ...input,
      requestId: randomUUID(),
      patch: {
        ...patch,
        changes: [{ from: 0, to: 0, oldText: '', insert: '<Broken' }],
      },
    })
  ).rejects.toMatchObject({ status: 409 });
  expect((await f.store.read(post.path)).revision).toBe(post.revision);
});
