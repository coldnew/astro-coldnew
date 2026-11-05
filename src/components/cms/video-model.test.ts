import type { SlateElement } from '@yoopta/editor';
import { expect, test } from 'vitest';
import { youtubeVideo } from '../../lib/video-embed';
import { loadMdx, saveMdx } from './mdx-adapter';
import { writeVideoEmbed } from './video-model';

const url = 'https://www.youtube.com/embed/NWnbgwFU1Xg?si=tracking';
const legacy = `<iframe width="560" height="315" src="${url}" title="YouTube video player" frameBorder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowFullScreen />`;

test.each([
  url,
  'https://youtu.be/NWnbgwFU1Xg',
  'https://www.youtube.com/watch?v=NWnbgwFU1Xg',
  'https://www.youtube-nocookie.com/embed/NWnbgwFU1Xg',
])('normalizes a known video without tracking or automatic playback: %s', (value) => {
  expect(youtubeVideo(value)).toEqual({
    id: 'NWnbgwFU1Xg',
    embedUrl: 'https://www.youtube-nocookie.com/embed/NWnbgwFU1Xg',
    sourceUrl: 'https://www.youtube.com/watch?v=NWnbgwFU1Xg',
  });
});
test('preserves timestamps and relevant captions without enabling autoplay', () => {
  const video = youtubeVideo(
    'https://youtu.be/NWnbgwFU1Xg?t=1m30s&autoplay=1&cc_load_policy=1'
  );
  expect(video?.embedUrl).toBe(
    'https://www.youtube-nocookie.com/embed/NWnbgwFU1Xg?start=90&cc_load_policy=1'
  );
  expect(video?.sourceUrl).toContain('t=90s');
});
test.each([
  'javascript:alert(1)',
  'http://youtube.com/embed/NWnbgwFU1Xg',
  'https://youtube.com.evil.test/embed/NWnbgwFU1Xg',
  'https://youtube.com@evil.test/embed/NWnbgwFU1Xg',
  'https://127.0.0.1/embed/NWnbgwFU1Xg',
  'https://www.youtube.com/watch?v=bad',
  'https://youtu.be/NWnbgwFU1Xg?t=-1',
])('does not load unsupported video source: %s', (value) =>
  expect(youtubeVideo(value)).toBeUndefined());

test.each([
  legacy,
  '<VideoEmbed url="https://youtu.be/NWnbgwFU1Xg" title="Talk" caption="A &amp; B" />',
])('loads a native video without rewriting existing MDX: %s', (source) => {
  const text = `Before **bold**.\n\n${source}\n\nAfter.\n`;
  const { value, session } = loadMdx(text);
  expect(Object.values(value).map((block) => block.type)).toEqual([
    'Paragraph',
    'VideoEmbed',
    'Paragraph',
  ]);
  expect(saveMdx(value, session)).toBe(text);
  const video = Object.values(value)[1];
  const root = video.value[0] as SlateElement;
  root.props = {
    ...root.props,
    title: 'Edited "talk"',
    caption: 'Caption & <text>',
  };
  const edited = saveMdx(value, session);
  expect(edited).toContain('<VideoEmbed');
  expect(edited).toContain('title="Edited &quot;talk&quot;"');
  expect(edited).toContain('caption="Caption &amp; &lt;text>"');
  expect(edited.startsWith('Before **bold**.\n\n')).toBe(true);
  expect(edited.endsWith('\n\nAfter.\n')).toBe(true);
  expect(Object.values(loadMdx(edited).value)[1].type).toBe('VideoEmbed');
});

test.each([
  '<iframe src="https://example.com/frame" title="Other" />',
  '<iframe src="https://www.youtube.com/embed/NWnbgwFU1Xg" srcDoc="<p>Keep</p>" />',
  '<VideoEmbed url={videoUrl} />',
  '<VideoEmbed url="https://youtu.be/NWnbgwFU1Xg" unknown="keep" />',
])('preserves unknown iframe or dynamic components as source: %s', (source) => {
  const { value, session } = loadMdx(source);
  expect(Object.values(value)[0].type).toBe('KnowledgeSource');
  expect(saveMdx(value, session)).toBe(source);
});
test('empty inserted video is an editable placeholder, and invalid edits are rejected', () => {
  const source = writeVideoEmbed({ url: '' });
  expect(Object.values(loadMdx(source).value)[0].type).toBe('VideoEmbed');
  expect(() => writeVideoEmbed({ url: 'https://evil.test/' })).toThrow();
});
