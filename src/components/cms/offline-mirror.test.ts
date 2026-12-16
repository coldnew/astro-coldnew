import { expect, it } from 'vitest';
import { pagesToForget, pagesToMirror } from './offline-mirror';

it('mirrors missing and outdated pages, skipping trashed pages and templates', () => {
  const posts = [
    { id: 'new', revision: 'r1' },
    { id: 'same', revision: 'r1' },
    { id: 'old', revision: 'r2' },
    { id: 'trashed', revision: 'r1', deletedAt: '2026-01-01' },
    { id: 'tpl', revision: 'r1', template: true },
  ];
  const copies = new Map([
    ['same', 'r1'],
    ['old', 'r1'],
  ]);
  expect(pagesToMirror(posts, copies).map((p) => p.id)).toEqual(['new', 'old']);
});

it('forgets copies of pages deleted or trashed on the server, keeps the rest', () => {
  const posts = [
    { id: 'live', revision: '1' },
    { id: 'trashed', revision: '1', deletedAt: '2026-12-16' },
    { id: 'template', revision: '1', template: true },
  ];
  expect(
    pagesToForget(posts, ['live', 'trashed', 'deleted', 'template'])
  ).toEqual(['trashed', 'deleted']);
  expect(pagesToForget(posts, [])).toEqual([]);
});
