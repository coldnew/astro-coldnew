import { expect, it } from 'vitest';
import { typecheckScripts } from './typecheck-scripts.mjs';

it('keeps the runtime modules type-checked and the lists explicit', () => {
  const { problems } = typecheckScripts();
  expect(problems).toEqual([]);
}, 60_000);
