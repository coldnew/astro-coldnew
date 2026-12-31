import { expect, test } from 'vitest';
import { companionBond } from './companion-bond.mjs';

test('companionBond grows with the days talked', () => {
  expect(companionBond(0)).toMatchObject({ name: '初識', next: 3 });
  expect(companionBond(2)).toMatchObject({ name: '初識', next: 1 });
  expect(companionBond(3)).toMatchObject({ name: '熟悉', next: 7 });
  expect(companionBond(9).name).toBe('熟悉');
  expect(companionBond(10)).toMatchObject({ name: '親近', next: 20 });
  const close = companionBond(30);
  expect(close.name).toBe('親密');
  expect(close.next).toBeUndefined();
});
