import { expect, test } from 'vitest';
import {
  JSON_TYPE,
  NOT_FOUND,
  PASSED_ON,
  scrub,
  startApi,
} from './route-harness';

// Characterization of the publication routes (`publication-preview`,
// `publication`, `publish`, `unpublish`, `deploy`, `/preview/publication`,
// `publication-asset`, `offline-page`, `/preview`, `publication-check`):
// matching, status codes, bodies, headers and error format as seen on the
// wire, so the routes can move without changing behavior.

const PNG = Buffer.from('0123456789');
const FILES = {
  'post.mdx':
    '---\nid: post\ntitle: 公開文章\n---\n公開內容。\n\n![圖](post/photo.png)\n',
  'post/photo.png': PNG,
  'linker.mdx':
    '---\nid: linker\ntitle: 連結\n---\n看 [公開文章](page:post)。\n',
  'private.mdx': '---\nid: private\ntitle: 私人\n---\n私人內容。\n',
  'mine.mdx':
    '---\nid: mine\ntitle: 我的\nworkspaceId: personal\n---\n個人。\n',
  'stale-summary.mdx':
    '---\nid: stale-summary\ntitle: 摘要\naiSummary: 舊的摘要\n---\n正文。\n',
  'gone.mdx':
    '---\nid: gone\ntitle: 已刪\ndeletedAt: 2026-11-01T00:00:00.000Z\n---\n刪了。\n',
  'dup-1.mdx': '---\nid: dup\ntitle: 一\n---\n一。\n',
  'dup-2.mdx': '---\nid: dup\ntitle: 二\n---\n二。\n',
  'series.mdx':
    '---\nid: series\ntitle: 我的系列\nseriesSlug: my-series\n---\n介紹。\n',
  'ch-1.mdx':
    '---\nid: ch-1\ntitle: 第一篇\nparentId: series\norder: 1\n---\n一。\n',
  'ch-2.mdx':
    '---\nid: ch-2\ntitle: 第二篇\nparentId: series\norder: 2\n---\n二。\n',
};
/** Shows what the server asked the renderer for. */
const renderPreview = async (
  page: { path: string; markdown: string; frontmatter: object },
  options: Record<string, unknown>
) =>
  `<pre>${JSON.stringify({
    path: page.path,
    markdown: page.markdown,
    frontmatter: page.frontmatter,
    options: Object.keys(options).sort(),
    snapshot: options.snapshot,
    back: options.back,
  })}</pre>`;
const setup = (api: Record<string, unknown> = { renderPreview }) =>
  startApi({ files: FILES, api });
type Fixture = Awaited<ReturnType<typeof setup>>;
type Page = { path: string; revision: string; id: string };
const read = async (f: Fixture, path: string) =>
  (await f.raw('GET', `/api/cms/post?path=${path}`)).post as Page;
const rendered = (body: string) =>
  JSON.parse(body.replace(/^<pre>/, '').replace(/<\/pre>$/, ''));
const publish = async (f: Fixture, path: string, settings = {}) => {
  const page = await read(f, path);
  return f.raw('POST', '/api/cms/publish', {
    path,
    revision: page.revision,
    settings,
  });
};

test('POST publication-preview projects the summary of the saved note', async () => {
  const f = await setup();
  const page = await read(f, 'post.mdx');
  const response = await f.call(
    'POST',
    '/api/cms/publication-preview',
    JSON.stringify({
      path: 'post.mdx',
      revision: page.revision,
      settings: { description: '手寫摘要' },
    })
  );
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe(JSON_TYPE);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(JSON.parse(response.body)).toMatchInlineSnapshot(`
    {
      "summary": {
        "source": "文章描述",
        "text": "手寫摘要",
      },
    }
  `);
  expect(
    (
      await f.post('/api/workspace/publication-preview', {
        path: 'post.mdx',
        revision: page.revision,
      })
    ).status
  ).toBe(200);
  expect({
    stale: await f.post('/api/cms/publication-preview', {
      path: 'post.mdx',
      revision: 'old',
    }),
    missing: await f.post('/api/cms/publication-preview', {
      path: 'nope.mdx',
    }),
    broken: await f.post('/api/cms/publication-preview', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "stale": {
        "json": {
          "error": "請先儲存最新文章再預覽發布內容",
        },
        "status": 409,
      },
    }
  `);
});

test('publish, status, check and unpublish a note', async () => {
  const f = await setup();
  expect(await f.get('/api/cms/publication?path=post.mdx')).toEqual({
    status: 200,
    json: {
      publication: null,
      changed: false,
      previousPublication: null,
      series: null,
    },
  });
  const page = await read(f, 'post.mdx');
  const published = await f.call(
    'POST',
    '/api/cms/publish',
    JSON.stringify({
      path: 'post.mdx',
      revision: page.revision,
      settings: { slug: 'public-post' },
    })
  );
  expect(published.status).toBe(200);
  expect(published.headers['content-type']).toBe(JSON_TYPE);
  expect(published.headers['cache-control']).toBeUndefined();
  const body = scrub(JSON.parse(published.body), f.root);
  expect(body).toMatchInlineSnapshot(`
    {
      "changed": false,
      "changes": [],
      "commit": null,
      "deployment": null,
      "publication": {
        "exportPath": "public-post.mdx",
        "metadata": {
          "date": "<time>",
          "id": "post",
          "published": true,
          "title": "公開文章",
        },
        "pageId": "post",
        "publishedAt": "<time>",
        "snapshot": "<sha256>",
        "sourcePath": "post.mdx",
        "url": "/blog/public-post/",
      },
    }
  `);
  const status = await f.call(
    'GET',
    '/api/workspace/publication?path=post.mdx'
  );
  expect(status.status).toBe(200);
  expect(scrub(JSON.parse(status.body))).toEqual({
    publication: (body as { publication: unknown }).publication,
    changed: false,
    changes: [],
    series: null,
  });
  const check = await f.call('GET', '/api/cms/publication-check');
  expect(check.status).toBe(200);
  expect(check.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(check.body)).toMatchInlineSnapshot(`
    {
      "issues": [],
      "privateCount": 10,
      "publicCount": 1,
    }
  `);
  const linkerPage = await read(f, 'linker.mdx');
  expect(
    (
      await f.post('/api/cms/publish', {
        path: 'linker.mdx',
        revision: linkerPage.revision,
      })
    ).status
  ).toBe(200);
  // Unpublish checks the selected publication, not the note revision.
  const { publication } = JSON.parse(published.body);
  expect({
    'stale selection': await f.post('/api/cms/unpublish', {
      path: 'post.mdx',
      publicationRevision: 'old',
    }),
  }).toMatchInlineSnapshot(`
    {
      "stale selection": {
        "json": {
          "error": "Publication changed. Reload its status before updating.",
        },
        "status": 409,
      },
    }
  `);
  const withdrawn = await f.call(
    'POST',
    '/api/workspace/unpublish',
    JSON.stringify({
      path: 'post.mdx',
      revision: 'ignored',
      publicationRevision: publication.snapshot,
    })
  );
  expect(withdrawn.status).toBe(200);
  expect(JSON.parse(withdrawn.body)).toEqual({
    publication: null,
    changed: false,
    deployment: null,
    commit: null,
  });
  // A published link to a page no longer published is reported.
  expect(
    await f.get('/api/workspace/publication-check')
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "issues": [
          "連結.mdx: unpublished link post",
        ],
        "privateCount": 10,
        "publicCount": 1,
      },
      "status": 200,
    }
  `);
  const after = await f.raw('GET', '/api/cms/publication?path=post.mdx');
  expect(after.publication).toBeNull();
  expect(after.previousPublication.snapshot).toBe(publication.snapshot);
});

test('publish refusals keep the shared error format', async () => {
  const f = await setup();
  const post = await read(f, 'post.mdx');
  const mine = await read(f, 'mine.mdx');
  const stale = await read(f, 'stale-summary.mdx');
  const linker = await read(f, 'linker.mdx');
  expect({
    'unpublished link': await f.post('/api/cms/publish', {
      path: 'linker.mdx',
      revision: linker.revision,
    }),
    stale: await f.post('/api/cms/publish', {
      path: 'post.mdx',
      revision: 'old',
    }),
    'personal workspace': await f.post('/api/cms/publish', {
      path: 'mine.mdx',
      revision: mine.revision,
    }),
    'stale summary': await f.post('/api/cms/publish', {
      path: 'stale-summary.mdx',
      revision: stale.revision,
    }),
    'stale selection': await f.post('/api/cms/publish', {
      path: 'post.mdx',
      revision: post.revision,
      publicationRevision: 'x',
    }),
    draft: await f.post('/api/cms/publish', {
      path: 'post.mdx',
      revision: post.revision,
      settings: { draft: true },
    }),
    missing: await f.post('/api/cms/publish', { path: 'nope.mdx' }),
    'unpublish missing': await f.post('/api/cms/unpublish', {
      path: 'nope.mdx',
    }),
    broken: await f.post('/api/cms/publish', '{not json'),
    'status missing': await f.get('/api/cms/publication?path=nope.mdx'),
    'status no path': await f.get('/api/cms/publication'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "draft": {
        "json": {
          "error": "Drafts cannot be published. Clear draft status first.",
        },
        "status": 400,
      },
      "missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "personal workspace": {
        "json": {
          "error": "Move this page to the Blog workspace before publishing",
        },
        "status": 400,
      },
      "stale": {
        "json": {
          "error": "Note changed. Reload before publishing.",
        },
        "status": 409,
      },
      "stale selection": {
        "json": {
          "error": "Publication changed. Reload its status before updating.",
        },
        "status": 409,
      },
      "stale summary": {
        "json": {
          "error": "摘要來源未知或正文已變更，請先檢查並確認沿用摘要。",
        },
        "status": 409,
      },
      "status missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "status no path": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "unpublish missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "unpublished link": {
        "json": {
          "error": "Blog links to a note without a published version: post",
        },
        "status": 400,
      },
    }
  `);
});

test('publishing with commitOnPublish reports the workspace commit state', async () => {
  const f = await setup({ renderPreview, commitOnPublish: true });
  const result = await publish(f, 'private.mdx');
  expect(result.deployment).toBeNull();
  expect(result.commit).toMatchInlineSnapshot(`
    {
      "message": "工作區不是 Git repository，未自動提交。",
      "state": "unavailable",
    }
  `);
});

test('deploy is only answered by a server with a deployer', async () => {
  const f = await setup();
  for (const method of ['GET', 'POST', 'PUT']) {
    const response = await f.call(
      method,
      '/api/cms/deploy?page=post',
      method === 'GET' ? undefined : '{}'
    );
    expect(response.status).toBe(404);
    expect(response.body).toBe(NOT_FOUND.body);
    expect(response.headers['cache-control']).toBeUndefined();
  }
  // Test servers never deploy, even when asked to.
  const asked = await setup({ renderPreview, deploy: true });
  expect(await asked.wire('GET', '/api/workspace/deploy')).toEqual(NOT_FOUND);
  expect((await publish(asked, 'private.mdx')).deployment).toBeNull();
});

test('the publication preview renders only a published snapshot', async () => {
  const f = await setup();
  const { publication } = await publish(f, 'post.mdx');
  const linker = await read(f, 'linker.mdx');
  await f.raw('POST', '/api/cms/publish', {
    path: 'linker.mdx',
    revision: linker.revision,
  });
  const linked = (await f.raw('GET', '/api/cms/publication?path=linker.mdx'))
    .publication;
  const response = await f.call(
    'GET',
    `/preview/publication?page=linker&snapshot=${linked.snapshot}`
  );
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
  expect(response.headers['cache-control']).toBe('no-store');
  const view = rendered(response.body);
  // Links only reach published pages; the private page has none.
  expect(scrub(view)).toMatchInlineSnapshot(`
    {
      "back": "/notes?workspace=blog&path=linker.mdx",
      "frontmatter": {
        "date": "<time>",
        "id": "linker",
        "published": true,
        "title": "連結",
      },
      "markdown": "看 [公開文章](page:post)。
    ",
      "options": [
        "back",
        "root",
        "snapshot",
      ],
      "path": "linker.mdx",
      "snapshot": {
        "hash": "<sha256>",
        "links": {
          "linker": "/preview/publication?page=linker&snapshot=<sha256>",
          "post": "/preview/publication?page=post&snapshot=<sha256>",
        },
      },
    }
  `);
  expect(Object.keys(view.snapshot.links).sort()).toEqual(['linker', 'post']);
  const photo = rendered(
    (
      await f.call(
        'GET',
        `/preview/publication?page=post&snapshot=${publication.snapshot}`
      )
    ).body
  );
  expect(photo.markdown).toContain('/blog/_assets/');
  expect({
    'other page': await f.get(
      `/preview/publication?page=private&snapshot=${publication.snapshot}`
    ),
    'no page': await f.get(
      `/preview/publication?snapshot=${publication.snapshot}`
    ),
    'bad snapshot': await f.get('/preview/publication?page=post&snapshot=x'),
    'unknown snapshot': await f.get(
      `/preview/publication?page=post&snapshot=${'0'.repeat(64)}`
    ),
  }).toMatchInlineSnapshot(`
    {
      "bad snapshot": {
        "json": {
          "error": "Invalid snapshot reference",
        },
        "status": 400,
      },
      "no page": {
        "json": {
          "error": "Snapshot page does not match",
        },
        "status": 404,
      },
      "other page": {
        "json": {
          "error": "Snapshot page does not match",
        },
        "status": 404,
      },
      "unknown snapshot": {
        "json": {
          "error": "找不到發布快照。",
        },
        "status": 404,
      },
    }
  `);
  expect(await f.wire('POST', '/preview/publication?page=post', '{}')).toEqual(
    PASSED_ON
  );
  // Without a renderer the request is not answered here.
  const bare = await setup({});
  expect(
    await bare.wire(
      'GET',
      `/preview/publication?page=post&snapshot=${publication.snapshot}`
    )
  ).toEqual(PASSED_ON);
});

test('GET publication-asset serves only verified snapshot attachments', async () => {
  const f = await setup();
  const { publication } = await publish(f, 'post.mdx');
  const saved = await f.api.publications.snapshot(publication);
  expect(saved.assets).toHaveLength(1);
  const [asset] = saved.assets;
  const name = `_assets/${asset.digest}.png`;
  const route = `/api/cms/publication-asset?snapshot=${publication.snapshot}&asset=${encodeURIComponent(name)}`;
  const response = await f.call('GET', route);
  expect(response.status).toBe(200);
  expect(response.bytes).toEqual(PNG);
  expect(response.headers).toMatchInlineSnapshot(`
    {
      "accept-ranges": "bytes",
      "cache-control": "no-store",
      "connection": "close",
      "content-length": "10",
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
    }
  `);
  const ranged = await f.call(
    'GET',
    route.replace('/api/cms/', '/api/workspace/'),
    undefined,
    { Range: 'bytes=2-4' }
  );
  expect({
    status: ranged.status,
    range: ranged.headers['content-range'],
    length: ranged.headers['content-length'],
    cache: ranged.headers['cache-control'],
    body: ranged.body,
  }).toMatchInlineSnapshot(`
    {
      "body": "234",
      "cache": "no-store",
      "length": "3",
      "range": "bytes 2-4/10",
      "status": 206,
    }
  `);
  const outside = await f.call('GET', route, undefined, {
    Range: 'bytes=10-',
  });
  expect({
    status: outside.status,
    range: outside.headers['content-range'],
    cache: outside.headers['cache-control'],
    body: outside.body,
  }).toEqual({
    status: 416,
    range: 'bytes */10',
    cache: 'no-store',
    body: '',
  });
  expect({
    'workspace file': await f.get(
      `/api/cms/publication-asset?snapshot=${publication.snapshot}&asset=post/photo.png`
    ),
    'no asset': await f.get(
      `/api/cms/publication-asset?snapshot=${publication.snapshot}`
    ),
    'bad snapshot': await f.get(
      `/api/cms/publication-asset?snapshot=x&asset=${name}`
    ),
    'unknown snapshot': await f.get(
      `/api/cms/publication-asset?snapshot=${'0'.repeat(64)}&asset=${name}`
    ),
  }).toMatchInlineSnapshot(`
    {
      "bad snapshot": {
        "json": {
          "error": "Invalid snapshot reference",
        },
        "status": 400,
      },
      "no asset": {
        "json": {
          "error": "Snapshot attachment not found",
        },
        "status": 404,
      },
      "unknown snapshot": {
        "json": {
          "error": "找不到發布快照。",
        },
        "status": 404,
      },
      "workspace file": {
        "json": {
          "error": "Snapshot attachment not found",
        },
        "status": 404,
      },
    }
  `);
});

test('GET offline-page answers the saved page and its rendered HTML', async () => {
  const f = await setup();
  const response = await f.call('GET', '/api/cms/offline-page?id=private');
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe(JSON_TYPE);
  expect(response.headers['cache-control']).toBe('no-store');
  const body = JSON.parse(response.body);
  expect(Object.keys(body)).toEqual(['post', 'html']);
  expect(body.post.previewUrl).toBe('/preview?page=private');
  expect(rendered(body.html)).toMatchObject({
    path: 'private.mdx',
    markdown: '私人內容。\n',
    options: ['root'],
  });
  expect({
    missing: await f.get('/api/workspace/offline-page?id=nope'),
    'no id': await f.get('/api/cms/offline-page'),
    trashed: await f.get('/api/cms/offline-page?id=gone'),
    duplicate: await f.get('/api/cms/offline-page?id=dup'),
  }).toMatchInlineSnapshot(`
    {
      "duplicate": {
        "json": {
          "error": "筆記識別碼重複，無法下載離線副本。",
        },
        "status": 409,
      },
      "missing": {
        "json": {
          "error": "Page not found",
        },
        "status": 404,
      },
      "no id": {
        "json": {
          "error": "Page not found",
        },
        "status": 404,
      },
      "trashed": {
        "json": {
          "error": "Page not found",
        },
        "status": 404,
      },
    }
  `);
  // No renderer, or one that fails: the source stays readable.
  const bare = await setup({});
  expect(
    (await bare.raw('GET', '/api/cms/offline-page?id=private')).html
  ).toBeNull();
  const failing = await setup({
    renderPreview: async () => {
      throw new Error('unsupported');
    },
  });
  const fallback = await failing.raw('GET', '/api/cms/offline-page?id=private');
  expect(fallback.html).toBeNull();
  expect(fallback.post.markdown).toBe('私人內容。\n');
});

test('GET preview renders any saved page privately with publish metadata', async () => {
  const f = await setup();
  const response = await f.call('GET', '/preview?page=private');
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
  expect(response.headers['cache-control']).toBeUndefined();
  expect(scrub(rendered(response.body))).toMatchInlineSnapshot(`
    {
      "back": "/notes?workspace=blog&path=private.mdx",
      "frontmatter": {
        "id": "private",
        "published": true,
        "title": "私人",
      },
      "markdown": "私人內容。
    ",
      "options": [
        "back",
        "finance",
        "root",
        "store",
      ],
      "path": "private.mdx",
    }
  `);
  // Saved publish settings show as they will go out.
  await publish(f, 'post.mdx', { title: '發布標題' });
  expect(
    rendered((await f.call('GET', '/preview?page=post')).body).frontmatter.title
  ).toBe('發布標題');
  expect({
    missing: await f.get('/preview?page=nope'),
    'no page': await f.get('/preview'),
  }).toMatchInlineSnapshot(`
    {
      "missing": {
        "json": {
          "error": "Page not found",
        },
        "status": 404,
      },
      "no page": {
        "json": {
          "error": "Page not found",
        },
        "status": 404,
      },
    }
  `);
  expect(await f.wire('POST', '/preview?page=post', '{}')).toEqual(PASSED_ON);
  expect(await f.wire('GET', '/preview/x?page=post')).toEqual(PASSED_ON);
  const bare = await setup({});
  expect(await bare.wire('GET', '/preview?page=private')).toEqual(PASSED_ON);
});

test('publication routes match only their method and exact path and refuse cross-origin writes', async () => {
  const f = await setup();
  for (const route of [
    '/api/cms/publication',
    '/api/cms/publication-asset',
    '/api/cms/offline-page',
    '/api/cms/publication-check',
  ]) {
    expect(await f.wire('POST', route, '{}')).toEqual(NOT_FOUND);
    expect(await f.wire('GET', `${route}/x`)).toEqual(NOT_FOUND);
  }
  for (const route of [
    '/api/cms/publication-preview',
    '/api/cms/publish',
    '/api/cms/unpublish',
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
  expect(await f.wire('GET', '/api/publication')).toEqual(PASSED_ON);
});

test('publication-states lists only published pages, as published without a deployer', async () => {
  const f = await setup();
  const empty = await f.call('GET', '/api/workspace/publication-states');
  expect(empty.status).toBe(200);
  expect(empty.headers['cache-control']).toBe('no-store');
  expect(JSON.parse(empty.body)).toEqual({ deploys: false, pages: {} });

  expect((await publish(f, 'post.mdx')).publication).toBeTruthy();
  const result = await f.raw('GET', '/api/cms/publication-states');
  expect(Object.keys(result.pages)).toEqual(['post']);
  expect(result.pages.post).toMatchObject({ state: 'published' });
  expect(typeof result.pages.post.url).toBe('string');
  expect(typeof result.pages.post.publishedAt).toBe('string');
  expect(result.pages.post.date).toBeTruthy();
});

test('a chapter takes its series and number from the page tree', async () => {
  const f = await setup();
  expect(
    (await f.get('/api/cms/publication?path=ch-2.mdx')).json.series
  ).toMatchObject({ series: 'my-series', seriesOrder: 2, title: '我的系列' });
  const result = await publish(f, 'ch-2.mdx', { seriesOrder: 7 });
  expect(result.publication.metadata).toMatchObject({
    series: 'my-series',
    seriesOrder: 2,
    category: '我的系列',
  });
});
