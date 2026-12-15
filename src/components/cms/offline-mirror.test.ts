import { expect, it } from 'vitest';
import { pagesToMirror } from './offline-mirror';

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
