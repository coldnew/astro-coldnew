import { afterEach, expect, it, vi } from 'vitest';
import { postFile, postFileJson } from './upload-file';

afterEach(() => {
  vi.unstubAllGlobals();
});

const app = (postMessage: (message: unknown) => Promise<unknown>) =>
  vi.stubGlobal('webkit', {
    messageHandlers: { native: { postMessage } },
  });

const fileOf = (bytes: number, name = 'clip.mov') =>
  new File([new Uint8Array(bytes)], name, { type: 'video/quicktime' });

it('in a browser, posts the File itself', async () => {
  const fetch = vi.fn(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  const file = fileOf(8);
  await postFile('/api/workspace/upload/file?name=clip.mov', file);
  expect(fetch).toHaveBeenCalledWith(
    '/api/workspace/upload/file?name=clip.mov',
    {
      method: 'POST',
      body: file,
    }
  );
});

it('in the iPhone app, posts a small file as ArrayBuffer', async () => {
  app(async () => true);
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    expect(init?.body).toBeInstanceOf(ArrayBuffer);
    expect((init?.body as ArrayBuffer).byteLength).toBe(8);
    return new Response('{}', { status: 200 });
  });
  vi.stubGlobal('fetch', fetch);
  await postFile('/upload', fileOf(8));
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('in the iPhone app, sends a large file in 2 MiB ArrayBuffer chunks', async () => {
  app(async () => {
    throw new Error('unknown message fileBegin');
  });
  const size = 2 * 1024 * 1024 + 16;
  const bodies: number[] = [];
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      urls.push(url);
      bodies.push((init?.body as ArrayBuffer).byteLength);
      return Response.json(
        urls.length === 1
          ? { pending: true, received: 2 * 1024 * 1024 }
          : { file: { name: 'clip.mov' } }
      );
    })
  );
  await expect(
    postFileJson<{ file: { name: string } }>(
      '/api/workspace/upload/file?name=clip.mov',
      fileOf(size),
      true
    )
  ).resolves.toEqual({ file: { name: 'clip.mov' } });
  expect(bodies).toEqual([2 * 1024 * 1024, 16]);
  expect(urls[0]).toMatch(/upload=[0-9a-f-]{36}&offset=0&size=/);
  expect(urls[1]).toContain(`offset=${2 * 1024 * 1024}`);
});

it('in a new iPhone app, copies a large file to native disk and waits', async () => {
  const size = 2 * 1024 * 1024 + 16;
  const copied: number[] = [];
  let sent = false;
  app(async (message) => {
    const body = message as { type: string; path?: string; size?: number };
    if (body.type === 'fileBegin') {
      expect(body.path).toBe('/api/workspace/upload/file?name=clip.mov');
      expect(body.size).toBe(size);
      return { copied: 0, state: 'copying' };
    }
    if (body.type === 'fileSend') {
      sent = true;
      return { state: 'sending' };
    }
    if (body.type === 'fileStatus')
      return sent
        ? { state: 'done', result: { file: { name: 'clip.mov' } } }
        : { state: 'copying' };
    throw new Error(`unknown message ${body.type}`);
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toMatch(/^\/native\/file-chunk\?id=/);
      copied.push((init?.body as ArrayBuffer).byteLength);
      return Response.json({ ok: true });
    })
  );
  await expect(
    postFileJson<{ file: { name: string } }>(
      '/api/workspace/upload/file?name=clip.mov',
      fileOf(size),
      true
    )
  ).resolves.toEqual({ file: { name: 'clip.mov' } });
  expect(copied).toEqual([2 * 1024 * 1024, 16]);
});

it('after a failed chunk, continues from the offset the server already has', async () => {
  app(async () => {
    throw new Error('unknown message fileBegin');
  });
  const size = 2 * 1024 * 1024 + 16;
  const offsets: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!init?.method || init.method === 'GET')
        return Response.json({ received: 2 * 1024 * 1024, size });
      offsets.push(
        new URL(url, 'https://notes.invalid').searchParams.get('offset') ?? ''
      );
      if (offsets.length === 1)
        return Response.json({ pending: true, received: 2 * 1024 * 1024 });
      if (offsets.length === 2) return new Response('no', { status: 503 });
      return Response.json({ file: { name: 'clip.mov' } });
    })
  );
  await expect(
    postFileJson<{ file: { name: string } }>(
      '/api/workspace/upload/file?name=clip.mov',
      fileOf(size),
      true
    )
  ).resolves.toEqual({ file: { name: 'clip.mov' } });
  expect(offsets).toEqual([
    '0',
    String(2 * 1024 * 1024),
    String(2 * 1024 * 1024),
  ]);
});

it('rejects an empty file before posting', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(postFile('/upload', fileOf(0))).rejects.toThrow('檔案是空的');
  expect(fetch).not.toHaveBeenCalled();
});
