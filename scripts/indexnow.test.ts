import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import {
  builtSitemapUrls,
  INDEXNOW_KEY,
  indexNowBodies,
  MAX_URLS,
  sitemapLocations,
} from './indexnow.mjs';

const siteUrl = 'https://coldnew.github.io';

it('serves the key file the engines check', async () => {
  expect(await readFile(`public/${INDEXNOW_KEY}.txt`, 'utf8')).toBe(
    INDEXNOW_KEY
  );
});

it('reads page URLs through the sitemap index', async () => {
  const dist = await mkdtemp(path.join(os.tmpdir(), 'indexnow-'));
  await writeFile(
    path.join(dist, 'sitemap-index.xml'),
    `<sitemapindex><sitemap><loc>${siteUrl}/sitemap-0.xml</loc></sitemap></sitemapindex>`
  );
  await writeFile(
    path.join(dist, 'sitemap-0.xml'),
    `<urlset><url><loc>${siteUrl}/</loc></url><url><loc>${siteUrl}/a/?x=1&amp;y=2</loc></url></urlset>`
  );
  expect(await builtSitemapUrls(dist, siteUrl)).toEqual([
    `${siteUrl}/`,
    `${siteUrl}/a/?x=1&y=2`,
  ]);
  expect(sitemapLocations('<loc> https://a.test/ </loc>')).toEqual([
    'https://a.test/',
  ]);
});

it('builds deduplicated requests with the key location', () => {
  expect(
    indexNowBodies([`${siteUrl}/a/`, '/a/', `${siteUrl}/b/`], { siteUrl })
  ).toEqual([
    {
      host: 'coldnew.github.io',
      key: INDEXNOW_KEY,
      keyLocation: `${siteUrl}/${INDEXNOW_KEY}.txt`,
      urlList: [`${siteUrl}/a/`, `${siteUrl}/b/`],
    },
  ]);
});

it('splits large submissions and refuses other hosts', () => {
  const urls = Array.from(
    { length: MAX_URLS + 1 },
    (_, i) => `${siteUrl}/p/${i}/`
  );
  expect(
    indexNowBodies(urls, { siteUrl }).map((body) => body.urlList.length)
  ).toEqual([MAX_URLS, 1]);
  expect(() => indexNowBodies(['https://example.com/x'], { siteUrl })).toThrow(
    /Not on coldnew\.github\.io/
  );
});
