import { expect, test } from 'vitest';
import { cleanUrl, cleanUrlsInText } from './clean-url';

test.each([
  // X: share and embed tracking
  [
    'https://x.com/joe/status/123?s=20&t=AbCdEf',
    'https://x.com/joe/status/123',
  ],
  [
    'https://x.com/hashtag/%E6%8E%A8%E7%89%B9?src=hash&ref_src=twsrc%5Etfw',
    'https://x.com/hashtag/%E6%8E%A8%E7%89%B9',
  ],
  [
    'https://x.com/search?q=astro&src=typed_query&f=live',
    'https://x.com/search?q=astro&f=live',
  ],
  // Campaign and click ids anywhere
  [
    'https://example.com/post?id=7&utm_source=x&utm_medium=social#part',
    'https://example.com/post?id=7#part',
  ],
  ['https://example.com/?fbclid=IwAR0abc', 'https://example.com/'],
  ['https://example.com/a?gclid=1&b=2&msclkid=3', 'https://example.com/a?b=2'],
  // YouTube keeps the video and time, drops the share id
  [
    'https://youtu.be/dQw4w9WgXcQ?si=Abc123&t=42',
    'https://youtu.be/dQw4w9WgXcQ?t=42',
  ],
  [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&pp=ygU&feature=shared',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  ],
  [
    'https://open.spotify.com/track/abc?si=xyz',
    'https://open.spotify.com/track/abc',
  ],
  [
    'https://www.instagram.com/p/abc/?igsh=MW',
    'https://www.instagram.com/p/abc/',
  ],
  [
    'https://www.bilibili.com/video/BV1?spm_id_from=333&vd_source=abc&p=2',
    'https://www.bilibili.com/video/BV1?p=2',
  ],
  // Embeds sometimes carry HTML-escaped separators
  [
    'https://x.com/hashtag/a?src=hash&amp;ref_src=twsrc%5Etfw',
    'https://x.com/hashtag/a',
  ],
])('%s', (dirty, clean) => {
  expect(cleanUrl(dirty)).toBe(clean);
});

test('links without tracking come back exactly as written', () => {
  for (const url of [
    'https://example.com/a?b=1&c=%E4%B8%AD&d',
    'https://example.com/search?q=a+b&s=20',
    'https://www.youtube.com/watch?v=abc&t=1m2s',
    'https://github.com/user/repo?tab=readme-ov-file#install',
    'https://example.com/#:~:text=hello',
    'mailto:me@example.com?subject=hi',
    '/blog/post?utm_source=x',
    'not a url ?utm_source=x',
  ])
    expect(cleanUrl(url)).toBe(url);
});

test('addresses in text are cleaned, sentence punctuation stays outside', () => {
  expect(
    cleanUrlsInText(
      '看這篇 https://example.com/a?utm_source=x。還有 (https://x.com/a/status/1?s=20) 和 https://example.com/b?id=1&fbclid=2, 好'
    )
  ).toBe(
    '看這篇 https://example.com/a。還有 (https://x.com/a/status/1) 和 https://example.com/b?id=1, 好'
  );
  expect(cleanUrlsInText('沒有網址')).toBe('沒有網址');
});
