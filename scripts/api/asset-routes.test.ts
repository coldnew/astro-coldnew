import { mkdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, PASSED_ON, startApi } from './route-harness';

// Characterization of the attachment reader (`assets`) and the workspace
// HTML (`/app`, `/cms`, `/`): matching, status codes, headers, bytes and
// error format as seen on the wire, so the routes can move without changing
// behavior.

const NOTE = '---\nid: note\ntitle: 筆記\n---\n內容。\n';
const PNG = Buffer.from('0123456789');
const setup = (api: Record<string, unknown> = {}) =>
  startApi({
    files: {
      'note.mdx': NOTE,
      'note/photo.png': PNG,
      'note/diagram.html': '<p>hi</p>',
      'note/報告 1.zip': Buffer.from('zip'),
      'note/data.weird': Buffer.from('?'),
      'note/.hidden.png': PNG,
      '.secret/a.png': PNG,
    },
    api,
  });

test('GET assets serves attachment bytes with type and safety headers', async () => {
  const f = await setup();
  const image = await f.call('GET', '/api/cms/assets?path=note/photo.png');
  expect(image.status).toBe(200);
  expect(image.bytes).toEqual(PNG);
  expect(image.headers).toMatchInlineSnapshot(`
    {
      "accept-ranges": "bytes",
      "connection": "close",
      "content-length": "10",
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
    }
  `);
  const html = await f.call(
    'GET',
    '/api/workspace/assets?path=note/diagram.html'
  );
  expect(html.status).toBe(200);
  expect(html.body).toBe('<p>hi</p>');
  expect(html.headers).toMatchInlineSnapshot(`
    {
      "accept-ranges": "bytes",
      "connection": "close",
      "content-length": "9",
      "content-security-policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
      "content-type": "text/html; charset=utf-8",
      "x-content-type-options": "nosniff",
    }
  `);
  const zip = await f.call(
    'GET',
    `/api/cms/assets?path=${encodeURIComponent('note/報告 1.zip')}`
  );
  expect(zip.status).toBe(200);
  expect(zip.headers).toMatchInlineSnapshot(`
    {
      "accept-ranges": "bytes",
      "connection": "close",
      "content-disposition": "attachment; filename*=UTF-8''%E5%A0%B1%E5%91%8A%201.zip",
      "content-length": "3",
      "content-type": "application/octet-stream",
      "x-content-type-options": "nosniff",
    }
  `);
  const unknown = await f.call('GET', '/api/cms/assets?path=note/data.weird');
  expect(unknown.status).toBe(200);
  expect(unknown.headers).toMatchInlineSnapshot(`
    {
      "accept-ranges": "bytes",
      "connection": "close",
      "content-disposition": "attachment; filename*=UTF-8''data.weird",
      "content-length": "1",
      "content-type": "application/octet-stream",
      "x-content-type-options": "nosniff",
    }
  `);
  // Reads are not origin-checked.
  expect(
    (
      await f.call('GET', '/api/cms/assets?path=note/photo.png', undefined, {
        Origin: 'https://evil.example',
      })
    ).status
  ).toBe(200);
});

test('GET assets answers byte ranges', async () => {
  const f = await setup();
  const ranged = async (range: string) => {
    const response = await f.call(
      'GET',
      '/api/cms/assets?path=note/photo.png',
      undefined,
      { Range: range }
    );
    return {
      status: response.status,
      range: response.headers['content-range'],
      length: response.headers['content-length'],
      body: response.body,
    };
  };
  expect({
    'bytes=2-4': await ranged('bytes=2-4'),
    'bytes=7-': await ranged('bytes=7-'),
    'bytes=-3': await ranged('bytes=-3'),
    'bytes=5-99': await ranged('bytes=5-99'),
    'bytes=10-': await ranged('bytes=10-'),
    'bytes=4-2': await ranged('bytes=4-2'),
    'bytes=-': await ranged('bytes=-'),
    'items=1-2': await ranged('items=1-2'),
  }).toMatchInlineSnapshot(`
    {
      "bytes=-": {
        "body": "0123456789",
        "length": "10",
        "range": undefined,
        "status": 200,
      },
      "bytes=-3": {
        "body": "789",
        "length": "3",
        "range": "bytes 7-9/10",
        "status": 206,
      },
      "bytes=10-": {
        "body": "",
        "length": "0",
        "range": "bytes */10",
        "status": 416,
      },
      "bytes=2-4": {
        "body": "234",
        "length": "3",
        "range": "bytes 2-4/10",
        "status": 206,
      },
      "bytes=4-2": {
        "body": "",
        "length": "0",
        "range": "bytes */10",
        "status": 416,
      },
      "bytes=5-99": {
        "body": "56789",
        "length": "5",
        "range": "bytes 5-9/10",
        "status": 206,
      },
      "bytes=7-": {
        "body": "789",
        "length": "3",
        "range": "bytes 7-9/10",
        "status": 206,
      },
      "items=1-2": {
        "body": "0123456789",
        "length": "10",
        "range": undefined,
        "status": 200,
      },
    }
  `);
});

test('GET assets refuses notes, hidden files, escapes and links out of the pages', async () => {
  const f = await setup();
  await mkdir(path.join(f.root, 'outside'), { recursive: true });
  await writeFile(path.join(f.root, 'outside', 'x.png'), PNG);
  await symlink(
    path.join(f.root, 'outside', 'x.png'),
    path.join(f.pages, 'note', 'link.png')
  );
  expect({
    note: await f.get('/api/cms/assets?path=note.mdx'),
    hidden: await f.get('/api/cms/assets?path=note/.hidden.png'),
    'hidden folder': await f.get('/api/cms/assets?path=.secret/a.png'),
    escape: await f.get('/api/cms/assets?path=../outside/x.png'),
    absolute: await f.get(
      `/api/cms/assets?path=${encodeURIComponent(path.join(f.root, 'outside', 'x.png'))}`
    ),
    symlink: await f.get('/api/cms/assets?path=note/link.png'),
    root: await f.get('/api/cms/assets'),
    missing: await f.get('/api/cms/assets?path=note/nope.png'),
  }).toMatchInlineSnapshot(`
    {
      "absolute": {
        "json": {
          "error": "Invalid attachment",
        },
        "status": 403,
      },
      "escape": {
        "json": {
          "error": "Invalid attachment",
        },
        "status": 403,
      },
      "hidden": {
        "json": {
          "error": "Invalid attachment",
        },
        "status": 403,
      },
      "hidden folder": {
        "json": {
          "error": "Invalid attachment",
        },
        "status": 403,
      },
      "missing": {
        "json": {
          "error": "找不到附件。",
        },
        "status": 404,
      },
      "note": {
        "json": {
          "error": "Invalid attachment",
        },
        "status": 403,
      },
      "root": {
        "json": {
          "error": "Invalid attachment",
        },
        "status": 403,
      },
      "symlink": {
        "json": {
          "error": "Invalid attachment",
        },
        "status": 403,
      },
    }
  `);
});

test('the workspace HTML is served for GET on its paths only', async () => {
  const f = await setup({ htmlProvider: async () => '<html>notes</html>' });
  for (const route of ['/app', '/app/', '/cms', '/cms/', '/app?x=1']) {
    const response = await f.call('GET', route);
    expect({ route, status: response.status, body: response.body }).toEqual({
      route,
      status: 200,
      body: '<html>notes</html>',
    });
    expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
  }
  expect(await f.wire('GET', '/')).toEqual(PASSED_ON);
  expect(await f.wire('GET', '/app/x')).toEqual(PASSED_ON);
  expect(await f.wire('POST', '/app', '{}')).toEqual(PASSED_ON);
  expect(await f.wire('HEAD', '/app')).toEqual({ ...PASSED_ON, body: '' });
  const rooted = await setup({
    htmlProvider: async () => 'root',
    serveRoot: true,
  });
  expect(await rooted.wire('GET', '/')).toEqual({
    status: 200,
    type: 'text/html; charset=utf-8',
    body: 'root',
  });
  // Without an HTML provider the workspace paths go on to the next handler.
  const bare = await setup();
  for (const route of ['/app', '/app/', '/cms', '/cms/'])
    expect(await bare.wire('GET', route), route).toEqual(PASSED_ON);
  expect(await bare.wire('GET', '/')).toEqual(PASSED_ON);
});

test('assets matches only GET on the exact path', async () => {
  const f = await setup();
  expect(
    await f.wire('POST', '/api/cms/assets?path=note/photo.png', '{}')
  ).toEqual(NOT_FOUND);
  expect(await f.wire('GET', '/api/cms/assets/x?path=note/photo.png')).toEqual(
    NOT_FOUND
  );
  expect(
    await f.wire('POST', '/api/cms/assets', '{}', {
      Origin: 'https://evil.example',
    })
  ).toEqual({
    status: 403,
    type: JSON_TYPE,
    body: '{"error":"Cross-origin writes are not allowed"}',
  });
  expect(await f.wire('GET', '/api/assets?path=note/photo.png')).toEqual(
    PASSED_ON
  );
});

test('GET assets streams large files and their byte ranges', async () => {
  // ASCII digits, so the harness's utf8 body maps one byte to one character.
  const big = Buffer.from(
    Array.from({ length: 3 * 1024 * 1024 }, (_, i) => 48 + (i % 10))
  );
  const f = await startApi({
    files: { 'note.mdx': NOTE, 'note/clip.mp4': big },
  });
  const whole = await f.call('GET', '/api/cms/assets?path=note/clip.mp4');
  expect(whole.status).toBe(200);
  expect(whole.headers['content-length']).toBe(String(big.length));
  expect(whole.body === big.toString('utf8')).toBe(true);
  const start = 2 * 1024 * 1024 + 5;
  const part = await f.call(
    'GET',
    '/api/cms/assets?path=note/clip.mp4',
    undefined,
    {
      Range: `bytes=${start}-${start + 9}`,
    }
  );
  expect({
    status: part.status,
    range: part.headers['content-range'],
    length: part.headers['content-length'],
    body: part.body,
  }).toEqual({
    status: 206,
    range: `bytes ${start}-${start + 9}/${big.length}`,
    length: '10',
    body: big.subarray(start, start + 10).toString('utf8'),
  });
});

test('each app page names its own home-screen manifest and icon', async () => {
  const f = await setup({
    htmlProvider: async () =>
      '<title>筆記工作區</title><link rel="manifest" href="/manifest.webmanifest" /><link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
  });
  const manifest = async (route: string) =>
    /href="(\/[\w-]*\.webmanifest)"/.exec(
      (await f.call('GET', route)).body
    )?.[1];
  expect(await manifest('/app')).toBe('/app.webmanifest');
  expect(await manifest('/app/')).toBe('/app.webmanifest');
  expect(await manifest('/app?workspace=x')).toBe('/manifest.webmanifest');
  expect(await manifest('/notes')).toBe('/manifest.webmanifest');
  expect(await manifest('/diary')).toBe('/diary.webmanifest');
  expect((await f.call('GET', '/app')).body).toContain(
    'href="/app-apple-touch-icon.png"'
  );
});

test('the login page takes the name and logo of the app it opens', async () => {
  const { appPageHtml } = await import('./asset-routes.mjs');
  const login =
    '<title>筆記工作區</title><img src="/apple-touch-icon.png" alt=""><h1>筆記</h1>';
  const diary = appPageHtml(login, new URL('http://x/diary'));
  expect(diary).toContain('<h1>日記</h1>');
  expect(diary).toContain('<img src="/diary-apple-touch-icon.png"');
  expect(appPageHtml(login, new URL('http://x/app'))).toContain('<h1>App</h1>');
  expect(appPageHtml(login, new URL('http://x/notes'))).toBe(login);
});
