import { expect, it } from 'vitest';
import { mergeCatalogSnapshot } from './catalog-updates';

it('keeps later page updates while still loading unrelated pages from a full snapshot', () => {
  expect(
    mergeCatalogSnapshot(
      [
        { id: 'a', revision: 'old' },
        { id: 'b', revision: 'remote' },
      ],
      [
        { id: 'a', revision: 'new' },
        { id: 'b', revision: 'old' },
      ],
      new Set(['a'])
    )
  ).toEqual([
    { id: 'a', revision: 'new' },
    { id: 'b', revision: 'remote' },
  ]);
});
it('preserves a later confirmed deletion and a later new page without resurrecting stale rows', () => {
  expect(
    mergeCatalogSnapshot(
      [{ id: 'deleted', revision: 'old' }],
      [{ id: 'new', revision: 'new' }],
      new Set(['deleted', 'new'])
    )
  ).toEqual([{ id: 'new', revision: 'new' }]);
});
it('accepts the complete authoritative snapshot when no single-page updates happened during its read', () => {
  expect(
    mergeCatalogSnapshot([{ id: 'remote' }], [{ id: 'old' }], new Set())
  ).toEqual([{ id: 'remote' }]);
});
