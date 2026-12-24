import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the workspace routes (`workspaces`,
// `workspaces/settings`, `blueprints*`, `notion/plan`, `notion/apply`,
// `transfer`): matching, status codes, bodies and error format as seen on the
// wire, so the routes can move without changing behavior.

const NOTE = '---\nid: note\ntitle: Note\nworkspaceId: personal\n---\nBody\n';
const setup = () => startApi({ files: { 'note.mdx': NOTE } });

/** A ZIP archive with stored (uncompressed) entries. */
function zip(files: Record<string, string>) {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const file = Buffer.from(name);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(file.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(file.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, file, data);
    central.push(entry, file);
    offset += header.length + file.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
const EXPORT = zip({
  'Guide 3a2c58f0b7df4b9e9b048d08cb504780.md': '# User Guide\n\nWelcome.',
  'Roadmap 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b.csv': 'Name,Phase\nMVP,Q1\n',
});

test('workspaces lists, creates and configures workspaces', async () => {
  const f = await setup();
  const list = await f.call('GET', '/api/cms/workspaces');
  expect(list.status).toBe(200);
  expect(list.headers['content-type']).toBe(JSON_TYPE);
  expect(list.headers['cache-control']).toBeUndefined();
  expect(JSON.parse(list.body)).toMatchInlineSnapshot(`
    {
      "noteLayout": "flat",
      "workspaces": [
        {
          "id": "personal",
          "name": "個人筆記",
          "publication": null,
        },
        {
          "id": "blog",
          "name": "Blog",
          "publication": "blog",
        },
      ],
    }
  `);
  expect((await f.wire('GET', '/api/workspace/workspaces')).body).toBe(
    list.body
  );
  const created = await f.call(
    'POST',
    '/api/cms/workspaces',
    JSON.stringify({ name: '研究專案' })
  );
  expect(created.status).toBe(201);
  expect(created.headers['content-type']).toBe(JSON_TYPE);
  const { workspace, ...rest } = JSON.parse(created.body);
  expect(rest).toEqual({});
  expect(Object.keys(workspace).sort()).toMatchInlineSnapshot(`
    [
      "id",
      "name",
      "publication",
    ]
  `);
  expect(workspace).toMatchObject({ name: '研究專案', publication: null });
  const configured = await f.call(
    'POST',
    '/api/workspace/workspaces/settings',
    JSON.stringify({ id: workspace.id, features: ['finance', 'leetcode'] })
  );
  expect(configured.status).toBe(200);
  expect(Object.keys(JSON.parse(configured.body))).toEqual(['workspace']);
  // Features come back in their defined order.
  expect(JSON.parse(configured.body).workspace).toMatchObject({
    id: workspace.id,
    features: ['leetcode', 'finance'],
  });
  // Other packs can go; 理財 stays (finance workspaces stay private).
  expect(
    await f.post('/api/cms/workspaces/settings', {
      id: workspace.id,
      features: ['finance'],
    })
  ).toMatchObject({
    status: 200,
    json: { workspace: { features: ['finance'] } },
  });
  expect({
    'create duplicate': await f.post('/api/workspace/workspaces', {
      name: '研究專案',
    }),
    'create {}': await f.post('/api/cms/workspaces', {}),
    'create broken': await f.post('/api/cms/workspaces', '{not json'),
    'create empty': await f.post('/api/cms/workspaces'),
    'settings nothing to change': await f.post('/api/cms/workspaces/settings', {
      id: workspace.id,
    }),
    'settings unknown feature': await f.post('/api/cms/workspaces/settings', {
      id: workspace.id,
      features: ['finance', 'nope'],
    }),
    'settings repeated feature': await f.post('/api/cms/workspaces/settings', {
      id: workspace.id,
      features: ['finance', 'finance'],
    }),
    'settings unknown workspace': await f.post('/api/cms/workspaces/settings', {
      id: 'nope',
      features: [],
    }),
    'settings no id': await f.post('/api/cms/workspaces/settings', {
      features: [],
    }),
    'settings broken': await f.post('/api/cms/workspaces/settings', '{no'),
    'settings empty': await f.post('/api/cms/workspaces/settings'),
  }).toMatchInlineSnapshot(`
    {
      "create broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "create duplicate": {
        "json": {
          "error": "Workspace name already exists",
        },
        "status": 409,
      },
      "create empty": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "create {}": {
        "json": {
          "error": "Workspace name must contain 1–80 characters",
        },
        "status": 400,
      },
      "settings broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "settings empty": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "settings no id": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "settings nothing to change": {
        "json": {
          "error": "Nothing to change",
        },
        "status": 400,
      },
      "settings repeated feature": {
        "json": {
          "workspace": {
            "features": [
              "finance",
            ],
            "id": "<uuid>",
            "name": "研究專案",
            "publication": null,
          },
        },
        "status": 200,
      },
      "settings unknown feature": {
        "json": {
          "error": "Unknown workspace feature",
        },
        "status": 400,
      },
      "settings unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
});

test('blueprints list, plan, apply and export', async () => {
  const f = await setup();
  const list = await f.call('GET', '/api/cms/blueprints');
  expect(list.status).toBe(200);
  expect(list.headers['content-type']).toBe(JSON_TYPE);
  expect(Object.keys(JSON.parse(list.body))).toEqual(['blueprints']);
  expect(
    JSON.parse(list.body).blueprints.map((item: { id: string }) => item.id)
  ).toContain('leetcode');
  expect((await f.wire('GET', '/api/workspace/blueprints')).body).toBe(
    list.body
  );
  const planned = await f.call(
    'POST',
    '/api/cms/blueprints/plan',
    JSON.stringify({ blueprintId: 'leetcode', workspaceName: '刷題工作區' })
  );
  expect(planned.status).toBe(200);
  expect(Object.keys(JSON.parse(planned.body))).toEqual(['plan']);
  const { plan } = JSON.parse(planned.body);
  expect(plan.workspaceName).toBe('刷題工作區');
  const applied = await f.call(
    'POST',
    '/api/workspace/blueprints/apply',
    JSON.stringify({ plan })
  );
  expect(applied.status).toBe(201);
  expect(applied.headers['content-type']).toBe(JSON_TYPE);
  const result = JSON.parse(applied.body);
  expect(Object.keys(result)).toEqual(['workspace', 'createdPages']);
  expect(result.workspace.name).toBe('刷題工作區');
  expect(result.createdPages).toHaveLength(plan.items.length);
  for (const page of result.createdPages)
    expect(page.previewUrl).toBe(
      `/preview?page=${encodeURIComponent(page.id)}`
    );
  const exported = await f.call(
    'POST',
    '/api/cms/blueprints/export',
    JSON.stringify({ workspaceId: result.workspace.id, name: '我的刷題範本' })
  );
  expect(exported.status).toBe(200);
  expect(Object.keys(JSON.parse(exported.body))).toEqual(['blueprint']);
  expect(JSON.parse(exported.body).blueprint.name).toBe('我的刷題範本');
  expect({
    'plan unknown': await f.post('/api/cms/blueprints/plan', {
      blueprintId: 'nope',
      workspaceName: 'x',
    }),
    'plan no name': await f.post('/api/cms/blueprints/plan', {
      blueprintId: 'leetcode',
    }),
    'plan {}': await f.post('/api/workspace/blueprints/plan', {}),
    'plan broken': await f.post('/api/cms/blueprints/plan', '{no'),
    'plan empty': await f.post('/api/cms/blueprints/plan'),
    'apply again': await f.post('/api/cms/blueprints/apply', { plan }),
    'apply {}': await f.post('/api/cms/blueprints/apply', {}),
    'apply broken': await f.post('/api/cms/blueprints/apply', '{no'),
    'apply empty': await f.post('/api/cms/blueprints/apply'),
    'export unknown': await f.post('/api/cms/blueprints/export', {
      workspaceId: 'nope',
    }),
    'export {}': await f.post('/api/workspace/blueprints/export', {}),
    'export broken': await f.post('/api/cms/blueprints/export', '{no'),
    'export empty': await f.post('/api/cms/blueprints/export'),
  }).toMatchInlineSnapshot(`
    {
      "apply again": {
        "json": {
          "error": "Document changed on disk. Reload before saving.",
        },
        "status": 409,
      },
      "apply broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "apply empty": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "apply {}": {
        "json": {
          "error": "無效的工作區藍圖計畫 (Invalid plan)",
        },
        "status": 400,
      },
      "export broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "export empty": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "export unknown": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "export {}": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "plan broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "plan empty": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "plan no name": {
        "json": {
          "error": "工作區名稱為必填欄位",
        },
        "status": 400,
      },
      "plan unknown": {
        "json": {
          "error": "找不到識別碼為 "nope" 的工作區藍圖",
        },
        "status": 404,
      },
      "plan {}": {
        "json": {
          "error": "找不到識別碼為 "undefined" 的工作區藍圖",
        },
        "status": 404,
      },
    }
  `);
});

test('notion/plan and notion/apply take a ZIP as base64 JSON or as the raw body', async () => {
  const f = await setup();
  const json = { 'Content-Type': 'application/json' };
  const base64 = JSON.stringify({ zipBase64: EXPORT.toString('base64') });
  const planned = await f.call('POST', '/api/cms/notion/plan', base64, json);
  expect(planned.status).toBe(200);
  expect(planned.headers['content-type']).toBe(JSON_TYPE);
  expect(Object.keys(JSON.parse(planned.body))).toEqual(['plan']);
  expect(JSON.parse(planned.body).plan).toMatchObject({
    valid: true,
    summary: { totalPages: 1, totalDatabases: 1 },
  });
  // Without a JSON content type the body itself is the archive.
  expect(
    (await f.wire('POST', '/api/workspace/notion/plan', EXPORT)).body
  ).toBe(planned.body);
  const applied = await f.call(
    'POST',
    '/api/cms/notion/apply?workspace=personal',
    EXPORT
  );
  expect(applied.status).toBe(200);
  expect(Object.keys(JSON.parse(applied.body))).toEqual(['result']);
  expect(JSON.parse(applied.body).result).toMatchObject({
    success: true,
    importedDatabasesCount: 1,
  });
  const pages = (await f.raw('GET', '/api/cms/posts?workspace=personal')).posts;
  expect(
    pages.map(
      (page: { frontmatter: { title: string } }) => page.frontmatter.title
    )
  ).toContain('Guide');
  // The default workspace is Blog; options in the JSON body name another.
  const second = await f.call(
    'POST',
    '/api/workspace/notion/apply',
    JSON.stringify({
      zipBase64: zip({
        'Other 5a2c58f0b7df4b9e9b048d08cb504781.md': '# Other\n\nText.',
      }).toString('base64'),
    }),
    json
  );
  expect(second.status).toBe(200);
  expect(
    (await f.raw('GET', '/api/cms/posts?workspace=blog')).posts.map(
      (page: { frontmatter: { title: string } }) => page.frontmatter.title
    )
  ).toContain('Other');
  const answers: Record<string, unknown> = {};
  for (const route of ['notion/plan', 'notion/apply']) {
    answers[`${route} no zipBase64`] = await f.json(
      'POST',
      `/api/cms/${route}`,
      '{}',
      json
    );
    answers[`${route} broken json`] = await f.json(
      'POST',
      `/api/cms/${route}`,
      '{no',
      json
    );
    answers[`${route} empty`] = await f.json('POST', `/api/cms/${route}`);
    answers[`${route} not a zip`] = await f.json(
      'POST',
      `/api/cms/${route}`,
      'plain text'
    );
  }
  expect(answers).toMatchInlineSnapshot(`
    {
      "notion/apply broken json": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "notion/apply empty": {
        "json": {
          "error": "檔案是空的",
        },
        "status": 400,
      },
      "notion/apply no zipBase64": {
        "json": {
          "error": "缺少 zipBase64 欄位",
        },
        "status": 400,
      },
      "notion/apply not a zip": {
        "json": {
          "error": "無效的 ZIP 檔案格式",
        },
        "status": 400,
      },
      "notion/plan broken json": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "notion/plan empty": {
        "json": {
          "error": "檔案是空的",
        },
        "status": 400,
      },
      "notion/plan no zipBase64": {
        "json": {
          "error": "缺少 zipBase64 欄位",
        },
        "status": 400,
      },
      "notion/plan not a zip": {
        "json": {
          "error": "無效的 ZIP 檔案格式",
        },
        "status": 400,
      },
    }
  `);
});

test('transfer moves a page to another workspace', async () => {
  const f = await setup();
  const page = (await f.raw('GET', '/api/cms/post?path=note.mdx')).post;
  const moved = await f.call(
    'POST',
    '/api/cms/transfer',
    JSON.stringify({
      path: page.path,
      revision: page.revision,
      workspaceId: 'blog',
    })
  );
  expect(moved.status).toBe(200);
  expect(moved.headers['content-type']).toBe(JSON_TYPE);
  const { post, ...rest } = JSON.parse(moved.body);
  expect(rest).toEqual({});
  expect(post).toMatchObject({
    id: 'note',
    workspaceId: 'blog',
    markdown: 'Body\n',
    previewUrl: '/preview?page=note',
  });
  expect({
    stale: await f.post('/api/workspace/transfer', {
      path: post.path,
      revision: page.revision,
      workspaceId: 'personal',
    }),
    'unknown workspace': await f.post('/api/cms/transfer', {
      path: post.path,
      revision: post.revision,
      workspaceId: 'nope',
    }),
    'missing page': await f.post('/api/cms/transfer', {
      path: 'gone.mdx',
      revision: 'x',
      workspaceId: 'blog',
    }),
    '{}': await f.post('/api/cms/transfer', {}),
    broken: await f.post('/api/cms/transfer', '{not json'),
    empty: await f.post('/api/cms/transfer'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "empty": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "missing page": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "stale": {
        "json": {
          "error": "Document changed on disk.",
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

test('private workspaces: notes only move to private ones, and they stay private', async () => {
  const f = await setup();
  const set = (id: string, value: unknown) =>
    f.post('/api/cms/workspaces/settings', { id, private: value });
  expect((await set('blog', true)).status).toBe(400);
  expect((await set('personal', 'yes')).status).toBe(400);
  expect(await set('personal', true)).toMatchObject({
    status: 200,
    json: { workspace: { id: 'personal', private: true } },
  });
  expect((await set('personal', false)).status).toBe(400);
  const page = (await f.raw('GET', '/api/cms/post?path=note.mdx')).post;
  expect(
    (
      await f.post('/api/cms/transfer', {
        path: page.path,
        revision: page.revision,
        workspaceId: 'blog',
      })
    ).status
  ).toBe(403);
});

test('finance stays private: no finance on Blog, finance notes stay in finance workspaces', async () => {
  const f = await setup();
  const enable = (id: string) =>
    f.post('/api/cms/workspaces/settings', { id, features: ['finance'] });
  expect((await enable('blog')).status).toBe(400);
  expect((await enable('personal')).status).toBe(200);
  const page = (await f.raw('GET', '/api/cms/post?path=note.mdx')).post;
  expect(page.workspaceId).toBe('personal');
  const toBlog = await f.post('/api/cms/transfer', {
    path: page.path,
    revision: page.revision,
    workspaceId: 'blog',
  });
  expect(toBlog.status).toBe(403);
  // A finance workspace stays one: no turning 理財 off to move notes out.
  expect(
    (
      await f.post('/api/cms/workspaces/settings', {
        id: 'personal',
        features: [],
      })
    ).status
  ).toBe(400);
});

test('workspace paths with another method or shape fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['PUT', '/api/cms/workspaces', '{not json'],
    ['DELETE', '/api/cms/workspaces', undefined],
    ['GET', '/api/cms/workspaces/', undefined],
    ['GET', '/api/cms/workspaces/settings', undefined],
    ['PUT', '/api/cms/workspaces/settings', '{not json'],
    ['POST', '/api/cms/workspaces/nope', '{not json'],
    ['POST', '/api/cms/blueprints', '{not json'],
    ['GET', '/api/cms/blueprints/', undefined],
    ['GET', '/api/cms/blueprints/plan', undefined],
    ['GET', '/api/cms/blueprints/apply', undefined],
    ['GET', '/api/cms/blueprints/export', undefined],
    ['PUT', '/api/cms/blueprints/plan', '{not json'],
    ['POST', '/api/cms/blueprints/nope', '{not json'],
    ['GET', '/api/cms/notion/plan', undefined],
    ['GET', '/api/cms/notion/apply', undefined],
    ['PUT', '/api/cms/notion/plan', 'bytes'],
    ['POST', '/api/cms/notion', 'bytes'],
    ['POST', '/api/cms/notion/nope', 'bytes'],
    ['GET', '/api/cms/transfer', undefined],
    ['PUT', '/api/cms/transfer', '{not json'],
    ['POST', '/api/cms/transfer/', '{not json'],
  ] as const)
    expect(await f.wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
});

test('workspace writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const route of [
    'workspaces',
    'workspaces/settings',
    'blueprints/plan',
    'blueprints/apply',
    'blueprints/export',
    'notion/plan',
    'notion/apply',
    'transfer',
  ])
    expect(
      await f.wire('POST', `/api/cms/${route}`, '{not json', {
        Origin: 'http://evil.example',
      }),
      route
    ).toEqual({
      status: 403,
      type: JSON_TYPE,
      body: '{"error":"Cross-origin writes are not allowed"}',
    });
  expect(
    await f.wire('GET', '/api/cms/workspaces', undefined, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 200 });
});

test('preferences and workspace overrides are kept in workspaces.json', async () => {
  const f = await setup();
  expect(await f.get('/api/cms/preferences')).toMatchObject({
    status: 200,
    json: {
      preferences: {
        startPage: 'home',
        weekStart: 0,
        spellcheck: false,
        pageDefaults: { fullWidth: false, smallText: false, font: '' },
        sidebarHidden: [],
      },
    },
  });
  expect(
    await f.post('/api/cms/preferences', {
      weekStart: 1,
      pageDefaults: { fullWidth: true },
    })
  ).toMatchObject({
    status: 200,
    json: {
      preferences: {
        weekStart: 1,
        pageDefaults: { fullWidth: true, smallText: false, font: '' },
      },
    },
  });
  for (const bad of [
    { weekStart: 3 },
    { theme: 'dark' },
    { sidebarHidden: ['nope'] },
    { pageDefaults: { font: 'comic' } },
  ])
    expect(
      (await f.post('/api/cms/preferences', bad)).status,
      JSON.stringify(bad)
    ).toBe(400);

  // A workspace's settings keep the preferences, and only change what is given.
  const created = await f.call(
    'POST',
    '/api/cms/workspaces',
    JSON.stringify({ name: '研究' })
  );
  const id = JSON.parse(created.body).workspace.id;
  expect(
    await f.post('/api/cms/workspaces/settings', {
      id,
      name: ' 研究專案 ',
      pageDefaults: { smallText: true },
      sidebarHidden: ['chats'],
    })
  ).toMatchObject({
    status: 200,
    json: {
      workspace: {
        id: '<uuid>',
        name: '研究專案',
        pageDefaults: { smallText: true },
        sidebarHidden: ['chats'],
      },
    },
  });
  expect((await f.get('/api/cms/preferences')).json.preferences.weekStart).toBe(
    1
  );
  // null goes back to the preferences.
  const cleared = await f.post('/api/cms/workspaces/settings', {
    id,
    pageDefaults: null,
    sidebarHidden: null,
  });
  expect(cleared.json.workspace).toEqual({
    id: '<uuid>',
    name: '研究專案',
    publication: null,
  });
  expect({
    'duplicate name': (
      await f.post('/api/cms/workspaces/settings', { id, name: '個人筆記' })
    ).status,
    'blank name': (
      await f.post('/api/cms/workspaces/settings', { id, name: ' ' })
    ).status,
    'bad layout': (
      await f.post('/api/cms/workspaces/settings', {
        id,
        pageDefaults: { fullWidth: 'yes' },
      })
    ).status,
    'bad sidebar': (
      await f.post('/api/cms/workspaces/settings', {
        id,
        sidebarHidden: ['tree', 'x'],
      })
    ).status,
  }).toEqual({
    'duplicate name': 409,
    'blank name': 400,
    'bad layout': 400,
    'bad sidebar': 400,
  });
  expect(
    (await f.get('/api/cms/preferences')).json.preferences.pageDefaults
      .fullWidth
  ).toBe(true);
});

test("a feature's templates are added once, only where it is on", async () => {
  const f = await setup();
  const created = await f.call(
    'POST',
    '/api/cms/workspaces',
    JSON.stringify({ name: '理財' })
  );
  const id = JSON.parse(created.body).workspace.id;
  const status = async () =>
    JSON.parse(
      (await f.call('GET', `/api/cms/workspaces/templates?id=${id}`)).body
    ).features;
  expect(await status()).toEqual({
    leetcode: { total: 2, missing: 2 },
    finance: { total: 6, missing: 6 },
  });
  expect(
    (await f.post('/api/cms/workspaces/templates', { id, feature: 'finance' }))
      .status
  ).toBe(409);
  expect(
    (await f.post('/api/cms/workspaces/templates', { id, feature: 'crypto' }))
      .status
  ).toBe(400);
  await f.post('/api/cms/workspaces/settings', { id, features: ['finance'] });
  const added = await f.post('/api/cms/workspaces/templates', {
    id,
    feature: 'finance',
  });
  expect(added.status).toBe(200);
  expect(
    added.json.created.map((page: { title: string }) => page.title)
  ).toEqual([
    '每月財務回顧',
    '個股研究',
    '投資決策紀錄',
    '年度財務回顧',
    '投資組合再平衡',
    '大額支出評估',
  ]);
  expect((await status()).finance).toEqual({ total: 6, missing: 0 });
  // A second request adds nothing.
  expect(
    (await f.post('/api/cms/workspaces/templates', { id, feature: 'finance' }))
      .json.created
  ).toEqual([]);
  const pages = JSON.parse((await f.call('GET', '/api/cms/posts')).body)
    .posts as { workspaceId: string; frontmatter: Record<string, unknown> }[];
  const review = pages.find(
    (page) => page.frontmatter.templateKey === 'finance/monthly-review-tpl'
  );
  expect(review).toMatchObject({
    workspaceId: id,
    frontmatter: {
      template: true,
      templateFeature: 'finance',
      templateTitle: '財務回顧 {month}',
      published: false,
    },
  });
});

test('a workspace keeps its own AI model and instructions', async () => {
  const f = await setup();
  const created = await f.call(
    'POST',
    '/api/cms/workspaces',
    JSON.stringify({ name: '理財 AI' })
  );
  const id = JSON.parse(created.body).workspace.id;
  const saved = await f.post('/api/cms/workspaces/settings', {
    id,
    ai: { model: ' fin-model ', instructions: '金額用新台幣' },
  });
  expect(saved.json.workspace.ai).toEqual({
    model: 'fin-model',
    instructions: '金額用新台幣',
  });
  for (const ai of [{ prompt: 'x' }, { model: 1 }, 'x'])
    expect(
      (await f.post('/api/cms/workspaces/settings', { id, ai })).status,
      JSON.stringify(ai)
    ).toBe(400);
  // Empty fields or null go back to the server settings.
  const cleared = await f.post('/api/cms/workspaces/settings', {
    id,
    ai: { model: '', instructions: '' },
  });
  expect(cleared.json.workspace).not.toHaveProperty('ai');
});

test('a page moves to another workspace with the pages under it', async () => {
  const f = await startApi({
    files: {
      'note.mdx': NOTE,
      'child.mdx':
        '---\nid: child\ntitle: Child\nworkspaceId: personal\nparentId: note\norder: 2\n---\nC\n',
      'grand.mdx':
        '---\nid: grand\ntitle: Grand\nworkspaceId: personal\nparentId: child\n---\nG\n',
      'other.mdx':
        '---\nid: other\ntitle: Other\nworkspaceId: personal\n---\nO\n',
    },
  });
  const page = (await f.raw('GET', '/api/cms/post?path=note.mdx')).post;
  // Without withChildren the old rule stands.
  expect(
    (
      await f.post('/api/cms/transfer', {
        path: page.path,
        revision: page.revision,
        workspaceId: 'blog',
      })
    ).status
  ).toBe(400);
  const moved = await f.post('/api/cms/transfer', {
    path: page.path,
    revision: page.revision,
    workspaceId: 'blog',
    withChildren: true,
  });
  expect(moved.status).toBe(200);
  expect(moved.json).toMatchObject({
    post: { id: 'note', workspaceId: 'blog' },
    moved: 3,
  });
  const posts = JSON.parse((await f.call('GET', '/api/cms/posts')).body)
    .posts as {
    id: string;
    workspaceId: string;
    parentId: string;
    order: number;
  }[];
  const byId = Object.fromEntries(posts.map((post) => [post.id, post]));
  expect(byId.child).toMatchObject({
    workspaceId: 'blog',
    parentId: 'note',
    order: 2,
  });
  expect(byId.grand).toMatchObject({ workspaceId: 'blog', parentId: 'child' });
  expect(byId.other.workspaceId).toBe('personal');
});

test('a tree move stops before moving when a child is in the trash', async () => {
  const f = await startApi({
    files: {
      'note.mdx': NOTE,
      'gone.mdx':
        '---\nid: gone\ntitle: Gone\nworkspaceId: personal\nparentId: note\ndeletedAt: 2026-01-01T00:00:00.000Z\n---\nG\n',
    },
  });
  const page = (await f.raw('GET', '/api/cms/post?path=note.mdx')).post;
  const refused = await f.post('/api/cms/transfer', {
    path: page.path,
    revision: page.revision,
    workspaceId: 'blog',
    withChildren: true,
  });
  expect(refused.status).toBe(409);
  expect(refused.json.error).toContain('Gone');
  expect(
    (await f.raw('GET', '/api/cms/post?path=note.mdx')).post.workspaceId
  ).toBe('personal');
});
