import assert from 'node:assert/strict';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  articleCategories,
  legacySlug,
  taxonomyPath,
  taxonomyTerms,
} from '../../src/lib/blog-taxonomy.mjs';
import { pagesDir, publicationDir } from '../workspace/workspace-paths.mjs';
import { createPublicationStore } from './publication-store.mjs';

export const legacyConfig = JSON.parse(
  await readFile(
    new URL('../../src/data/legacy-blog.json', import.meta.url),
    'utf8'
  )
);
const additionalAliases = JSON.parse(
  await readFile(
    new URL('../../src/data/additional-legacy-aliases.json', import.meta.url),
    'utf8'
  )
);
export function redirectFile(url) {
  assert(
    typeof url === 'string' && url.startsWith('/') && !url.startsWith('//'),
    `Invalid alias: ${url}`
  );
  const decoded = decodeURIComponent(url);
  assert(
    !/[\\?#]/.test(decoded) &&
      ![...decoded].some((char) => char.charCodeAt(0) < 32) &&
      !decoded.split('/').some((part) => part === '..' || part.startsWith('.')),
    `Unsafe alias: ${url}`
  );
  const clean = decoded.replace(/^\/+|\/+$/g, '');
  assert(clean, 'Alias cannot replace homepage');
  return /\.html?$/.test(clean) ? clean : `${clean}/index.html`;
}
const targetKey = (url) => decodeURIComponent(url).replace(/\/$/, '');
const encoded = (url) => url.split('/').map(encodeURIComponent).join('/');
export function planLegacyRedirects(publications, config = legacyConfig) {
  const byId = new Map(publications.map((entry) => [entry.pageId, entry]));
  const canonical = new Map(
    publications.map((entry) => [redirectFile(entry.url), entry.url])
  );
  const tags = new Set(
    publications.flatMap((entry) => taxonomyTerms(entry.data.metadata.tags))
  );
  const categories = new Set(
    publications.flatMap((entry) => articleCategories(entry.data.metadata))
  );
  for (const [kind, terms] of [
    ['tags', tags],
    ['categories', categories],
  ])
    for (const term of terms) {
      const url = taxonomyPath(kind, term);
      canonical.set(redirectFile(url), url);
    }
  const redirects = new Map(),
    ambiguities = [];
  const add = (from, to, kind) => {
    const file = redirectFile(from);
    const existing = canonical.get(file);
    if (existing) {
      if (targetKey(existing) !== targetKey(to)) {
        if (kind === 'tag') {
          ambiguities.push({ from, to, existing });
          return;
        }
        throw new Error(`Alias conflicts with public page: ${from}`);
      }
      return;
    }
    const previous = redirects.get(file);
    if (previous && targetKey(previous.to) !== targetKey(to))
      throw new Error(`Conflicting alias: ${from}`);
    if (!previous) redirects.set(file, { from, to, file, kind });
  };
  for (const entry of publications)
    for (const alias of taxonomyTerms(entry.data.metadata.alias))
      add(`/${alias.replace(/^\/+/, '')}`, entry.url, 'article');
  for (const old of config.posts) {
    const entry = byId.get(old.pageId);
    if (!entry) continue;
    add(`/${old.abbrlink}/`, entry.url, 'abbrlink');
    for (const alias of old.aliases)
      add(`/${alias.replace(/^\/+/, '')}`, entry.url, 'article');
  }
  for (const old of additionalAliases) {
    const entry = byId.get(old.pageId);
    if (entry) add(old.alias, entry.url, 'abbrlink');
  }
  for (const term of tags)
    add(
      `/tags/${legacySlug(config.tagMap[term] || term)}/`,
      taxonomyPath('tags', term),
      'tag'
    );
  for (const term of categories) {
    const oldName =
      term === '未分類'
        ? config.defaultCategory
        : config.categoryMap[term] || term;
    add(
      `/categories/${legacySlug(oldName)}/`,
      taxonomyPath('categories', term),
      'category'
    );
  }
  // Retired fallback category URLs remain usable without a visible fake category.
  if (publications.length && !categories.has('未分類')) {
    add('/categories/未分類/', '/categories/', 'category');
    if (config.defaultCategory)
      add(
        `/categories/${legacySlug(config.defaultCategory)}/`,
        '/categories/',
        'category'
      );
  }
  return { redirects: [...redirects.values()], ambiguities };
}
const escapeHtml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export function redirectHtml(target) {
  const url = encoded(decodeURIComponent(target));
  const safe = escapeHtml(url);
  const js = JSON.stringify(url).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${safe}"><link rel="canonical" href="https://coldnew.github.io${safe}"><title>文章已搬移</title><script>const target=new URL(${js},location.origin);target.search=location.search;target.hash=location.hash;location.replace(target.href);</script></head><body><a href="${safe}">前往新網址</a></body></html>\n`;
}
export async function writeLegacyRedirects(output, options = {}) {
  const destination =
    output instanceof URL ? fileURLToPath(output) : path.resolve(output);
  const publications =
    options.publications ??
    (await createPublicationStore(publicationDir(), {
      notesRoot: pagesDir(),
    }).active());
  const plan = planLegacyRedirects(
    publications,
    options.config ?? legacyConfig
  );
  // Check every existing file before writing any redirects. Canonical pages must survive.
  for (const entry of plan.redirects) {
    const file = path.join(destination, entry.file);
    try {
      await access(file);
    } catch {
      continue;
    }
    const html = await readFile(file, 'utf8');
    const refresh = /content="\d+;\s*url=([^"]+)"/i.exec(html)?.[1];
    assert(
      refresh && targetKey(refresh) === targetKey(entry.to),
      `Existing output conflict: ${entry.from}`
    );
  }
  for (const entry of plan.redirects) {
    const file = path.join(destination, entry.file);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, redirectHtml(entry.to));
  }
  await writeFile(path.join(destination, '.nojekyll'), '');
  await writeFile(
    path.join(destination, 'legacy-redirects.json'),
    `${JSON.stringify(plan, null, 2)}\n`
  );
  console.log(
    `Legacy URLs: ${plan.redirects.length} exact redirects; ${plan.ambiguities.length} historical tag collisions keep canonical pages.`
  );
  return plan;
}
