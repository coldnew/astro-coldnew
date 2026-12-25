import { expect, it } from 'vitest';
import { lockedOut, offlineLockDue } from './app-lock';

it('sends only a signed-out remote device to sign in', () => {
  const base = { enabled: true, signedIn: false, thisMachine: false };
  expect(lockedOut(base)).toBe(true);
  expect(lockedOut({ ...base, signedIn: true })).toBe(false);
  expect(lockedOut({ ...base, thisMachine: true })).toBe(false);
  expect(lockedOut({ ...base, enabled: false })).toBe(false);
});

it('offline, locks a remote device once its lock time has passed', () => {
  const status = {
    enabled: true,
    signedIn: true,
    thisMachine: false,
    lockMinutes: 5,
  };
  const now = 10 * 60_000;
  expect(offlineLockDue(status, now - 6 * 60_000, now)).toBe(true);
  expect(offlineLockDue(status, now - 4 * 60_000, now)).toBe(false);
  expect(offlineLockDue({ ...status, lockMinutes: 0 }, 1, now)).toBe(false);
  expect(offlineLockDue({ ...status, thisMachine: true }, 1, now)).toBe(false);
  expect(offlineLockDue(undefined, 1, now)).toBe(false);
  // Never seen in use on this device yet: nothing to compare.
  expect(offlineLockDue(status, 0, now)).toBe(false);
});
