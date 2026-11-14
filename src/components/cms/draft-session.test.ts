import { expect, test } from 'vitest';
import { canReuseDraftSession } from './draft-session';

test('exclusive lifetime evidence permits reload without an unreliable pagehide handoff', () => {
  expect(
    canReuseDraftSession(
      { owner: 'old', leased: true },
      false,
      undefined,
      'held'
    )
  ).toBe(true);
  expect(
    canReuseDraftSession(
      { owner: 'old', leased: true },
      false,
      undefined,
      'busy'
    )
  ).toBe(false);
  expect(
    canReuseDraftSession(
      { owner: 'old', leased: true },
      false,
      undefined,
      'unsupported'
    )
  ).toBe(false);
});
test('legacy live namespaces and copied handoffs cannot bypass an occupied lease', () => {
  expect(
    canReuseDraftSession({ owner: 'legacy' }, false, undefined, 'held')
  ).toBe(false);
  expect(
    canReuseDraftSession({ owner: 'old', leased: true }, false, 'old', 'busy')
  ).toBe(false);
  expect(
    canReuseDraftSession(
      { owner: 'new', leased: true },
      false,
      'old',
      'unsupported'
    )
  ).toBe(false);
  expect(
    canReuseDraftSession({ owner: 'old' }, false, 'old', 'unsupported')
  ).toBe(true);
});
test('only this document newly generated namespace can initialize without a predecessor', () => {
  expect(canReuseDraftSession(undefined, true, undefined, 'held')).toBe(true);
  expect(canReuseDraftSession(undefined, false, undefined, 'held')).toBe(false);
  expect(canReuseDraftSession(undefined, true, undefined, 'busy')).toBe(false);
});
