import { expect, it } from 'vitest';
import { lockedOut } from './app-lock';

it('sends only a signed-out remote device to sign in', () => {
  const base = { enabled: true, signedIn: false, thisMachine: false };
  expect(lockedOut(base)).toBe(true);
  expect(lockedOut({ ...base, signedIn: true })).toBe(false);
  expect(lockedOut({ ...base, thisMachine: true })).toBe(false);
  expect(lockedOut({ ...base, enabled: false })).toBe(false);
});
