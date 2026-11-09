import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { slug as githubSlug } from 'github-slugger';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { projectPublicAnnotations } from '../src/lib/public-annotations.mjs';
import { ATTACHMENT_EXTENSIONS } from './attachment-types.mjs';
import { ContentError, createContentStore } from './content-store.mjs';

const parser = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMdx)
  .use(remarkStringify);
const extensions = ATTACHMENT_EXTENSIONS;
const fields = [
  'title',
  'draft',
  'description',
  'date',
  'updatedDate',
  'updated',
  'heroImage',
  'alias',
  'tags',
  'category',
  'series',
  'seriesOrder',
  'seriesLabel',
  'excerpt',
];
const digest = (value) => createHash('sha256').update(value).digest('hex');
export const blogSlug = (file) =>
  file
    .replace(/\.mdx?$/, '')
    .split('/')
    .map((part) => githubSlug(part))
    .join('/')
    .replace(/\/index$/, '');

export function publishedAssetPath(asset) {
  return `_assets/${asset.digest}${path.extname(asset.blob)}`;
}
export function rewritePublishedAssets(snapshot) {
  const mappings = new Map(
    snapshot.assets.map((asset) => [
      asset.path,
      `/blog/${publishedAssetPath(asset)}`,
    ])
  );
  const resolve = (url) => {
    if (/^(?:[a-z]+:|\/\/|#)/i.test(url)) return url;
    const match = /^([^?#]*)(.*)$/.exec(url);
    let decoded;
    try {
      decoded = decodeURIComponent(match[1]);
    } catch {
      return url;
    }
    const key = decoded.startsWith('/blog/')
      ? decoded.slice(6)
      : decoded.startsWith('/')
        ? ''
        : path.posix.normalize(
            path.posix.join(path.posix.dirname(snapshot.sourcePath), decoded)
          );
    return mappings.has(key) ? mappings.get(key) + match[2] : url;
  };
  const tree = parser.parse(snapshot.markdown);
  const walk = (node) => {
    if (['image', 'link', 'definition'].includes(node.type))
      node.url = resolve(node.url);
    for (const attribute of node.attributes || [])
      if (
        ['src', 'href', 'poster', 'avatar', 'video', 'image'].includes(
          attribute.name
        ) &&
        typeof attribute.value === 'string'
      )
        attribute.value = resolve(attribute.value);
      else if (
        attribute.name === 'photos' &&
        typeof attribute.value === 'string'
      )
        // A space-separated list of copied X photos.
        attribute.value = attribute.value
          .split(/\s+/)
          .filter(Boolean)
          .map(resolve)
          .join(' ');
    for (const child of node.children || []) walk(child);
  };
  walk(tree);
  const metadata = { ...snapshot.metadata };
  if (typeof metadata.heroImage === 'string') {
    const rewritten = resolve(metadata.heroImage);
    if (rewritten.startsWith('/blog/_assets/'))
      metadata.heroImage = path.posix.relative(
        path.posix.dirname(snapshot.exportPath || snapshot.sourcePath),
        rewritten.slice(6)
      );
  }
  return { markdown: parser.stringify(tree), metadata };
}
export async function atomicJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
  await rename(temp, file);
}
export function pageLinks(markdown) {
  const links = [];
  const walk = (node) => {
    if (
      (node.type === 'link' || node.type === 'definition') &&
      node.url.startsWith('page:')
    )
      links.push(node.url.slice(5).split('#')[0]);
    for (const child of node.children || []) walk(child);
  };
  walk(parser.parse(markdown));
  return [...new Set(links)];
}
/** Validated workspace files a snapshot of this page would capture. */
export async function assetFiles(page, notesRoot) {
  notesRoot = await realpath(notesRoot);
  const files = [];
  const seen = new Set();
  const references = [];
  const walk = (node) => {
    if (['image', 'link', 'definition'].includes(node.type))
      references.push(node.url);
    for (const attribute of node.attributes || []) {
      if (
        ['src', 'href', 'poster', 'avatar', 'video', 'image'].includes(
          attribute.name
        ) &&
        typeof attribute.value === 'string'
      )
        references.push(attribute.value);
      else if (
        attribute.name === 'photos' &&
        typeof attribute.value === 'string'
      )
        references.push(...attribute.value.split(/\s+/).filter(Boolean));
    }
    for (const child of node.children || []) walk(child);
  };
  walk(parser.parse(page.markdown));
  if (typeof page.frontmatter.heroImage === 'string')
    references.push(page.frontmatter.heroImage);
  for (const reference of references) {
    let url;
    try {
      url = decodeURIComponent(reference.split(/[?#]/)[0]);
    } catch {
      continue;
    }
    if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue;
    if (!extensions.has(path.extname(url).toLowerCase())) continue;
    const file = url.startsWith('/blog/')
      ? path.resolve(notesRoot, url.slice(6))
      : url.startsWith('/')
        ? null
        : path.resolve(path.dirname(path.join(notesRoot, page.path)), url);
    if (!file?.startsWith(`${path.resolve(notesRoot)}${path.sep}`))
      throw new ContentError(`Attachment escapes workspace: ${url}`);
    let actual;
    try {
      actual = await realpath(file);
    } catch {
      throw new ContentError(`Missing attachment: ${url}`);
    }
    if (actual !== file)
      throw new ContentError(`Symlink attachment is not exportable: ${url}`);
    const relative = path.relative(notesRoot, file).split(path.sep).join('/');
    if (seen.has(relative)) continue;
    seen.add(relative);
    files.push({ path: relative, file });
  }
  return files;
}
export async function captureAssets(page, notesRoot, root) {
  const assets = [];
  for (const { path: relative, file } of await assetFiles(page, notesRoot)) {
    const bytes = await readFile(file);
    const hash = digest(bytes);
    const blob = `assets/${hash}${path.extname(file).toLowerCase()}`;
    await mkdir(path.join(root, 'assets'), { recursive: true });
    await writeFile(path.join(root, blob), bytes, { flag: 'wx' }).catch(
      (error) => {
        if (error.code !== 'EEXIST') throw error;
      }
    );
    assets.push({ path: relative, blob, digest: hash });
  }
  return assets;
}
/** Public metadata a publish with these settings would store; mirrors the panel defaults. */
export function projectMetadata(page, settings = {}, previousMetadata = {}) {
  const metadata = {};
  for (const field of fields) {
    const value = Object.hasOwn(settings, field)
      ? settings[field]
      : Object.hasOwn(previousMetadata, field)
        ? previousMetadata[field]
        : page.frontmatter[field];
    if (value != null && value !== '') metadata[field] = value;
  }
  metadata.title = String(
    metadata.title || page.frontmatter.title || ''
  ).trim();
  const annotations = projectPublicAnnotations(
    page.frontmatter.annotations,
    page.markdown,
    page.path?.endsWith('.md') ? 'md' : 'mdx'
  );
  if (annotations.length) metadata.publicAnnotations = annotations;
  const summary = page.frontmatter.aiSummary;
  if (typeof summary === 'string' && summary.trim())
    metadata.aiSummary = summary.trim();
  // Authorship is an explicit per-page assertion, never inherited from an old
  // snapshot or inferred from the editor, summary, or truthy unknown metadata.
  if (page.frontmatter.notByAi === true) metadata.notByAi = true;
  metadata.id = page.id;
  metadata.published = true;
  return metadata;
}
const canonical = (value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]])
        )
      : item
  );
export function createPublicationStore(root, { notesRoot }) {
  root = path.resolve(root);
  const notes = createContentStore(notesRoot);
  let queue = Promise.resolve();
  const serial = (fn) => {
    const result = queue.then(fn);
    queue = result.catch(() => {});
    return result;
  };
  const manifestFile = path.join(root, 'manifest.json');
  // Reuse attachment digests until the file's size, times or inode change.
  const digests = new Map();
  async function fileDigest(file) {
    const info = await stat(file);
    const key = `${info.size}:${info.mtimeMs}:${info.ctimeMs}:${info.ino}`;
    const cached = digests.get(file);
    if (cached?.key === key) return cached.hash;
    const hash = digest(await readFile(file));
    digests.set(file, { key, hash });
    return hash;
  }
  /** Which public parts differ between the saved snapshot and a publish of `page` now. */
  async function differences(page, saved) {
    const changes = [];
    if (page.markdown !== saved.markdown) changes.push('markdown');
    const metadata = projectMetadata(page, {}, saved.metadata);
    metadata.date ??= saved.metadata.date;
    if (canonical(metadata) !== canonical(saved.metadata))
      changes.push('metadata');
    try {
      const current = await Promise.all(
        (await assetFiles(page, notesRoot)).map(async (asset) => ({
          path: asset.path,
          digest: await fileDigest(asset.file),
        }))
      );
      const before = saved.assets.map((asset) => ({
        path: asset.path,
        digest: asset.digest,
      }));
      if (canonical(current) !== canonical(before)) changes.push('assets');
    } catch (error) {
      if (!(error instanceof ContentError) && error.code !== 'ENOENT')
        throw error;
      changes.push('assets');
    }
    return changes;
  }
  async function manifest() {
    try {
      return JSON.parse(await readFile(manifestFile, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 1, entries: {} };
      throw error;
    }
  }
  async function snapshot(entry) {
    if (!/^[a-f0-9]{64}$/.test(entry.snapshot))
      throw new ContentError('Invalid snapshot reference');
    const raw = await readFile(
      path.join(root, 'snapshots', `${entry.snapshot}.json`),
      'utf8'
    );
    if (digest(raw) !== entry.snapshot)
      throw new ContentError('Snapshot content does not match its digest');
    return JSON.parse(raw);
  }
  async function status(page) {
    const state = await manifest();
    const entry = state.entries[page.id];
    if (!entry) {
      const previous = state.withdrawn?.[page.id];
      return {
        publication: null,
        changed: false,
        previousPublication: previous
          ? { ...previous, metadata: (await snapshot(previous)).metadata }
          : null,
      };
    }
    const saved = await snapshot(entry);
    const changes = await differences(page, saved);
    return {
      publication: { ...entry, metadata: saved.metadata },
      changed: changes.length > 0,
      changes,
    };
  }
  function checkExpected(current, expected) {
    if ((current?.snapshot ?? null) !== (expected ?? null))
      throw new ContentError(
        'Publication changed. Reload its status before updating.',
        409
      );
  }
  async function publish(
    page,
    settings = {},
    expected = null,
    migrationIds = []
  ) {
    return serial(async () => {
      const latest = await notes.read(page.path);
      if (latest.revision !== page.revision)
        throw new ContentError('Note changed before publication.', 409);
      if (
        latest.frontmatter.draft === true ||
        latest.frontmatter.draft === 'true' ||
        settings.draft === true ||
        settings.draft === 'true'
      )
        throw new ContentError(
          'Drafts cannot be published. Clear draft status first.'
        );
      if (latest.frontmatter.deletedAt)
        throw new ContentError('Restore the note before publishing.');
      const current = await manifest();
      const previous = current.entries[page.id] ?? current.withdrawn?.[page.id];
      checkExpected(current.entries[page.id], expected);
      const exportPath =
        previous?.exportPath ??
        settings.exportPath ??
        `${githubSlug(settings.slug || page.frontmatter.title || page.routeId)}.mdx`;
      if (
        !/\.mdx?$/.test(exportPath) ||
        path.isAbsolute(exportPath) ||
        exportPath.split('/').some((part) => part.startsWith('.')) ||
        exportPath.includes('\\')
      )
        throw new ContentError('Invalid Blog export path');
      const slug = blogSlug(exportPath);
      if (
        !slug ||
        Object.values(current.entries).some(
          (entry) =>
            entry.pageId !== page.id && blogSlug(entry.exportPath) === slug
        )
      )
        throw new ContentError('Blog URL is already in use');
      const allowed = new Set([
        ...Object.keys(current.entries),
        ...migrationIds,
        page.id,
      ]);
      for (const linked of pageLinks(page.markdown))
        if (!allowed.has(linked))
          throw new ContentError(
            `Blog links to a note without a published version: ${linked}`
          );
      const previousMetadata = previous
        ? (await snapshot(previous)).metadata
        : {};
      const metadata = projectMetadata(page, settings, previousMetadata);
      if (!metadata.title) throw new ContentError('Blog title is required');
      const checkPrivate = (node) => {
        // Every Finance* block (view, budget, …) reads the private ledger.
        if (typeof node.name === 'string' && /^Finance/.test(node.name))
          throw new ContentError(
            `${node.name} 是私人財務檢視，請移除後再發布；公開資料快照尚未啟用。`
          );
        for (const child of node.children || []) checkPrivate(child);
      };
      checkPrivate(parser.parse(page.markdown));
      const assets = await captureAssets(page, notesRoot, root);
      const publishedAt = new Date().toISOString();
      metadata.date ??= publishedAt;
      // Linked database views become static tables of published rows only.
      // Loaded lazily: it needs TypeScript sources, and export-blog runs this
      // module under plain node.
      const { snapshotDatabaseViews } = await import('./database-snapshot.mjs');
      const markdown = await snapshotDatabaseViews(page.markdown, {
        store: notes,
        include: (id) => Boolean(current.entries[id]),
        rowUrl: (id) => current.entries[id]?.url ?? '',
      });
      const saved = {
        version: 1,
        pageId: page.id,
        noteRevision: page.revision,
        sourcePath: page.path,
        metadata,
        markdown,
        assets,
        publishedAt,
      };
      const raw = `${JSON.stringify(saved, null, 2)}\n`;
      const hash = digest(raw);
      await mkdir(path.join(root, 'snapshots'), { recursive: true });
      await writeFile(path.join(root, 'snapshots', `${hash}.json`), raw, {
        flag: 'wx',
      }).catch((error) => {
        if (error.code !== 'EEXIST') throw error;
      });
      if ((await notes.read(page.path)).revision !== page.revision)
        throw new ContentError(
          'Note changed while preparing publication.',
          409
        );
      const entry = {
        pageId: page.id,
        sourcePath: page.path,
        exportPath,
        snapshot: hash,
        publishedAt,
        url: `/blog/${slug}/`,
      };
      current.entries[page.id] = entry;
      if (current.withdrawn) delete current.withdrawn[page.id];
      await atomicJson(manifestFile, current);
      return status(page);
    });
  }
  async function withdraw(pageId, expected) {
    return serial(async () => {
      const current = await manifest();
      checkExpected(current.entries[pageId], expected);
      if (current.entries[pageId]) {
        current.withdrawn ??= {};
        current.withdrawn[pageId] = current.entries[pageId];
      }
      delete current.entries[pageId];
      await atomicJson(manifestFile, current);
      return { publication: null, changed: false };
    });
  }
  async function active() {
    const current = await manifest();
    return Promise.all(
      Object.values(current.entries).map(async (entry) => ({
        ...entry,
        data: await snapshot(entry),
      }))
    );
  }
  return { manifest, status, publish, withdraw, active, snapshot };
}
