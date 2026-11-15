import { expect, test } from 'vitest';
import { isNotesRegistration, notesPwaReadiness } from './pwa-readiness';

const origin = 'https://notes.example';
const worker = { scriptURL: `${origin}/notes-sw.js`, state: 'activated' };
const registration = (patch = {}) =>
  ({
    active: worker,
    installing: null,
    waiting: null,
    ...patch,
  }) as unknown as ServiceWorkerRegistration;
test('never claims readiness on insecure or unsupported browsers', () => {
  expect(notesPwaReadiness(false, true, registration(), origin)).toBe(
    'insecure'
  );
  expect(notesPwaReadiness(true, false, registration(), origin)).toBe(
    'unsupported'
  );
  expect(notesPwaReadiness(true, true, undefined, origin)).toBe('missing');
});
test('distinguishes active interface, installation and safely waiting update', () => {
  expect(notesPwaReadiness(true, true, registration(), origin)).toBe('ready');
  expect(
    notesPwaReadiness(
      true,
      true,
      registration({ installing: { ...worker, state: 'installing' } }),
      origin
    )
  ).toBe('installing');
  expect(
    notesPwaReadiness(
      true,
      true,
      registration({ waiting: { ...worker, state: 'installed' } }),
      origin
    )
  ).toBe('waiting');
  expect(
    notesPwaReadiness(
      true,
      true,
      registration({ active: { ...worker, state: 'redundant' } }),
      origin
    )
  ).toBe('missing');
});
test('ignores unrelated registrations, foreign origins and lookalike script paths', () => {
  for (const scriptURL of [
    `${origin}/other-sw.js`,
    `${origin}/notes-sw.js?other`,
    'https://other.example/notes-sw.js',
  ]) {
    const value = registration({ active: { ...worker, scriptURL } });
    expect(isNotesRegistration(value, origin)).toBe(false);
    expect(notesPwaReadiness(true, true, value, origin)).toBe('missing');
  }
});

test('does not update a registration whose newest worker belongs to another app', () => {
  expect(
    isNotesRegistration(
      registration({
        waiting: { ...worker, scriptURL: `${origin}/other-sw.js` },
      }),
      origin
    )
  ).toBe(false);
});
