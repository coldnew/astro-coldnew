#!/usr/bin/env node
// Tell IndexNow search engines (Bing, Yandex, Seznam, Naver…) which public
// URLs changed. The key file public/<key>.txt must be deployed first: the
// engines fetch it to confirm the submission comes from this site.
//
//   node scripts/indexnow.mjs --all                 preview every sitemap URL
//   node scripts/indexnow.mjs URL…                   preview the given URLs
//   node scripts/indexnow.mjs --all --submit        check the live key, submit
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const INDEXNOW_KEY = '444893af809d4e63988611cf4931244e';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/IndexNow';
/** The protocol accepts at most 10,000 URLs per request. */
export const MAX_URLS = 10_000;

const root = fileURLToPath(new URL('..', import.meta.url));

/** `<loc>` values of a sitemap or sitemap index. */
export function sitemapLocations(xml) {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(([, url]) =>
    url
      .replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&apos;', "'")
  );
}

/** Page URLs listed by the built sitemap index in `dist`. */
export async function builtSitemapUrls(dist, siteUrl) {
  const index = await readFile(path.join(dist, 'sitemap-index.xml'), 'utf8');
  const urls = [];
  for (const sitemap of sitemapLocations(index)) {
    const { pathname, origin } = new URL(sitemap);
    if (origin !== new URL(siteUrl).origin)
      throw new Error(`Sitemap outside ${siteUrl}: ${sitemap}`);
    urls.push(
      ...sitemapLocations(
        await readFile(path.join(dist, decodeURIComponent(pathname)), 'utf8')
      )
    );
  }
  return urls;
}

/**
 * IndexNow request bodies: unique URLs on the site's host, in batches the API
 * accepts. URLs on another host are refused rather than dropped.
 */
export function indexNowBodies(urls, { siteUrl, key = INDEXNOW_KEY }) {
  const site = new URL(siteUrl);
  const unique = [...new Set(urls.map((url) => new URL(url, site).href))];
  const foreign = unique.filter((url) => new URL(url).host !== site.host);
  if (foreign.length)
    throw new Error(`Not on ${site.host}: ${foreign.slice(0, 3).join(', ')}`);
  const bodies = [];
  for (let start = 0; start < unique.length; start += MAX_URLS)
    bodies.push({
      host: site.host,
      key,
      keyLocation: new URL(`/${key}.txt`, site).href,
      urlList: unique.slice(start, start + MAX_URLS),
    });
  return bodies;
}

const RESPONSES = {
  200: 'accepted',
  202: 'received; the key is still being validated',
  400: 'bad request',
  403: 'key not valid (key file missing or different)',
  422: 'URLs do not belong to the host or the key does not match',
  429: 'too many requests',
};

async function main(args) {
  const submit = args.includes('--submit');
  const all = args.includes('--all');
  const siteUrl = process.env.BLOG_SITE_URL || 'https://coldnew.github.io';
  const explicit = args.filter((arg) => !arg.startsWith('--'));
  if (all === Boolean(explicit.length))
    throw new Error('Pass --all or a list of URLs (not both).');
  const urls = all
    ? await builtSitemapUrls(path.join(root, 'dist'), siteUrl)
    : explicit;
  const bodies = indexNowBodies(urls, { siteUrl });
  const count = bodies.reduce((sum, body) => sum + body.urlList.length, 0);
  if (!submit) {
    console.log(
      `Preview: ${count} URL(s) for ${new URL(siteUrl).host} in ${bodies.length} request(s). Add --submit to send.`
    );
    for (const url of bodies.flatMap((body) => body.urlList).slice(0, 20))
      console.log(`  ${url}`);
    if (count > 20) console.log(`  … ${count - 20} more`);
    return;
  }
  const keyLocation = bodies[0]?.keyLocation;
  if (!keyLocation) throw new Error('No URLs to submit.');
  const live = await fetch(keyLocation, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!live.ok || (await live.text()).trim() !== INDEXNOW_KEY)
    throw new Error(
      `${keyLocation} does not serve the key yet; deploy the Blog first.`
    );
  for (const body of bodies) {
    const response = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const meaning = RESPONSES[response.status] ?? 'unexpected response';
    console.log(
      `IndexNow ${response.status} (${meaning}) for ${body.urlList.length} URL(s)`
    );
    if (response.status >= 300) process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await main(process.argv.slice(2));
