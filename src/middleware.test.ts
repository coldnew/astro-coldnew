import { expect, test, vi } from 'vitest';

vi.mock('astro:middleware', () => ({
  defineMiddleware: <T>(handler: T) => handler,
}));

test('a request path with a broken percent escape passes on instead of throwing', async () => {
  const { onRequest } = await import('./middleware');
  const next = vi.fn(async () => new Response('next'));
  const handler = onRequest as unknown as (
    context: { url: URL },
    next: () => Promise<Response>
  ) => Promise<Response>;
  const response = await handler(
    { url: new URL('http://localhost/blog/%E0%A4%A.png') },
    next
  );
  expect(await response.text()).toBe('next');
  expect(next).toHaveBeenCalledOnce();
});
