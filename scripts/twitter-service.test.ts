import sharp from 'sharp';
import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from '../src/components/cms/mdx-adapter';
import {
  findXPostUrl,
  normalizeXPostUrl,
  setXPostLayout,
  writeXPostCard,
} from '../src/components/cms/x-post-model';
import { postLinks } from '../src/components/x-post-links';
import { createTwitterService, parseXEmbed } from './twitter-service.mjs';

const url = 'https://x.com/example/status/12345';
const data = {
  author_name: 'Example & Author',
  author_url: 'https://x.com/example',
  html: '<blockquote class="twitter-tweet"><p>Hello &amp; 世界<br>Second &lt;line&gt; {code}<script>evil()</script></p>— Example <a href="https://x.com/example/status/12345?ref_src=x">March 21, 2006</a></blockquote>',
};
test('public snapshots decode text, ignore scripts and preserve attribution with stable UTC date', () => {
  const post = parseXEmbed(data, url, '2026-11-05T00:00:00.000Z');
  expect(post.text).toBe('Hello & 世界\nSecond <line> {code}');
  expect(post.timestamp).toBe('2006-03-21');
  expect(post.sourceUrl).toBe(url);
  const source = `${writeXPostCard(post)}\n`;
  const { value, session } = loadMdx(source);
  expect(Object.values(value)[0].type).toBe('XPostCard');
  expect(saveMdx(value, session)).toBe(source);
  expect((Object.values(value)[0].value[0] as any).props.post.text).toBe(
    post.text
  );
});
test('only known public status URLs are accepted and tracking is removed', () => {
  expect(
    normalizeXPostUrl('https://twitter.com/example/status/12345?s=20').url
  ).toBe(url);
  for (const bad of [
    'https://x.com.evil.test/example/status/12345',
    'http://127.0.0.1/status/12345',
    'https://x.com@evil.test/example/status/12345',
    'https://x.com/example',
    'https://x.com/example/article/12345',
  ])
    expect(() => normalizeXPostUrl(bad)).toThrow();
});
test('fetch uses the fixed official endpoint, omits scripts and caches snapshots without touching notes', async () => {
  let calls = 0;
  const service = createTwitterService({
    fetchImpl: async (endpoint: URL, options: RequestInit) => {
      calls++;
      expect(endpoint.origin).toBe('https://publish.x.com');
      expect(endpoint.searchParams.get('omit_script')).toBe('true');
      expect(options.redirect).toBe('error');
      return new Response(JSON.stringify(data));
    },
  });
  const first = await service.fetchPost(url);
  const second = await service.fetchPost(url);
  expect(first).toEqual(second);
  expect(calls).toBe(1);
});
test('AI receives only the post and failure does not discard the fetched original', async () => {
  const service = createTwitterService({
    fetchImpl: async () => new Response(JSON.stringify(data)),
    generate: async (payload: any) => {
      expect(payload.context).toContain('Hello & 世界');
      throw new Error('private-provider-details');
    },
  });
  const result = await service.importPost({ url, summarize: true });
  expect(result.post.author).toBe(data.author_name);
  expect(result.summary).toBe('');
  expect(result.summaryError).not.toContain('private-provider');
});
test('missing/protected posts and active HTML never become fabricated post content', async () => {
  const service = createTwitterService({
    fetchImpl: async () => new Response('private details', { status: 404 }),
  });
  await expect(service.fetchPost(url)).rejects.toMatchObject({ status: 502 });
  expect(() =>
    parseXEmbed({ ...data, html: '<script>fake()</script>' }, url)
  ).toThrow();
  const post = parseXEmbed(
    {
      ...data,
      author_name: 'A " /><Bad />',
      html: data.html.replace('Hello', 'import value from &quot;module&quot;'),
    },
    url
  );
  const source = writeXPostCard(post);
  expect(source).not.toContain('<Bad />');
  const projected = loadMdx(source);
  expect(Object.values(projected.value)[0].type).toBe('XPostCard');
});

test('URL extraction skips unrelated links and keeps a canonical selected post URL', () => {
  expect(
    findXPostUrl(
      'See https://example.com and https://twitter.com/example/status/12345?s=20.'
    )
  ).toBe(url);
  expect(findXPostUrl('https://x.com/example')).toBe('');
});

test('cancellation rejects cached snapshots before asking a model', async () => {
  let calls = 0;
  let modelCalls = 0;
  const service = createTwitterService({
    fetchImpl: async () => {
      calls++;
      return new Response(JSON.stringify(data));
    },
    generate: async () => {
      modelCalls++;
      return { text: 'unused' };
    },
  });
  await service.fetchPost(url);
  const controller = new AbortController();
  controller.abort();
  await expect(
    service.importPost({ url, summarize: true }, controller.signal)
  ).rejects.toMatchObject({ status: 499 });
  expect(calls).toBe(1);
  expect(modelCalls).toBe(0);
});
test('cancelling an in-flight fetch returns a cancellation and remains retryable', async () => {
  let retry = false;
  const service = createTwitterService({
    fetchImpl: async (_url: URL, options: RequestInit) => {
      if (retry) return new Response(JSON.stringify(data));
      return new Promise<Response>((_resolve, reject) => {
        options.signal?.addEventListener(
          'abort',
          () => reject(options.signal?.reason),
          { once: true }
        );
      });
    },
  });
  const controller = new AbortController();
  const pending = service.fetchPost(url, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ status: 499 });
  retry = true;
  expect((await service.fetchPost(url)).author).toBe(data.author_name);
});

test('embed anchors retain destinations, emoji offsets, mentions and hashtags through MDX', () => {
  const post = parseXEmbed(
    {
      ...data,
      html: data.html.replace(
        'Hello &amp; 世界',
        '😀 <a href="https://example.com/article?a=1&amp;b=2">閱讀文章</a> @example #筆記 https://example.org/end.'
      ),
    },
    url
  );
  expect(
    post.links?.map((link) => post.text.slice(link.start, link.end))
  ).toContain('閱讀文章');
  const source = writeXPostCard(post);
  const loaded = loadMdx(source);
  const roundtrip = (Object.values(loaded.value)[0].value[0] as any).props.post;
  expect(roundtrip.text).toBe(post.text);
  expect(roundtrip.links.map((link: any) => link.url)).toEqual(
    expect.arrayContaining([
      'https://example.com/article?a=1&b=2',
      'https://x.com/example',
      'https://x.com/hashtag/%E7%AD%86%E8%A8%98',
      'https://example.org/end',
    ])
  );
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
  expect(
    postLinks('unsafe', [{ start: 0, end: 6, url: 'javascript:alert(1)' }])
  ).toEqual([]);
});

test.each([
  'https://pbs.twimg.com/profile_images/123/avatar.png',
  'https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png',
])('avatar download checks identity and stores raster bytes from %s as a local asset', async (avatarUrl) => {
  const image = await sharp({
    create: { width: 180, height: 180, channels: 3, background: '#1d9bf0' },
  })
    .png()
    .toBuffer();
  const calls: string[] = [];
  let saved: Buffer | undefined;
  const service = createTwitterService({
    fetchImpl: async (endpoint: URL, options: RequestInit) => {
      calls.push(endpoint.host);
      expect(options.redirect).toBe('error');
      if (endpoint.host === 'publish.x.com')
        return new Response(JSON.stringify(data));
      if (endpoint.host === 'cdn.syndication.twimg.com')
        return new Response(
          JSON.stringify({
            id_str: '12345',
            user: {
              screen_name: 'example',
              profile_image_url_https: avatarUrl,
            },
          })
        );
      return new Response(image, { headers: { 'Content-Type': 'image/png' } });
    },
    saveAvatar: async (bytes: Buffer) => {
      saved = bytes;
      return `/blog/_twitter/${'a'.repeat(64)}.webp`;
    },
  });
  const post = await service.fetchPost(url);
  expect(post.avatar).toMatch(/\.webp$/);
  expect(await sharp(saved).metadata()).toMatchObject({
    format: 'webp',
    width: 96,
    height: 96,
  });
  expect(calls).toEqual([
    'publish.x.com',
    'cdn.syndication.twimg.com',
    new URL(avatarUrl).host,
  ]);
  const loaded = loadMdx(writeXPostCard(post));
  expect(
    (Object.values(loaded.value)[0].value[0] as any).props.post.avatar
  ).toBe(post.avatar);
  await service.fetchPost(url);
  expect(calls).toHaveLength(3);
});

test.each([
  'mismatched-author',
  'private-host',
  'redirect',
  'svg',
  'oversized',
])('avatar failure (%s) preserves original text and allows a retry without writing unsafe content', async (mode) => {
  let writes = 0,
    metadataCalls = 0;
  const service = createTwitterService({
    fetchImpl: async (endpoint: URL) => {
      if (endpoint.host === 'publish.x.com')
        return new Response(JSON.stringify(data));
      if (endpoint.host === 'cdn.syndication.twimg.com') {
        metadataCalls++;
        return new Response(
          JSON.stringify({
            id_str: '12345',
            user: {
              screen_name: mode === 'mismatched-author' ? 'other' : 'example',
              profile_image_url_https:
                mode === 'private-host'
                  ? 'https://127.0.0.1/profile_images/avatar.png'
                  : 'https://pbs.twimg.com/profile_images/avatar.png',
            },
          })
        );
      }
      expect(endpoint.host).toBe('pbs.twimg.com');
      if (mode === 'redirect')
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://127.0.0.1/' },
        });
      return new Response(
        mode === 'oversized' ? new Uint8Array(2 * 1024 * 1024 + 1) : '<svg/>',
        {
          headers: {
            'Content-Type': mode === 'svg' ? 'image/svg+xml' : 'image/png',
          },
        }
      );
    },
    saveAvatar: async () => {
      writes++;
      return 'unexpected';
    },
  });
  const first = await service.fetchPost(url);
  expect(first.text).toContain('Hello & 世界');
  expect(first.avatar).toBeUndefined();
  await service.fetchPost(url);
  expect(metadataCalls).toBe(2);
  expect(writes).toBe(0);
});

test('layout changes patch only opening attributes and preserve authored body and metadata', () => {
  const post = parseXEmbed(data, url);
  const initial = writeXPostCard(post);
  const body =
    '\n\nManual **bold** [named](https://example.com/article "Keep title").\n\nSecond `code`.\n\n</XPostCard>';
  const source = initial.slice(0, initial.indexOf('>') + 1) + body;
  const centered = setXPostLayout(source, { align: 'center' });
  expect(centered.source.replace(' align="center"', '')).toBe(source);
  expect(centered.post.align).toBe('center');
  const wide = setXPostLayout(centered.source, { width: 'wide' });
  expect(wide.source.endsWith(body)).toBe(true);
  const right = setXPostLayout(wide.source, { align: 'right' });
  expect(right.source.match(/align=/g)).toHaveLength(1);
  expect(right.source).toContain('align="right"');
  expect(right.post.width).toBe('wide');
  expect(right.post.sourceUrl).toBe(post.sourceUrl);
  expect(right.post.fetchedAt).toBe(post.fetchedAt);
  const loaded = loadMdx(right.source);
  expect(Object.values(loaded.value)[0].type).toBe('XPostCard');
  expect(saveMdx(loaded.value, loaded.session)).toBe(right.source);
  expect(() => setXPostLayout(source, { align: 'invalid' } as any)).toThrow();
});
