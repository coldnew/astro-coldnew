import { expect, it } from 'vitest';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import {
  readXPostCard,
  setXPostMedia,
  writeXPostCard,
  type XPostSnapshot,
} from './x-post-model';

const hash = (c: string) => c.repeat(64);
const base: XPostSnapshot = {
  author: 'monet',
  handle: '@monet_kitchen',
  timestamp: '2026-11-03',
  sourceUrl: 'https://x.com/monet_kitchen/status/2117641232197570933',
  fetchedAt: '2026-11-06T08:20:33.643Z',
  text: '台南牛肉湯',
};
const roundTrip = (post: XPostSnapshot) => {
  const source = writeXPostCard(post);
  const node = parseKnowledge(source, 'mdx').children[0];
  return { source, read: readXPostCard(node) };
};

it('round-trips downloaded photos and video as plain MDX attributes', () => {
  const post = {
    ...base,
    photos: [
      `/blog/_twitter/${hash('a')}.webp`,
      `/blog/_twitter/${hash('b')}.webp`,
    ],
    video: `/blog/_twitter/${hash('c')}.mp4`,
    poster: `/blog/_twitter/${hash('d')}.webp`,
    videoAspect: '9/16',
  };
  const { source, read } = roundTrip(post);
  expect(source).toContain(
    `photos="/blog/_twitter/${hash('a')}.webp /blog/_twitter/${hash('b')}.webp" video="/blog/_twitter/${hash('c')}.mp4" poster="/blog/_twitter/${hash('d')}.webp" videoAspect="9/16"`
  );
  expect(read).toMatchObject(post);
});

it('accepts X video URLs as a fallback and GIFs as animated', () => {
  const video =
    'https://video.twimg.com/amplify_video/2117640357026693120/vid/avc1/720x1280/VIYvhVsFYoaAHq.mp4?tag=14';
  const { read } = roundTrip({ ...base, video, animated: true });
  expect(read).toMatchObject({ video, animated: true });
});

it('allows a media-only post and rejects unsafe media', () => {
  const { source, read } = roundTrip({
    ...base,
    text: '',
    photos: [`/blog/_twitter/${hash('a')}.webp`],
  });
  expect(source.endsWith('>\n</XPostCard>')).toBe(true);
  expect(read?.text).toBe('');
  expect(() => writeXPostCard({ ...base, text: '' })).toThrow();
  for (const bad of [
    { photos: ['https://pbs.twimg.com/media/x.jpg'] },
    { photos: Array(5).fill(`/blog/_twitter/${hash('a')}.webp`) },
    { video: 'https://evil.example/v.mp4' },
    { video: 'javascript:alert(1)' },
    { video: `/blog/_twitter/${hash('c')}.mp4`, poster: 'https://x/y.jpg' },
    { video: `/blog/_twitter/${hash('c')}.mp4`, videoAspect: '1;x' },
  ])
    expect(() =>
      writeXPostCard({ ...base, ...bad } as XPostSnapshot)
    ).toThrow();
});

it('adds media to an existing card without touching its body or layout', () => {
  const card =
    '<XPostCard width="compact" align="center" author="monet" handle="@monet_kitchen" timestamp="2026-11-03" sourceUrl="https://x.com/monet_kitchen/status/2117641232197570933" fetchedAt="2026-11-06T08:20:33.643Z">\n\n台南牛肉湯 **(快速版)** [link](https://a.example)\n\n</XPostCard>';
  const media = {
    video: `/blog/_twitter/${hash('c')}.mp4`,
    poster: `/blog/_twitter/${hash('d')}.webp`,
    videoAspect: '9/16',
  };
  const { source, post } = setXPostMedia(card, media);
  expect(source).toBe(
    card.replace(
      '<XPostCard',
      `<XPostCard video="${media.video}" poster="${media.poster}" videoAspect="9/16"`
    )
  );
  expect(post).toMatchObject(media);
  // Re-fetching again replaces values in place; dropped media is removed.
  const again = setXPostMedia(source, {
    photos: [`/blog/_twitter/${hash('a')}.webp`],
  });
  expect(again.source).toBe(
    card.replace(
      '<XPostCard',
      `<XPostCard photos="/blog/_twitter/${hash('a')}.webp"`
    )
  );
  expect(() =>
    setXPostMedia(card, { video: 'https://evil.example/v.mp4' })
  ).toThrow();
});
