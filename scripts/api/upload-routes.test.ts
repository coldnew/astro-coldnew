import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, PASSED_ON, startApi } from './route-harness';

// Characterization of the attachment upload routes (`upload`, `upload/file`,
// `upload/offline`): matching, status codes, bodies, headers and error
// format as seen on the wire, so the routes can move without changing
// behavior.

const NOTE = '---\nid: note\ntitle: 筆記\n---\n內容。\n';
const LOCKED = '---\nid: locked\ntitle: 鎖定\nlocked: true\n---\n內容。\n';
const setup = () =>
  startApi({ files: { 'note.mdx': NOTE, 'locked.mdx': LOCKED } });
const sha256 = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');

test('POST upload stores an image beside the page and answers its asset', async () => {
  const f = await setup();
  const bytes = Buffer.from('fake png bytes');
  const response = await f.call(
    'POST',
    '/api/cms/upload',
    JSON.stringify({
      postPath: 'note.mdx',
      fileName: 'My Photo.PNG',
      mimeType: 'image/png',
      data: bytes.toString('base64'),
    })
  );
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(response.body)).toEqual({
    image: {
      fileName: 'my-photo.png',
      url: 'note/my-photo.png',
      path: 'note/my-photo.png',
    },
  });
  expect(await readFile(path.join(f.pages, 'note/my-photo.png'))).toEqual(
    bytes
  );
  // Same name again gets a new file; the alias prefix reaches the route.
  expect(
    await f.post('/api/workspace/upload', {
      postPath: 'note.mdx',
      fileName: 'My Photo.PNG',
      mimeType: 'image/png',
      data: Buffer.from('other').toString('base64'),
    })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "image": {
          "fileName": "my-photo-2.png",
          "path": "note/my-photo-2.png",
          "url": "note/my-photo-2.png",
        },
      },
      "status": 200,
    }
  `);
  expect({
    'not image': await f.post('/api/cms/upload', {
      postPath: 'note.mdx',
      fileName: 'a.txt',
      mimeType: 'text/plain',
      data: 'eA==',
    }),
    'no data': await f.post('/api/cms/upload', {
      postPath: 'note.mdx',
      fileName: 'a.png',
      mimeType: 'image/png',
    }),
    escape: await f.post('/api/cms/upload', {
      postPath: '../outside.mdx',
      fileName: 'a.png',
      mimeType: 'image/png',
      data: 'eA==',
    }),
    'not a note': await f.post('/api/cms/upload', {
      postPath: 'note.txt',
      fileName: 'a.png',
      mimeType: 'image/png',
      data: 'eA==',
    }),
    'missing page': await f.post('/api/cms/upload', {
      postPath: 'nope.mdx',
      fileName: 'a.png',
      mimeType: 'image/png',
      data: 'eA==',
    }),
    '{}': await f.post('/api/cms/upload', {}),
    empty: await f.post('/api/cms/upload'),
    broken: await f.post('/api/cms/upload', '{not json'),
    'too large': await f.post('/api/cms/upload', {
      postPath: 'note.mdx',
      fileName: 'a.png',
      mimeType: 'image/png',
      data: Buffer.alloc(12 * 1024 * 1024 + 1).toString('base64'),
    }),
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
          "error": "只能上傳 PNG、JPEG、GIF、WebP、AVIF、SVG 或 HEIC／HEIF 圖片。",
        },
        "status": 400,
      },
      "escape": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "missing page": {
        "json": {
          "error": "找不到附件所屬的筆記，未寫入附件。",
        },
        "status": 404,
      },
      "no data": {
        "json": {
          "error": "缺少圖片內容。",
        },
        "status": 400,
      },
      "not a note": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "not image": {
        "json": {
          "error": "只能上傳 PNG、JPEG、GIF、WebP、AVIF、SVG 或 HEIC／HEIF 圖片。",
        },
        "status": 400,
      },
      "too large": {
        "json": {
          "error": "圖片超過 12 MB 上限。",
        },
        "status": 413,
      },
      "{}": {
        "json": {
          "error": "只能上傳 PNG、JPEG、GIF、WebP、AVIF、SVG 或 HEIC／HEIF 圖片。",
        },
        "status": 400,
      },
    }
  `);
  await expect(stat(path.join(f.pages, 'nope'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
});

test('POST upload/file stores the raw body under a safe name', async () => {
  const f = await setup();
  const bytes = Buffer.from('%PDF-1.4 fake');
  const response = await f.call(
    'POST',
    `/api/cms/upload/file?postPath=note.mdx&name=${encodeURIComponent('報告 v1.PDF')}`,
    bytes
  );
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(response.body)).toMatchInlineSnapshot(`
    {
      "file": {
        "fileName": "報告-v1.pdf",
        "kind": "pdf",
        "name": "報告 v1.PDF",
        "path": "note/報告-v1.pdf",
        "size": 13,
        "url": "note/報告-v1.pdf",
      },
    }
  `);
  const { file } = JSON.parse(response.body);
  expect(await readFile(path.join(f.pages, file.path))).toEqual(bytes);
  expect(
    await f.json(
      'POST',
      '/api/workspace/upload/file?postPath=note.mdx&name=a.zip',
      Buffer.from('zip')
    )
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "file": {
          "fileName": "a.zip",
          "kind": "file",
          "name": "a.zip",
          "path": "note/a.zip",
          "size": 3,
          "url": "note/a.zip",
        },
      },
      "status": 200,
    }
  `);
  expect({
    'bad type': await f.json(
      'POST',
      '/api/cms/upload/file?postPath=note.mdx&name=a.exe',
      Buffer.from('x')
    ),
    'no extension': await f.json(
      'POST',
      '/api/cms/upload/file?postPath=note.mdx&name=a',
      Buffer.from('x')
    ),
    'no name': await f.json(
      'POST',
      '/api/cms/upload/file?postPath=note.mdx',
      Buffer.from('x')
    ),
    empty: await f.json(
      'POST',
      '/api/cms/upload/file?postPath=note.mdx&name=a.txt'
    ),
    escape: await f.json(
      'POST',
      '/api/cms/upload/file?postPath=../x.mdx&name=a.txt',
      Buffer.from('x')
    ),
    'missing page': await f.json(
      'POST',
      '/api/cms/upload/file?postPath=nope.mdx&name=a.txt',
      Buffer.from('x')
    ),
  }).toMatchInlineSnapshot(`
    {
      "bad type": {
        "json": {
          "error": "不支援的檔案類型（.exe）",
        },
        "status": 415,
      },
      "empty": {
        "json": {
          "error": "檔案是空的",
        },
        "status": 400,
      },
      "escape": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "missing page": {
        "json": {
          "error": "找不到附件所屬的筆記，未寫入附件。",
        },
        "status": 404,
      },
      "no extension": {
        "json": {
          "error": "不支援的檔案類型",
        },
        "status": 415,
      },
      "no name": {
        "json": {
          "error": "不支援的檔案類型",
        },
        "status": 415,
      },
    }
  `);
  // A note that does not exist gets no attachment folder.
  await expect(stat(path.join(f.pages, 'nope'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
});

test('POST upload/offline puts older notes (legacy:… ids) in a hashed folder', async () => {
  const f = await startApi({
    files: { 'old.mdx': '---\ntitle: 舊\n---\n內容。\n' },
  });
  const bytes = Buffer.from('photo');
  const digest = sha256(bytes);
  const id = 'legacy:old';
  const response = await f.json(
    'POST',
    `/api/cms/upload/offline?${new URLSearchParams({ id, digest, name: 'a.png', workspaceId: 'blog' })}`,
    bytes
  );
  const folder = `p${createHash('sha256').update(id).digest('hex').slice(0, 40)}`;
  expect(response).toMatchObject({
    status: 200,
    json: { file: { page: id, url: `/blog/_offline/${folder}/<sha256>.png` } },
  });
});

test('POST upload/offline verifies the digest and the page before writing', async () => {
  const f = await setup();
  const bytes = Buffer.from('offline bytes');
  const digest = sha256(bytes);
  const route = (query: Record<string, string>) =>
    `/api/cms/upload/offline?${new URLSearchParams(query)}`;
  const good = {
    id: 'note',
    digest,
    name: 'clip.txt',
    workspaceId: 'blog',
  };
  const response = await f.call('POST', route(good), bytes);
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe(JSON_TYPE);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(JSON.parse(response.body)).toEqual({
    file: {
      page: 'note',
      digest,
      size: bytes.length,
      url: `/blog/_offline/note/${digest}.txt`,
    },
  });
  expect(
    await readFile(path.join(f.pages, '_offline/note', `${digest}.txt`))
  ).toEqual(bytes);
  // The same bytes again deduplicate to the same file.
  const again = await f.call(
    'POST',
    route(good).replace('/api/cms/', '/api/workspace/'),
    bytes
  );
  expect(again.status).toBe(200);
  expect(again.body).toBe(response.body);
  expect({
    'bad id': await f.json(
      'POST',
      route({ ...good, id: '' }),
      Buffer.from('x')
    ),
    'bad digest': await f.json(
      'POST',
      route({ ...good, digest: 'abc' }),
      Buffer.from('x')
    ),
    'bad type': await f.json(
      'POST',
      route({ ...good, name: 'a.exe' }),
      Buffer.from('x')
    ),
    mismatch: await f.json('POST', route(good), Buffer.from('other')),
    empty: await f.json('POST', route(good)),
    'unknown page': await f.json(
      'POST',
      route({ ...good, id: 'nope', digest: sha256(Buffer.from('x')) }),
      Buffer.from('x')
    ),
    'other workspace': await f.json(
      'POST',
      route({
        ...good,
        workspaceId: 'personal',
        digest: sha256(Buffer.from('x')),
      }),
      Buffer.from('x')
    ),
    locked: await f.json(
      'POST',
      route({ ...good, id: 'locked', digest: sha256(Buffer.from('x')) }),
      Buffer.from('x')
    ),
  }).toMatchInlineSnapshot(`
    {
      "bad digest": {
        "json": {
          "error": "Invalid offline attachment identity",
        },
        "status": 400,
      },
      "bad id": {
        "json": {
          "error": "Invalid offline attachment identity",
        },
        "status": 400,
      },
      "bad type": {
        "json": {
          "error": "不支援此附件類型；本機檔案仍保留，可下載備份或移除待傳參照。",
        },
        "status": 415,
      },
      "empty": {
        "json": {
          "error": "附件內容雜湊不符，未寫入。",
        },
        "status": 409,
      },
      "locked": {
        "json": {
          "error": "來源已移動、回收或鎖定，未確認附件；本機檔案仍保留。",
        },
        "status": 409,
      },
      "mismatch": {
        "json": {
          "error": "附件內容雜湊不符，未寫入。",
        },
        "status": 409,
      },
      "other workspace": {
        "json": {
          "error": "來源已移動、回收或鎖定，未確認附件；本機檔案仍保留。",
        },
        "status": 409,
      },
      "unknown page": {
        "json": {
          "error": "找不到附件所屬的筆記，未寫入附件；請保留本機佇列。",
        },
        "status": 404,
      },
    }
  `);
  await expect(
    stat(path.join(f.pages, '_offline', 'nope'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
});

test('POST upload/file assembles ArrayBuffer chunks before storing', async () => {
  const f = await setup();
  const upload = crypto.randomUUID();
  const first = Buffer.from('hello ');
  const second = Buffer.from('world');
  const query = (offset: number) =>
    `/api/cms/upload/file?${new URLSearchParams({
      postPath: 'note.mdx',
      name: 'chunk.txt',
      upload,
      offset: String(offset),
      size: String(first.length + second.length),
    })}`;
  expect(await f.json('POST', query(0), first)).toEqual({
    status: 200,
    json: { pending: true, received: first.length },
  });
  expect(
    await f.json(
      'GET',
      `/api/cms/upload/file?${new URLSearchParams({ upload })}`
    )
  ).toEqual({
    status: 200,
    json: { received: first.length, size: first.length + second.length },
  });
  // The same first chunk again keeps the session instead of starting over.
  expect(await f.json('POST', query(0), first)).toEqual({
    status: 200,
    json: { pending: true, received: first.length },
  });
  await expect(
    stat(path.join(f.pages, 'note/chunk.txt'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
  const done = await f.json('POST', query(first.length), second);
  expect(done.status).toBe(200);
  expect(done.json.file).toMatchObject({
    fileName: 'chunk.txt',
    name: 'chunk.txt',
    size: 11,
  });
  expect(await readFile(path.join(f.pages, 'note/chunk.txt'), 'utf8')).toBe(
    'hello world'
  );
  // A retry of the last chunk returns the same stored file.
  expect(await f.json('POST', query(first.length), second)).toEqual({
    status: 200,
    json: done.json,
  });
  expect(
    await f.json(
      'GET',
      `/api/workspace/upload/file?${new URLSearchParams({ upload })}`
    )
  ).toEqual({ status: 200, json: done.json });
  expect(
    await f.json(
      'POST',
      `/api/cms/upload/file?${new URLSearchParams({
        postPath: 'note.mdx',
        name: 'chunk.txt',
        upload: 'not-a-uuid',
        offset: '0',
        size: '1',
      })}`,
      Buffer.from('x')
    )
  ).toEqual({ status: 400, json: { error: '上傳識別無效' } });
});

test('upload routes match only POST on their exact paths and refuse cross-origin writes', async () => {
  const f = await setup();
  for (const route of [
    '/api/cms/upload',
    '/api/cms/upload/file',
    '/api/cms/upload/offline',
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
  expect(await f.wire('POST', '/api/upload', '{}')).toEqual(PASSED_ON);
});

test('a note path that is not valid percent-encoding is refused with 400, not 500', async () => {
  // The stored path is decoded once more when the attachment folder is
  // chosen; `%E0%A4%A` is a broken escape sequence.
  const f = await startApi({
    files: { '%E0%A4%A.mdx': '---\nid: broken\ntitle: 壞路徑\n---\n內容。\n' },
  });
  const refused = { json: { error: '筆記路徑無效。' }, status: 400 };
  expect(
    await f.post('/api/cms/upload', {
      postPath: '%E0%A4%A.mdx',
      fileName: 'a.png',
      mimeType: 'image/png',
      data: Buffer.from('png').toString('base64'),
    })
  ).toEqual(refused);
  expect(
    await f.json(
      'POST',
      `/api/cms/upload/file?${new URLSearchParams({ postPath: '%E0%A4%A.mdx', name: 'a.txt' })}`,
      Buffer.from('x')
    )
  ).toEqual(refused);
});
