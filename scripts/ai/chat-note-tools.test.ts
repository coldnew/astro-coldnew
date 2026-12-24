import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import mdxComponents from '../../src/mdx-components';
import {
  AI_COMPONENTS,
  changeDiff,
  changeSize,
  checkAiMdx,
  createNoteTools,
  extractImageRefs,
  resolveInside,
} from './chat-note-tools.mjs';

const cleanups: string[] = [];
afterEach(async () => {
  for (const dir of cleanups.splice(0))
    await rm(dir, { recursive: true, force: true });
});

test('every component the AI may add exists on the blog', () => {
  for (const name of AI_COMPONENTS)
    expect(Object.hasOwn(mdxComponents, name), name).toBe(true);
});

test('AI MDX may keep existing code but never add any', () => {
  const before =
    'import X from "y"\n\n總數 {props.total}\n\n<Legacy a={1} />\n';
  // Existing import, expression and unknown component stay allowed.
  expect(() =>
    checkAiMdx(before, `${before}\n新段落，含 \\{大括號\\}。\n`)
  ).not.toThrow();
  expect(() =>
    checkAiMdx(before, `${before}\n<Callout type="note">\n提示\n</Callout>\n`)
  ).not.toThrow();
  expect(() =>
    checkAiMdx('', '<Diagram src="a.html" image="a.png" />\n')
  ).not.toThrow();
  expect(() => checkAiMdx('', 'H<sub>2</sub>O<br />\n')).not.toThrow();

  expect(() => checkAiMdx(before, `${before}\n{process.exit()}\n`)).toThrow(
    /程式運算式/
  );
  expect(() => checkAiMdx(before, `${before}\n{props.total}\n`)).toThrow(
    /程式運算式/
  );
  expect(() => checkAiMdx(before, `${before}\nexport const a = 1\n`)).toThrow(
    /import／export/
  );
  expect(() => checkAiMdx('', '<script>alert(1)</script>\n')).toThrow(
    /<script>/
  );
  expect(() => checkAiMdx('', '<Legacy />\n')).toThrow(/<Legacy>/);
  expect(() => checkAiMdx('', '<Callout {...x}>a</Callout>\n')).toThrow();
  expect(() => checkAiMdx('', '<span onClick="x">a</span>\n')).toThrow(
    /onClick/
  );
  expect(() =>
    checkAiMdx('', '<Bookmark url="javascript:alert(1)" />\n')
  ).toThrow(/連結/);
  expect(() => checkAiMdx('', '<Callout>\n未關閉\n')).toThrow(/無法解析/);
  // Plain Markdown notes are only checked for parsing.
  expect(() => checkAiMdx('', 'a {b} <c>\n', 'md')).not.toThrow();
});

test('change size counts added and removed lines', () => {
  expect(changeSize('a\nb\nc\n', 'a\nB\nc\nd\n')).toEqual({
    added: 2,
    removed: 1,
  });
});

test('paths stay inside the notes folder', async () => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'note-tools-'));
  cleanups.push(base);
  const root = path.join(base, 'pages');
  await mkdir(path.join(root, 'personal', 'note'), { recursive: true });
  await writeFile(path.join(root, 'personal', 'note', 'data.txt'), 'x');
  await writeFile(path.join(base, 'server-settings.json'), '{}');
  await symlink(
    path.join(base, 'server-settings.json'),
    path.join(root, 'personal', 'note', 'link.txt')
  );
  await expect(resolveInside(root, 'personal/note/data.txt')).resolves.toMatch(
    /data\.txt$/
  );
  for (const bad of [
    '../server-settings.json',
    'personal/../../server-settings.json',
    '/etc/passwd',
    'C:/x',
    'personal/.hidden',
    'personal//note',
    '',
  ])
    await expect(resolveInside(root, bad), bad).rejects.toThrow(/路徑|需要/);
  await expect(resolveInside(root, 'personal/note/link.txt')).rejects.toThrow(
    /路徑必須/
  );
  await expect(resolveInside(root, 'personal/none.txt')).rejects.toThrow(
    /找不到/
  );
});

test('extractImageRefs and read_note_images resolve colocated and https images and skip insecure or missing ones', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-img-'));
  cleanups.push(root);
  await mkdir(path.join(root, 'personal', 'my-note'), { recursive: true });
  // 1x1 PNG bytes
  const pngBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64'
  );
  await writeFile(path.join(root, 'personal', 'my-note', 'a.png'), pngBytes);
  const mdx = [
    '![shot](my-note/a.png)',
    '![ext](https://example.com/x.png)',
    '![insecure](http://example.com/y.png)',
    '<ImageGridItem src="./my-note/missing.jpg" />',
  ].join('\n');
  expect(extractImageRefs(mdx)).toEqual([
    { ref: 'my-note/a.png', alt: 'shot' },
    { ref: 'https://example.com/x.png', alt: 'ext', external: true },
    { ref: './my-note/missing.jpg', alt: '' },
  ]);

  const tools = createNoteTools({
    root,
    store: { read: async () => ({}) },
    save: async () => ({}),
    checkpoint: async () => null,
  });
  const context = {
    pages: [
      {
        id: 'p1',
        title: 'My Note',
        path: 'personal/my-note.mdx',
        markdown: mdx,
      },
    ],
    sources: new Set(),
    changes: [],
  };
  const result = await tools.run('read_note_images', { id: 'p1' }, context);
  expect(result.total).toBe(3);
  expect(result.images).toHaveLength(2);
  expect(result.images[0].mimeType).toBe('image/png');
  expect(result.images[0].dataUrl).toMatch(/^data:image\/png;base64,/);
  expect(result.images[1]).toMatchObject({
    path: 'https://example.com/x.png',
    external: true,
    dataUrl: 'https://example.com/x.png',
  });
  expect(result.skipped).toEqual([
    { path: './my-note/missing.jpg', reason: 'not_found' },
  ]);
});

test('changeDiff produces compact +/- line preview', () => {
  expect(changeDiff('a\nb\nc\n', 'a\nB\nc\nd\n')).toBe('- b\n+ B\n+ d');
});
