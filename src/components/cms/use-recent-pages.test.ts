import { afterEach, expect, it } from 'vitest';
import { lastOpenedId } from './use-recent-pages';

const store = (value: string | null) => {
  Object.assign(globalThis, {
    localStorage: { getItem: () => value, setItem: () => {} },
  });
};
afterEach(() => {
  Reflect.deleteProperty(globalThis, 'localStorage');
});

it('reads the most recently opened page of a workspace', () => {
  store(JSON.stringify({ personal: ['b', 'a'], blog: ['c'] }));
  expect(lastOpenedId('personal')).toBe('b');
  expect(lastOpenedId('other')).toBeUndefined();
});

it('treats missing, broken or unavailable storage as nothing opened', () => {
  store(null);
  expect(lastOpenedId('personal')).toBeUndefined();
  store('{not json');
  expect(lastOpenedId('personal')).toBeUndefined();
  Reflect.deleteProperty(globalThis, 'localStorage');
  expect(lastOpenedId('personal')).toBeUndefined();
});
