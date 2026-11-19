import { expect, it } from 'vitest';
import { listProblems, typecheckScripts } from './typecheck-scripts.mjs';

it('keeps the runtime modules type-checked and the list explicit', () => {
  const { problems } = typecheckScripts();
  expect(problems).toEqual([]);
}, 60_000);

const files: Record<string, string> = {
  'scripts/a.mjs': '// @ts-check\nexport {};\n',
  'scripts/b.mjs': '#!/usr/bin/env node\n// @ts-check\nexport {};\n',
  'scripts/plain.mjs': 'export {};\n',
};
const read = (file: string) => {
  const text = files[file];
  if (text === undefined) throw new Error('ENOENT');
  return text;
};

it('accepts listed modules that start with // @ts-check', () => {
  expect(
    listProblems(
      ['scripts/a.mjs', 'scripts/b.mjs'],
      ['scripts/a.mjs', 'scripts/b.mjs'],
      read
    )
  ).toEqual([]);
});

it('fails a runtime module that is not listed', () => {
  expect(
    listProblems(['scripts/a.mjs', 'scripts/new.mjs'], ['scripts/a.mjs'], read)
  ).toEqual([
    'scripts/new.mjs: runtime module not listed in COVERED (scripts/typecheck-scripts.mjs)',
  ]);
});

it('fails a listed module that is unmarked, missing or not imported', () => {
  expect(
    listProblems(
      ['scripts/plain.mjs'],
      ['scripts/plain.mjs', 'scripts/gone.mjs', 'scripts/a.mjs'],
      read
    )
  ).toEqual([
    'scripts/plain.mjs: does not start with // @ts-check',
    'scripts/gone.mjs: listed but missing',
    'scripts/a.mjs: listed but not imported from the entry points',
  ]);
});
