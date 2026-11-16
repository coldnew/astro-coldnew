import { expect, it } from 'vitest';
import { draftExportPath, legacyBrowserCases } from './static-corpus.mjs';

it('keeps full historic acceptance strict by default', () => {
  const cases = legacyBrowserCases({}, [], undefined);
  expect(cases.aliases).toContain('/e71fca4a/');
  expect(cases.taxonomy).toContain('/tags/c/c++/');
  expect(cases.requireAmbiguousTag).toBe(true);
  expect(() => legacyBrowserCases({}, [], 'typo')).toThrow(/Unknown/);
});
it('requires every redirect kind and taxonomy coverage in explicit committed-fixture mode', () => {
  const plan = {
    redirects: ['abbrlink', 'article', 'category', 'tag'].map((kind) => ({
      kind,
      from: `/${kind}/`,
    })),
    ambiguities: [],
  };
  const publications = [
    { data: { metadata: { tags: ['C++'], category: '程式設計' } } },
  ];
  const cases = legacyBrowserCases(plan, publications, 'committed-fixtures');
  expect(cases.aliases).toHaveLength(4);
  expect(cases.taxonomy).toContain('/tags/C++/');
  expect(cases.requireAmbiguousTag).toBe(false);
  expect(() =>
    legacyBrowserCases(
      { ...plan, redirects: [] },
      publications,
      'committed-fixtures'
    )
  ).toThrow(/coverage/);
  expect(() => legacyBrowserCases(plan, [], 'committed-fixtures')).toThrow(
    /coverage/
  );
});

it('requires historical withdrawal records by default and checks never-public fixture paths explicitly', () => {
  expect(() => draftExportPath({}, 'private', 'draft.mdx', undefined)).toThrow(
    /withdrawal/
  );
  expect(
    draftExportPath({}, 'private', 'draft.mdx', 'committed-fixtures')
  ).toBe('draft.mdx');
  expect(
    draftExportPath(
      { withdrawn: { private: { exportPath: 'old.mdx' } } },
      'private',
      'draft.mdx',
      undefined
    )
  ).toBe('old.mdx');
  expect(() => draftExportPath({}, 'private', 'draft.mdx', 'typo')).toThrow(
    /Unknown/
  );
});
