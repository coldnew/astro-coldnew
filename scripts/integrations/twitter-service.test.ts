import sharp from 'sharp';
import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from '../../src/components/cms/mdx-adapter';
import {
  findXPostUrl,
  normalizeXPostUrl,
  readXPostCard,
  setXPostLayout,
  setXPostTranslation,
  writeXPostCard,
} from '../../src/components/cms/x-post-model';
import { postLinks } from '../../src/components/x-post-links';
import { parseKnowledge } from '../../src/lib/knowledge-syntax';
import {
  createTwitterService,
  expandPostLinks,
  isSimplifiedChinese,
  parseXEmbed,
  postLanguage,
  translatePost,
} from './twitter-service.mjs';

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

const mediaMetadata = (mediaDetails: unknown[]) => ({
  id_str: '12345',
  user: { screen_name: 'example', profile_image_url_https: '' },
  mediaDetails,
});
const videoUrl = (size: string, name: string) =>
  `https://video.twimg.com/amplify_video/1/vid/avc1/${size}/${name}.mp4`;
async function mediaService(
  mediaDetails: unknown[],
  { maxVideoBytes = 1000, videoBytes = 500 } = {}
) {
  const photo = await sharp({
    create: { width: 3000, height: 2000, channels: 3, background: '#c33' },
  })
    .jpeg()
    .toBuffer();
  const saved: { ext: string; bytes: Buffer }[] = [];
  const requested: string[] = [];
  const service = createTwitterService({
    maxVideoBytes,
    fetchImpl: async (endpoint: URL) => {
      requested.push(String(endpoint));
      if (endpoint.host === 'publish.x.com')
        return new Response(JSON.stringify(data));
      if (endpoint.host === 'cdn.syndication.twimg.com')
        return new Response(JSON.stringify(mediaMetadata(mediaDetails)));
      if (endpoint.host === 'pbs.twimg.com')
        return new Response(photo, {
          headers: { 'Content-Type': 'image/jpeg' },
        });
      if (endpoint.host === 'video.twimg.com')
        return new Response(Buffer.alloc(videoBytes, 1), {
          headers: { 'Content-Type': 'video/mp4' },
        });
      return new Response('no', { status: 404 });
    },
    saveMedia: async (bytes: Buffer, ext: string) => {
      saved.push({ ext, bytes });
      return `/blog/_twitter/${String(saved.length).repeat(64).slice(0, 64)}.${ext}`;
    },
  });
  return { service, saved, requested };
}

test('photos are copied as resized WebP attachments, at most four', async () => {
  const photos = Array.from({ length: 5 }, (_, i) => ({
    type: 'photo',
    media_url_https: `https://pbs.twimg.com/media/P${i}.jpg`,
  }));
  const { service, saved, requested } = await mediaService(photos);
  const post = await service.fetchPost(url);
  expect(post.photos).toHaveLength(4);
  expect(saved.every((item) => item.ext === 'webp')).toBe(true);
  expect((await sharp(saved[0].bytes).metadata()).width).toBe(1600);
  expect(requested.filter((r) => r.includes('pbs.twimg.com'))[0]).toContain(
    'name=large'
  );
  const card = writeXPostCard(post);
  expect(card).toContain(`photos="${post.photos?.join(' ')}"`);
});

test('video picks the best ≤720p MP4, saves poster and aspect, and skips unsafe hosts', async () => {
  const { service, saved, requested } = await mediaService([
    {
      type: 'video',
      media_url_https: 'https://pbs.twimg.com/amplify_video_thumb/1/img/p.jpg',
      video_info: {
        aspect_ratio: [9, 16],
        variants: [
          {
            content_type: 'application/x-mpegURL',
            url: 'https://video.twimg.com/x.m3u8',
          },
          {
            content_type: 'video/mp4',
            bitrate: 632000,
            url: videoUrl('320x568', 'low'),
          },
          {
            content_type: 'video/mp4',
            bitrate: 9000000,
            url: videoUrl('1080x1920', 'big'),
          },
          {
            content_type: 'video/mp4',
            bitrate: 2176000,
            url: videoUrl('720x1280', 'hd'),
          },
          {
            content_type: 'video/mp4',
            bitrate: 9e9,
            url: 'https://evil.example/v.mp4',
          },
        ],
      },
    },
  ]);
  const post = await service.fetchPost(url);
  expect(
    requested.filter((r) => r.includes('video.twimg.com')),
    JSON.stringify(requested)
  ).toEqual([videoUrl('720x1280', 'hd')]);
  expect(post.video).toMatch(/\.mp4$/);
  expect(post.video?.startsWith('/blog/_twitter/')).toBe(true);
  expect(post.poster).toMatch(/\.webp$/);
  expect(post.videoAspect).toBe('9/16');
  expect(saved.map((item) => item.ext)).toEqual(['mp4', 'webp']);
});

test('a video too large to copy keeps the smallest X file; GIFs are animated', async () => {
  const { service, saved } = await mediaService(
    [
      {
        type: 'animated_gif',
        media_url_https: 'https://pbs.twimg.com/tweet_video_thumb/g.jpg',
        video_info: {
          variants: [
            {
              content_type: 'video/mp4',
              bitrate: 0,
              url: videoUrl('480x270', 'gif'),
            },
          ],
        },
      },
    ],
    { maxVideoBytes: 100, videoBytes: 500 }
  );
  const post = await service.fetchPost(url);
  expect(post.video).toBe(videoUrl('480x270', 'gif'));
  expect(post.animated).toBe(true);
  expect(saved.map((item) => item.ext)).toEqual(['webp']);
  expect(writeXPostCard(post)).toContain('animated="true"');
});

test('media failures never fail the import', async () => {
  const { service } = await mediaService([
    { type: 'photo', media_url_https: 'https://evil.example/p.jpg' },
    { type: 'video', video_info: { variants: [] } },
  ]);
  const post = await service.fetchPost(url);
  expect(post.photos).toBeUndefined();
  expect(post.video).toBeUndefined();
  expect(post.text).toContain('Hello');
});

test('t.co links show the original address as X does; the photo link goes when the photo is shown', () => {
  const embed = {
    author_name: 'Joe',
    author_url: 'https://x.com/joe',
    html: '<blockquote class="twitter-tweet"><p>開源了 <a href="https://t.co/gOkqJZeQFi">https://t.co/gOkqJZeQFi</a> 看 <a href="https://twitter.com/hashtag/iOS">#iOS</a> <a href="https://t.co/F1SA1i5JWu">pic.twitter.com/F1SA1i5JWu</a></p>— Joe <a href="https://x.com/joe/status/12345">March 21, 2006</a></blockquote>',
  };
  const metadata = {
    entities: {
      urls: [
        {
          url: 'https://t.co/gOkqJZeQFi',
          expanded_url: 'https://github.com/jhaizhou-ops/d2r-mobile',
          display_url: 'github.com/jhaizhou-ops/d…',
        },
      ],
      media: [
        {
          url: 'https://t.co/F1SA1i5JWu',
          display_url: 'pic.x.com/F1SA1i5JWu',
          expanded_url: 'https://x.com/joe/status/12345/photo/1',
        },
      ],
    },
  };
  const withPhoto = expandPostLinks(
    {
      ...parseXEmbed(embed, 'https://x.com/joe/status/12345'),
      photos: [`/blog/_twitter/${'a'.repeat(64)}.webp`],
    },
    metadata
  );
  expect(withPhoto.text).toBe('開源了 github.com/jhaizhou-ops/d… 看 #iOS');
  expect(withPhoto.links).toEqual([
    {
      start: 4,
      end: 4 + 'github.com/jhaizhou-ops/d…'.length,
      url: 'https://github.com/jhaizhou-ops/d2r-mobile',
    },
    {
      start: withPhoto.text.indexOf('#iOS'),
      end: withPhoto.text.length,
      url: 'https://twitter.com/hashtag/iOS',
    },
  ]);
  expect(withPhoto.text).not.toContain('t.co');
  // Without the photo saved, its link stays (as X shows it) so readers can
  // still open the photo.
  const noPhoto = expandPostLinks(
    parseXEmbed(embed, 'https://x.com/joe/status/12345'),
    metadata
  );
  expect(noPhoto.text).toBe(
    '開源了 github.com/jhaizhou-ops/d… 看 #iOS pic.x.com/F1SA1i5JWu'
  );
  expect(noPhoto.links?.at(-1)?.url).toBe(
    'https://x.com/joe/status/12345/photo/1'
  );
  // Through MDX the card keeps the readable label and original address.
  const mdx = saveMdx(
    loadMdx(writeXPostCard(withPhoto), 'mdx').value,
    loadMdx(writeXPostCard(withPhoto), 'mdx').session
  );
  expect(mdx).toContain(
    '[github.com/jhaizhou-ops/d…](<https://github.com/jhaizhou-ops/d2r-mobile>)'
  );
  expect(mdx).not.toContain('t.co');
});

test('the link to a quoted post opens that post instead of t.co', () => {
  const post = expandPostLinks(
    parseXEmbed(
      {
        author_name: 'D',
        author_url: 'https://x.com/d',
        html: '<blockquote class="twitter-tweet"><p>一個腳本出 IPA<a href="https://t.co/iOlZRQt1Bm">https://t.co/iOlZRQt1Bm</a> <a href="https://t.co/RrbDKVgJeV">https://t.co/RrbDKVgJeV</a></p>— D <a href="https://x.com/d/status/12345">March 21, 2006</a></blockquote>',
      },
      'https://x.com/d/status/12345'
    ),
    {
      entities: {
        urls: [
          {
            url: 'https://t.co/iOlZRQt1Bm',
            expanded_url: 'https://github.com/seedds/nxnative',
            display_url: 'github.com/seedds/nxnative',
          },
        ],
      },
      quoted_tweet: {
        id_str: '2110691656639152362',
        user: { screen_name: 'joe' },
      },
    }
  );
  expect(post.text).toBe(
    '一個腳本出 IPAgithub.com/seedds/nxnative x.com/joe/status/2110691656639152362'
  );
  expect(post.links?.map((link) => link.url)).toEqual([
    'https://github.com/seedds/nxnative',
    'https://x.com/joe/status/2110691656639152362',
  ]);
});

test('a translation is stored next to the original and survives MDX', () => {
  const post = {
    ...parseXEmbed(data, url, '2026-11-05T00:00:00.000Z'),
    lang: 'en',
    translation: '哈囉 & 世界\n第二 <行> {code}',
  };
  const card = writeXPostCard(post);
  expect(card).toContain('lang="en"');
  expect(card).toContain(
    'translation="哈囉 &amp; 世界&#10;第二 &lt;行> {code}"'
  );
  const read = readXPostCard(parseKnowledge(card).children[0]);
  expect(read?.translation).toBe(post.translation);
  expect(read?.lang).toBe('en');
  expect(read?.text).toBe(post.text);
  const { value, session } = loadMdx(card, 'mdx');
  expect(saveMdx(value, session)).toContain('translation="哈囉');
  // Removing it leaves the original card byte-exact.
  const plain = writeXPostCard({
    ...post,
    lang: undefined,
    translation: undefined,
  });
  const removed = setXPostTranslation(card, {
    lang: undefined,
    translation: undefined,
  });
  expect(removed.post.translation).toBeUndefined();
  expect(removed.source.replace(' lang="en"', '')).toBe(plain);
  const added = setXPostTranslation(plain, { lang: 'ja', translation: '譯文' });
  expect(added.source.replace(/ lang="ja" translation="譯文"/, '')).toBe(plain);
  expect(() =>
    setXPostTranslation(plain, { lang: 'bad lang', translation: 'x' })
  ).toThrow();
});

test('translation asks for Taiwan Traditional Chinese and skips posts already in it', async () => {
  const asked: any[] = [];
  const generate = async (payload: any) => {
    asked.push(payload);
    return {
      text: payload.context.includes('Hello')
        ? ' 哈囉，世界 \r\n'
        : payload.context.includes('Same')
          ? 'Same  text'
          : '这个软件支持代码',
    };
  };
  expect(
    await translatePost(generate, { text: 'Hello, world', lang: 'en' })
  ).toBe('哈囉，世界');
  expect(asked[0].instruction).toContain('台灣');
  expect(asked[0].instruction).toContain('原樣');
  expect(asked[0].context).toContain('Hello, world');
  // The model handing back the same text means no translation is needed.
  expect(await translatePost(generate, { text: 'Same text', lang: 'en' })).toBe(
    ''
  );
  // A model answering in Simplified is converted to Taiwan Traditional.
  expect(await translatePost(generate, { text: 'Bonjour', lang: 'fr' })).toBe(
    '這個軟體支援程式碼'
  );
  const before = asked.length;
  // Chinese never goes to the model: Simplified converts with Taiwan
  // wording, Traditional (even with 台) stays as it is.
  expect(
    await translatePost(generate, {
      text: '自备游戏和密钥，游戏代码直接在 Apple 芯片上运行',
      lang: 'zh',
    })
  ).toBe('自備遊戲和金鑰，遊戲程式碼直接在 Apple 晶片上執行');
  expect(
    await translatePost(generate, {
      text: '台南牛肉湯，一個人就可以煮',
      lang: 'zh',
    })
  ).toBe('');
  // Nothing to translate: no model call at all.
  expect(await translatePost(generate, { text: '', lang: 'en' })).toBe('');
  expect(
    await translatePost(generate, {
      text: '🎉 https://x.com/a github.com/b/c #tag',
      lang: 'en',
    })
  ).toBe('');
  expect(asked.length).toBe(before);
  expect(isSimplifiedChinese('台湾的游戏')).toBe(true);
  expect(isSimplifiedChinese('臺灣的遊戲 台南')).toBe(false);
  expect(postLanguage('EN')).toBe('en');
  expect(postLanguage('zxx')).toBeUndefined();
  expect(postLanguage('qme')).toBeUndefined();
  expect(postLanguage('und')).toBeUndefined();
  expect(postLanguage('zh')).toBe('zh');
});

test('import translates only when asked, and a failed translation keeps the original', async () => {
  let calls = 0;
  const service = createTwitterService({
    fetchImpl: async () => new Response(JSON.stringify(data)),
    generate: async () => {
      calls++;
      return { text: '哈囉 & 世界' };
    },
  });
  expect((await service.importPost({ url })).post.translation).toBeUndefined();
  expect(calls).toBe(0);
  const translated = await service.importPost({ url, translate: true });
  expect(translated.post.translation).toBe('哈囉 & 世界');
  expect(translated.post.text).toContain('Hello & 世界');
  // The cached snapshot itself never carries a translation.
  expect((await service.fetchPost(url)).translation).toBeUndefined();
  const failing = createTwitterService({
    fetchImpl: async () => new Response(JSON.stringify(data)),
    generate: async () => {
      throw new Error('private-provider-details');
    },
  });
  const failed = await failing.importPost({ url, translate: true });
  expect(failed.post.translation).toBeUndefined();
  expect(failed.translationError).toBeTruthy();
  expect(failed.translationError).not.toContain('private-provider');
});

test('links in a fetched post lose X and site tracking', () => {
  const post = parseXEmbed(
    {
      author_name: 'Joe',
      author_url: 'https://x.com/joe',
      html: '<blockquote class="twitter-tweet"><p>看 <a href="https://x.com/hashtag/iOS?src=hash&amp;ref_src=twsrc%5Etfw">#iOS</a> 和 <a href="https://example.com/a?id=1&amp;utm_source=twitter">example.com/a</a></p>— Joe <a href="https://x.com/joe/status/12345?ref_src=twsrc%5Etfw">March 21, 2006</a></blockquote>',
    },
    'https://x.com/joe/status/12345?s=20&t=abc'
  );
  expect(post.sourceUrl).toBe('https://x.com/joe/status/12345');
  expect(post.links?.map((link) => link.url)).toEqual([
    'https://x.com/hashtag/iOS',
    'https://example.com/a?id=1',
  ]);
  expect(writeXPostCard(post)).not.toMatch(/ref_src|utm_|[?&]s=20/);
});
