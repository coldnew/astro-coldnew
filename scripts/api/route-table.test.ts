import { expect, test } from 'vitest';
import { dispatchRoutes, PASS } from './route-table.mjs';

const context = (method: string, pathname: string) =>
  ({
    req: { method },
    res: {},
    url: new URL(pathname, 'http://localhost'),
  }) as never;

test('runs the first route matching method and exact path, in table order', async () => {
  const calls: string[] = [];
  const routes = [
    { method: 'GET', path: '/a', handler: () => void calls.push('get a') },
    { method: 'POST', path: '/a', handler: () => void calls.push('post a') },
    { method: 'POST', path: '/a', handler: () => void calls.push('shadowed') },
  ];
  expect(await dispatchRoutes(routes, context('POST', '/a?x=1'))).toBe(true);
  expect(calls).toEqual(['post a']);
  expect(await dispatchRoutes(routes, context('PUT', '/a'))).toBe(false);
  expect(await dispatchRoutes(routes, context('GET', '/a/'))).toBe(false);
  expect(await dispatchRoutes(routes, context('GET', '/A'))).toBe(false);
  expect(calls).toEqual(['post a']);
});

test('supports predicate paths, any-method routes and PASS fallthrough', async () => {
  const calls: string[] = [];
  const routes = [
    {
      method: 'POST',
      path: (pathname: string) => pathname.startsWith('/chat/'),
      handler: ({ url }: { url: URL }) => {
        calls.push('prefix');
        if (url.pathname !== '/chat/send') return PASS;
      },
    },
    { path: '/chat/other', handler: () => void calls.push('any method') },
  ];
  expect(await dispatchRoutes(routes, context('POST', '/chat/send'))).toBe(
    true
  );
  expect(await dispatchRoutes(routes, context('POST', '/chat/other'))).toBe(
    true
  );
  expect(await dispatchRoutes(routes, context('POST', '/chat/nope'))).toBe(
    false
  );
  expect(await dispatchRoutes(routes, context('DELETE', '/chat/other'))).toBe(
    true
  );
  expect(calls).toEqual([
    'prefix',
    'prefix',
    'any method',
    'prefix',
    'any method',
  ]);
});

test('awaits handlers and lets their errors reach the caller', async () => {
  const error = new Error('boom');
  await expect(
    dispatchRoutes(
      [
        {
          path: '/a',
          handler: async () => {
            throw error;
          },
        },
      ],
      context('GET', '/a')
    )
  ).rejects.toBe(error);
});
