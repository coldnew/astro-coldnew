import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import { resolveAiContext } from './ai-context.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ai-context-'));
  roots.push(root);
  const store = createContentStore(root);
  const source = await store.save({
    path: 'reference.mdx',
    frontmatter: { title: '參考筆記', workspaceId: 'blog', custom: 'keep' },
    markdown: 'Only explicitly chosen source.\n\n<Unknown keep={value} />',
  });
  await store.save({
    path: 'private.mdx',
    frontmatter: { title: 'Private', workspaceId: 'personal' },
    markdown: 'Never send this note.',
  });
  const reference = {
    id: source.id,
    path: source.path,
    revision: source.revision,
  };
  return { store, source, reference };
}

test('references use exact server-side MDX snapshots and never include unselected notes', async () => {
  const { store, source, reference } = await fixture();
  const input = {
    context: 'Only selected text.',
    instruction: 'Compare',
    sources: [{ ...reference, markdown: 'Forged client body' }],
  };
  const result = await resolveAiContext(store, input);
  expect(result.context).toContain('Only selected text.');
  expect(result.context).toContain(`page:${source.id}`);
  expect(result.context).toContain('<Unknown keep={value} />');
  expect(result.context).not.toContain('Forged client body');
  expect(result.context).not.toContain('Never send');
  expect(await store.read(source.path)).toEqual(source);
  expect(
    (await resolveAiContext(store, { context: 'Only selected text.' })).context
  ).toBe('Only selected text.');
});

test('changed, deleted, missing, mismatched and duplicate references fail before generation', async () => {
  const { store, source, reference } = await fixture();
  const resolve = (sources: unknown) =>
    resolveAiContext(store, { context: '', sources });
  await expect(
    resolve([{ ...reference, id: 'another-page' }])
  ).rejects.toMatchObject({ status: 409 });
  await expect(resolve([reference, reference])).rejects.toMatchObject({
    status: 400,
  });
  await expect(
    resolve([{ ...reference, path: 'missing.mdx' }])
  ).rejects.toMatchObject({ status: 404 });
  const changed = await store.save({
    path: source.path,
    revision: source.revision,
    frontmatter: source.frontmatter,
    markdown: 'Changed outside the conversation',
  });
  await expect(resolve([reference])).rejects.toMatchObject({ status: 409 });
  await store.trash({ path: changed.path, revision: changed.revision });
  const trashed = await store.read(changed.path);
  await expect(
    resolve([{ ...reference, revision: trashed.revision }])
  ).rejects.toMatchObject({ status: 409 });
});

test('invalid references and oversized combined context are rejected without truncation', async () => {
  const { store, reference } = await fixture();
  for (const sources of [
    {},
    [null],
    [{ path: reference.path }],
    Array(6).fill(reference),
  ])
    await expect(
      resolveAiContext(store, { context: '', sources })
    ).rejects.toMatchObject({ status: 400 });
  await expect(
    resolveAiContext(store, {
      context: 'x'.repeat(80000),
      sources: [reference],
    })
  ).rejects.toThrow('80,000');
});
