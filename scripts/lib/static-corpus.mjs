import assert from 'node:assert/strict';
import {
  articleCategories,
  taxonomyPath,
  taxonomyTerms,
} from '../../src/lib/blog-taxonomy.mjs';

export function legacyBrowserCases(plan, publications, corpus) {
  assert(!corpus || corpus === 'committed-fixtures', 'Unknown static corpus');
  if (!corpus)
    return {
      aliases: [
        '/e71fca4a/',
        '/pratice/project_euler_clojure/index.html',
        '/blog/2013/06/29_dafa8.html',
        '/categories/ultra96/',
        '/tags/raspberry-pi/',
      ],
      taxonomy: [
        '/tags/',
        '/categories/',
        '/tags/c/c++/',
        '/tags/c/',
        '/categories/未分類/',
      ],
      requireAmbiguousTag: true,
    };
  // The committed corpus has only part of the historic site. Still require
  // all redirect types and exercise their actual browser navigation.
  const aliases = ['abbrlink', 'article', 'category', 'tag'].map((kind) => {
    const redirect = plan.redirects.find((entry) => entry.kind === kind);
    assert(redirect, `Committed fixtures lack ${kind} redirect coverage`);
    return redirect.from;
  });
  const taxonomy = ['/tags/', '/categories/'];
  for (const [kind, terms] of [
    [
      'tags',
      publications.flatMap((pub) => taxonomyTerms(pub.data.metadata.tags)),
    ],
    [
      'categories',
      publications.flatMap((pub) => articleCategories(pub.data.metadata)),
    ],
  ]) {
    const unique = [...new Set(terms)];
    assert(unique.length, `Committed fixtures lack ${kind} coverage`);
    taxonomy.push(
      ...unique.slice(0, 3).map((term) => taxonomyPath(kind, term))
    );
  }
  return {
    aliases,
    taxonomy,
    requireAmbiguousTag: plan.ambiguities.length > 0,
  };
}

export function draftExportPath(manifest, noteId, originalPath, corpus) {
  assert(!corpus || corpus === 'committed-fixtures', 'Unknown static corpus');
  const withdrawn = manifest.withdrawn?.[noteId];
  // Fresh imported drafts have never been public. They still must be absent
  // from every artifact; only a historical corpus requires withdrawal receipts.
  assert(
    withdrawn || corpus === 'committed-fixtures',
    `Draft withdrawal not recorded: ${originalPath}`
  );
  return withdrawn?.exportPath ?? originalPath;
}
