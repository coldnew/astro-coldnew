import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from '../workspace/workspace-api.mjs';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
async function setup(workspaceLayout = false) {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'attachment-api-'))
  );
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  if (workspaceLayout)
    await writeFile(
      path.join(pages, '.layout.json'),
      JSON.stringify({ version: 1, layout: 'workspace-title' })
    );
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
  });
  cleanups.push(async () => api.close());
  const server = createServer((req, res) => {
    void api.handle(req, res, () => {
      res.writeHead(404).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  );
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing server port');
  return { pages, origin: `http://127.0.0.1:${address.port}` };
}

test('simultaneous image and file uploads return distinct complete assets and preserve MDX', async () => {
  const { origin, pages } = await setup();
  const source =
    '---\nid: stable\ntitle: Note\n---\n\nUnknown MDX stays exactly the same.';
  await writeFile(path.join(pages, 'note.mdx'), source);
  const contents = Array.from({ length: 10 }, (_, i) =>
    Buffer.from(`distinct payload ${i}`)
  );
  const assets = await Promise.all(
    contents.map(async (bytes, index) => {
      const image = index % 2 === 0;
      const response = await fetch(
        `${origin}/api/workspace/${image ? 'upload' : 'upload/file?postPath=note.mdx&name=same.png'}`,
        image
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                postPath: 'note.mdx',
                fileName: 'same.png',
                mimeType: 'image/png',
                data: bytes.toString('base64'),
              }),
            }
          : { method: 'POST', body: bytes }
      );
      expect(response.status).toBe(200);
      const data = await response.json();
      const asset = image ? data.image : data.file;
      const served = await fetch(
        `${origin}/api/workspace/assets?path=${encodeURIComponent(asset.path)}`
      );
      expect(served.status).toBe(200);
      expect(Buffer.from(await served.arrayBuffer())).toEqual(bytes);
      expect(await readFile(path.join(pages, asset.path))).toEqual(bytes);
      return asset.path;
    })
  );
  expect(new Set(assets).size).toBe(contents.length);
  expect(await readFile(path.join(pages, 'note.mdx'), 'utf8')).toBe(source);
  expect(
    (await readdir(path.join(pages, 'note'))).some((name) =>
      name.startsWith('.')
    )
  ).toBe(false);
});

test('image uploads infer missing MIME and normalize a converted photo filename', async () => {
  const { origin, pages } = await setup();
  const source =
    '---\ntitle: Keep\ncustom: untouched\n---\n\n<Unknown keep={value} />\n';
  await writeFile(path.join(pages, 'note.mdx'), source);
  const png = await sharp({
    create: { width: 4, height: 3, channels: 3, background: '#fc7645' },
  })
    .png()
    .toBuffer();
  const jpg = await sharp(png).jpeg().toBuffer();
  for (const [fileName, mimeType, bytes, contentType, extension] of [
    ['photo.PNG', '', png, 'image/png', '.png'],
    ['photo.JPEG', 'application/octet-stream', jpg, 'image/jpeg', '.jpeg'],
    ['converted.HEIC', 'image/jpeg', jpg, 'image/jpeg', '.jpg'],
  ] as const) {
    const response = await fetch(`${origin}/api/workspace/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postPath: 'note.mdx',
        fileName,
        mimeType,
        data: bytes.toString('base64'),
      }),
    });
    expect(response.status).toBe(200);
    const { image } = await response.json();
    expect(image.fileName.endsWith(extension)).toBe(true);
    const served = await fetch(
      `${origin}/api/workspace/assets?path=${encodeURIComponent(image.path)}`
    );
    expect(served.headers.get('content-type')).toBe(contentType);
    expect(Buffer.from(await served.arrayBuffer())).toEqual(bytes);
  }
  expect(await readFile(path.join(pages, 'note.mdx'), 'utf8')).toBe(source);
});

test('real HEIC becomes a displayable JPEG, or a clear unsupported-decoder error', async () => {
  const { origin, pages } = await setup();
  await writeFile(path.join(pages, 'note.mdx'), 'Original note.');
  const heic = await readFile(
    new URL('../fixtures/image.heic', import.meta.url)
  );
  const response = await fetch(`${origin}/api/workspace/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      postPath: 'note.mdx',
      fileName: 'iPad.HEIC',
      mimeType: '',
      data: heic.toString('base64'),
    }),
  });
  const result = await response.json();
  if (process.platform !== 'darwin' && response.status === 415) {
    expect(result.error).toContain('HEIC');
    expect((await readdir(pages)).includes('note')).toBe(false);
  } else {
    expect(response.status).toBe(200);
    expect(result.image.fileName).toMatch(/\.jpg$/);
    const bytes = await readFile(path.join(pages, result.image.path));
    expect(await sharp(bytes).metadata()).toMatchObject({
      format: 'jpeg',
      width: 4,
      height: 3,
    });
    expect(bytes.equals(heic)).toBe(false);
  }
  expect(await readFile(path.join(pages, 'note.mdx'), 'utf8')).toBe(
    'Original note.'
  );
});

test('a broken HEIC fails without writing an asset or changing the page', async () => {
  const { origin, pages } = await setup();
  await writeFile(path.join(pages, 'note.mdx'), 'Keep original.');
  const response = await fetch(`${origin}/api/workspace/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      postPath: 'note.mdx',
      fileName: 'broken.heic',
      mimeType: 'image/heic',
      data: Buffer.from('not an image').toString('base64'),
    }),
  });
  expect(response.status).toBe(415);
  expect((await response.json()).error).toContain('HEIC');
  expect((await readdir(pages)).includes('note')).toBe(false);
  expect(await readFile(path.join(pages, 'note.mdx'), 'utf8')).toBe(
    'Keep original.'
  );
});

test('hidden interrupted staging bytes cannot be downloaded as completed attachments', async () => {
  const { origin, pages } = await setup();
  await mkdir(path.join(pages, 'note'));
  await writeFile(path.join(pages, 'note/.interrupted.tmp'), 'partial bytes');
  const response = await fetch(
    `${origin}/api/workspace/assets?path=note%2F.interrupted.tmp`
  );
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain('partial bytes');
});

test('transfer API identifies partial preparation and leaves the source page and conflicting attachment intact', async () => {
  const { origin, pages } = await setup(true);
  const created = await fetch(`${origin}/api/workspace/page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      frontmatter: { title: 'Transfer API', workspaceId: 'personal' },
      markdown: '![one](assets/one.svg)\n\n![two](assets/two.svg)',
    }),
  });
  expect(created.status).toBe(200);
  const { post } = await created.json();
  const original = await readFile(path.join(pages, post.path));
  await mkdir(path.join(pages, 'personal/assets'));
  await mkdir(path.join(pages, 'blog/assets'), { recursive: true });
  await writeFile(path.join(pages, 'personal/assets/one.svg'), 'one');
  await writeFile(path.join(pages, 'personal/assets/two.svg'), 'two');
  await writeFile(path.join(pages, 'blog/assets/two.svg'), 'other');
  const response = await fetch(`${origin}/api/workspace/transfer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: post.path,
      revision: post.revision,
      workspaceId: 'blog',
    }),
  });
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    code: 'ATTACHMENT_TRANSFER_INCOMPLETE',
    error: expect.stringContaining('已核對 1 份'),
  });
  expect(await readFile(path.join(pages, post.path))).toEqual(original);
  expect(await readFile(path.join(pages, 'blog/assets/one.svg'), 'utf8')).toBe(
    'one'
  );
  expect(await readFile(path.join(pages, 'blog/assets/two.svg'), 'utf8')).toBe(
    'other'
  );
});

test.skipIf(
  (() => {
    try {
      execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
      return false;
    } catch {
      return true;
    }
  })()
)(
  'an uploaded iPhone .mov is stored as an mp4',
  async () => {
    const { origin, pages } = await setup();
    await writeFile(path.join(pages, 'note.mdx'), '# Note\n');
    const clip = path.join(pages, '..', 'clip.mov');
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=640x360:rate=30:duration=1',
      '-c:v',
      'libx264',
      clip,
    ]);
    const response = await fetch(
      `${origin}/api/workspace/upload/file?postPath=note.mdx&name=IMG_0001.MOV`,
      { method: 'POST', body: await readFile(clip) }
    );
    expect(response.status).toBe(200);
    const { file } = await response.json();
    expect(file.fileName).toMatch(/\.mp4$/);
    const stored = await readFile(path.join(pages, file.path));
    expect(stored.subarray(4, 8).toString()).toBe('ftyp');
  },
  120_000
);

test('failed requests and app errors are kept in the error log', async () => {
  const { origin } = await setup();
  const log = `${origin}/api/workspace/error-log`;
  const rejected = await fetch(
    `${origin}/api/workspace/upload/file?postPath=note.mdx&name=a.exe`,
    { method: 'POST', body: 'x' }
  );
  expect(rejected.status).toBe(415);
  // A missing page is a routine answer, not a failure.
  await fetch(`${origin}/api/workspace/page?id=missing`);
  await fetch(log, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'boom', stack: 'at x', page: '/diary' }),
  });
  const { entries } = await (await fetch(log)).json();
  expect(entries.map((e: { message: string }) => e.message)).toEqual([
    'boom',
    expect.stringContaining('.exe'),
  ]);
  expect(entries[0]).toMatchObject({ source: 'client', page: '/diary' });
  expect(entries[1]).toMatchObject({
    source: 'server',
    status: 415,
    method: 'POST',
    path: '/api/cms/upload/file',
  });
  await fetch(log, { method: 'DELETE' });
  expect((await (await fetch(log)).json()).entries).toEqual([]);
});
