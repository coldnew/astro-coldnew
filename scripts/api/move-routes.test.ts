import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, PASSED_ON, startApi } from './route-harness';

// Characterization of the page tree `move` route: matching, status codes,
// bodies and error format as seen on the wire, so the route can move without
// changing behavior.

const page = (id: string, title: string, extra = '') =>
  `---\nid: ${id}\ntitle: ${title}\n${extra}---\n${title} 內容。\n`;
const setup = () =>
  startApi({
    files: {
      'alpha.mdx': page('alpha', '甲'),
      'beta.mdx': page('beta', '乙'),
      'gone.mdx': page('gone', '丙', 'deletedAt: 2026-11-01T00:00:00.000Z\n'),
    },
  });

type Page = { path: string; revision: string; id: string };
const read = async (f: Awaited<ReturnType<typeof setup>>, path: string) =>
  (await f.raw('GET', `/api/cms/post?path=${path}`)).post as Page;

test('POST move nests a page and answers the saved page', async () => {
  const f = await setup();
  const alpha = await read(f, 'alpha.mdx');
  const beta = await read(f, 'beta.mdx');
  const moved = await f.call(
    'POST',
    '/api/cms/move',
    JSON.stringify({
      path: alpha.path,
      revision: alpha.revision,
      placement: 'inside',
      targetPath: beta.path,
      targetRevision: beta.revision,
    })
  );
  expect(moved.status).toBe(200);
  expect(moved.headers['content-type']).toBe(JSON_TYPE);
  const body = JSON.parse(moved.body);
  expect(Object.keys(body)).toEqual(['post']);
  // The store's page as returned by `store.move`.
  expect(Object.keys(body.post).sort()).toMatchInlineSnapshot(`
    [
      "frontmatter",
      "id",
      "markdown",
      "path",
      "previewUrl",
      "revision",
      "routeId",
      "workspaceId",
    ]
  `);
  expect(body.post.frontmatter.parentId).toBe('beta');
  expect(body.post.revision).not.toBe(alpha.revision);
  // The alias prefix reaches the same route.
  const again = await read(f, 'alpha.mdx');
  expect(
    await f.post('/api/workspace/move', {
      path: again.path,
      revision: again.revision,
      placement: 'root',
    })
  ).toMatchObject({ status: 200, json: { post: { id: 'alpha' } } });
});

test('move errors keep the shared error format', async () => {
  const f = await setup();
  const alpha = await read(f, 'alpha.mdx');
  const beta = await read(f, 'beta.mdx');
  expect({
    placement: await f.post('/api/cms/move', {
      path: alpha.path,
      revision: alpha.revision,
      placement: 'sideways',
    }),
    stale: await f.post('/api/cms/move', {
      path: alpha.path,
      revision: 'old',
      placement: 'root',
    }),
    'stale target': await f.post('/api/cms/move', {
      path: alpha.path,
      revision: alpha.revision,
      placement: 'after',
      targetPath: beta.path,
      targetRevision: 'old',
    }),
    'missing target': await f.post('/api/cms/move', {
      path: alpha.path,
      revision: alpha.revision,
      placement: 'inside',
      targetPath: 'nope.mdx',
    }),
    trashed: await f.post('/api/cms/move', {
      path: 'gone.mdx',
      placement: 'root',
    }),
    'missing page': await f.post('/api/cms/move', {
      path: 'nope.mdx',
      placement: 'root',
    }),
    broken: await f.post('/api/cms/move', '{not json'),
    empty: await f.post('/api/cms/move'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "missing page": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "missing target": {
        "json": {
          "error": "Move target does not exist",
        },
        "status": 400,
      },
      "placement": {
        "json": {
          "error": "Invalid move placement",
        },
        "status": 400,
      },
      "stale": {
        "json": {
          "error": "Document changed on disk. Reload before moving.",
        },
        "status": 409,
      },
      "stale target": {
        "json": {
          "error": "Move target changed on disk. Refresh before moving.",
        },
        "status": 409,
      },
      "trashed": {
        "json": {
          "error": "Restore this page before moving it",
        },
        "status": 400,
      },
    }
  `);
});

test('move matches only POST on the exact path and refuses cross-origin writes', async () => {
  const f = await setup();
  expect(await f.wire('GET', '/api/cms/move')).toEqual(NOT_FOUND);
  expect(await f.wire('PUT', '/api/cms/move', '{}')).toEqual(NOT_FOUND);
  expect(await f.wire('POST', '/api/cms/move/x', '{}')).toEqual(NOT_FOUND);
  expect(await f.wire('POST', '/api/move', '{}')).toEqual(PASSED_ON);
  expect(
    await f.wire('POST', '/api/cms/move', '{}', {
      Origin: 'https://evil.example',
    })
  ).toEqual({
    status: 403,
    type: JSON_TYPE,
    body: '{"error":"Cross-origin writes are not allowed"}',
  });
  // Same origin is allowed through to the handler.
  expect(
    await f.json(
      'POST',
      '/api/cms/move',
      JSON.stringify({ path: 'alpha.mdx', placement: 'x' }),
      { Origin: `http://${f.host}` }
    )
  ).toEqual({ status: 400, json: { error: 'Invalid move placement' } });
});
