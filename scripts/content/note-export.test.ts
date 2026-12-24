import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { unzipSync } from 'fflate';
import { afterEach, expect, test } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { exportNotes } from './note-export.mjs';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

test('exports original MDX and attachments for only the selected workspace', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-export-'));
  roots.push(root);
  await mkdir(path.join(root, 'blog', '題目'), { recursive: true });
  const source =
    '---\nid: page-one\nworkspaceId: blog\ntitle: 題目\ncustom: { keep: true }\n---\n\n<img src="題目/pic.png" />\n<Unknown value={1} />\n';
  await writeFile(path.join(root, 'blog', '題目.mdx'), source);
  await writeFile(
    path.join(root, 'blog', '題目', 'pic.png'),
    Buffer.from([1, 2, 3])
  );
  await writeFile(path.join(root, 'blog', '題目', '.hidden'), 'private');
  // The workspace ledger (finance:split) never leaves through an export.
  await mkdir(path.join(root, 'blog', '.finance'), { recursive: true });
  await writeFile(
    path.join(root, 'blog', '.finance', 'accounts.jsonl'),
    '{}\n'
  );
  await writeFile(
    path.join(root, 'other.mdx'),
    '---\nid: page-two\nworkspaceId: other\n---\n\nsecret'
  );
  await writeFile(
    path.join(root, 'blog', 'trashed.mdx'),
    '---\nid: page-three\nworkspaceId: blog\ndeletedAt: 2026-11-24T00:00:00Z\n---\n\ntrash'
  );
  await symlink(
    path.join(root, 'other.mdx'),
    path.join(root, 'blog', '題目', 'escape.mdx')
  );
  const store = createContentStore(root);
  const archive = await exportNotes({
    store,
    root,
    workspaceId: 'blog',
    format: 'zip',
  });
  const entries = unzipSync(archive.bytes);
  expect(new TextDecoder().decode(entries['blog/題目.mdx'])).toBe(source);
  expect(entries['blog/題目/pic.png']).toEqual(new Uint8Array([1, 2, 3]));
  expect(Object.keys(entries)).toEqual(['blog/題目.mdx', 'blog/題目/pic.png']);
  const streamed = await exportNotes({
    store,
    root,
    workspaceId: 'blog',
    format: 'zip',
    stream: true,
  });
  if (typeof streamed.stream !== 'function')
    throw new Error('missing ZIP stream');
  const output: Buffer[] = [];
  const response = new PassThrough();
  response.on('data', (chunk: Buffer) => output.push(chunk));
  await streamed.stream(response as unknown as ServerResponse);
  expect(unzipSync(Buffer.concat(output))['blog/題目.mdx']).toEqual(
    entries['blog/題目.mdx']
  );
  const plain = await exportNotes({
    store,
    root,
    workspaceId: 'blog',
    pageId: 'page-one',
    format: 'mdx',
  });
  expect(plain.bytes.toString()).toBe(source);
  expect(await readFile(path.join(root, 'blog', '題目.mdx'), 'utf8')).toBe(
    source
  );
});

test("a page's zip carries its subtree, not its siblings or trashed children", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-export-tree-'));
  roots.push(root);
  const page = (id: string, parentId = '', extra = '') =>
    `---\nid: ${id}\nworkspaceId: personal\ntitle: ${id}\n${parentId ? `parentId: ${parentId}\n` : ''}${extra}---\n\n${id}\n`;
  await mkdir(path.join(root, 'child'), { recursive: true });
  await writeFile(path.join(root, 'top.mdx'), page('top'));
  await writeFile(path.join(root, 'child.mdx'), page('child', 'top'));
  await writeFile(path.join(root, 'child', 'pic.png'), Buffer.from([7]));
  await writeFile(
    path.join(root, 'grandchild.mdx'),
    page('grandchild', 'child')
  );
  await writeFile(path.join(root, 'sibling.mdx'), page('sibling'));
  await writeFile(
    path.join(root, 'gone.mdx'),
    page('gone', 'top', 'deletedAt: 2026-12-01T00:00:00Z\n')
  );
  const store = createContentStore(root);
  const archive = await exportNotes({
    store,
    root,
    workspaceId: 'personal',
    pageId: 'top',
    format: 'zip',
  });
  expect(Object.keys(unzipSync(archive.bytes)).sort()).toEqual([
    'child.mdx',
    'child/pic.png',
    'grandchild.mdx',
    'top.mdx',
  ]);
  // MDX stays the one page.
  const plain = await exportNotes({
    store,
    root,
    workspaceId: 'personal',
    pageId: 'top',
    format: 'mdx',
  });
  expect(plain.bytes.toString()).toBe(page('top'));
});
