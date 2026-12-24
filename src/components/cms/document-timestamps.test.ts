import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createContentStore } from '../../../scripts/content/content-store.mjs';
import { withDocumentTimestamps } from './document-timestamps';
import type { PostSummary } from './post-values';

const savedAt = '2026-12-10T09:16:24.548Z';

test('first edit keeps the imported creation date and records save time', () => {
  expect(
    withDocumentTimestamps(
      { title: 'Updated title' },
      {
        date: '2018-12-22T03:24:00.000Z',
        createdAt: '2026-11-07T00:54:52.399Z',
      } as PostSummary,
      savedAt
    )
  ).toEqual({
    title: 'Updated title',
    createdAt: '2018-12-22T03:24:00.000Z',
    updatedAt: savedAt,
  });
});

test('an unchanged save is not stamped, so the note is not rewritten', () => {
  const post = {
    date: '2018-12-22T03:24:00.000Z',
    frontmatter: { createdAt: '2018-12-22T03:24:00.000Z' },
  } as unknown as PostSummary;
  expect(
    withDocumentTimestamps({}, post, savedAt, { bodyChanged: false })
  ).toEqual({});
  expect(
    withDocumentTimestamps({ title: 'Renamed' }, post, savedAt, {
      bodyChanged: false,
    })
  ).toEqual({ title: 'Renamed', updatedAt: savedAt });
  expect(withDocumentTimestamps({}, post, savedAt)).toEqual({
    updatedAt: savedAt,
  });
});

test('later edits preserve MDX creation time', () => {
  expect(
    withDocumentTimestamps(
      {},
      { frontmatter: { createdAt: '2018-12-22' } } as unknown as PostSummary,
      savedAt
    )
  ).toEqual({ updatedAt: savedAt });
});

test('new notes get both timestamps', () => {
  expect(withDocumentTimestamps({}, undefined, savedAt)).toEqual({
    createdAt: savedAt,
    updatedAt: savedAt,
  });
});

test('save persists editor dates in MDX without changing publication dates', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'blog-note-dates-'));
  try {
    const store = createContentStore(root);
    const first = await store.save({
      path: 'article.mdx',
      frontmatter: {
        title: 'Article',
        date: '2018-12-22T03:24:00.000Z',
        updated: '2018-12-22T03:24:55.590Z',
      },
      markdown: 'Edited body',
    });
    const [post] = await store.list();
    await store.save({
      path: first.path,
      revision: first.revision,
      frontmatter: withDocumentTimestamps(
        {},
        post as unknown as PostSummary,
        savedAt
      ),
      markdown: first.markdown,
    });

    const raw = await readFile(path.join(root, first.path), 'utf8');
    expect(raw).toContain("createdAt: '2018-12-22T03:24:00.000Z'");
    expect(raw).toContain(`updatedAt: '${savedAt}'`);
    expect(raw).toContain("updated: '2018-12-22T03:24:55.590Z'");
    expect(raw).toContain('Edited body');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
