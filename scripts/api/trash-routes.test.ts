import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import {
  JSON_TYPE,
  NOT_FOUND,
  PASSED_ON,
  scrub,
  startApi,
} from './route-harness';

// Characterization of the trash routes (`trash`, `trash/review`,
// `trash/recovery`, `trash/recovery/retry`, `trash/recovery/dismiss`,
// `restore`, `purge`, `trash/empty`): matching, status codes, bodies and error
// format as seen on the wire, so the routes can move without changing
// behavior.

const page = (id: string, title: string, extra = '') =>
  `---\nid: ${id}\ntitle: ${title}\n${extra}---\n${title} 內容。\n`;
const setup = () =>
  startApi({
    files: {
      'parent.mdx': page('parent', '父頁'),
      'child.mdx': page('child', '子頁', 'parentId: parent\n'),
      'other.mdx': page('other', '其他'),
    },
  });
type Fixture = Awaited<ReturnType<typeof setup>>;
type Page = {
  path: string;
  revision: string;
  id: string;
  workspaceId: string;
  frontmatter: Record<string, unknown>;
};
const read = async (f: Fixture, path: string) =>
  (await f.raw('GET', `/api/cms/post?path=${path}`)).post as Page;
const target = (p: Page) => ({ id: p.id, path: p.path, revision: p.revision });
/** Body without the values that change between runs. */
const strip = (value: unknown) =>
  scrub(
    JSON.parse(
      JSON.stringify(value, (key, item) =>
        ['revision', 'deletedAt', 'markdown'].includes(key) ? `<${key}>` : item
      )
    )
  );

test('POST trash/review describes the group a move or purge affects', async () => {
  const f = await setup();
  const parent = await read(f, 'parent.mdx');
  const response = await f.call(
    'POST',
    '/api/cms/trash/review',
    JSON.stringify({ kind: 'move', targets: [target(parent)] })
  );
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe(JSON_TYPE);
  expect(strip(JSON.parse(response.body))).toMatchInlineSnapshot(`
    {
      "review": {
        "groups": [
          {
            "pages": [
              {
                "id": "parent",
                "parentTitle": "",
                "path": "parent.mdx",
                "revision": "<revision>",
                "snapshot": null,
                "title": "父頁",
                "workspaceId": "blog",
              },
              {
                "id": "child",
                "parentTitle": "父頁",
                "path": "child.mdx",
                "revision": "<revision>",
                "snapshot": null,
                "title": "子頁",
                "workspaceId": "blog",
              },
            ],
            "revision": "<revision>",
            "target": {
              "id": "parent",
              "path": "parent.mdx",
              "revision": "<revision>",
              "title": "父頁",
              "workspaceId": "blog",
            },
          },
        ],
        "kind": "move",
      },
    }
  `);
  expect({
    kind: await f.post('/api/workspace/trash/review', {
      kind: 'x',
      targets: [target(parent)],
    }),
    stale: await f.post('/api/cms/trash/review', {
      kind: 'move',
      targets: [{ ...target(parent), revision: 'old' }],
    }),
    'live purge': await f.post('/api/cms/trash/review', {
      kind: 'purge',
      targets: [target(parent)],
    }),
    'unknown workspace': await f.post('/api/cms/trash/review', {
      kind: 'purge',
      workspaceId: 'nope',
      targets: [{ id: 'gone', path: 'gone.mdx', revision: 'r' }],
    }),
    broken: await f.post('/api/cms/trash/review', '{not json'),
    empty: await f.post('/api/cms/trash/review'),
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
      "kind": {
        "json": {
          "error": "無效的回收確認清單。",
        },
        "status": 400,
      },
      "live purge": {
        "json": {
          "error": "此頁已不在垃圾桶，請重新檢查。",
        },
        "status": 409,
      },
      "stale": {
        "json": {
          "error": "頁面版本、身分或工作區已變更，請重新檢查。",
        },
        "status": 409,
      },
      "unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
});

test('POST trash moves a group, restore brings it back and purge removes it', async () => {
  const f = await setup();
  const parent = await read(f, 'parent.mdx');
  const moved = await f.call(
    'POST',
    '/api/cms/trash',
    JSON.stringify(target(parent))
  );
  expect(moved.status).toBe(200);
  expect(moved.headers['content-type']).toBe(JSON_TYPE);
  const body = JSON.parse(moved.body);
  expect(Object.keys(body)).toMatchInlineSnapshot(`
    [
      "kind",
      "post",
      "trashed",
      "localComplete",
      "localIds",
      "publicationWithdrawal",
      "ok",
    ]
  `);
  expect(body.post.previewUrl).toBe('/preview?page=parent');
  expect(strip({ ...body, post: undefined })).toMatchInlineSnapshot(`
    {
      "kind": "trash-operation-v1",
      "localComplete": true,
      "localIds": [
        "child",
        "parent",
      ],
      "ok": true,
      "publicationWithdrawal": {
        "failed": [],
        "ok": true,
        "withdrawn": [],
      },
      "trashed": 2,
    }
  `);
  // Restore answers the restored page with previewUrl.
  const trashed = await read(f, 'parent.mdx');
  const restored = await f.call(
    'POST',
    '/api/workspace/restore',
    JSON.stringify(target(trashed))
  );
  expect(restored.status).toBe(200);
  expect(restored.headers['content-type']).toBe(JSON_TYPE);
  const restoredBody = JSON.parse(restored.body);
  expect(restoredBody.post.previewUrl).toBe('/preview?page=parent');
  expect(strip({ ...restoredBody, post: undefined })).toMatchInlineSnapshot(`
    {
      "kind": "restore-operation-v1",
      "message": "已還原「父頁」與 1 個子頁面",
      "ok": true,
      "operationId": "<uuid>",
      "restored": 2,
      "results": [
        {
          "id": "parent",
          "path": "parent.mdx",
          "state": "restored",
          "title": "父頁",
        },
        {
          "id": "child",
          "path": "child.mdx",
          "state": "restored",
          "title": "子頁",
        },
      ],
      "total": 2,
    }
  `);
  expect(
    await f.post('/api/cms/restore', { ...target(trashed), revision: 'old' })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "還原來源已變更，請重新整理後再試。",
      },
      "status": 409,
    }
  `);
  // Purge needs the page in the trash first.
  const live = await read(f, 'other.mdx');
  expect(
    strip(await f.post('/api/cms/purge', target(live)))
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "回收操作尚未全部完成，請檢查逐項結果後重試。",
        "kind": "trash-operation-v1",
        "ok": false,
        "purged": 0,
        "results": [
          {
            "id": "other",
            "message": "此頁已不在垃圾桶，請重新檢查。",
            "ok": false,
            "path": "other.mdx",
            "purgedIds": [],
            "retryTargets": [],
            "revision": "<revision>",
            "state": "failed",
            "status": 409,
            "title": "其他",
          },
        ],
      },
      "status": 409,
    }
  `);
  await f.post('/api/cms/trash', target(live));
  const inTrash = await read(f, 'other.mdx');
  const purged = await f.call(
    'POST',
    '/api/cms/purge',
    JSON.stringify(target(inTrash))
  );
  expect(purged.status).toBe(200);
  expect(purged.headers['content-type']).toBe(JSON_TYPE);
  expect(strip(JSON.parse(purged.body))).toMatchInlineSnapshot(`
    {
      "kind": "trash-operation-v1",
      "ok": true,
      "purged": 1,
      "results": [
        {
          "id": "other",
          "message": "已永久刪除 1 個頁面。",
          "ok": true,
          "path": "other.mdx",
          "publicationWithdrawal": {
            "failed": [],
            "ok": true,
            "withdrawn": [],
          },
          "purgedIds": [
            "other",
          ],
          "retryTargets": [],
          "revision": "<revision>",
          "state": "deleted",
          "title": "其他",
        },
      ],
    }
  `);
  expect(await f.get('/api/cms/post?path=other.mdx')).toMatchObject({
    status: 404,
  });
});

test('trash, restore and purge errors keep the shared error format', async () => {
  const f = await setup();
  const parent = await read(f, 'parent.mdx');
  expect({
    'trash stale': await f.post('/api/cms/trash', {
      ...target(parent),
      revision: 'old',
    }),
    'trash invalid': await f.post('/api/cms/trash', {}),
    'trash missing': await f.post('/api/cms/trash', {
      path: 'nope.mdx',
      revision: 'r',
    }),
    'restore missing': await f.post('/api/cms/restore', {
      path: 'nope.mdx',
      revision: 'r',
    }),
    'restore live': await f.post('/api/cms/restore', target(parent)),
    'purge invalid': await f.post('/api/cms/purge', {}),
    broken: await f.post('/api/cms/trash', '{not json'),
    'restore empty': await f.post('/api/cms/restore'),
    'purge empty': await f.post('/api/cms/purge'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "purge empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "purge invalid": {
        "json": {
          "error": "回收操作尚未全部完成，請檢查逐項結果後重試。",
          "kind": "trash-operation-v1",
          "ok": false,
          "purged": 0,
          "results": [
            {
              "message": "Invalid document path",
              "ok": false,
              "purgedIds": [],
              "retryTargets": [
                {},
              ],
              "state": "unconfirmed",
              "status": 400,
            },
          ],
        },
        "status": 409,
      },
      "restore empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "restore live": {
        "json": {
          "error": "還原來源已變更，請重新整理後再試。",
        },
        "status": 409,
      },
      "restore missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "trash invalid": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "trash missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "trash stale": {
        "json": {
          "error": "頁面版本、身分或工作區已變更，請重新檢查。",
        },
        "status": 409,
      },
    }
  `);
});

test('POST trash/empty purges every trashed page of a workspace', async () => {
  const f = await setup();
  const parent = await read(f, 'parent.mdx');
  await f.post('/api/cms/trash', target(parent));
  const emptied = await f.call(
    'POST',
    '/api/cms/trash/empty',
    JSON.stringify({ workspaceId: 'blog' })
  );
  expect(emptied.status).toBe(200);
  expect(emptied.headers['content-type']).toBe(JSON_TYPE);
  expect(strip(JSON.parse(emptied.body))).toMatchInlineSnapshot(`
    {
      "kind": "trash-operation-v1",
      "ok": true,
      "purged": 2,
      "results": [
        {
          "id": "parent",
          "message": "已永久刪除 2 個頁面。",
          "ok": true,
          "path": "parent.mdx",
          "publicationWithdrawal": {
            "failed": [],
            "ok": true,
            "withdrawn": [],
          },
          "purgedIds": [
            "parent",
            "child",
          ],
          "retryTargets": [],
          "revision": "<revision>",
          "state": "deleted",
          "title": "父頁",
        },
      ],
    }
  `);
  expect(
    await f.post('/api/workspace/trash/empty', { workspaceId: 'blog' })
  ).toEqual({
    status: 200,
    json: { kind: 'trash-operation-v1', ok: true, purged: 0, results: [] },
  });
  expect({
    'unknown workspace': await f.post('/api/cms/trash/empty', {
      workspaceId: 'nope',
    }),
    'bad targets': await f.post('/api/cms/trash/empty', {
      workspaceId: 'blog',
      targets: [{}],
    }),
    'unconfirmed target': strip(
      await f.post('/api/cms/trash/empty', {
        workspaceId: 'blog',
        targets: [{ id: 'other', path: 'other.mdx', revision: 'old' }],
      })
    ),
    '{}': await f.post('/api/cms/trash/empty', {}),
    empty: await f.post('/api/cms/trash/empty'),
  }).toMatchInlineSnapshot(`
    {
      "bad targets": {
        "json": {
          "error": "無效的回收項目清單。",
        },
        "status": 400,
      },
      "empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "unconfirmed target": {
        "json": {
          "error": "回收操作尚未全部完成，請檢查逐項結果後重試。",
          "kind": "trash-operation-v1",
          "ok": false,
          "purged": 0,
          "results": [
            {
              "id": "other",
              "message": "頁面版本、身分或工作區已變更，請重新檢查。",
              "ok": false,
              "path": "other.mdx",
              "purgedIds": [],
              "retryTargets": [
                {
                  "id": "other",
                  "path": "other.mdx",
                  "revision": "<revision>",
                },
              ],
              "revision": "<revision>",
              "state": "unconfirmed",
              "status": 409,
            },
          ],
        },
        "status": 409,
      },
      "unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "{}": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
});

test('trash recovery lists unfinished operations, dismisses and retries them', async () => {
  const f = await setup();
  expect(await f.wire('GET', '/api/cms/trash/recovery?workspace=blog')).toEqual(
    { status: 200, type: JSON_TYPE, body: '{"items":[]}' }
  );
  // An operation interrupted after its intent was recorded.
  const other = await read(f, 'other.mdx');
  const directory = path.join(f.workspace, 'operations', 'trash');
  await mkdir(directory, { recursive: true });
  const record = async () => {
    const id = randomUUID();
    await writeFile(
      path.join(directory, `${id}.json`),
      JSON.stringify({
        version: 1,
        id,
        kind: 'move',
        rootId: 'other',
        workspaceId: 'blog',
        targets: [{ ...target(other), title: '其他' }],
        startedAt: new Date().toISOString(),
        state: 'incomplete',
      }),
      { mode: 0o600 }
    );
    return id;
  };
  const first = await record();
  const listed = await f.call(
    'GET',
    '/api/workspace/trash/recovery?workspace=blog'
  );
  expect(listed.status).toBe(200);
  expect(listed.headers['content-type']).toBe(JSON_TYPE);
  const { items } = JSON.parse(listed.body);
  expect(items).toHaveLength(1);
  expect(items[0].id).toBe(first);
  expect(Object.keys(items[0]).sort()).toMatchInlineSnapshot(`
    [
      "busy",
      "canRetry",
      "complete",
      "id",
      "kind",
      "local",
      "message",
      "pages",
      "publications",
      "revision",
      "startedAt",
      "title",
      "workspaceId",
    ]
  `);
  expect({
    'other workspace': await f.post('/api/cms/trash/recovery/dismiss', {
      id: first,
      revision: items[0].revision,
      workspaceId: 'personal',
    }),
    'stale revision': await f.post('/api/cms/trash/recovery/retry', {
      id: first,
      revision: 'old',
      workspaceId: 'blog',
    }),
    'bad id': await f.post('/api/cms/trash/recovery/retry', {
      id: '../x',
      revision: 'r',
      workspaceId: 'blog',
    }),
    'unknown workspace': await f.post('/api/cms/trash/recovery/retry', {
      id: first,
      workspaceId: 'nope',
    }),
    'recovery unknown workspace': await f.get(
      '/api/cms/trash/recovery?workspace=nope'
    ),
    'recovery no workspace': await f.get('/api/cms/trash/recovery'),
    broken: await f.post('/api/cms/trash/recovery/retry', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "bad id": {
        "json": {
          "error": "無效的操作 ID。",
        },
        "status": 400,
      },
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "other workspace": {
        "json": {
          "error": "這筆操作屬於其他工作區。",
        },
        "status": 409,
      },
      "recovery no workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "recovery unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "stale revision": {
        "json": {
          "error": "檔案或公開快照已變更，請重新檢查後再確認。",
        },
        "status": 409,
      },
      "unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
  expect(
    await f.post('/api/cms/trash/recovery/dismiss', {
      id: first,
      revision: items[0].revision,
      workspaceId: 'blog',
    })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "message": "已隱藏操作紀錄；檔案及公開快照沒有變更。",
        "ok": true,
      },
      "status": 200,
    }
  `);
  expect(await f.get('/api/cms/trash/recovery?workspace=blog')).toEqual({
    status: 200,
    json: { items: [] },
  });
  const second = await record();
  const [pending] = (
    await f.raw('GET', '/api/cms/trash/recovery?workspace=blog')
  ).items;
  expect(pending.id).toBe(second);
  expect(
    await f.post('/api/workspace/trash/recovery/retry', {
      id: second,
      revision: pending.revision,
      workspaceId: 'blog',
    })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "message": "這筆操作已完成。線上站點仍需部署。",
        "ok": true,
      },
      "status": 200,
    }
  `);
});

test('trash routes match only their method and exact path and refuse cross-origin writes', async () => {
  const f = await setup();
  for (const route of [
    '/api/cms/trash',
    '/api/cms/trash/review',
    '/api/cms/trash/recovery/retry',
    '/api/cms/trash/recovery/dismiss',
    '/api/cms/trash/empty',
    '/api/cms/restore',
    '/api/cms/purge',
  ]) {
    expect(await f.wire('GET', route)).toEqual(NOT_FOUND);
    expect(await f.wire('PUT', route, '{}')).toEqual(NOT_FOUND);
    expect(await f.wire('POST', `${route}/x`, '{}')).toEqual(NOT_FOUND);
    expect(
      await f.wire('POST', route, '{}', { Origin: 'https://evil.example' })
    ).toEqual({
      status: 403,
      type: JSON_TYPE,
      body: '{"error":"Cross-origin writes are not allowed"}',
    });
  }
  expect(await f.wire('POST', '/api/cms/trash/recovery', '{}')).toEqual(
    NOT_FOUND
  );
  expect(await f.wire('POST', '/api/trash', '{}')).toEqual(PASSED_ON);
});
