import { expect, test } from 'vitest';
import { createPublicationRoutes } from './publication-routes.mjs';
import { dispatchRoutes } from './route-table.mjs';

// The deploy route only exists on the repository's own workspace, so the
// HTTP characterization cannot reach it. This drives the route table with a
// stand-in deployer to pin the matching the `if` block had: GET reads the
// status, POST retries, any other method sets Cache-Control and falls
// through; without a deployer every method falls through untouched.

const route = (deployer: unknown) => {
  const sent: { status: number; payload: unknown }[] = [];
  const routes = createPublicationRoutes({
    deployer,
    sendJson: (_res: unknown, status: number, payload: unknown) =>
      sent.push({ status, payload }),
  });
  const run = async (method: string, path: string) => {
    const headers: Record<string, string> = {};
    const res = {
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    };
    const handled = await dispatchRoutes(routes, {
      req: { method } as never,
      res: res as never,
      url: new URL(path, 'http://localhost'),
    });
    return { handled, headers, sent: sent.splice(0) };
  };
  return run;
};

test('a deploying server answers GET and POST deploy and passes on the rest', async () => {
  const calls: unknown[] = [];
  const run = route({
    status: async (page?: string) => {
      calls.push(['status', page]);
      return { state: 'idle', page };
    },
    retry: async () => {
      calls.push(['retry']);
      return { state: 'queued' };
    },
  });
  expect(await run('GET', '/api/cms/deploy?page=p1')).toEqual({
    handled: true,
    headers: { 'Cache-Control': 'no-store' },
    sent: [{ status: 200, payload: { state: 'idle', page: 'p1' } }],
  });
  expect(await run('GET', '/api/cms/deploy')).toEqual({
    handled: true,
    headers: { 'Cache-Control': 'no-store' },
    sent: [{ status: 200, payload: { state: 'idle', page: undefined } }],
  });
  expect(await run('POST', '/api/cms/deploy')).toEqual({
    handled: true,
    headers: { 'Cache-Control': 'no-store' },
    sent: [{ status: 200, payload: { state: 'queued' } }],
  });
  expect(await run('DELETE', '/api/cms/deploy')).toEqual({
    handled: false,
    headers: { 'Cache-Control': 'no-store' },
    sent: [],
  });
  expect(await run('GET', '/api/cms/deploy/x')).toEqual({
    handled: false,
    headers: {},
    sent: [],
  });
  expect(calls).toEqual([['status', 'p1'], ['status', undefined], ['retry']]);
});

test('without a deployer every deploy request passes on untouched', async () => {
  const run = route(null);
  for (const method of ['GET', 'POST', 'PUT'])
    expect(await run(method, '/api/cms/deploy')).toEqual({
      handled: false,
      headers: {},
      sent: [],
    });
});
