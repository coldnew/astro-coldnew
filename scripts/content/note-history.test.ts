import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { CHECKPOINT_WINDOW_MS, createNoteHistory } from './note-history.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'note-history-'));
  roots.push(root);
  let time = Date.parse('2026-11-06T10:00:00.000Z');
  const history = createNoteHistory(root, { now: () => new Date(time) });
  return { root, history, advance: (ms: number) => (time += ms) };
}
const file = (title: string, body: string) =>
  `---\ntitle: ${title}\nid: p1\n---\n${body}`;

test('keeps one checkpoint per editing burst and lists newest first', async () => {
  const { history, advance } = await setup();
  expect(await history.checkpoint('p1', file('A', 'one\n'))).toBeTruthy();
  advance(60_000);
  // Within the window: merged into the first checkpoint.
  expect(await history.checkpoint('p1', file('A', 'two\n'))).toBeNull();
  advance(CHECKPOINT_WINDOW_MS);
  expect(await history.checkpoint('p1', file('B', 'three\n'))).toBeTruthy();
  // Identical content is never stored twice, even when forced.
  expect(
    await history.checkpoint('p1', file('B', 'three\n'), { force: true })
  ).toBeNull();
  advance(1000);
  expect(
    await history.checkpoint('p1', file('C', 'four\n'), { force: true })
  ).toBeTruthy();
  const versions = await history.list('p1');
  expect(versions.map((v) => v.title)).toEqual(['C', 'B', 'A']);
  expect(versions[2].savedAt).toBe('2026-11-06T10:00:00.000Z');
  const oldest = await history.read('p1', versions[2].id);
  expect(oldest.markdown).toBe('one\n');
  expect(oldest.frontmatter.title).toBe('A');
});

test('pages are isolated, ids are validated and history is bounded', async () => {
  const { root, history, advance } = await setup();
  await history.checkpoint('legacy:Some/Path', file('X', 'x\n'));
  expect(await history.list('other')).toEqual([]);
  await expect(history.read('p1', '../../etc/passwd')).rejects.toMatchObject({
    status: 400,
  });
  await expect(
    history.read('p1', '20260101T000000000Z-abcdef12.mdx')
  ).rejects.toMatchObject({ status: 404 });
  for (let i = 0; i < 105; i++) {
    advance(CHECKPOINT_WINDOW_MS + 1);
    await history.checkpoint('p1', file('T', `v${i}\n`));
  }
  expect(await history.list('p1')).toHaveLength(100);
  const dirs = await readdir(root);
  expect(dirs.every((name) => /^[a-f0-9]{32}$/.test(name))).toBe(true);
});
