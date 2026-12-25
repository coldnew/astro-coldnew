import sharp from 'sharp';
import { expect, test } from 'vitest';
import {
  bookmarkUrl,
  createBookmarkService,
  mapsPlace,
  readOpenGraph,
} from './bookmark-service.mjs';

const page = (html: string, type = 'text/html; charset=utf-8', url = '') => {
  const response = new Response(html, { headers: { 'content-type': type } });
  if (url) Object.defineProperty(response, 'url', { value: url });
  return response;
};

test('reads Open Graph first, then title and description tags', () => {
  expect(
    readOpenGraph(
      `<html><head><title>Fallback</title>
      <meta property="og:title" content="  OG   title ">
      <meta name="description" content="Plain description">
      <meta property="og:image" content="/img/cover.png">
      <meta property="og:site_name" content="Example">
      </head><body><meta property="og:title" content="body"></body></html>`,
      'https://example.com/a/b'
    )
  ).toEqual({
    title: 'OG title',
    description: 'Plain description',
    site: 'Example',
    image: 'https://example.com/img/cover.png',
  });
  expect(
    readOpenGraph(
      '<title>Only title</title><meta property="og:image" content="javascript:alert(1)">',
      'https://example.com/'
    )
  ).toEqual({
    title: 'Only title',
    description: '',
    site: 'example.com',
    image: undefined,
  });
  expect(
    readOpenGraph(`<title>${'長'.repeat(300)}</title>`, 'https://x.dev/').title
  ).toHaveLength(200);
});

test('only http(s) URLs without credentials', () => {
  expect(bookmarkUrl(' https://example.com/x#frag ').href).toBe(
    'https://example.com/x'
  );
  for (const bad of [
    '',
    'example.com',
    'file:///etc/passwd',
    'https://u:p@x.com',
  ])
    expect(() => bookmarkUrl(bad)).toThrow();
});

test('copies the image as hashed WebP and decodes declared charsets', async () => {
  const png = await sharp({
    create: { width: 1200, height: 600, channels: 3, background: '#3366ff' },
  })
    .png()
    .toBuffer();
  const saved: Buffer[] = [];
  const requests: string[] = [];
  const service = createBookmarkService({
    fetchImpl: async (url: URL | string) => {
      requests.push(String(url));
      if (String(url).endsWith('.png'))
        return new Response(png, { headers: { 'content-type': 'image/png' } });
      return page(
        '<meta charset="big5"><title>\xa4\xa4\xa4\xe5</title><meta property="og:image" content="cover.png">',
        'text/html',
        'https://example.com/post/'
      );
    },
    saveImage: async (bytes: Buffer) => {
      saved.push(bytes);
      return '/blog/_bookmarks/hash.webp';
    },
  });
  // Response encodes strings as UTF-8; give it the raw Big5 bytes instead.
  const big5 = createBookmarkService({
    fetchImpl: async (url: URL | string) =>
      String(url).endsWith('.png')
        ? new Response(png, { headers: { 'content-type': 'image/png' } })
        : new Response(
            Buffer.concat([
              Buffer.from('<meta charset="big5"><title>'),
              Buffer.from([0xa4, 0xa4, 0xa4, 0xe5]),
              Buffer.from('</title><meta property="og:image" content="c.png">'),
            ]),
            { headers: { 'content-type': 'text/html' } }
          ),
    saveImage: async (bytes: Buffer) => {
      saved.push(bytes);
      return '/blog/_bookmarks/hash.webp';
    },
  });
  expect(await big5.preview('https://example.com/post/')).toEqual({
    url: 'https://example.com/post/',
    title: '中文',
    description: '',
    site: 'example.com',
    image: '/blog/_bookmarks/hash.webp',
  });
  const meta = await sharp(saved[0]).metadata();
  expect(meta.format).toBe('webp');
  expect(meta.width).toBe(720);
  await service.preview('https://example.com/post/');
  expect(requests).toEqual([
    'https://example.com/post/',
    'https://example.com/post/cover.png',
  ]);
});

test('non-HTML gives a plain card; failures are clear errors; bad images are skipped', async () => {
  const service = (handler: (url: string) => Response | Promise<Response>) =>
    createBookmarkService({
      fetchImpl: async (url: URL | string) => handler(String(url)),
      saveImage: async () => '/blog/_bookmarks/x.webp',
    });
  expect(
    await service(() => page('%PDF', 'application/pdf')).preview(
      'https://example.com/a.pdf'
    )
  ).toEqual({
    url: 'https://example.com/a.pdf',
    title: '',
    description: '',
    site: 'example.com',
  });
  await expect(
    service(() => new Response('no', { status: 404 })).preview(
      'https://example.com/'
    )
  ).rejects.toThrow('網站回應 404');
  await expect(
    service(() => {
      throw new TypeError('fetch failed');
    }).preview('https://example.com/')
  ).rejects.toThrow('無法連線到這個網址');
  await expect(
    service(() => page('x'.repeat(3 * 1024 * 1024))).preview(
      'https://example.com/'
    )
  ).rejects.toThrow('網頁太大');
  const card = await service((url) =>
    url.endsWith('.png')
      ? new Response('not an image', {
          headers: { 'content-type': 'image/png' },
        })
      : page('<title>T</title><meta property="og:image" content="/x.png">')
  ).preview('https://example.com/');
  expect(card).toEqual({
    url: 'https://example.com/',
    title: 'T',
    description: '',
    site: 'example.com',
  });
});

test('Google Maps cards name the place, not "Google Maps"', async () => {
  expect(
    mapsPlace(
      'https://www.google.com/maps?q=244%E6%96%B0%E5%8C%97%E5%B8%82%E6%B7%9EPinesteak&ftid=0x1:0x2'
    )
  ).toBe('244新北市淞Pinesteak');
  expect(
    mapsPlace('https://www.google.com/maps/place/Taipei+101/@25.03,121.56,17z')
  ).toBe('Taipei 101');
  expect(mapsPlace('https://www.google.com/maps?q=25.03,121.56')).toBe('');
  expect(mapsPlace('https://www.google.com/search?q=pizza')).toBe('');
  expect(mapsPlace('https://example.com/maps?q=x')).toBe('');
  const service = createBookmarkService({
    fetchImpl: async () =>
      page(
        '<meta property="og:title" content="Google Maps"><meta property="og:description" content="Find local businesses">',
        'text/html',
        'https://www.google.com/maps/place/Taipei+101/@25.03,121.56,17z'
      ),
    saveImage: async () => '/x.webp',
  });
  expect(await service.preview('https://maps.app.goo.gl/abc')).toEqual({
    url: 'https://maps.app.goo.gl/abc',
    title: 'Taipei 101',
    description: '',
    site: 'Google 地圖',
  });
});
