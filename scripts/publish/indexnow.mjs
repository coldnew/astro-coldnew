#!/usr/bin/env node
// Tell IndexNow search engines (Bing, Yandex, Seznam, Naver…) which public
// URLs changed. The key file public/<key>.txt must be deployed first: the
// engines fetch it to confirm the submission comes from this site.
//
//   node scripts/publish/indexnow.mjs --all                 preview every sitemap URL
//   node scripts/publish/indexnow.mjs URL…                   preview the given URLs
//   node scripts/publish/indexnow.mjs --all --submit        check the live key, submit
//   node scripts/publish/indexnow.mjs --deploy DIR --submit  pages the last deploy
//                                                    commit in DIR changed,
//                                                    once the site serves it
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

export const INDEXNOW_KEY = '444893af809d4e63988611cf4931244e';
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/IndexNow';
/** The protocol accepts at most 10,000 URLs per request. */
export const MAX_URLS = 10_000;

const root = fileURLToPath(new URL('../..', import.meta.url));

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

/** Public page URL of a static output file; undefined for other files. */
export function pageUrlForFile(file, siteUrl) {
  if (!file.endsWith('.html')) return undefined;
  const page =
    file === 'index.html' || file.endsWith('/index.html')
      ? file.slice(0, -'index.html'.length)
      : file;
  return new URL(`/${page}`, siteUrl).href;
}

/** Pairs from `git diff --name-status --no-renames -z`. */
export function parseNameStatus(output) {
  const parts = output.split('\0').filter(Boolean);
  const pairs = [];
  for (let index = 0; index + 1 < parts.length; index += 2)
    pairs.push([parts[index], parts[index + 1]]);
  return pairs;
}

/**
 * URLs a deploy commit changed: indexable (sitemap) pages it added or
 * modified, and pages it removed, so engines also learn about the removal.
 */
export function deployChangedUrls(changes, { siteUrl, sitemap }) {
  const listed = new Set(sitemap);
  const urls = [];
  for (const [status, file] of changes) {
    const url = pageUrlForFile(file, siteUrl);
    if (url && (status === 'D' || listed.has(url))) urls.push(url);
  }
  return urls;
}

/** Wait until the site serves the build that was just deployed. */
async function waitForLiveBuild(siteUrl, commit, timeoutMs = 10 * 60_000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(
        new URL(`/build-info.json?indexnow=${Date.now()}`, siteUrl),
        { cache: 'no-store', signal: AbortSignal.timeout(15_000) }
      );
      if (response.ok && (await response.json()).commit === commit) return;
    } catch {}
    if (Date.now() > until)
      throw new Error(`${siteUrl} did not serve build ${commit} in time.`);
    await delay(10_000);
  }
}

async function deployUrls(target, siteUrl) {
  const git = (...args) =>
    execFileSync('git', ['-C', target, '-c', 'core.quotePath=false', ...args], {
      encoding: 'utf8',
    });
  if (!git('log', '-1', '--format=%s').startsWith('chore: deploy site'))
    throw new Error(`The last commit in ${target} is not a site deploy.`);
  const dist = path.join(root, 'dist');
  const urls = deployChangedUrls(
    parseNameStatus(
      git('diff', '--name-status', '--no-renames', '-z', 'HEAD~1', 'HEAD')
    ),
    { siteUrl, sitemap: await builtSitemapUrls(dist, siteUrl) }
  );
  const { commit } = JSON.parse(
    await readFile(path.join(dist, 'build-info.json'), 'utf8')
  );
  return { urls, commit };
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
  const deployIndex = args.indexOf('--deploy');
  const deployTarget = deployIndex >= 0 ? args[deployIndex + 1] : undefined;
  if (deployIndex >= 0 && !deployTarget)
    throw new Error('Pass the deploy checkout after --deploy.');
  const explicit = args.filter(
    (arg, index) => !arg.startsWith('--') && index !== deployIndex + 1
  );
  if (
    [all, Boolean(explicit.length), Boolean(deployTarget)].filter(Boolean)
      .length !== 1
  )
    throw new Error('Pass one of --all, --deploy DIR or a list of URLs.');
  let urls = explicit;
  let liveCommit;
  if (all) urls = await builtSitemapUrls(path.join(root, 'dist'), siteUrl);
  if (deployTarget)
    ({ urls, commit: liveCommit } = await deployUrls(deployTarget, siteUrl));
  if (!urls.length) {
    console.log('IndexNow: no changed pages to submit.');
    return;
  }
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
  // Engines crawl soon after a submission; let GitHub Pages publish first.
  if (liveCommit) await waitForLiveBuild(siteUrl, liveCommit);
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
