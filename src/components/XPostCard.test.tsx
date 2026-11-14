import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { translationLinks, XPostCard } from './XPostCard';

const base = {
  author: 'Joe',
  handle: '@joe',
  timestamp: '2026-10-12',
  sourceUrl: 'https://x.com/joe/status/12345',
};

test('a translated card shows the translation first, the original one click away', () => {
  const html = renderToStaticMarkup(
    <XPostCard
      {...base}
      lang="en"
      text={'Open sourced github.com/joe/d… today'}
      links={[{ start: 12, end: 28, url: 'https://github.com/joe/d2r' }]}
      translation="今天開源了 github.com/joe/d…"
    />
  );
  const note = html.indexOf('x-post-card-translation-note');
  const translation = html.indexOf('x-post-card-translation"');
  const original = html.indexOf('x-post-card-original"');
  // As on X: 譯自… · 顯示原文 above the text, then the translation.
  expect(note).toBeGreaterThan(-1);
  expect(translation).toBeGreaterThan(note);
  expect(original).toBeGreaterThan(translation);
  expect(html).toContain('lang="zh-Hant-TW"');
  expect(html).toContain('今天開源了');
  expect(html).toContain('Open sourced');
  expect(html).toContain('譯自英語');
  expect(html).toContain('顯示原文');
  // The checkbox and its label are tied together, so it works without scripts.
  const id = /<input id="([^"]+)" type="checkbox"/.exec(html)?.[1];
  expect(id).toBeTruthy();
  expect(html).toContain(`for="${id}"`);
  // The link text in the translation links to the same place as the original.
  expect(html.match(/href="https:\/\/github\.com\/joe\/d2r"/g)?.length).toBe(2);
});

test('a card from MDX children carries its links into the translation', () => {
  const html = renderToStaticMarkup(
    <XPostCard {...base} lang="zh" translation="開源了 github.com/joe/d…">
      <p>
        开源了 <a href="https://github.com/joe/d2r">github.com/joe/d…</a>
      </p>
    </XPostCard>
  );
  expect(html).toContain('譯自簡體中文');
  expect(html.match(/href="https:\/\/github\.com\/joe\/d2r"/g)?.length).toBe(2);
});

test('the language reads as X words it', () => {
  const html = renderToStaticMarkup(
    <XPostCard {...base} lang="es" text="Hola" translation="哈囉" />
  );
  expect(html).toContain('譯自西班牙語');
});

test('without a translation the card is unchanged', () => {
  const html = renderToStaticMarkup(<XPostCard {...base} text="哈囉" />);
  expect(html).not.toContain('x-post-card-translated');
  expect(html).not.toContain('顯示原文');
});

test('translation links follow the original order and skip missing labels', () => {
  expect(
    translationLinks('看 b 和 a，再看 a', [
      ['a', 'https://a.example/'],
      ['b', 'https://b.example/'],
      ['missing', 'https://m.example/'],
    ])
  ).toEqual([{ start: 6, end: 7, url: 'https://a.example/' }]);
});

test('mixed photo/video cards use available width unless the author chose a width', () => {
  const media = {
    photos: [`/blog/_twitter/${'a'.repeat(64)}.webp`],
    video: `/blog/_twitter/${'b'.repeat(64)}.mp4`,
    videoAspect: '360/449',
  };
  const auto = renderToStaticMarkup(
    <XPostCard {...base} {...media} text="食譜" />
  );
  expect(auto).toContain('data-width="full"');
  expect(auto).toContain('data-mixed="true"');
  expect(auto).toContain('controls=""');
  expect(auto.indexOf('x-post-card-photos')).toBeLessThan(
    auto.indexOf('x-post-card-video')
  );
  const compact = renderToStaticMarkup(
    <XPostCard {...base} {...media} width="compact" />
  );
  expect(compact).toContain('data-width="compact"');
  const photo = renderToStaticMarkup(
    <XPostCard {...base} photos={media.photos} />
  );
  expect(photo).toContain('data-width="compact"');
  expect(photo).not.toContain('data-mixed="true"');
});
