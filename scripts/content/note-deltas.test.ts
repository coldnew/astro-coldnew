import { expect, it } from 'vitest';
import { applyNotePatch } from '../../src/lib/note-patch';
import { createNoteDeltas } from './note-deltas.mjs';

const page = {
  id: 'page',
  workspaceId: 'blog',
  path: 'blog/note.mdx',
  revision: 'a'.repeat(64),
  markdown: 'Private paragraph.\n\n'.repeat(50),
  frontmatter: { title: 'PRIVATE', published: false },
  previewUrl: '/preview?page=page',
};
it('sends content only to a stream registered on the matching page and exact resulting revision', () => {
  const deltas = createNoteDeltas();
  const after = {
    ...page,
    revision: 'b'.repeat(64),
    markdown: `${page.markdown}New.`,
  };
  deltas.remember(page, after);
  const changes = [{ type: 'page', path: page.path, revision: after.revision }];
  expect(deltas.forStream(changes, null)).toEqual(changes);
  expect(deltas.forStream(changes, 'other')).toEqual(changes);
  const [event] = deltas.forStream(changes, page.id);
  expect(event.delta.post.markdown).toBeUndefined();
  expect(applyNotePatch(page.markdown, event.delta.patch)).toBe(after.markdown);
  expect(
    deltas.forStream([{ ...changes[0], revision: 'c'.repeat(64) }], page.id)[0]
      .delta
  ).toBeUndefined();
});
it('bounds retained transitions and rejects oversized metadata', () => {
  const deltas = createNoteDeltas({ limit: 1 });
  for (const id of ['first', 'second'])
    deltas.remember(
      { ...page, id, path: `${id}.mdx` },
      {
        ...page,
        id,
        path: `${id}.mdx`,
        revision: 'b'.repeat(64),
        markdown: `${page.markdown}New.`,
      }
    );
  expect(
    deltas.forStream(
      [{ type: 'page', path: 'first.mdx', revision: 'b'.repeat(64) }],
      'first'
    )[0].delta
  ).toBeUndefined();
  const bounded = createNoteDeltas({ maxBytes: 10 });
  bounded.remember(page, {
    ...page,
    revision: 'b'.repeat(64),
    markdown: `${page.markdown}New.`,
  });
  expect(
    bounded.forStream(
      [{ type: 'page', path: page.path, revision: 'b'.repeat(64) }],
      page.id
    )[0].delta
  ).toBeUndefined();
  deltas.clear();
});
