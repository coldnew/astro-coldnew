import { expect, test } from 'vitest';
import { embedFor, embedPlaceholder } from './embed-providers';

test('whitelisted providers map to their embed URLs', () => {
  expect(embedFor('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5')).toEqual({
    provider: 'YouTube',
    src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    ratio: 16 / 9,
  });
  expect(embedFor('https://youtu.be/dQw4w9WgXcQ')?.src).toContain(
    '/embed/dQw4w9WgXcQ'
  );
  expect(embedFor('https://vimeo.com/76979871')?.src).toBe(
    'https://player.vimeo.com/video/76979871?dnt=1'
  );
  expect(embedFor('https://codepen.io/team/pen/abcDEF')?.src).toBe(
    'https://codepen.io/team/embed/abcDEF?default-tab=result'
  );
  expect(embedFor('https://codesandbox.io/s/new-x7y8')?.provider).toBe(
    'CodeSandbox'
  );
  expect(
    embedFor('https://www.figma.com/design/AbCdEfGhIjKl/Name?node-id=1')?.src
  ).toContain('embed_host=notes&url=https%3A%2F%2Fwww.figma.com%2Fdesign');
  expect(
    embedFor('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC')
  ).toMatchObject({ provider: 'Spotify', height: 152 });
  expect(
    embedFor('https://www.loom.com/share/0123456789abcdef0123456789abcdef')?.src
  ).toBe('https://www.loom.com/embed/0123456789abcdef0123456789abcdef');
  expect(
    embedFor('https://www.google.com/maps/embed?pb=!1m18!1m12')?.provider
  ).toBe('Google 地圖');
});

test('anything else is refused', () => {
  for (const url of [
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://evil.com/embed',
    'https://www.youtube.com/watch?v=short',
    'https://www.google.com/maps/place/Taipei',
    'https://user:pw@vimeo.com/1',
    'javascript:alert(1)',
    'https://codepen.io/a/b/c',
    '',
  ])
    expect(embedFor(url), url).toBeNull();
});

test('the placeholder is local, escaped and links to the embed', () => {
  const html = embedPlaceholder(
    { provider: 'Vimeo', src: 'https://player.vimeo.com/video/1?a=1&b=2' },
    '<演講> "1"'
  );
  expect(html).toContain('href="https://player.vimeo.com/video/1?a=1&amp;b=2"');
  expect(html).toContain('載入 &lt;演講&gt; &quot;1&quot;');
  expect(html).not.toMatch(/<script|src=/);
});
