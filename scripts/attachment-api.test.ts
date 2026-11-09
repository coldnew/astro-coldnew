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
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'attachment-api-'))
  );
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const pages = path.join(root, 'pages');
  await mkdir(pages);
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
