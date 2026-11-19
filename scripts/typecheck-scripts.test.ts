import { expect, it } from 'vitest';
import { COVERED, EXCLUDED, typecheckScripts } from './typecheck-scripts.mjs';

it('keeps the runtime modules type-checked and the lists explicit', () => {
  const { problems } = typecheckScripts();
  expect(problems).toEqual([]);
}, 60_000);

it('never checks a finance module while it is being split', () => {
  expect(COVERED.filter((file) => /^scripts\/finance/.test(file))).toEqual([]);
  expect(EXCLUDED).toContain('scripts/finance-store.mjs');
});
