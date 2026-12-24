/** Explicit, one-time historical-date repair and publication. Dry run unless --apply. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import matter from 'gray-matter';
import { isPublicData } from '../content/content-policy.mjs';
import { createContentStore } from '../content/content-store.mjs';
import {
  assetFiles,
  blogSlug,
  createPublicationStore,
  pageLinks,
  projectMetadata,
} from '../publish/publication-store.mjs';
import { pagesDir, publicationDir } from '../workspace/workspace-paths.mjs';

export function historicalDate(source, field) {
  const value = new RegExp(`^#\\+${field}:[ \\t]*(.*)$`, 'mi').exec(
    source
  )?.[1];
  if (!value) return undefined;
  const match = /^<(\d{4}-\d\d-\d\d)\s+\w+\s+(\d\d:\d\d)>$/.exec(value.trim());
  assert(match, `Unsupported ${field}: ${value}`);
  const date = new Date(`${match[1]}T${match[2]}:00+08:00`);
  assert(Number.isFinite(date.getTime()), `Invalid ${field}: ${value}`);
  return date.toISOString();
}

/** Change only named top-level scalars; leave all other bytes, including prose, untouched. */
export function patchMetadata(raw, values) {
  const match = /^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/.exec(raw);
  assert(match, 'Missing frontmatter');
  const newline = match[1].includes('\r') ? '\r\n' : '\n';
  let header = match[2];
  for (const [key, value] of Object.entries(values)) {
    const pattern = new RegExp(`^${key}:[^\\r\\n]*(?:\\r?\\n|$)`, 'm');
    const line =
      value == null ? '' : `${key}: ${JSON.stringify(value)}${newline}`;
    if (pattern.test(header)) header = header.replace(pattern, () => line);
    else if (value != null)
      header += `${header.endsWith(newline) ? '' : newline}${line}`;
  }
  return (
    match[1] +
    header.replace(/\r?\n$/, '') +
    match[3] +
    raw.slice(match[0].length)
  );
}
const equalDate = (left, right) =>
  (left == null && right == null) ||
  (left != null &&
    right != null &&
    new Date(left).toISOString() === new Date(right).toISOString());
const digest = (raw) => createHash('sha256').update(raw).digest('hex');

/** Bulk publication never grants public visibility to private notes or drafts. */
export function isBulkPublishable(page) {
  return (
    page.workspaceId === 'blog' &&
    page.frontmatter.published === true &&
    isPublicData(page.frontmatter)
  );
}

export async function publishBlog({
  apply = false,
  publish = false,
  sourceRoot = '/Users/coldnew/Workspace/coldnew.github.io/source/_posts',
  root = publicationDir(),
} = {}) {
  const notes = createContentStore(pagesDir());
  const allPages = await notes.list();
  const pages = allPages.filter(isBulkPublishable);
  const migration = JSON.parse(
    await readFile('docs/migrations/legacy-articles.json', 'utf8')
  );
  const publishedDates = new Map(
    JSON.parse(
      await readFile('docs/migrations/legacy-published-dates.json', 'utf8')
    ).entries.map((entry) => [entry.pageId, entry])
  );
  const byId = new Map(
    migration.articles.map((entry) => [entry.pageId, entry])
  );
  const publications = createPublicationStore(root, { notesRoot: pagesDir() });
  const before = await publications.manifest();
  const ids = new Set(pages.map((page) => page.id));
  const slugs = new Map();
  const plan = [];
  // Complete read-only preflight before changing any note or publication.
  for (const page of pages) {
    const raw = await readFile(path.join(pagesDir(), page.path), 'utf8');
    const source = byId.get(page.id);
    const values = {};
    let provenance;
    if (source) {
      const original = await readFile(
        path.join(sourceRoot, source.source),
        'utf8'
      );
      assert.equal(
        digest(original),
        source.sourceSha256,
        `Legacy source changed: ${source.source}`
      );
      const date = historicalDate(original, 'DATE');
      assert(date, `Missing creation date: ${source.source}`);
      const rendered = publishedDates.get(page.id);
      if (rendered) {
        assert.equal(
          rendered.sourceSha256,
          source.sourceSha256,
          `Rendered/source mismatch: ${source.source}`
        );
        assert.equal(
          rendered.published,
          date,
          `Published date mismatch: ${source.source}`
        );
      }
      const updated = rendered?.modified ?? historicalDate(original, 'UPDATED');
      if (!equalDate(page.frontmatter.date, date)) values.date = date;
      if (!equalDate(page.frontmatter.updated, updated))
        values.updated = updated ?? null;
      if (Object.hasOwn(page.frontmatter, 'updatedDate'))
        values.updatedDate = null;
      provenance = {
        source: source.source,
        date,
        updated: updated ?? null,
        ...(rendered
          ? { publishedHtml: rendered.url, htmlSha256: rendered.htmlSha256 }
          : {}),
      };
    } else if (!page.frontmatter.date) {
      const originalPath = `src/content/blog/${page.id.replace(/^legacy:/, '')}.mdx`;
      const dates = execFileSync(
        'rtk',
        ['proxy', 'git', 'log', '--follow', '--format=%aI', '--', originalPath],
        { encoding: 'utf8' }
      )
        .trim()
        .split('\n')
        .filter(Boolean);
      assert(dates.length, `No historical date available: ${page.path}`);
      values.date = new Date(dates.at(-1)).toISOString();
      provenance = {
        source: originalPath,
        date: values.date,
        fallback: 'earliest Git author date; original frontmatter has no date',
      };
    }
    const next = patchMetadata(raw, values);
    const parsed = matter(next);
    assert.equal(
      parsed.content,
      matter(raw).content,
      `Body changed: ${page.path}`
    );
    for (const [key, value] of Object.entries(page.frontmatter))
      if (!Object.hasOwn(values, key))
        assert.deepEqual(parsed.data[key], value);
    assert(
      Number.isFinite(new Date(parsed.data.date).getTime()),
      `Invalid date: ${page.path}`
    );
    if (parsed.data.updated != null)
      assert(
        Number.isFinite(new Date(parsed.data.updated).getTime()),
        `Invalid updated: ${page.path}`
      );
    for (const linked of pageLinks(page.markdown))
      assert(ids.has(linked), `Unpublished page link: ${page.path}: ${linked}`);
    assert(
      !/<FinanceView\b/.test(page.markdown),
      `Private finance view: ${page.path}`
    );
    await assetFiles(page, pagesDir());
    const exportPath =
      before.entries[page.id]?.exportPath ??
      before.withdrawn?.[page.id]?.exportPath ??
      `${blogSlug(parsed.data.title)}.mdx`;
    const slug = blogSlug(exportPath);
    assert(!slugs.has(slug), `Conflicting URL: ${slug}`);
    slugs.set(slug, page.id);
    plan.push({
      pageId: page.id,
      path: page.path,
      provenance,
      values,
      raw,
      next,
      before: digest(raw),
      after: digest(next),
      exportPath,
    });
  }
  let changed = 0,
    published = 0;
  for (const entry of plan) {
    if (apply && entry.raw !== entry.next) {
      const file = path.join(pagesDir(), entry.path);
      assert.equal(
        await readFile(file, 'utf8'),
        entry.raw,
        `Concurrent edit: ${entry.path}`
      );
      const temp = `${file}.${randomUUID()}.tmp`;
      await writeFile(temp, entry.next);
      await rename(temp, file);
    }
    if (entry.raw !== entry.next) changed++;
    if (publish) {
      assert(apply, '--publish requires --apply');
      const page = await notes.read(entry.path);
      const current = (await publications.manifest()).entries[page.id];
      const previous = current
        ? (await publications.snapshot(current)).metadata
        : {};
      const settings = {
        ...Object.fromEntries(Object.keys(previous).map((key) => [key, null])),
        ...projectMetadata(page),
      };
      const metadata = projectMetadata(page, settings, previous);
      const status = current ? await publications.status(page) : null;
      if (
        !current ||
        status.changed ||
        JSON.stringify(metadata) !== JSON.stringify(previous)
      ) {
        await publications.publish(
          page,
          { ...settings, exportPath: entry.exportPath },
          current?.snapshot ?? null,
          [...ids]
        );
        published++;
      }
    }
  }
  const report = {
    version: 1,
    scope:
      'explicitly public active blog notes only; drafts and personal excluded',
    total: plan.length,
    historicalSources: plan.filter(
      (entry) => entry.provenance && !entry.provenance.fallback
    ).length,
    missingUpdated: plan.filter(
      (entry) =>
        entry.provenance &&
        !entry.provenance.fallback &&
        !entry.provenance.updated
    ).length,
    changed,
    published,
    entries: plan.map(({ raw, next, ...entry }) => entry),
  };
  if (apply && (changed || published))
    await writeFile(
      publish
        ? 'docs/migrations/blog-publication-result.json'
        : 'docs/migrations/blog-date-repair.json',
      `${JSON.stringify(report, null, 2)}\n`
    );
  console.log(
    JSON.stringify({
      apply,
      publish,
      total: report.total,
      historicalSources: report.historicalSources,
      missingUpdated: report.missingUpdated,
      changed,
      published,
    })
  );
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await publishBlog({
    apply: process.argv.includes('--apply'),
    publish: process.argv.includes('--publish'),
  });
