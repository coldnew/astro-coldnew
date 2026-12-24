import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import {
  builtSitemapUrls,
  deployChangedUrls,
  INDEXNOW_KEY,
  indexNowBodies,
  MAX_URLS,
  pageUrlForFile,
  parseNameStatus,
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

it('maps static output files to page URLs', () => {
  expect(pageUrlForFile('index.html', siteUrl)).toBe(`${siteUrl}/`);
  expect(pageUrlForFile('blog/中文/index.html', siteUrl)).toBe(
    `${siteUrl}/blog/%E4%B8%AD%E6%96%87/`
  );
  expect(pageUrlForFile('404.html', siteUrl)).toBe(`${siteUrl}/404.html`);
  expect(pageUrlForFile('_astro/app.js', siteUrl)).toBeUndefined();
});

it('submits changed sitemap pages and removed pages from a deploy', () => {
  const changes = parseNameStatus(
    [
      'M',
      'blog/中文/index.html',
      'A',
      'blog/new/index.html',
      'M',
      'tags/x/index.html',
      'D',
      'blog/old/index.html',
      'M',
      '_astro/app.js',
      'M',
      'sitemap-0.xml',
      '',
    ].join('\0')
  );
  expect(changes[0]).toEqual(['M', 'blog/中文/index.html']);
  expect(
    deployChangedUrls(changes, {
      siteUrl,
      sitemap: [`${siteUrl}/blog/%E4%B8%AD%E6%96%87/`, `${siteUrl}/blog/new/`],
    })
  ).toEqual([
    `${siteUrl}/blog/%E4%B8%AD%E6%96%87/`,
    `${siteUrl}/blog/new/`,
    `${siteUrl}/blog/old/`,
  ]);
});
